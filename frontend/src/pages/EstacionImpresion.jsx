import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api/client.js";
import Icono from "../components/Icono.jsx";
import "../styles/impresion.css";

// Estación de impresión: se deja abierta en el equipo que tiene la impresora conectada.
// Cada 3 s pide al servidor el siguiente trabajo (facturas, comprobantes, despieces que mandó cualquiera),
// descarga el PDF y lo imprime con la impresora predeterminada de este equipo.
// Para que imprima sin mostrar el cuadro de diálogo: abrir el navegador con --kiosk-printing (ver instrucciones abajo).
const CLAVE_ID = "trazo_estacion_id";
const CLAVE_NOMBRE = "trazo_estacion_nombre";
const CLAVE_IMPRESORA = "trazo_estacion_impresora";
const CLAVE_ACTIVA = "trazo_estacion_activa";
const INTERVALO_MS = 3000;

const leer = (k, d = "") => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
function idEstacion() {
  let id = leer(CLAVE_ID);
  if (!id) {
    id = `est-${(crypto.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, "").slice(0, 24)}`;
    guardar(CLAVE_ID, id);
  }
  return id;
}
const hora = (v) => (v ? new Date(v).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");

export default function EstacionImpresion() {
  const [id] = useState(idEstacion);
  const [nombre, setNombre] = useState(() => leer(CLAVE_NOMBRE, "Caja principal"));
  const [impresora, setImpresora] = useState(() => leer(CLAVE_IMPRESORA, ""));
  const [activa, setActiva] = useState(() => leer(CLAVE_ACTIVA) === "1");
  const [estado, setEstado] = useState({ tipo: "apagada", texto: "Estación apagada" });
  const [trabajos, setTrabajos] = useState([]);
  const [enCurso, setEnCurso] = useState(null);
  const [habilitada, setHabilitada] = useState(null);
  const marco = useRef(null);
  const ocupado = useRef(false);

  const cargarTrabajos = useCallback(async () => {
    try {
      const r = await apiFetch(`/impresion/trabajos?estacion=${encodeURIComponent(id)}&limit=15`);
      const d = await r.json();
      if (r.ok) setTrabajos(d.trabajos || []);
    } catch { /* sin conexión */ }
  }, [id]);

  const registrar = useCallback(async () => {
    const r = await apiFetch("/impresion/estaciones", { method: "POST", body: JSON.stringify({ id, nombre, impresora }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || "No se pudo registrar la estación.");
    setHabilitada(Boolean(d.habilitada));
  }, [id, nombre, impresora]);

  // imprime un PDF dentro de un marco oculto; con --kiosk-printing sale directo a la impresora predeterminada
  const imprimirPdf = useCallback((blob, copias) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const f = marco.current;
    const listo = () => {
      f.removeEventListener("load", listo);
      setTimeout(() => {
        try {
          for (let i = 0; i < copias; i += 1) { f.contentWindow.focus(); f.contentWindow.print(); }
          setTimeout(() => { URL.revokeObjectURL(url); resolve(); }, 1500);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      }, 600);                                                   // el visor de PDF necesita un momento para cargar
    };
    f.addEventListener("load", listo);
    f.src = url;
  }), []);

  const atender = useCallback(async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    try {
      const r = await apiFetch(`/impresion/estaciones/${encodeURIComponent(id)}/siguiente`);
      if (r.status === 404) { await registrar(); return; }
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || "Error consultando la cola.");
      setEstado({ tipo: "lista", texto: "En línea · esperando documentos" });
      if (typeof d.habilitada === "boolean") setHabilitada(d.habilitada);
      const t = d.trabajo;
      if (!t) return;
      setEnCurso(t);
      setEstado({ tipo: "imprimiendo", texto: `Imprimiendo: ${t.titulo}` });
      try {
        const pdf = await apiFetch(t.ruta, { headers: { Accept: "application/pdf" } });
        if (!pdf.ok) throw new Error(`No se pudo descargar el documento (${pdf.status}).`);
        await imprimirPdf(await pdf.blob(), Number(t.copias) || 1);
        await apiFetch(`/impresion/trabajos/${t.id}`, { method: "PATCH", body: JSON.stringify({ estado: "impreso" }) });
      } catch (e) {
        await apiFetch(`/impresion/trabajos/${t.id}`, { method: "PATCH", body: JSON.stringify({ estado: "error", mensaje: e.message }) });
      }
      setEnCurso(null);
      cargarTrabajos();
    } catch (e) {
      setEstado({ tipo: "error", texto: e.message || "Sin conexión con el servidor; reintentando…" });
    } finally {
      ocupado.current = false;
    }
  }, [id, registrar, imprimirPdf, cargarTrabajos]);

  // ciclo de la estación: registrarse y pedir trabajos cada 3 s; pantalla siempre encendida mientras está activa
  useEffect(() => {
    if (!activa) return undefined;
    let vivo = true;
    let bloqueo = null;
    (async () => {
      try { await registrar(); } catch (e) { if (vivo) setEstado({ tipo: "error", texto: e.message }); }
      try { bloqueo = await navigator.wakeLock?.request("screen"); } catch { /* opcional */ }
      cargarTrabajos();
    })();
    const reloj = setInterval(() => { if (vivo) atender(); }, INTERVALO_MS);
    return () => { vivo = false; clearInterval(reloj); bloqueo?.release?.(); };
  }, [activa, registrar, atender, cargarTrabajos]);

  const encender = async (valor) => {
    guardar(CLAVE_NOMBRE, nombre.trim() || "Estación de impresión");
    guardar(CLAVE_IMPRESORA, impresora.trim());
    guardar(CLAVE_ACTIVA, valor ? "1" : "0");
    setActiva(valor);
    if (!valor) setEstado({ tipo: "apagada", texto: "Estación apagada" });
  };

  const prueba = async () => {
    const r = await apiFetch("/impresion/trabajos", { method: "POST", body: JSON.stringify({ ruta: "/configuracion/empresa/factura-ejemplo", titulo: "Página de prueba", tipo: "prueba", estacion_id: id }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setEstado({ tipo: "error", texto: d.message || "No se pudo enviar la prueba." });
    else cargarTrabajos();
  };

  const urlEstacion = `${window.location.origin}/app/estacion-impresion`;

  return (
    <div className="imp-pagina">
      <header className="imp-cabeza">
        <div>
          <span>CONFIGURACIÓN · IMPRESIÓN EN RED</span>
          <h2>Estación de impresión</h2>
          <p>Deja esta pantalla abierta en el equipo que tiene la impresora. Lo que cualquiera mande a imprimir desde la página sale aquí.</p>
        </div>
        <Link to="/app/configuracion" className="imp-sec">Volver a configuración</Link>
      </header>

      <div className="imp-cuerpo">
        <section className={`imp-estado ${estado.tipo}`} aria-live="polite">
          <div className="imp-estado-icono"><Icono nombre="impresora" tam={34} /></div>
          <div>
            <b>{estado.texto}</b>
            <small>{activa ? `Revisa la cola cada ${INTERVALO_MS / 1000} s · equipo ${id.slice(-6)}` : "Enciéndela para empezar a recibir documentos"}</small>
            {habilitada === false && activa ? <small className="imp-ojo">La impresión en red está desactivada en Configuración: nadie podrá mandar documentos hasta activarla.</small> : null}
          </div>
          <div className="imp-estado-acciones">
            {activa
              ? <button type="button" className="imp-sec" onClick={() => encender(false)}>Apagar estación</button>
              : <button type="button" className="imp-pri" onClick={() => encender(true)}>Encender estación</button>}
            {activa ? <button type="button" className="imp-sec" onClick={prueba}>Imprimir prueba</button> : null}
          </div>
        </section>

        <section className="imp-tarjeta">
          <h3>Datos de esta estación</h3>
          <div className="imp-campos">
            <label><span>Nombre (lo verán quienes impriman)</span>
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Caja principal" disabled={activa} maxLength={80} /></label>
            <label><span>Impresora (referencia)</span>
              <input value={impresora} onChange={(e) => setImpresora(e.target.value)} placeholder="Epson L3250 · predeterminada de Windows" disabled={activa} maxLength={120} /></label>
          </div>
          {activa ? <small className="imp-nota">Para cambiar el nombre, apaga la estación.</small> : null}
        </section>

        <section className="imp-tarjeta">
          <h3>Últimos documentos</h3>
          {enCurso ? <p className="imp-nota">Imprimiendo ahora: <b>{enCurso.titulo}</b></p> : null}
          {trabajos.length === 0 ? <p className="imp-nota">Todavía no ha llegado nada a esta estación.</p> : (
            <ul className="imp-lista">
              {trabajos.map((t) => (
                <li key={t.id}>
                  <span className={`imp-chip ${t.estado}`}>{t.estado}</span>
                  <div><b>{t.titulo}</b><small>{t.creado_por_nombre || "—"} · {hora(t.creado_en)}{t.copias > 1 ? ` · ${t.copias} copias` : ""}{t.mensaje ? ` · ${t.mensaje}` : ""}</small></div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="imp-tarjeta imp-ayuda">
          <h3>Imprimir sin que aparezca el cuadro de impresión</h3>
          <ol>
            <li>En este equipo, deja la impresora como <b>predeterminada</b> en Windows (Configuración → Impresoras).</li>
            <li>Crea un acceso directo de Edge o Chrome con este destino y ábrelo siempre desde ahí:
              <code>"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --kiosk-printing --app={urlEstacion}</code>
            </li>
            <li>Inicia sesión, pulsa <b>Encender estación</b> y deja la ventana abierta (puede quedar minimizada). La estación se vuelve a encender sola al abrirla.</li>
          </ol>
          <small>Sin <code>--kiosk-printing</code> también funciona, pero cada documento muestra el cuadro de impresión y hay que confirmar.</small>
        </section>
      </div>

      <iframe ref={marco} title="Documento a imprimir" className="imp-marco" />
    </div>
  );
}
