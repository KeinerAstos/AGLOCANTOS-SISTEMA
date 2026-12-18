import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/client.js";
import { abrirPdfAutenticado } from "../utils/abrirPdfAutenticado.js";
import ImpresionRedConfig from "../components/ImpresionRedConfig.jsx";
import "../styles/configuracion.css";

// Configuración → Datos de la empresa: lo que sale en las facturas y comprobantes (backend/services/empresaConfig.js).
const SECCIONES = [
  { titulo: "Identificación", ayuda: "Cómo se presenta el negocio en cada documento.", campos: [
    { k: "nombre", t: "Nombre o razón social", ph: "AGLO CANTOS", req: true },
    { k: "nit", t: "NIT", ph: "900.123.456-7" },
    { k: "regimen", t: "Régimen / responsabilidad", ph: "No responsable de IVA." },
  ] },
  { titulo: "Contacto", ayuda: "Sale debajo del logo y en el pie de página.", campos: [
    { k: "direccion", t: "Dirección", ph: "Calle 51 Sur #16A - 37" },
    { k: "ciudad", t: "Ciudad", ph: "Bogotá D.C." },
    { k: "telefono", t: "Teléfono", ph: "311 492 8797" },
    { k: "whatsapp", t: "WhatsApp", ph: "Si es distinto al teléfono" },
    { k: "correo", t: "Correo", ph: "ventas@aglocantos.com", tipo: "email" },
    { k: "web", t: "Sitio web", ph: "www.aglocantos.com" },
  ] },
  { titulo: "Documentos", ayuda: "Títulos y textos de la factura y del comprobante de crédito.", campos: [
    { k: "titulo_factura", t: "Título de la factura", ph: "FACTURA DE VENTA" },
    { k: "titulo_credito", t: "Título del comprobante de crédito", ph: "VENTA A CRÉDITO" },
    { k: "nota_factura", t: "Observaciones en la factura", ph: "Ej.: No se aceptan devoluciones después de 8 días.", largo: true },
    { k: "nota_credito", t: "Observaciones en el crédito", ph: "Condiciones del crédito", largo: true },
    { k: "mensaje_pie", t: "Mensaje final", ph: "Gracias por su compra." },
  ] },
];

