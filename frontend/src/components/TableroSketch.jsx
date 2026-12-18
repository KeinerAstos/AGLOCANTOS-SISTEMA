// Tablero con el mismo lenguaje visual de SketchCut (y del PDF de producción, backend/routes/produccion_despieces.js):
// marco gris, piezas en tonos pastel según su referencia, ancho en azul arriba al centro, alto en azul parado a la
// izquierda, "#código" en negro abajo a la derecha, sobrantes en blanco con rayas rojas y sus medidas en rojo.
// Todo se dibuja en milímetros (viewBox = lámina), así el tamaño de letra es proporcional como en SketchCut.

// Misma paleta y mismo orden que PDF_THEMES.color.pieces en el backend: si cambias una, cambia la otra.
const PALETA_SKETCH = ["#ffd98a", "#d9f7a6", "#ffc88f", "#fff59d", "#ffb9a6", "#c9f2d2", "#ffc4c4", "#f0f7a0", "#ffcf6e", "#d4f5ec", "#ffdcb8", "#e2f7b5"];
const AZUL_SKETCH = "#1f3fd8";
const ROJO_SKETCH = "#e0413a";

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

function colorParaCodigo(codigo) {
  const t = String(codigo ?? "");
  let h = 0;
  for (let i = 0; i < t.length; i += 1) h = ((h << 5) - h + t.charCodeAt(i)) | 0;
  return PALETA_SKETCH[Math.abs(h) % PALETA_SKETCH.length];
}

// letra que cabe: `largo` caracteres en `espacio` mm, sin pasar de `max` (Helvetica/Arial ≈ 0,56 em por cifra)
const cabe = (texto, espacio, max) => Math.max(0, Math.min(max, espacio / (0.58 * Math.max(1, String(texto).length))));

function cantosDe(pieza) {
  const spec = {};
  String(pieza.canto || "").split(";").forEach((p) => { const [k, v] = p.split("="); if (k && v) spec[k.trim().toUpperCase()] = v.trim().toUpperCase(); });
  const g = (k) => spec[k] || "NINGUNO";
  return pieza.rotated
    ? { top: g("A1"), right: g("L1"), bottom: g("A2"), left: g("L2") }
    : { top: g("L1"), bottom: g("L2"), left: g("A1"), right: g("A2") };
}

function LineaCanto({ lado, x, y, w, h, tipo }) {
  if (!tipo || tipo === "NINGUNO") return null;
  const i = 7;
  const [x1, y1, x2, y2] = {
    top: [x + 4, y + i, x + w - 4, y + i], bottom: [x + 4, y + h - i, x + w - 4, y + h - i],
    left: [x + i, y + 4, x + i, y + h - 4], right: [x + w - i, y + 4, x + w - i, y + h - 4],
  }[lado];
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1d1d1d" strokeWidth={tipo === "RIGIDO" ? 7 : 5} strokeDasharray={tipo === "FLEXIBLE" ? "16 10" : undefined} />;
}

// Medidas de un rectángulo al estilo SketchCut: ancho arriba al centro, alto parado a la izquierda
function Medidas({ x, y, w, h, ancho, alto, color, base, cantoArriba = false, cantoIzq = false }) {
  const fw = cabe(ancho, w - 10, Math.min(base, h * 0.42));
  const fh = cabe(alto, h - 10, Math.min(base, w * 0.42));
  const dy = cantoArriba ? 12 : 3;          // deja ver la línea de canto
  const dx = cantoIzq ? 12 : 2;
  return (
    <>
      {fw >= 9 ? <text x={x + w / 2} y={y + fw * 0.92 + dy} fontSize={fw} fill={color} textAnchor="middle">{ancho}</text> : null}
      {fh >= 9 ? <text transform={`translate(${x + fh * 0.86 + dx} ${y + h / 2}) rotate(-90)`} fontSize={fh} fill={color} textAnchor="middle">{alto}</text> : null}
    </>
  );
}

