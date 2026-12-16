const legacy = require('./cutOptimizerLegacy');
const intensive = require('./cutOptimizerV2Core');
const { buildCutPlan } = require('./cutPlan');

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Una distribución solo sirve en el taller si se puede cortar con sierra escuadradora (guillotina pura):
// se anota en cada lámina el plan de cortes y se prefiere siempre una solución realizable.
function anotarCortes(solution, project) {
  const proyecto = intensive.normalizeProject(project);
  (solution.boards || []).forEach((board) => {
    try { board.cutPlan = buildCutPlan(board, proyecto, { retalMinLargo: proyecto.retalMinLargo, retalMinAncho: proyecto.retalMinAncho }); }
    catch (error) { board.cutPlan = null; }
  });
  solution.summary = {
    ...(solution.summary || {}),
    guillotine: (solution.boards || []).every((b) => b.cutPlan && b.cutPlan.guillotine),
    cutSteps: (solution.boards || []).reduce((n, b) => n + (b.cutPlan ? b.cutPlan.steps.length : 0), 0),
  };
  return solution;
}

function compareSolutions(a, b) {
  const ar = number(a?.summary?.rejectedCount, 999999);
  const br = number(b?.summary?.rejectedCount, 999999);
  if (ar !== br) return ar - br;

  const ag = a?.summary?.guillotine ? 0 : 1;
  const bg = b?.summary?.guillotine ? 0 : 1;
  if (ag !== bg) return ag - bg;

  const ab = number(a?.summary?.boardCount, 999999);
  const bb = number(b?.summary?.boardCount, 999999);
  if (ab !== bb) return ab - bb;

  const ae = number(a?.summary?.efficiencyPct, 0);
  const be = number(b?.summary?.efficiencyPct, 0);
  if (Math.abs(ae - be) > 0.001) return be - ae;

  const ac = number(a?.summary?.cutLengthMmEstimated, Number.MAX_SAFE_INTEGER);
  const bc = number(b?.summary?.cutLengthMmEstimated, Number.MAX_SAFE_INTEGER);
  if (Math.abs(ac - bc) > 0.001) return ac - bc;

  return 0;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function candidateList(result, source) {
  const list = [];

  if (result?.best) {
    list.push({
      ...clone(result.best),
      optimizerSource: source,
    });
  }

  for (const alternative of result?.alternatives || []) {
    list.push({
      strategy: alternative.strategy,
      strategyLabel: alternative.strategyLabel,
      summary: clone(alternative.summary),
      boards: clone(alternative.boards || []),
      rejected: clone(alternative.rejected || []),
      project: result?.best?.project ? clone(result.best.project) : undefined,
      optimizerSource: source,
    });
  }

  return list;
}

function fingerprint(solution) {
  const boards = solution?.boards || [];
  const signature = boards
    .map((board) => (board.placements || [])
      .map((p) => `${p.codigo}:${p.width}x${p.height}@${Math.round(p.x)}:${Math.round(p.y)}`)
      .sort()
      .join('|'))
    .sort()
    .join('||');

  return `${solution?.summary?.boardCount || 0}:${signature}`;
}

function optimizeCutPlan(pieces, project) {
  const started = Date.now();

  // Conservamos el motor V1 como red de seguridad.
  // El V2 solo gana si realmente mejora cantidad de laminas,
  // aprovechamiento o el estimador de corte.
  const legacyResult = legacy.optimizeCutPlan(pieces, project);
  const intensiveResult = intensive.optimizeCutPlan(pieces, project);

  const candidates = [
    ...candidateList(legacyResult, 'V1_SEGURIDAD'),
    ...candidateList(intensiveResult, 'V2_INTENSIVO'),
  ];

  candidates.forEach((candidate) => anotarCortes(candidate, project));
  candidates.sort(compareSolutions);

  const unique = [];
  const seen = new Set();

  for (const candidate of candidates) {
    const key = fingerprint(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(candidate);
    if (unique.length >= 3) break;
  }

  if (!unique.length) {
    throw new Error('El optimizador no genero una solucion valida.');
  }

  const v2Meta = intensiveResult?.best?.summary || {};

  unique.forEach((solution, index) => {
    solution.strategyLabel =
      index === 0
        ? 'Optimización intensiva'
        : `Alternativa optimizada ${index + 1}`;

    solution.summary = {
      ...(solution.summary || {}),
      optimizerVersion: 'V2_INTENSIVO',
      optimizerSource: solution.optimizerSource,
      searchCandidates: number(v2Meta.searchCandidates, 0) + 5,
      lowerBoundBoards: v2Meta.lowerBoundBoards ?? null,
      optimizationMs: Date.now() - started,
    };
  });

  return {
    best: unique[0],
    alternatives: unique.map((solution, index) => ({
      rank: index + 1,
      strategy: solution.strategy,
      strategyLabel: solution.strategyLabel,
      summary: solution.summary,
      boards: solution.boards,
      rejected: solution.rejected,
    })),
  };
}

module.exports = {
  optimizeCutPlan,
  normalizeProject: intensive.normalizeProject || legacy.normalizeProject,
};
