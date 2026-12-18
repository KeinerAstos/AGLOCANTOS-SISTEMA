import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";

// Importa una foto de la lista manuscrita: el lector (Trazo Lector) devuelve renglones; la persona los revisa
// con el teclado y se pasan a la tabla de piezas.  Todo se puede hacer sin mouse.
// Lo que la persona corrige y guarda (Ctrl+S o "Guardar correcciones") queda en el lector para reentrenar el
// modelo más adelante (a mano: importar_produccion.py + mejorar.py en lector_cortes). Las celdas guardadas se ven en verde.
const CM = 10;
const CAMPOS = ["cantidad", "largo", "ancho", "nota"];
const aNumero = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const igual = (a, b) => String(a ?? "").trim().replace(",", ".") === String(b ?? "").trim().replace(",", ".");
const cantosTexto = (c) => (c || [0, 0, 0, 0]).map((v) => (v ? 1 : 0)).join("");

// Valor de una celda tal como quedó: para comparar con lo que leyó el modelo y con lo último que se guardó
const valorCelda = (f, campo) => (campo === "cantos" ? cantosTexto(f.cantos) : campo === "usar" ? String(Boolean(f.usar)) : f[campo]);

export default function ImportarFotoModal({ onClose, onUsar }) {
  const [archivo, setArchivo] = useState(null);
  const [rotacion, setRotacion] = useState(0);
  const [unidad, setUnidad] = useState("cm");
  const [tipoCanto, setTipoCanto] = useState("FLEXIBLE");
  const [veta, setVeta] = useState("LIBRE");
  const [usarNotas, setUsarNotas] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [lectura, setLectura] = useState(null);
  const [filas, setFilas] = useState([]);
  const [originales, setOriginales] = useState({});   // lo que leyó el modelo, por renglón
  const [guardadas, setGuardadas] = useState({});     // lo último que se guardó, por renglón
  const [miniaturas, setMiniaturas] = useState({});
  const [ampliada, setAmpliada] = useState(null);
  const entrada = useRef(null);
  const botonUsar = useRef(null);

  useEffect(() => { entrada.current?.focus(); }, []);
  useEffect(() => () => Object.values(miniaturas).forEach((u) => URL.revokeObjectURL(u)), []); // eslint-disable-line

  const cargarRecortes = useCallback(async (id, lista) => {
    const nuevas = {};
    await Promise.all(lista.map(async (f) => {
      try {
        const r = await apiFetch(`/produccion/lector/recorte/${id}/${f.color || f.recorte}`);
        if (r.ok) nuevas[f.indice] = URL.createObjectURL(await r.blob());
      } catch { /* sin imagen */ }
    }));
    setMiniaturas(nuevas);
  }, []);

  const leer = async () => {
    if (!archivo) { setError("Elige una foto primero."); return; }
    setCargando(true); setError(""); setAviso(""); setLectura(null); setFilas([]); setGuardadas({});
    try {
      const form = new FormData();
      form.append("foto", archivo);
      form.append("rotacion", String(rotacion));
      const r = await apiFetch("/produccion/lector/leer", { method: "POST", body: form });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data?.ok) throw new Error(data?.message || "No se pudo leer la foto.");
      setLectura(data);
      const utiles = data.filas.map((f) => ({ ...f, usar: f.tipo === "corte" }));
      setFilas(utiles);
      setOriginales(Object.fromEntries(utiles.map((f) => [f.indice, f])));
      cargarRecortes(data.id, data.filas);
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  };

  const cambiar = (indice, campo, valor) => {
    setAviso("");
    setFilas((fs) => fs.map((f) => (f.indice === indice ? { ...f, [campo]: valor } : f)));
  };

  // estado de cada celda: "" (como la leyó el modelo), "pendiente" (corregida sin guardar) o "guardada" (verde)
  const estadoCelda = (f, campo) => {
    const o = originales[f.indice];
    if (!o || igual(valorCelda(f, campo), valorCelda(o, campo))) return "";
    const g = guardadas[f.indice];
    return g && igual(valorCelda(f, campo), valorCelda(g, campo)) ? "guardada" : "pendiente";
  };
  // dato obligatorio vacío en un renglón que se va a usar como pieza: se marca para que la persona lo complete
  const falta = (f, campo) => f.usar && ["cantidad", "largo", "ancho"].includes(campo) && !(aNumero(f[campo]) > 0);
  const claseCelda = (f, campo) => [
    ({ guardada: "celda-guardada", pendiente: "celda-pendiente" })[estadoCelda(f, campo)] || "",
    falta(f, campo) ? "celda-falta" : "",
  ].join(" ").trim();
  const faltantes = filas.reduce((n, f) => n + ["cantidad", "largo", "ancho"].filter((c) => falta(f, c)).length, 0);

  // celdas cuyo valor actual no es lo último que se guardó (incluye deshacer una corrección ya guardada)
  const pendientes = useMemo(() => filas.reduce((n, f) => n + [...CAMPOS, "cantos", "usar"].filter((c) => {
    const ref = guardadas[f.indice] || originales[f.indice];
    return ref && !igual(valorCelda(f, c), valorCelda(ref, c));
  }).length, 0), [filas, originales, guardadas]);
  const corregidas = useMemo(() => filas.filter((f) => [...CAMPOS, "cantos", "usar"].some((c) => {
    const o = originales[f.indice];
    return o && !igual(valorCelda(f, c), valorCelda(o, c));
  })).length, [filas, originales]);

  const piezas = useMemo(() => filas.filter((f) => f.usar && f.tipo === "corte" && aNumero(f.largo) > 0 && aNumero(f.ancho) > 0), [filas]);
  const seguras = filas.filter((f) => f.tipo === "corte" && f.confianza >= 0.95).length;
  const factor = unidad === "cm" ? CM : 1;

  // Envía al lector la lista como quedó: lo corregido queda como ejemplo para entrenar
  const guardar = async ({ silencioso = false } = {}) => {
    if (!lectura?.id) return false;
    if (!silencioso && !corregidas && !Object.keys(guardadas).length) { setAviso("No hay correcciones para guardar: todo quedó como lo leyó el lector."); return true; }
    setGuardando(true); setError("");
    try {
      const marcadas = filas.map((f) => ({ ...f, tipo: f.usar ? "corte" : (f.tipo === "corte" ? "nota" : f.tipo) }));
      const r = await apiFetch(`/produccion/lector/correcciones/${lectura.id}`, { method: "POST", body: JSON.stringify({ filas: marcadas }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.detail || data?.message || "No se pudieron guardar las correcciones.");
      setGuardadas(Object.fromEntries(filas.map((f) => [f.indice, f])));
      const n = (data.aprendidas || 0) + (data.marcadas_como_texto || 0);
      if (!silencioso) setAviso(n ? `Guardado. ${n === 1 ? "1 renglón corregido queda" : `${n} renglones corregidos quedan`} para entrenar el lector.` : "Guardado. Los cambios no alteran la lectura de las medidas (cantos o notas), así que no suman ejemplos nuevos para entrenar.");
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setGuardando(false);
    }
  };

  const usar = async () => {
    if (!piezas.length) { setError("No hay renglones válidos para usar."); return; }
    const estado = (v) => (v ? tipoCanto : "NINGUNO");
    const lista = piezas.map((f, i) => ({
      id_pieza: null,
      codigo_pieza: String(i + 1),
      descripcion: usarNotas && f.nota ? f.nota : `Pieza ${i + 1}`,
      largo_mm: Math.round(aNumero(f.largo) * factor * 10) / 10,
      ancho_mm: Math.round(aNumero(f.ancho) * factor * 10) / 10,
      cantidad: Math.max(1, Math.floor(aNumero(f.cantidad) || 1)),
      rotar: false, veta,                  // girar se marca a mano en la tabla de piezas (no todas se pueden girar)
      canto_largo_1: estado(f.cantos?.[0]), canto_largo_2: estado(f.cantos?.[1]),
      canto_ancho_1: estado(f.cantos?.[2]), canto_ancho_2: estado(f.cantos?.[3]),
      canto: "",
    }));
    if (pendientes) await guardar({ silencioso: true });   // lo que no se alcanzó a guardar también enseña al lector
    onUsar(lista);
  };

  const alTeclear = (e) => {
    if (e.key === "Escape") { e.preventDefault(); if (ampliada) setAmpliada(null); else onClose(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (filas.length) guardar(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); (filas.length ? usar : leer)(); }
  };

  return (
    <div className="palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={alTeclear}>
      <div className="foto-modal" role="dialog" aria-modal="true" aria-label="Importar desde foto">
        <header>
          <div><span>TRAZO LECTOR</span><h3>Importar piezas desde una foto</h3>
            <p>Sube la foto de la lista escrita a mano, compara cada renglón con lo que leyó, corrige y guarda. <span className="kbd">Ctrl</span>+<span className="kbd">S</span> guarda, <span className="kbd">Ctrl</span>+<span className="kbd">Enter</span> avanza, <span className="kbd">Esc</span> cierra.</p></div>
          <button type="button" className="ghost" onClick={onClose} aria-label="Cerrar">✕</button>
        </header>

        <div className="foto-controles">
          <label>Foto<input ref={entrada} type="file" accept="image/*" onChange={(e) => setArchivo(e.target.files?.[0] || null)} /></label>
          <label>Girar<select value={rotacion} onChange={(e) => setRotacion(Number(e.target.value))}>{[0, 90, 180, 270].map((g) => <option key={g} value={g}>{g}°</option>)}</select></label>
          <label>Medidas en<select value={unidad} onChange={(e) => setUnidad(e.target.value)}><option value="cm">centímetros</option><option value="mm">milímetros</option></select></label>
          <label>Canto<select value={tipoCanto} onChange={(e) => setTipoCanto(e.target.value)}><option value="FLEXIBLE">Flexible</option><option value="RIGIDO">Rígido</option></select></label>
          <label>Veta<select value={veta} onChange={(e) => setVeta(e.target.value)}><option value="LIBRE">Libre (no importa)</option><option value="FIJA">Fija</option></select></label>
          <label className="check"><span>Usar notas como descripción</span><input type="checkbox" checked={usarNotas} onChange={(e) => setUsarNotas(e.target.checked)} /></label>
          <button type="button" className="primary" onClick={leer} disabled={cargando || !archivo}>{cargando ? "Leyendo…" : "Leer foto"}</button>
        </div>

        {error ? <div className="foto-error" role="alert">{error}</div> : null}

        {filas.length ? (
          <>
            <p className="foto-resumen">{piezas.length} de {filas.length} renglones se usarán · <b>{seguras}</b> leídos con alta seguridad (≈98 % de acierto). Compara con la foto, corrige lo que esté mal y desmarca lo que no sea una pieza.</p>
            <div className="foto-leyenda" aria-hidden="true">
              <span><i className="dudoso" /> lector poco seguro</span>
              <span><i className="pendiente" /> corregido sin guardar</span>
              <span><i className="guardada" /> corrección guardada para entrenar</span>
              <span><i className="falta" /> falta un dato</span>
            </div>
            {faltantes ? <div className="foto-faltan" role="status">⚠ Faltan <b>{faltantes}</b> dato{faltantes === 1 ? "" : "s"} (cantidad o medida) en los renglones marcados en rojo. Complétalos o desmarca el renglón si no es una pieza.</div> : null}
            <div className="foto-tabla-wrap">
              <table className="foto-tabla">
                <thead><tr><th>Usar</th><th>Renglón en la foto</th><th>Cant.</th><th>Largo</th><th>Ancho</th><th>Nota (OCR)</th><th>Cantos (L1 L2 A1 A2)</th></tr></thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.indice} className={`${f.usar ? "" : "off"} ${f.revisar || f.confianza < 0.95 ? "dudoso" : ""}`} title={`Seguridad del lector: ${Math.round((f.confianza ?? 1) * 100)} %`}>
                      <td className={claseCelda(f, "usar")}><input type="checkbox" checked={f.usar} onChange={(e) => cambiar(f.indice, "usar", e.target.checked)} aria-label={`Usar renglón ${f.indice + 1}`} /></td>
                      <td className="foto-recorte">{miniaturas[f.indice]
                        ? <button type="button" onClick={() => setAmpliada(f.indice)} aria-label={`Ampliar renglón ${f.indice + 1}`} tabIndex={-1}><img src={miniaturas[f.indice]} alt={`Renglón ${f.indice + 1} de la foto`} /></button>
                        : <span className="sin-img">—</span>}</td>
                      <td><input className={`foto-num ${claseCelda(f, "cantidad")}`} placeholder={f.usar ? "Falta" : ""} aria-invalid={falta(f, "cantidad")} value={f.cantidad} onChange={(e) => cambiar(f.indice, "cantidad", e.target.value)} inputMode="numeric" /></td>
                      <td><input className={`foto-num ${claseCelda(f, "largo")}`} placeholder={f.usar ? "Falta" : ""} aria-invalid={falta(f, "largo")} value={f.largo} onChange={(e) => cambiar(f.indice, "largo", e.target.value)} inputMode="decimal" /></td>
                      <td><input className={`foto-num ${claseCelda(f, "ancho")}`} placeholder={f.usar ? "Falta" : ""} aria-invalid={falta(f, "ancho")} value={f.ancho} onChange={(e) => cambiar(f.indice, "ancho", e.target.value)} inputMode="decimal" /></td>
                      <td><input className={claseCelda(f, "nota")} value={f.nota} onChange={(e) => cambiar(f.indice, "nota", e.target.value)} /></td>
                      <td className={`cantos ${claseCelda(f, "cantos")}`}>{[0, 1, 2, 3].map((k) => (
                        <input key={k} type="checkbox" checked={Boolean(f.cantos?.[k])} aria-label={`Canto ${["L1", "L2", "A1", "A2"][k]}`}
                               onChange={(e) => cambiar(f.indice, "cantos", (f.cantos || [0, 0, 0, 0]).map((v, j) => (j === k ? (e.target.checked ? 1 : 0) : v)))} />
                      ))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer>
              <span className={`foto-estado ${pendientes ? "pendiente" : ""}`} role="status">
                {aviso || (pendientes ? `${pendientes} cambio${pendientes === 1 ? "" : "s"} sin guardar` : corregidas ? "Correcciones guardadas" : "")}
              </span>
              <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
              <button type="button" className="secondary guardar" onClick={() => guardar()} disabled={guardando || !pendientes}>{guardando ? "Guardando…" : "Guardar correcciones"}</button>
              <button ref={botonUsar} type="button" className="primary" onClick={usar} disabled={!piezas.length || guardando}>Usar {piezas.length} piezas</button>
            </footer>
          </>
        ) : null}

        {ampliada !== null && miniaturas[ampliada] ? (
          <div className="foto-ampliada" onMouseDown={() => setAmpliada(null)} role="presentation">
            <img src={miniaturas[ampliada]} alt={`Renglón ${ampliada + 1} ampliado`} />
            <small>Clic o Esc para cerrar</small>
          </div>
        ) : null}
      </div>
    </div>
  );
}
