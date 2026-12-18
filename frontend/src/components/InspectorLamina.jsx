// Inspector del paso 3 (distribución): sirve para verificar que todo salió bien.
//  · Con una pieza elegida en el plano: dibujo de la pieza con sus cantos, medida pedida vs. cómo va en la lámina,
//    veta, canto por lado, posición y cuántas piezas de esa referencia se colocaron frente a las pedidas.
//  · Sin pieza elegida: resumen de la lámina por referencia, con el control de "completas" de todo el despiece.
const LADOS = [["L1", "Largo 1"], ["L2", "Largo 2"], ["A1", "Ancho 1"], ["A2", "Ancho 2"]];
const n0 = (v) => Math.round(Number(v) || 0).toLocaleString("es-CO");

function cantosDe(texto) {
  const spec = { L1: "NINGUNO", L2: "NINGUNO", A1: "NINGUNO", A2: "NINGUNO" };
  String(texto || "").split(";").forEach((p) => { const [k, v] = p.split("="); if (k && v && spec[k.trim().toUpperCase()]) spec[k.trim().toUpperCase()] = v.trim().toUpperCase(); });
  return spec;
}

// Conteo por referencia: pedidas (tabla de piezas), colocadas (todas las láminas) y en qué láminas
function conteoReferencias(pieces = [], result = null) {
  const mapa = new Map();
  pieces.forEach((p) => {
    const c = String(p.codigo_pieza ?? "").trim();
    if (!c) return;
    const r = mapa.get(c) || { codigo: c, descripcion: p.descripcion, largo: p.largo_mm, ancho: p.ancho_mm, pedidas: 0, colocadas: 0, laminas: new Set() };
    r.pedidas += Math.max(0, Math.floor(Number(p.cantidad) || 0));
    mapa.set(c, r);
  });
  (result?.boards || []).forEach((b, i) => (b.placements || []).forEach((pz) => {
    const c = String(pz.codigo ?? "").trim();
    const r = mapa.get(c) || { codigo: c, descripcion: pz.descripcion, largo: pz.originalWidth, ancho: pz.originalHeight, pedidas: 0, colocadas: 0, laminas: new Set() };
    r.colocadas += 1;
    r.laminas.add(i + 1);
    mapa.set(c, r);
  }));
  return mapa;
}

function Estado({ colocadas, pedidas }) {
  if (!pedidas) return <b className="insp-estado">{colocadas}</b>;
  const ok = colocadas === pedidas;
  return <b className={`insp-estado ${ok ? "ok" : "mal"}`}>{ok ? "✓" : "⚠"} {colocadas}/{pedidas}</b>;
}

function DibujoPieza({ largo, ancho, cantos }) {
  const L = Math.max(1, Number(largo) || 1);
  const A = Math.max(1, Number(ancho) || 1);
  const maxW = 250; const maxH = 120;
  const k = Math.min(maxW / L, maxH / A);
  const w = Math.max(50, L * k); const h = Math.max(26, A * k);
  const ox = 34; const oy = 22;
  const linea = (lado) => {
    const t = cantos[lado];
    if (t === "NINGUNO") return null;
    const d = { L1: [ox, oy, ox + w, oy], L2: [ox, oy + h, ox + w, oy + h], A1: [ox, oy, ox, oy + h], A2: [ox + w, oy, ox + w, oy + h] }[lado];
    return <line key={lado} x1={d[0]} y1={d[1]} x2={d[2]} y2={d[3]} className={`insp-canto ${t === "RIGIDO" ? "rigido" : "flexible"}`} />;
  };
  return (
    <svg className="insp-dibujo" viewBox={`0 0 ${w + ox + 30} ${h + oy + 30}`} aria-hidden="true">
      <rect x={ox} y={oy} width={w} height={h} className="insp-pieza" />
      {["L1", "L2", "A1", "A2"].map(linea)}
      <text x={ox + w / 2} y={oy - 7} textAnchor="middle" className="insp-cota">{n0(L)}</text>
      <text transform={`translate(${ox - 8} ${oy + h / 2}) rotate(-90)`} textAnchor="middle" className="insp-cota">{n0(A)}</text>
      <text x={ox + w / 2} y={oy + h + 17} textAnchor="middle" className="insp-lado">L2</text>
      <text x={ox + w / 2} y={oy + 14} textAnchor="middle" className="insp-lado">L1</text>
      <text x={ox + 6} y={oy + h / 2 + 4} className="insp-lado">A1</text>
      <text x={ox + w - 6} y={oy + h / 2 + 4} textAnchor="end" className="insp-lado">A2</text>
    </svg>
  );
}

