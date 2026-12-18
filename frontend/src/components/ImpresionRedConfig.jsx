import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api/client.js";
import { avisoImpresion, estadoImpresion } from "../utils/impresion.js";
import Icono from "./Icono.jsx";
import "../styles/impresion.css";

// Configuración → Impresión en red: activar, ver estaciones conectadas, elegir la predeterminada, probar.
const hace = (seg) => {
  const s = Number(seg);
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "hace unos segundos";
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} días`;
};

export default function ImpresionRedConfig() {
  const [estado, setEstado] = useState(null);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    const e = await estadoImpresion({ fresco: true });
    if (e) { setEstado(e); setError(""); } else setError("No se pudo consultar la impresión en red.");
  }, []);

  useEffect(() => {
    let vivo = true;
    const tic = () => { if (vivo) cargar(); };
    tic();
    const reloj = setInterval(tic, 10000);                 // las estaciones aparecen y desaparecen solas
    return () => { vivo = false; clearInterval(reloj); };
  }, [cargar]);

  const cambiar = async (cambios) => {
    const r = await apiFetch("/impresion/config", { method: "PUT", body: JSON.stringify(cambios) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.message || "No se pudo guardar."); return; }
    setEstado(d);
    estadoImpresion({ fresco: true });
  };

  const quitar = async (est) => {
    if (!window.confirm(`¿Quitar la estación "${est.nombre}"? Sus documentos pendientes se cancelan.`)) return;
    const r = await apiFetch(`/impresion/estaciones/${encodeURIComponent(est.id)}`, { method: "DELETE" });
    if (r.ok) cargar();
  };

  const prueba = async (est) => {
    const r = await apiFetch("/impresion/trabajos", { method: "POST", body: JSON.stringify({ ruta: "/configuracion/empresa/factura-ejemplo", titulo: "Página de prueba", tipo: "prueba", estacion_id: est.id }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { avisoImpresion(`🖨 Prueba enviada a "${est.nombre}".`); cargar(); } else setError(d.message || "No se pudo enviar la prueba.");
  };

  const estaciones = estado?.estaciones || [];
  const enLinea = estaciones.filter((e) => e.en_linea).length;

  return (
    <section className="cfg-seccion imp-config" aria-labelledby="imp-titulo">
      <div className="imp-config-cabeza">
        <div>
          <h3 id="imp-titulo">Impresión en red</h3>
          <p>Conecta una impresora en un equipo y todos podrán imprimir ahí facturas, comprobantes y despieces desde cualquier dispositivo (celular, tableta u otro computador).</p>
        </div>
        <label className="imp-interruptor">
          <input type="checkbox" checked={Boolean(estado?.habilitada)} onChange={(e) => cambiar({ habilitada: e.target.checked })} disabled={!estado} />
          <span>{estado?.habilitada ? "Activada" : "Desactivada"}</span>
        </label>
      </div>

      {error ? <div className="cfg-aviso error">{error}</div> : null}

      {estaciones.length === 0 ? (
        <p className="imp-nota">Todavía no hay estaciones. En el equipo que tiene la impresora, abre <b>Estación de impresión</b> y enciéndela.</p>
      ) : (
        <>
          <small className="imp-nota">{enLinea} de {estaciones.length} estación{estaciones.length === 1 ? "" : "es"} en línea. Los documentos van a la predeterminada.</small>
          <ul className="imp-estaciones">
            {estaciones.map((e) => {
              const defecto = estado.estacion_defecto === e.id;
              return (
                <li key={e.id} className={defecto ? "defecto" : ""}>
                  <span className={`imp-punto${e.en_linea ? " en-linea" : ""}`} title={e.en_linea ? "En línea" : "Apagada"} />
                  <div>
                    <b>{e.nombre} {defecto ? <span className="imp-etq-defecto">· PREDETERMINADA</span> : null}</b>
                    <small>{e.impresora || "Impresora predeterminada del equipo"} · {e.en_linea ? "en línea" : `última señal ${hace(e.segundos)}`}{e.pendientes ? ` · ${e.pendientes} en cola` : ""}</small>
                  </div>
                  <div className="imp-estaciones-acciones">
                    {!defecto ? <button type="button" onClick={() => cambiar({ estacion_defecto: e.id })}>Usar por defecto</button> : null}
                    <button type="button" onClick={() => prueba(e)} disabled={!estado?.habilitada} title={estado?.habilitada ? "" : "Activa la impresión en red primero"}>Imprimir prueba</button>
                    <button type="button" className="borrar" onClick={() => quitar(e)}>Quitar</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div>
        <Link to="/app/estacion-impresion" className="imp-sec"><Icono nombre="impresora" tam={18} /> Abrir estación de impresión en este equipo</Link>
      </div>
    </section>
  );
}
