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

  return {
    boardWidth,
    boardHeight,
    kerf,
    margin,
    usableWidth,
    usableHeight,
  };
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

function pieceArea(piece) {
  return piece.width * piece.height;
}

function sortPieces(pieces, strategy) {
  const copy = [...pieces];

  if (strategy === 'MAX_SIDE') {
    return copy.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height) || pieceArea(b) - pieceArea(a));
  }

  if (strategy === 'WIDTH') {
    return copy.sort((a, b) => b.width - a.width || b.height - a.height || pieceArea(b) - pieceArea(a));
  }

  if (strategy === 'HEIGHT') {
    return copy.sort((a, b) => b.height - a.height || b.width - a.width || pieceArea(b) - pieceArea(a));
  }

  return copy.sort((a, b) => pieceArea(b) - pieceArea(a) || Math.max(b.width, b.height) - Math.max(a.width, a.height));
}

function candidateOrientations(piece) {
  const orientations = [
    {
      width: piece.width,
      height: piece.height,
      rotated: false,
    },
  ];

  if (piece.rotateAllowed && piece.width !== piece.height) {
    orientations.push({
      width: piece.height,
      height: piece.width,
      rotated: true,
    });
  }

  return orientations;
}

function findPlacement(board, piece, project, scoreMode) {
  let best = null;

  board.freeRects.forEach((free, freeIndex) => {
    candidateOrientations(piece).forEach((orientation) => {
      const reserveWidth = orientation.width + project.kerf;
      const reserveHeight = orientation.height + project.kerf;

      if (reserveWidth > free.w + 0.001 || reserveHeight > free.h + 0.001) {
        return;
      }

      const leftoverW = free.w - reserveWidth;
      const leftoverH = free.h - reserveHeight;
      const areaWaste = free.w * free.h - reserveWidth * reserveHeight;
      const shortSide = Math.min(leftoverW, leftoverH);
      const longSide = Math.max(leftoverW, leftoverH);

      let score;
      if (scoreMode === 'SHORT_SIDE') {
        score = shortSide * 100000000 + longSide * 10000 + areaWaste;
      } else if (scoreMode === 'LONG_SIDE') {
        score = longSide * 100000000 + shortSide * 10000 + areaWaste;
      } else {
        score = areaWaste * 10000 + shortSide * 100 + longSide;
      }

      if (!best || score < best.score) {
        best = {
          freeIndex,
          free,
          orientation,
          reserveWidth,
          reserveHeight,
          score,
        };
      }
    });
  });

  return best;
}

function splitFreeRect(free, placed, splitMode) {
  const rightWidth = free.w - placed.reserveWidth;
  const bottomHeight = free.h - placed.reserveHeight;
  const next = [];

  const verticalFirst = splitMode === 'VERTICAL'
    ? true
    : splitMode === 'HORIZONTAL'
      ? false
      : rightWidth > bottomHeight;

  if (verticalFirst) {
    if (rightWidth > 0.001) {
      next.push({
        x: free.x + placed.reserveWidth,
        y: free.y,
        w: rightWidth,
        h: free.h,
      });
    }

    if (bottomHeight > 0.001) {
      next.push({
        x: free.x,
        y: free.y + placed.reserveHeight,
        w: placed.reserveWidth,
        h: bottomHeight,
      });
    }
  } else {
    if (rightWidth > 0.001) {
      next.push({
        x: free.x + placed.reserveWidth,
        y: free.y,
        w: rightWidth,
        h: placed.reserveHeight,
      });
    }

    if (bottomHeight > 0.001) {
      next.push({
        x: free.x,
        y: free.y + placed.reserveHeight,
        w: free.w,
        h: bottomHeight,
      });
    }
  }

  return next;
}

function pruneFreeRects(rects) {
  return rects.filter((rect, index) => {
    if (rect.w <= 0.001 || rect.h <= 0.001) return false;

    return !rects.some((other, otherIndex) => {
      if (index === otherIndex) return false;

      return (
        rect.x >= other.x - 0.001 &&
        rect.y >= other.y - 0.001 &&
        rect.x + rect.w <= other.x + other.w + 0.001 &&
        rect.y + rect.h <= other.y + other.h + 0.001
      );
    });
  });
}

function newBoard(project, index) {
  return {
    index,
    placements: [],
    freeRects: [
      {
        x: project.margin,
        y: project.margin,
        w: project.usableWidth,
        h: project.usableHeight,
      },
    ],
  };
}

function boardCutEstimate(board, project) {
  const xs = new Set();
  const ys = new Set();

  board.placements.forEach((placement) => {
    const right = round(placement.x + placement.width, 3);
    const bottom = round(placement.y + placement.height, 3);

    if (right < project.boardWidth - project.margin - 0.01) {
      xs.add(right);
    }

    if (bottom < project.boardHeight - project.margin - 0.01) {
      ys.add(bottom);
    }
  });

  const verticalCuts = [...xs].sort((a, b) => a - b);
  const horizontalCuts = [...ys].sort((a, b) => a - b);

  const estimatedLength =
    verticalCuts.length * project.usableHeight +
    horizontalCuts.length * project.usableWidth;

  return {
    verticalCuts,
    horizontalCuts,
    estimatedLength,
  };
}

