import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../api/client.js";

// Importa una foto de la lista manuscrita: el lector (Trazo Lector) devuelve renglones; la persona los revisa
// con el teclado y se pasan a la tabla de piezas.  Todo se puede hacer sin mouse.
const CM = 10;
const aNumero = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

export default function ImportarFotoModal({ onClose, onUsar }) {
  const [archivo, setArchivo] = useState(null);
  const [rotacion, setRotacion] = useState(0);
  const [unidad, setUnidad] = useState("cm");
  const [tipoCanto, setTipoCanto] = useState("FLEXIBLE");
  const [veta, setVeta] = useState("LIBRE");
  const [usarNotas, setUsarNotas] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [lectura, setLectura] = useState(null);
  const [filas, setFilas] = useState([]);
  const [miniaturas, setMiniaturas] = useState({});
  const entrada = useRef(null);
  const botonUsar = useRef(null);

  useEffect(() => { entrada.current?.focus(); }, []);
  useEffect(() => () => Object.values(miniaturas).forEach((u) => URL.revokeObjectURL(u)), []); // eslint-disable-line

  const cargarRecortes = useCallback(async (id, lista) => {
    const nuevas = {};
    await Promise.all(lista.map(async (f) => {
      try {
        const r = await apiFetch(`/produccion/lector/recorte/${id}/${f.recorte}`);
        if (r.ok) nuevas[f.indice] = URL.createObjectURL(await r.blob());
      } catch { /* sin imagen */ }
    }));
    setMiniaturas(nuevas);
  }, []);

  const leer = async () => {
    if (!archivo) { setError("Elige una foto primero."); return; }
    setCargando(true); setError(""); setLectura(null); setFilas([]);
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
      cargarRecortes(data.id, data.filas.filter((f) => f.tipo === "corte" || f.prob_medida > 0.2));
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  };

  const cambiar = (indice, campo, valor) =>
    setFilas((fs) => fs.map((f) => (f.indice === indice ? { ...f, [campo]: valor } : f)));

  const piezas = useMemo(() => filas.filter((f) => f.usar && f.tipo === "corte" && aNumero(f.largo) > 0 && aNumero(f.ancho) > 0), [filas]);
  const seguras = filas.filter((f) => f.tipo === "corte" && f.confianza >= 0.95).length;
  const factor = unidad === "cm" ? CM : 1;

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
      rotar: veta !== "FIJA", veta,
      canto_largo_1: estado(f.cantos?.[0]), canto_largo_2: estado(f.cantos?.[1]),
      canto_ancho_1: estado(f.cantos?.[2]), canto_ancho_2: estado(f.cantos?.[3]),
      canto: "",
    }));
    try {   // las correcciones enseñan al lector (mejora continua)
      if (lectura?.id) {
        const marcadas = filas.map((f) => ({ ...f, tipo: f.usar ? "corte" : (f.tipo === "corte" ? "nota" : f.tipo) }));
        await apiFetch(`/produccion/lector/correcciones/${lectura.id}`, { method: "POST", body: JSON.stringify({ filas: marcadas }) });
      }
    } catch { /* no bloquea el uso */ }
    onUsar(lista);
  };

  const alTeclear = (e) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); (filas.length ? usar : leer)(); }
  };

  return (
    <div className="palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={alTeclear}>
      <div className="foto-modal" role="dialog" aria-modal="true" aria-label="Importar desde foto">
        <header>
          <div><span>TRAZO LECTOR</span><h3>Importar piezas desde una foto</h3>
            <p>Sube la foto de la lista escrita a mano, revisa lo que leyó y pásalo a la tabla. <span className="kbd">Ctrl</span>+<span className="kbd">Enter</span> avanza, <span className="kbd">Esc</span> cierra.</p></div>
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
            <p className="foto-resumen">{piezas.length} de {filas.length} renglones se usarán · <b>{seguras}</b> leídos con alta seguridad (≈98 % de acierto). Revisa los marcados en ámbar y desmarca lo que no sea una pieza.</p>
            <div className="foto-tabla-wrap">
              <table className="foto-tabla">
                <thead><tr><th>Usar</th><th>Recorte</th><th>Cant.</th><th>Largo</th><th>Ancho</th><th>Nota (OCR)</th><th>Cantos (L1 L2 A1 A2)</th></tr></thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.indice} className={`${f.usar ? "" : "off"} ${f.revisar || f.confianza < 0.95 ? "dudoso" : ""}`} title={`Seguridad del lector: ${Math.round((f.confianza ?? 1) * 100)} %`}>
                      <td><input type="checkbox" checked={f.usar} onChange={(e) => cambiar(f.indice, "usar", e.target.checked)} aria-label={`Usar renglón ${f.indice + 1}`} /></td>
                      <td>{miniaturas[f.indice] ? <img src={miniaturas[f.indice]} alt={`Renglón ${f.indice + 1}`} /> : <span className="sin-img">—</span>}</td>
                      <td><input value={f.cantidad} onChange={(e) => cambiar(f.indice, "cantidad", e.target.value)} inputMode="numeric" /></td>
                      <td><input value={f.largo} onChange={(e) => cambiar(f.indice, "largo", e.target.value)} inputMode="decimal" /></td>
                      <td><input value={f.ancho} onChange={(e) => cambiar(f.indice, "ancho", e.target.value)} inputMode="decimal" /></td>
                      <td><input value={f.nota} onChange={(e) => cambiar(f.indice, "nota", e.target.value)} /></td>
                      <td className="cantos">{[0, 1, 2, 3].map((k) => (
                        <input key={k} type="checkbox" checked={Boolean(f.cantos?.[k])} aria-label={`Canto ${["L1", "L2", "A1", "A2"][k]}`}
                               onChange={(e) => cambiar(f.indice, "cantos", (f.cantos || [0, 0, 0, 0]).map((v, j) => (j === k ? (e.target.checked ? 1 : 0) : v)))} />
                      ))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer>
              <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
              <button ref={botonUsar} type="button" className="primary" onClick={usar} disabled={!piezas.length}>Usar {piezas.length} piezas</button>
            </footer>
          </>
        ) : null}
      </div>
    </div>
  );
}