export default function ConfiguracionEmpresa() {
  const [datos, setDatos] = useState(null);
  const [guardado, setGuardado] = useState(null);
  const [estado, setEstado] = useState({ tipo: "", texto: "" });
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    apiFetch("/configuracion/empresa")
      .then((r) => r.json())
      .then((d) => { if (vivo && d?.ok) { setDatos(d.empresa); setGuardado(d.empresa); } })
      .catch(() => vivo && setEstado({ tipo: "error", texto: "No se pudo cargar la configuración." }));
    return () => { vivo = false; };
  }, []);

  const cambios = useMemo(() => (datos && guardado ? Object.keys(datos).filter((k) => (datos[k] ?? "") !== (guardado[k] ?? "")).length : 0), [datos, guardado]);

  const guardar = async (e) => {
    e?.preventDefault();
    if (!datos?.nombre?.trim()) { setEstado({ tipo: "error", texto: "El nombre de la empresa es obligatorio." }); return; }
    setGuardando(true);
    try {
      const r = await apiFetch("/configuracion/empresa", { method: "PUT", body: JSON.stringify(datos) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.message || "No se pudo guardar.");
      setDatos(d.empresa); setGuardado(d.empresa);
      setEstado({ tipo: "ok", texto: "Guardado. Las facturas nuevas y las que vuelvas a abrir ya salen con estos datos." });
    } catch (err) {
      setEstado({ tipo: "error", texto: err.message });
    } finally {
      setGuardando(false);
    }
  };

  const verEjemplo = (tipo) => abrirPdfAutenticado({
    ruta: `/configuracion/empresa/factura-ejemplo${tipo === "credito" ? "?tipo=credito" : ""}`,
    titulo: "Preparando factura de ejemplo",
  });

  const poner = (k, v) => { setEstado({ tipo: "", texto: "" }); setDatos((d) => ({ ...d, [k]: v })); };

  if (!datos) return <div className="cfg-page"><p className="cfg-cargando">{estado.texto || "Cargando…"}</p></div>;

  const contacto = [datos.nit && `NIT ${datos.nit}`, [datos.direccion, datos.ciudad].filter(Boolean).join(", "),
    [datos.telefono, datos.whatsapp && datos.whatsapp !== datos.telefono ? `WhatsApp ${datos.whatsapp}` : ""].filter(Boolean).join(" · "),
    datos.correo, datos.web].filter(Boolean);

  return (
    <div className="cfg-page">
      <header className="cfg-cabeza">
        <div>
          <span>CONFIGURACIÓN</span>
          <h2>Datos de la empresa</h2>
          <p>Lo que escribas aquí sale en la factura de venta y en el comprobante de venta a crédito.</p>
        </div>
        <div className="cfg-acciones">
          <button type="button" className="cfg-sec" onClick={() => verEjemplo("venta")} disabled={cambios > 0} title={cambios ? "Guarda primero para ver los cambios" : ""}>Ver factura de ejemplo</button>
          <button type="button" className="cfg-sec" onClick={() => verEjemplo("credito")} disabled={cambios > 0} title={cambios ? "Guarda primero para ver los cambios" : ""}>Ver crédito de ejemplo</button>
          <button type="submit" form="cfg-form" className="cfg-pri" data-atajo="guardar" disabled={guardando || !cambios}>{guardando ? "Guardando…" : cambios ? `Guardar (${cambios})` : "Guardado"}</button>
        </div>
      </header>

      {estado.texto ? <div className={`cfg-aviso ${estado.tipo}`} role={estado.tipo === "error" ? "alert" : "status"}>{estado.texto}</div> : null}

      <div className="cfg-cuerpo">
        <form id="cfg-form" className="cfg-form" onSubmit={guardar}>
          {SECCIONES.map((s) => (
            <section key={s.titulo} className="cfg-seccion">
              <h3>{s.titulo}</h3>
              <p>{s.ayuda}</p>
              <div className="cfg-campos">
                {s.campos.map((c) => (
                  <label key={c.k} className={c.largo ? "largo" : ""}>
                    <span>{c.t}{c.req ? " *" : ""}{(datos[c.k] ?? "") !== (guardado?.[c.k] ?? "") ? <i className="cfg-cambio">sin guardar</i> : null}</span>
                    {c.largo
                      ? <textarea rows={2} value={datos[c.k] ?? ""} placeholder={c.ph} onChange={(e) => poner(c.k, e.target.value)} />
                      : <input type={c.tipo || "text"} value={datos[c.k] ?? ""} placeholder={c.ph} required={c.req} onChange={(e) => poner(c.k, e.target.value)} />}
                  </label>
                ))}
              </div>
            </section>
          ))}
        </form>

        <aside className="cfg-vista" aria-label="Vista previa del encabezado de la factura">
          <span className="cfg-vista-etq">VISTA PREVIA</span>
          <div className="cfg-hoja">
            <div className="cfg-franja" />
            <div className="cfg-hoja-cabeza">
              <div className="cfg-marca">
                <img src="/logo-factura.png" alt="" />
                <b>{(datos.nombre || "").toUpperCase()}</b>
                {contacto.map((l) => <small key={l}>{l}</small>)}
                {datos.regimen ? <em>{datos.regimen}</em> : null}
              </div>
              <div className="cfg-doc">
                <div>{datos.titulo_factura || "FACTURA DE VENTA"}</div>
                <p><small>NÚMERO</small><b>5001</b></p>
                <p><small>Estado</small><i>PAGADA</i></p>
              </div>
            </div>
            <div className="cfg-hoja-cuerpo"><span /><span /><span /></div>
            {datos.nota_factura ? <p className="cfg-hoja-nota"><b>OBSERVACIONES</b>{datos.nota_factura}</p> : null}
            {datos.mensaje_pie ? <p className="cfg-hoja-pie">{datos.mensaje_pie}</p> : null}
          </div>
          <small className="cfg-vista-ayuda">El logo es el de la empresa (imagenes/logo_factura.png). Para ver el PDF completo, guarda y usa "Ver factura de ejemplo".</small>
        </aside>
      </div>

      <ImpresionRedConfig />
    </div>
  );
}