function packWithOptions(piecesInput, projectInput, options) {
  const project = normalizeProject(projectInput);
  const pieces = sortPieces(normalizePieces(piecesInput), options.sort);
  const boards = [];
  const rejected = [];

  const maxPieceWidth = project.usableWidth - project.kerf;
  const maxPieceHeight = project.usableHeight - project.kerf;

  for (const piece of pieces) {
    const fitsNormal = piece.width <= maxPieceWidth + 0.001 && piece.height <= maxPieceHeight + 0.001;
    const fitsRotated = piece.rotateAllowed && piece.height <= maxPieceWidth + 0.001 && piece.width <= maxPieceHeight + 0.001;

    if (!fitsNormal && !fitsRotated) {
      rejected.push({
        ...piece,
        reason: 'La pieza no cabe en la lamina con los margenes y kerf configurados.',
      });
      continue;
    }

    let chosen = null;

    boards.forEach((board) => {
      const placement = findPlacement(board, piece, project, options.score);
      if (placement && (!chosen || placement.score < chosen.placement.score)) {
        chosen = { board, placement };
      }
    });

    if (!chosen) {
      const board = newBoard(project, boards.length + 1);
      boards.push(board);
      const placement = findPlacement(board, piece, project, options.score);

      if (!placement) {
        rejected.push({
          ...piece,
          reason: 'No fue posible ubicar la pieza.',
        });
        continue;
      }

      chosen = { board, placement };
    }

    const { board, placement } = chosen;
    const free = board.freeRects[placement.freeIndex];

    board.freeRects.splice(placement.freeIndex, 1);
    board.freeRects.push(
      ...splitFreeRect(free, placement, options.split)
    );
    board.freeRects = pruneFreeRects(board.freeRects);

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

  let usedArea = 0;
  let cutLength = 0;

  boards.forEach((board) => {
    board.placements.forEach((placement) => {
      usedArea += placement.width * placement.height;
    });

    const cut = boardCutEstimate(board, project);
    board.cuts = cut;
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
      pieceCount: boards.reduce((sum, board) => sum + board.placements.length, 0),
      rejectedCount: rejected.length,
      usedAreaMm2: round(usedArea, 2),
      totalBoardAreaMm2: round(totalBoardArea, 2),
      efficiencyPct: round(efficiency, 2),
      wastePct: round(Math.max(0, 100 - efficiency), 2),
      cutLengthMmEstimated: round(cutLength, 2),
    },
    project,
  };
}

function compareSolutions(a, b) {
  if (a.summary.rejectedCount !== b.summary.rejectedCount) {
    return a.summary.rejectedCount - b.summary.rejectedCount;
  }
  if (a.summary.boardCount !== b.summary.boardCount) {
    return a.summary.boardCount - b.summary.boardCount;
  }
  if (Math.abs(a.summary.efficiencyPct - b.summary.efficiencyPct) > 0.001) {
    return b.summary.efficiencyPct - a.summary.efficiencyPct;
  }
  return a.summary.cutLengthMmEstimated - b.summary.cutLengthMmEstimated;
}

function optimizeCutPlan(pieces, project) {
  const strategies = [
    { name: 'AREA_BSSF_AUTO', label: 'Equilibrado', sort: 'AREA', score: 'SHORT_SIDE', split: 'AUTO' },
    { name: 'MAXSIDE_AREA_AUTO', label: 'Menos fragmentacion', sort: 'MAX_SIDE', score: 'AREA', split: 'AUTO' },
    { name: 'WIDTH_SHORT_VERTICAL', label: 'Cortes verticales', sort: 'WIDTH', score: 'SHORT_SIDE', split: 'VERTICAL' },
    { name: 'HEIGHT_SHORT_HORIZONTAL', label: 'Cortes horizontales', sort: 'HEIGHT', score: 'SHORT_SIDE', split: 'HORIZONTAL' },
    { name: 'AREA_LONG_AUTO', label: 'Alternativa compacta', sort: 'AREA', score: 'LONG_SIDE', split: 'AUTO' },
  ];

  const solutions = strategies.map((strategy) => packWithOptions(pieces, project, strategy));
  solutions.sort(compareSolutions);

  const best = solutions[0];
  const alternatives = solutions.slice(0, 3).map((solution, index) => ({
    rank: index + 1,
    strategy: solution.strategy,
    strategyLabel: solution.strategyLabel,
    summary: solution.summary,
    boards: solution.boards,
    rejected: solution.rejected,
  }));

  return {
    best,
    alternatives,
  };
}

module.exports = {
  optimizeCutPlan,
  normalizeProject,
};
