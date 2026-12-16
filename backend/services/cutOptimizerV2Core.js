function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function round(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

function normalizeProject(input = {}) {
  const boardWidth = Math.max(1, number(input.lamina_largo_mm, 2440));
  const boardHeight = Math.max(1, number(input.lamina_ancho_mm, 1830));
  const kerf = Math.max(0, number(input.kerf_mm, 3.2));
  const margin = Math.max(0, number(input.margen_mm, 10));
  const usableWidth = boardWidth - margin * 2;
  const usableHeight = boardHeight - margin * 2;

  if (usableWidth <= 0 || usableHeight <= 0) {
    throw new Error('El margen deja la lamina sin area util.');
  }

  return { boardWidth, boardHeight, kerf, margin, usableWidth, usableHeight,
    retalMinLargo: Math.max(0, number(input.retal_min_largo_mm, 300)), retalMinAncho: Math.max(0, number(input.retal_min_ancho_mm, 200)) };
}

function normalizePieces(input = []) {
  const rows = Array.isArray(input) ? input : [];
  const expanded = [];

  rows.forEach((row, rowIndex) => {
    const width = Math.max(0, number(row.largo_mm));
    const height = Math.max(0, number(row.ancho_mm));
    const quantity = Math.max(0, Math.floor(number(row.cantidad, 1)));
    if (!width || !height || !quantity) return;

    const rotateAllowed = Boolean(row.rotar) && String(row.veta || 'LIBRE').toUpperCase() !== 'FIJA';

    for (let unit = 0; unit < quantity; unit += 1) {
      expanded.push({
        instanceId: `${row.id_pieza || rowIndex + 1}-${unit + 1}`,
        sourceId: row.id_pieza || null,
        rowIndex,
        codigo: String(row.codigo_pieza || `P${rowIndex + 1}`).trim(),
        descripcion: String(row.descripcion || `Pieza ${rowIndex + 1}`).trim(),
        width,
        height,
        rotateAllowed,
        veta: String(row.veta || 'LIBRE').toUpperCase(),
        canto: String(row.canto || '').trim(),
      });
    }
  });

  return expanded;
}

function pieceArea(piece) { return piece.width * piece.height; }
function piecePerimeter(piece) { return 2 * (piece.width + piece.height); }

function hashString(value) {
  let h = 2166136261 >>> 0;
  const text = String(value || '');
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleDeterministic(items, seed) {
  const random = mulberry32(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sortPieces(pieces, strategy, seed = 0) {
  const copy = [...pieces];
  if (strategy === 'RANDOM') return shuffleDeterministic(copy, seed || 1);
  if (strategy === 'MAX_SIDE') return copy.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height) || pieceArea(b) - pieceArea(a));
  if (strategy === 'MIN_SIDE') return copy.sort((a, b) => Math.min(b.width, b.height) - Math.min(a.width, a.height) || pieceArea(b) - pieceArea(a));
  if (strategy === 'WIDTH') return copy.sort((a, b) => b.width - a.width || b.height - a.height || pieceArea(b) - pieceArea(a));
  if (strategy === 'HEIGHT') return copy.sort((a, b) => b.height - a.height || b.width - a.width || pieceArea(b) - pieceArea(a));
  if (strategy === 'PERIMETER') return copy.sort((a, b) => piecePerimeter(b) - piecePerimeter(a) || pieceArea(b) - pieceArea(a));
  if (strategy === 'DIFF') return copy.sort((a, b) => Math.abs(b.width - b.height) - Math.abs(a.width - a.height) || pieceArea(b) - pieceArea(a));
  return copy.sort((a, b) => pieceArea(b) - pieceArea(a) || Math.max(b.width, b.height) - Math.max(a.width, a.height));
}

function candidateOrientations(piece) {
  const result = [{ width: piece.width, height: piece.height, rotated: false }];
  if (piece.rotateAllowed && piece.width !== piece.height) result.push({ width: piece.height, height: piece.width, rotated: true });
  return result;
}

function boardUsedArea(board) {
  return board.placements.reduce((sum, p) => sum + p.width * p.height, 0);
}

function placementMetrics(free, orientation, project) {
  if (orientation.width > free.w + 0.001 || orientation.height > free.h + 0.001) return null;
  const leftoverW = Math.max(0, free.w - orientation.width);
  const leftoverH = Math.max(0, free.h - orientation.height);
  const consumedW = orientation.width + (leftoverW > 0.001 ? Math.min(project.kerf, leftoverW) : 0);
  const consumedH = orientation.height + (leftoverH > 0.001 ? Math.min(project.kerf, leftoverH) : 0);
  if (consumedW > free.w + 0.001 || consumedH > free.h + 0.001) return null;
  return {
    consumedW,
    consumedH,
    leftoverW: Math.max(0, free.w - consumedW),
    leftoverH: Math.max(0, free.h - consumedH),
    areaWaste: free.w * free.h - consumedW * consumedH,
    shortSide: Math.min(Math.max(0, free.w - consumedW), Math.max(0, free.h - consumedH)),
    longSide: Math.max(Math.max(0, free.w - consumedW), Math.max(0, free.h - consumedH)),
  };
}

function metricTuple(metrics, scoreMode) {
  if (scoreMode === 'SHORT_SIDE') return [metrics.shortSide, metrics.longSide, metrics.areaWaste];
  if (scoreMode === 'LONG_SIDE') return [metrics.longSide, metrics.shortSide, metrics.areaWaste];
  if (scoreMode === 'CONTACT') return [metrics.shortSide + metrics.longSide, metrics.areaWaste, metrics.longSide];
  return [metrics.areaWaste, metrics.shortSide, metrics.longSide];
}

function tupleLess(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (Math.abs(av - bv) > 0.000001) return av < bv;
  }
  return false;
}

function findPlacement(board, piece, project, scoreMode) {
  let best = null;
  board.freeRects.forEach((free, freeIndex) => {
    candidateOrientations(piece).forEach((orientation) => {
      const metrics = placementMetrics(free, orientation, project);
      if (!metrics) return;
      const tuple = metricTuple(metrics, scoreMode);
      if (!best || tupleLess(tuple, best.tuple)) {
        best = { freeIndex, free, orientation, metrics, tuple };
      }
    });
  });
  return best;
}

function chooseVerticalSplit(free, placed, mode) {
  const right = Math.max(0, free.w - placed.metrics.consumedW);
  const bottom = Math.max(0, free.h - placed.metrics.consumedH);
  const placedArea = placed.metrics.consumedW * placed.metrics.consumedH;
  const verticalRightArea = right * free.h;
  const verticalBottomArea = placed.metrics.consumedW * bottom;
  const horizontalRightArea = right * placed.metrics.consumedH;
  const horizontalBottomArea = free.w * bottom;

  if (mode === 'VERTICAL') return true;
  if (mode === 'HORIZONTAL') return false;
  if (mode === 'SHORTER_LEFTOVER') return right <= bottom;
  if (mode === 'LONGER_LEFTOVER') return right > bottom;
  if (mode === 'MIN_AREA') return Math.min(verticalRightArea, verticalBottomArea) >= Math.min(horizontalRightArea, horizontalBottomArea);
  if (mode === 'MAX_AREA') return Math.max(verticalRightArea, verticalBottomArea) >= Math.max(horizontalRightArea, horizontalBottomArea);
  if (mode === 'SHORTER_AXIS') return free.w <= free.h;
  if (mode === 'LONGER_AXIS') return free.w > free.h;
  return right > bottom;
}

function splitFreeRect(free, placed, splitMode) {
  const next = [];
  const cw = placed.metrics.consumedW;
  const ch = placed.metrics.consumedH;
  const rightWidth = free.w - cw;
  const bottomHeight = free.h - ch;
  const verticalFirst = chooseVerticalSplit(free, placed, splitMode);

  if (verticalFirst) {
    if (rightWidth > 0.001) next.push({ x: free.x + cw, y: free.y, w: rightWidth, h: free.h });
    if (bottomHeight > 0.001) next.push({ x: free.x, y: free.y + ch, w: cw, h: bottomHeight });
  } else {
    if (rightWidth > 0.001) next.push({ x: free.x + cw, y: free.y, w: rightWidth, h: ch });
    if (bottomHeight > 0.001) next.push({ x: free.x, y: free.y + ch, w: free.w, h: bottomHeight });
  }
  return next;
}

function pruneFreeRects(rects) {
  const clean = rects.filter((r) => r.w > 0.001 && r.h > 0.001);
  return clean.filter((rect, index) => !clean.some((other, otherIndex) => {
    if (index === otherIndex) return false;
    return rect.x >= other.x - 0.001 && rect.y >= other.y - 0.001 && rect.x + rect.w <= other.x + other.w + 0.001 && rect.y + rect.h <= other.y + other.h + 0.001;
  }));
}

function mergeAdjacentFreeRects(rects) {
  let work = pruneFreeRects(rects);
  let changed = true;
  while (changed) {
    changed = false;
    outer:
    for (let i = 0; i < work.length; i += 1) {
      for (let j = i + 1; j < work.length; j += 1) {
        const a = work[i];
        const b = work[j];
        let merged = null;
        if (Math.abs(a.y - b.y) < 0.001 && Math.abs(a.h - b.h) < 0.001) {
          if (Math.abs(a.x + a.w - b.x) < 0.001 || Math.abs(b.x + b.w - a.x) < 0.001) {
            merged = { x: Math.min(a.x, b.x), y: a.y, w: a.w + b.w, h: a.h };
          }
        }
        if (!merged && Math.abs(a.x - b.x) < 0.001 && Math.abs(a.w - b.w) < 0.001) {
          if (Math.abs(a.y + a.h - b.y) < 0.001 || Math.abs(b.y + b.h - a.y) < 0.001) {
            merged = { x: a.x, y: Math.min(a.y, b.y), w: a.w, h: a.h + b.h };
          }
        }
        if (merged) {
          work.splice(j, 1);
          work.splice(i, 1, merged);
          changed = true;
          break outer;
        }
      }
    }
  }
  return pruneFreeRects(work);
}

const { buildCutPlan } = require('./cutPlan');

function newBoard(project, index) {
  return {
    index,
    placements: [],
    freeRects: [{ x: project.margin, y: project.margin, w: project.usableWidth, h: project.usableHeight }],
  };
}

function placeOnBoard(board, piece, placement, project, options) {
  const free = board.freeRects[placement.freeIndex];
  board.freeRects.splice(placement.freeIndex, 1);
  board.freeRects.push(...splitFreeRect(free, placement, options.split));
  if (process.env.SIN_FUSION !== "1") board.freeRects = mergeAdjacentFreeRects(board.freeRects);
  board.placements.push({
    instanceId: piece.instanceId,
    sourceId: piece.sourceId,
    codigo: piece.codigo,
    descripcion: piece.descripcion,
    x: free.x,
    y: free.y,
    width: placement.orientation.width,
    height: placement.orientation.height,
    originalWidth: piece.width,
    originalHeight: piece.height,
    rotated: placement.orientation.rotated,
    veta: piece.veta,
    canto: piece.canto,
  });
}

function chooseBoardPlacement(boards, piece, project, options) {
  let ordered = boards.map((board) => ({ board, used: boardUsedArea(board) }));
  if (options.boardMode === 'FULL_FIRST') ordered.sort((a, b) => b.used - a.used || a.board.index - b.board.index);
  if (options.boardMode === 'EMPTY_FIRST') ordered.sort((a, b) => a.used - b.used || a.board.index - b.board.index);

  if (options.boardMode === 'FIRST_FIT' || options.boardMode === 'FULL_FIRST' || options.boardMode === 'EMPTY_FIRST') {
    for (const entry of ordered) {
      const placement = findPlacement(entry.board, piece, project, options.score);
      if (placement) return { board: entry.board, placement };
    }
    return null;
  }

  let chosen = null;
  for (const entry of ordered) {
    const placement = findPlacement(entry.board, piece, project, options.score);
    if (!placement) continue;
    const utilization = entry.used / (project.usableWidth * project.usableHeight);
    const tuple = options.boardMode === 'GLOBAL_FULL'
      ? [-utilization, ...placement.tuple]
      : [...placement.tuple, -utilization];
    if (!chosen || tupleLess(tuple, chosen.tuple)) chosen = { board: entry.board, placement, tuple };
  }
  return chosen;
}

function boardCutEstimate(board, project) {
  const xs = new Set();
  const ys = new Set();
  board.placements.forEach((placement) => {
    const right = round(placement.x + placement.width, 3);
    const bottom = round(placement.y + placement.height, 3);
    if (right < project.boardWidth - project.margin - 0.01) xs.add(right);
    if (bottom < project.boardHeight - project.margin - 0.01) ys.add(bottom);
  });
  const verticalCuts = [...xs].sort((a, b) => a - b);
  const horizontalCuts = [...ys].sort((a, b) => a - b);
  const estimatedLength = verticalCuts.length * project.usableHeight + horizontalCuts.length * project.usableWidth;
  return { verticalCuts, horizontalCuts, estimatedLength };
}

function finalizeSolution(boards, rejected, project, options, searchMeta = {}) {
  let usedArea = 0;
  let cutLength = 0;
  boards.forEach((board, index) => {
    board.index = index + 1;
    board.placements.forEach((p) => { usedArea += p.width * p.height; });
    const cut = boardCutEstimate(board, project);
    board.cuts = cut;
    try { board.cutPlan = buildCutPlan(board, project, { retalMinLargo: project.retalMinLargo, retalMinAncho: project.retalMinAncho }); } catch (error) { board.cutPlan = null; }
    cutLength += cut.estimatedLength;
    delete board.freeRects;
  });
  const totalBoardArea = boards.length * project.boardWidth * project.boardHeight;
  const efficiency = totalBoardArea > 0 ? (usedArea / totalBoardArea) * 100 : 0;
  return {
    strategy: options.name,
    strategyLabel: options.label,
    boards,
    rejected,
    summary: {
      boardCount: boards.length,
      pieceCount: boards.reduce((sum, b) => sum + b.placements.length, 0),
      rejectedCount: rejected.length,
      usedAreaMm2: round(usedArea, 2),
      totalBoardAreaMm2: round(totalBoardArea, 2),
      efficiencyPct: round(efficiency, 2),
      wastePct: round(Math.max(0, 100 - efficiency), 2),
      cutLengthMmEstimated: round(cutLength, 2),
      searchCandidates: searchMeta.searchCandidates || 1,
      lowerBoundBoards: searchMeta.lowerBoundBoards || null,
    },
    project,
  };
}

function packWithOptions(normalizedPieces, project, options, maxBoards = Infinity) {
  const pieces = sortPieces(normalizedPieces, options.sort, options.seed || 0);
  const boards = [];
  const rejected = [];

  for (const piece of pieces) {
    const fitsNormal = piece.width <= project.usableWidth + 0.001 && piece.height <= project.usableHeight + 0.001;
    const fitsRotated = piece.rotateAllowed && piece.height <= project.usableWidth + 0.001 && piece.width <= project.usableHeight + 0.001;
    if (!fitsNormal && !fitsRotated) {
      rejected.push({ ...piece, reason: 'La pieza no cabe en la lamina con los margenes configurados.' });
      continue;
    }

    let chosen = chooseBoardPlacement(boards, piece, project, options);
    if (!chosen) {
      if (boards.length >= maxBoards) {
        rejected.push({ ...piece, reason: 'No fue posible ubicar la pieza dentro del limite de laminas objetivo.' });
        continue;
      }
      const board = newBoard(project, boards.length + 1);
      boards.push(board);
      const placement = findPlacement(board, piece, project, options.score);
      if (!placement) {
        rejected.push({ ...piece, reason: 'No fue posible ubicar la pieza.' });
        continue;
      }
      chosen = { board, placement };
    }
    placeOnBoard(chosen.board, piece, chosen.placement, project, options);
  }

  return { boards, rejected };
}

function solutionQualityRaw(raw, project) {
  const rejectedCount = raw.rejected.length;
  const boardCount = raw.boards.length;
  const usedArea = raw.boards.reduce((sum, b) => sum + boardUsedArea(b), 0);
  const totalBoardArea = boardCount * project.boardWidth * project.boardHeight;
  const efficiencyPct = totalBoardArea ? (usedArea / totalBoardArea) * 100 : 0;
  let fragmentation = 0;
  let largestFree = 0;
  let cutLengthMmEstimated = 0;
  for (const board of raw.boards) {
    cutLengthMmEstimated += boardCutEstimate(board, project).estimatedLength;
    for (const r of board.freeRects) {
      const area = r.w * r.h;
      fragmentation += area > 0 ? 1 : 0;
      if (area > largestFree) largestFree = area;
    }
  }
  return { rejectedCount, boardCount, efficiencyPct, fragmentation, largestFree, cutLengthMmEstimated };
}

function compareRaw(a, b, project) {
  const qa = solutionQualityRaw(a, project);
  const qb = solutionQualityRaw(b, project);
  if (qa.rejectedCount !== qb.rejectedCount) return qa.rejectedCount - qb.rejectedCount;
  if (qa.boardCount !== qb.boardCount) return qa.boardCount - qb.boardCount;
  if (Math.abs(qa.efficiencyPct - qb.efficiencyPct) > 0.0001) return qb.efficiencyPct - qa.efficiencyPct;
  if (Math.abs(qa.cutLengthMmEstimated - qb.cutLengthMmEstimated) > 0.001) return qa.cutLengthMmEstimated - qb.cutLengthMmEstimated;
  if (qa.fragmentation !== qb.fragmentation) return qa.fragmentation - qb.fragmentation;
  return qb.largestFree - qa.largestFree;
}

function lowerBoundBoards(pieces, project) {
  const totalArea = pieces.reduce((sum, p) => sum + pieceArea(p), 0);
  const areaBound = Math.ceil(totalArea / (project.usableWidth * project.usableHeight));

  let widthBound = 1;
  const tooWideForPair = pieces.filter((p) => {
    const minW = p.rotateAllowed ? Math.min(p.width, p.height) : p.width;
    return minW > project.usableWidth / 2;
  });
  if (tooWideForPair.length) {
    const totalHeights = tooWideForPair.reduce((sum, p) => sum + (p.rotateAllowed ? Math.min(p.height, p.width) : p.height), 0);
    widthBound = Math.max(1, Math.ceil(totalHeights / project.usableHeight));
  }
  return Math.max(1, areaBound, widthBound);
}

function strategySpace() {
  const sorts = ['AREA', 'MAX_SIDE', 'WIDTH', 'HEIGHT', 'PERIMETER', 'DIFF'];
  const scores = ['AREA', 'SHORT_SIDE', 'LONG_SIDE', 'CONTACT'];
  const splits = ['AUTO', 'SHORTER_LEFTOVER', 'LONGER_LEFTOVER', 'MIN_AREA', 'MAX_AREA', 'SHORTER_AXIS', 'LONGER_AXIS', 'VERTICAL', 'HORIZONTAL'];
  const boardModes = ['GLOBAL_BEST', 'GLOBAL_FULL', 'FIRST_FIT', 'FULL_FIRST'];
  const strategies = [];
  let index = 0;
  for (const sort of sorts) {
    for (const score of scores) {
      for (const split of splits) {
        // Keep search broad but bounded: rotate board modes deterministically.
        const boardMode = boardModes[index % boardModes.length];
        index += 1;
        strategies.push({
          name: `${sort}_${score}_${split}_${boardMode}`,
          label: `${sort.toLowerCase()} / ${score.toLowerCase()} / ${split.toLowerCase()}`,
          sort,
          score,
          split,
          boardMode,
          seed: 0,
        });
      }
    }
  }
  return strategies;
}

function randomStrategy(seed) {
  const random = mulberry32(seed);
  const scores = ['AREA', 'SHORT_SIDE', 'LONG_SIDE', 'CONTACT'];
  const splits = ['AUTO', 'SHORTER_LEFTOVER', 'LONGER_LEFTOVER', 'MIN_AREA', 'MAX_AREA', 'SHORTER_AXIS', 'LONGER_AXIS', 'VERTICAL', 'HORIZONTAL'];
  const boardModes = ['GLOBAL_BEST', 'GLOBAL_FULL', 'FIRST_FIT', 'FULL_FIRST'];
  return {
    name: `RANDOM_${seed}`,
    label: `Busqueda intensiva ${seed}`,
    sort: 'RANDOM',
    score: scores[Math.floor(random() * scores.length)],
    split: splits[Math.floor(random() * splits.length)],
    boardMode: boardModes[Math.floor(random() * boardModes.length)],
    seed,
  };
}

function compareSolutions(a, b) {
  if (a.summary.rejectedCount !== b.summary.rejectedCount) return a.summary.rejectedCount - b.summary.rejectedCount;
  if (a.summary.boardCount !== b.summary.boardCount) return a.summary.boardCount - b.summary.boardCount;
  if (Math.abs(a.summary.efficiencyPct - b.summary.efficiencyPct) > 0.001) return b.summary.efficiencyPct - a.summary.efficiencyPct;
  return a.summary.cutLengthMmEstimated - b.summary.cutLengthMmEstimated;
}

function optimizeCutPlan(piecesInput, projectInput) {
  const project = normalizeProject(projectInput);
  const pieces = normalizePieces(piecesInput);
  const lowerBound = lowerBoundBoards(pieces, project);
  const baseSeed = hashString(pieces.map((p) => `${p.width}x${p.height}:${p.rotateAllowed ? 1 : 0}`).join('|'));
  const started = Date.now();
  // Tiempo de búsqueda (ms). Se puede ajustar con OPTIMIZADOR_MS; por defecto más generoso que antes porque el resultado se calcula una sola vez por despiece.
  const baseBudget = Number(process.env.OPTIMIZADOR_MS) > 0 ? Number(process.env.OPTIMIZADOR_MS) : 3500;
  const timeBudgetMs = pieces.length > 180 ? baseBudget * 1.8 : pieces.length > 80 ? baseBudget * 1.3 : baseBudget;
  const deterministic = strategySpace();
  const rawSolutions = [];
  let bestRaw = null;
  let candidates = 0;

  for (const strategy of deterministic) {
    const raw = packWithOptions(pieces, project, strategy);
    candidates += 1;
    rawSolutions.push({ raw, strategy });
    if (!bestRaw || compareRaw(raw, bestRaw.raw, project) < 0) bestRaw = { raw, strategy };
    if (bestRaw.raw.rejected.length === 0 && bestRaw.raw.boards.length <= lowerBound) break;
  }

  // Intensify the search around the current best. Try to squeeze into one fewer board.
  let targetBoards = bestRaw ? bestRaw.raw.boards.length - 1 : Infinity;
  let iteration = 0;
  while (Date.now() - started < timeBudgetMs && iteration < 2000) {
    const seed = (baseSeed + Math.imul(iteration + 1, 2654435761)) >>> 0;
    const strategy = randomStrategy(seed);
    const cap = Number.isFinite(targetBoards) && targetBoards >= lowerBound ? targetBoards : Infinity;
    const raw = packWithOptions(pieces, project, strategy, cap);
    candidates += 1;
    rawSolutions.push({ raw, strategy });

    if (!bestRaw || compareRaw(raw, bestRaw.raw, project) < 0) {
      bestRaw = { raw, strategy };
      if (raw.rejected.length === 0) targetBoards = raw.boards.length - 1;
    }
    if (bestRaw.raw.rejected.length === 0 && bestRaw.raw.boards.length <= lowerBound) break;
    iteration += 1;
  }

  // If capped attempts rejected pieces, run a few uncapped random candidates so alternatives stay valid.
  for (let i = 0; i < 24 && Date.now() - started < timeBudgetMs + 350; i += 1) {
    const seed = (baseSeed ^ Math.imul(i + 11, 2246822519)) >>> 0;
    const strategy = randomStrategy(seed);
    const raw = packWithOptions(pieces, project, strategy);
    candidates += 1;
    rawSolutions.push({ raw, strategy });
    if (!bestRaw || compareRaw(raw, bestRaw.raw, project) < 0) bestRaw = { raw, strategy };
  }

  const valid = rawSolutions
    .filter((entry) => entry.raw.rejected.length === 0)
    .sort((a, b) => compareRaw(a.raw, b.raw, project));

  const picked = [];
  const fingerprints = new Set();
  for (const entry of valid) {
    const q = solutionQualityRaw(entry.raw, project);
    const fingerprint = `${q.boardCount}:${round(q.efficiencyPct, 3)}:${entry.strategy.split}:${entry.strategy.boardMode}`;
    if (fingerprints.has(fingerprint)) continue;
    fingerprints.add(fingerprint);
    picked.push(entry);
    if (picked.length >= 3) break;
  }

  const finalized = picked.map((entry) => finalizeSolution(
    JSON.parse(JSON.stringify(entry.raw.boards)),
    JSON.parse(JSON.stringify(entry.raw.rejected)),
    project,
    entry.strategy,
    { searchCandidates: candidates, lowerBoundBoards: lowerBound }
  ));

  if (!finalized.length && bestRaw) {
    finalized.push(finalizeSolution(
      JSON.parse(JSON.stringify(bestRaw.raw.boards)),
      JSON.parse(JSON.stringify(bestRaw.raw.rejected)),
      project,
      bestRaw.strategy,
      { searchCandidates: candidates, lowerBoundBoards: lowerBound }
    ));
  }

  finalized.sort(compareSolutions);
  return {
    best: finalized[0],
    alternatives: finalized.slice(0, 3).map((solution, index) => ({
      rank: index + 1,
      strategy: solution.strategy,
      strategyLabel: solution.strategyLabel,
      summary: solution.summary,
      boards: solution.boards,
      rejected: solution.rejected,
    })),
  };
}

module.exports = { optimizeCutPlan, normalizeProject };