export default function TableroSketch({ board, project, seleccionada = null, onSeleccionar = null, mini = false, className = "" }) {
  const W = num(project?.lamina_largo_mm, 2440);
  const H = num(project?.lamina_ancho_mm, 1830);
  const m = num(project?.margen_mm, 0);
  const plan = board?.cutPlan;
  const piezas = board?.placements || [];
  const base = Math.max(W, H) * 0.027;               // ≈ 66 mm en una lámina de 2440: como SketchCut
  const id = `rayas-${board?.index ?? "x"}-${mini ? "m" : "g"}`;
  const sobrantes = plan?.offcuts?.length ? plan.offcuts : [{ x: m, y: m, w: W - 2 * m, h: H - 2 * m }];

  return (
    <svg className={`tablero-sketch ${className}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet"
         fontFamily="Arial, Helvetica, sans-serif" role={mini ? undefined : "group"} aria-hidden={mini || undefined}>
      <defs>
        <pattern id={id} width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <rect width="46" height="46" fill="#fff" />
          <line x1="0" y1="0" x2="0" y2="46" stroke={ROJO_SKETCH} strokeWidth="3.6" />
        </pattern>
      </defs>
      {/* marco de la lámina y fondo gris (lo que se ve entre piezas = kerf) */}
      <rect x="0" y="0" width={W} height={H} fill="#8d8d8d" />
      <rect x="2" y="2" width={W - 4} height={H - 4} fill="none" stroke="#3a3a3a" strokeWidth={mini ? 14 : 6} />
      {sobrantes.map((r, i) => (
        <g key={`s${i}`}>
          <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={`url(#${id})`} stroke="#6a6a6a" strokeWidth="2" />
          {!mini && r.w >= 40 && r.h >= 40 ? <Medidas x={r.x} y={r.y} w={r.w} h={r.h} ancho={Math.round(r.w)} alto={Math.round(r.h)} color={ROJO_SKETCH} base={base * 0.8} /> : null}
        </g>
      ))}
      {piezas.map((p, i) => {
        const x = num(p.x); const y = num(p.y); const w = num(p.width); const h = num(p.height);
        const activa = seleccionada && seleccionada === p.instanceId;
        const codigo = `#${p.codigo ?? ""}`;
        const fc = cabe(codigo + (p.rotated ? "  " : ""), w * 0.6, Math.min(base * 0.92, h * 0.4));
        const cantos = cantosDe(p);
        const interactiva = Boolean(onSeleccionar) && !mini;
        return (
          <g key={p.instanceId || i} className={`tablero-pieza ${activa ? "activa" : ""}`}
             {...(interactiva ? {
               role: "button", tabIndex: 0, "aria-label": `Pieza ${codigo}, ${Math.round(w)} por ${Math.round(h)} mm`,
               onClick: () => onSeleccionar(p.instanceId),
               onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSeleccionar(p.instanceId); } },
             } : {})}>
            <title>{`${p.descripcion || codigo} · ${Math.round(w)} × ${Math.round(h)} mm${p.rotated ? " · rotada" : ""}${p.veta === "FIJA" ? " · veta fija" : ""}`}</title>
            <rect x={x} y={y} width={w} height={h} fill={colorParaCodigo(p.codigo)} stroke={activa ? "#d4380d" : "#262626"} strokeWidth={activa ? 9 : mini ? 6 : 2.6} />
            {!mini ? (
              <>
                {Object.entries(cantos).map(([lado, tipo]) => <LineaCanto key={lado} lado={lado} x={x} y={y} w={w} h={h} tipo={tipo} />)}
                <Medidas x={x} y={y} w={w} h={h} ancho={Math.round(w)} alto={Math.round(h)} color={AZUL_SKETCH} base={base}
                         cantoArriba={cantos.top !== "NINGUNO"} cantoIzq={cantos.left !== "NINGUNO"} />
                {fc >= 9 ? (
                  <text x={x + w - (cantos.right !== "NINGUNO" ? 14 : 5)} y={y + h - (cantos.bottom !== "NINGUNO" ? 13 : 6)} fontSize={fc} fill="#111" textAnchor="end">
                    {codigo}{p.rotated ? <tspan fill="#777" fontSize={fc * 0.8}> ↻</tspan> : null}{p.veta === "FIJA" ? <tspan fill="#777" fontSize={fc * 0.7}> V</tspan> : null}
                  </text>
                ) : null}
              </>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
