// Plan de cortes tipo guillotina a partir de la distribución de una lámina.
// Devuelve la secuencia numerada de cortes (completos de lado a lado de su región), los retales aprovechables y
// si la distribución es realizable con una sierra de escuadradora (guillotina pura).
const EPS = 0.6;

function overlapsInterior(piece, axis, c) {
  const a = axis === 'V' ? piece.x : piece.y;
  const b = a + (axis === 'V' ? piece.width : piece.height);
  return a < c - EPS && b > c + EPS;
}

function candidatePositions(pieces, axis, region) {
  const lo = axis === 'V' ? region.x : region.y;
  const hi = lo + (axis === 'V' ? region.w : region.h);
  const set = new Set();
  pieces.forEach((p) => {
    const a = axis === 'V' ? p.x : p.y;
    const b = a + (axis === 'V' ? p.width : p.height);
    [a, b].forEach((v) => { if (v > lo + EPS && v < hi - EPS) set.add(Math.round(v * 100) / 100); });
  });
  return [...set].sort((x, y) => x - y);
}

function splitRegion(region, axis, c) {
  return axis === 'V'
    ? [{ x: region.x, y: region.y, w: c - region.x, h: region.h }, { x: c, y: region.y, w: region.x + region.w - c, h: region.h }]
    : [{ x: region.x, y: region.y, w: region.w, h: c - region.y }, { x: region.x, y: c, w: region.w, h: region.y + region.h - c }];
}

function belongs(piece, region) {
  const cx = piece.x + piece.width / 2;
  const cy = piece.y + piece.height / 2;
  return cx >= region.x - EPS && cx <= region.x + region.w + EPS && cy >= region.y - EPS && cy <= region.y + region.h + EPS;
}

function buildCutPlan(board, project, options = {}) {
  const minOffcutL = Number(options.retalMinLargo) || 300;
  const minOffcutW = Number(options.retalMinAncho) || 200;
  const kerf = Number(project?.kerf) || 0;
  const root = { x: project.margin, y: project.margin, w: project.usableWidth, h: project.usableHeight };
  const steps = [];
  const offcuts = [];
  let guillotine = true;
  const cola = [{ region: root, pieces: board.placements || [], depth: 0 }];

  while (cola.length) {
    const { region, pieces, depth } = cola.shift();
    if (region.w < 1 || region.h < 1) continue;
    if (!pieces.length) { offcuts.push(region); continue; }

    const minX = Math.min(...pieces.map((p) => p.x));
    const minY = Math.min(...pieces.map((p) => p.y));
    const maxX = Math.max(...pieces.map((p) => p.x + p.width));
    const maxY = Math.max(...pieces.map((p) => p.y + p.height));

    // 1) recortar el sobrante exterior de la región (cortes de refilado)
    let cut = null;
    if (minX - region.x > EPS) cut = { axis: 'V', c: minX };
    else if (minY - region.y > EPS) cut = { axis: 'H', c: minY };
    else if (region.x + region.w - maxX > EPS) cut = { axis: 'V', c: maxX };
    else if (region.y + region.h - maxY > EPS) cut = { axis: 'H', c: maxY };

    // 2) si la región ya está ajustada: buscar un corte que reparta las piezas
    if (!cut && pieces.length > 1) {
      let mejor = null;
      for (const axis of ['V', 'H']) {
        for (const c of candidatePositions(pieces, axis, region)) {
          if (pieces.some((p) => overlapsInterior(p, axis, c))) continue;
          const lado = pieces.filter((p) => (axis === 'V' ? p.x + p.width / 2 < c : p.y + p.height / 2 < c)).length;
          if (lado === 0 || lado === pieces.length) continue;
          const largo = axis === 'V' ? region.h : region.w;
          const puntaje = Math.abs(pieces.length / 2 - lado) - largo / 1e6;   // equilibrado y, a igualdad, el corte más largo
          if (!mejor || puntaje < mejor.puntaje) mejor = { axis, c, puntaje };
        }
      }
      if (!mejor) { guillotine = false; continue; }
      cut = mejor;
    }
    if (!cut) continue;                                      // una pieza que llena su región

    const [a, b] = splitRegion(region, cut.axis, cut.c);
    const longitud = cut.axis === 'V' ? region.h : region.w;
    steps.push({ depth, axis: cut.axis, position: Math.round(cut.c * 10) / 10, length: Math.round(longitud),
                 region: { x: region.x, y: region.y, w: region.w, h: region.h } });
    const pa = pieces.filter((p) => belongs(p, a));
    const pb = pieces.filter((p) => belongs(p, b));
    cola.push({ region: a, pieces: pa, depth: depth + 1 }, { region: b, pieces: pb, depth: depth + 1 });
  }

  steps.sort((p, q) => p.depth - q.depth || (p.axis === q.axis ? p.position - q.position : p.axis === 'V' ? -1 : 1));
  steps.forEach((s, i) => { s.n = i + 1; });
  const reusable = offcuts
    .filter((r) => (r.w >= minOffcutL && r.h >= minOffcutW) || (r.h >= minOffcutL && r.w >= minOffcutW))
    .map((r) => ({ x: r.x, y: r.y, w: Math.round(r.w), h: Math.round(r.h), areaM2: Math.round((r.w * r.h) / 1e4) / 100 }));
  const scrap = offcuts.filter((r) => r.w >= 5 && r.h >= 5).map((r) => ({ x: r.x, y: r.y, w: Math.round(r.w), h: Math.round(r.h) }));
  return {
    guillotine, steps, offcuts: scrap, reusable, kerf,
    totalCutLengthMm: steps.reduce((s, x) => s + x.length, 0),
  };
}

module.exports = { buildCutPlan };