export default function InspectorLamina({ board, boardIndex, result, pieces, seleccionada, onSeleccionar }) {
  const conteo = conteoReferencias(pieces, result);
  const placements = board?.placements || [];

  if (seleccionada) {
    const p = seleccionada;
    const cantos = cantosDe(p.canto);
    const largo = p.originalWidth ?? (p.rotated ? p.height : p.width);
    const ancho = p.originalHeight ?? (p.rotated ? p.width : p.height);
    const ref = conteo.get(String(p.codigo ?? "").trim());
    const iguales = placements.filter((x) => x.codigo === p.codigo);
    return (
      <div className="production-card piece-inspector insp">
        <div className="insp-cabeza">
          <span>INSPECTOR · LÁMINA {boardIndex + 1}</span>
          <button type="button" className="insp-cerrar" onClick={() => onSeleccionar(null)} title="Ver resumen de la lámina">Resumen</button>
        </div>
        <h3><b>#{p.codigo}</b> {p.descripcion && p.descripcion !== `Pieza ${p.codigo}` ? p.descripcion : ""}</h3>
        <DibujoPieza largo={largo} ancho={ancho} cantos={cantos} />
        <dl className="insp-datos">
          <div><dt>Medida pedida</dt><dd className="grande">{n0(largo)} × {n0(ancho)} <small>mm</small></dd></div>
          <div><dt>En la lámina</dt><dd>{n0(p.width)} × {n0(p.height)} mm {p.rotated ? <em className="insp-chip aviso">↻ girada</em> : <em className="insp-chip">sin girar</em>}</dd></div>
          <div><dt>Veta</dt><dd>{p.veta === "FIJA" ? <em className="insp-chip aviso">Fija (no se gira)</em> : "Libre"}</dd></div>
          <div><dt>Posición</dt><dd>x {n0(p.x)} · y {n0(p.y)} mm <small>desde la esquina sup. izq.</small></dd></div>
          <div className="insp-cantos"><dt>Canto</dt><dd>{LADOS.map(([k, nombre]) => (
            <span key={k} className={`insp-chip canto-${cantos[k].toLowerCase()}`} title={nombre}>{k} {cantos[k] === "NINGUNO" ? "—" : cantos[k] === "RIGIDO" ? "Rígido" : "Flexible"}</span>
          ))}</dd></div>
        </dl>
        <div className={`insp-verifica ${ref && ref.pedidas && ref.colocadas !== ref.pedidas ? "mal" : "ok"}`}>
          {ref ? (
            <>
              <strong>{ref.pedidas ? (ref.colocadas === ref.pedidas ? "✓ Referencia completa" : "⚠ Faltan piezas de esta referencia") : "Referencia"}</strong>
              <span>{ref.colocadas} de {ref.pedidas || "?"} colocadas · {iguales.length} en esta lámina · lámina{ref.laminas.size > 1 ? "s" : ""} {[...ref.laminas].join(", ")}</span>
            </>
          ) : <span>Sin datos de la referencia.</span>}
        </div>
        {iguales.length > 1 ? (
          <div className="insp-iguales">{iguales.map((x, i) => (
            <button type="button" key={x.instanceId || i} className={x.instanceId === p.instanceId ? "on" : ""} onClick={() => onSeleccionar(x.instanceId)}>{i + 1}</button>
          ))}<small>otras #{p.codigo} en esta lámina</small></div>
        ) : null}
      </div>
    );
  }

  // Resumen: referencias de esta lámina + control de todo el despiece
  const enLamina = new Map();
  placements.forEach((pz) => {
    const c = String(pz.codigo ?? "").trim();
    const r = enLamina.get(c) || { codigo: c, primera: pz.instanceId, n: 0, largo: pz.originalWidth ?? pz.width, ancho: pz.originalHeight ?? pz.height };
    r.n += 1;
    enLamina.set(c, r);
  });
  const todas = [...conteo.values()];
  const incompletas = todas.filter((r) => r.pedidas && r.colocadas !== r.pedidas);
  const noCaben = result?.rejected?.length || 0;
  return (
    <div className="production-card piece-inspector insp">
      <div className="insp-cabeza"><span>INSPECTOR · LÁMINA {boardIndex + 1}</span></div>
      <div className={`insp-verifica ${incompletas.length || noCaben ? "mal" : "ok"}`}>
        <strong>{incompletas.length || noCaben ? "⚠ Revisa el despiece" : "✓ Todas las piezas quedaron ubicadas"}</strong>
        <span>{todas.reduce((t, r) => t + r.colocadas, 0)} de {todas.reduce((t, r) => t + r.pedidas, 0)} piezas · {todas.length} referencias · {result?.boards?.length || 0} láminas{noCaben ? ` · ${noCaben} no caben` : ""}</span>
      </div>
      <table className="insp-tabla">
        <thead><tr><th>Ref.</th><th>Medida (mm)</th><th>Aquí</th><th>Total</th></tr></thead>
        <tbody>
          {[...enLamina.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true })).map((r) => {
            const t = conteo.get(r.codigo);
            return (
              <tr key={r.codigo} onClick={() => onSeleccionar(r.primera)} title="Ver esta pieza">
                <td><b>#{r.codigo}</b></td><td>{n0(r.largo)} × {n0(r.ancho)}</td><td>{r.n}</td><td><Estado colocadas={t?.colocadas || 0} pedidas={t?.pedidas || 0} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {incompletas.length ? <p className="insp-nota mal">Incompletas: {incompletas.map((r) => `#${r.codigo} (${r.colocadas}/${r.pedidas})`).join(", ")}</p> : null}
      <p className="insp-nota">Haz clic en una pieza del plano o en una fila para verla en detalle.</p>
    </div>
  );
}
