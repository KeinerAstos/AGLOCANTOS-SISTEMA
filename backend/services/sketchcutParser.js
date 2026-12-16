const path = require('path');

async function getPdfJs() {
  try {
    return await import('pdfjs-dist/legacy/build/pdf.mjs');
  } catch (error) {
    const missing = new Error(
      'Falta la dependencia pdfjs-dist. Ejecuta npm install dentro de backend.'
    );
    missing.statusCode = 500;
    missing.cause = error;
    throw missing;
  }
}

function normalizeText(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function parseNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const normalized = String(value).trim().replace(/\./g, '').replace(',', '.');
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function firstMatch(text, patterns, group = 1) {
  for (const pattern of patterns) {
    const match = String(text || '').match(pattern);
    if (match?.[group] !== undefined) return match[group];
  }
  return null;
}

function parsePieceRows(text) {
  const normalized = normalizeText(text);
  const pieces = [];
  const seen = new Set();

  const addPiece = (match) => {
    const numero = Number(match[1]);
    if (!Number.isInteger(numero) || numero <= 0 || seen.has(numero)) return;

    const largo = parseNumber(match[2]);
    const ancho = parseNumber(match[3]);
    const cantidad = parseNumber(match[4]);
    const rotacionRaw = String(match[5] || '').toLowerCase();

    if (!(largo > 0) || !(ancho > 0) || !(cantidad > 0)) return;

    seen.add(numero);
    pieces.push({
      numero_pieza: numero,
      largo,
      ancho,
      cantidad,
      rotacion: rotacionRaw.startsWith('s') ? 'SI' : 'NO',
      nombre: String(match[6] || '').trim(),
    });
  };

  for (const line of normalized.split('\n')) {
    const match = line.match(
      /^\s*(\d+)\.?\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\s+(S[ií]|No)(?:\s+(.+?))?\s*$/i
    );
    if (match) addPiece(match);
  }

  if (pieces.length === 0) {
    const globalPattern = /(?:^|\n)\s*(\d+)\.?\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\s+(S[ií]|No)(?:\s+([^\n]+))?/gi;
    let match;
    while ((match = globalPattern.exec(normalized)) !== null) addPiece(match);
  }

  return pieces.sort((a, b) => a.numero_pieza - b.numero_pieza);
}

function isNumericToken(value) {
  return /^\d+(?:[.,]\d+)?$/.test(String(value || '').trim());
}

function findTokenInRange(items, minX, maxX, predicate = isNumericToken) {
  return items.find(
    (item) => item.x >= minX && item.x < maxX && predicate(item.text)
  );
}

/**
 * SketchCut dibuja las celdas de una misma fila con pequeñas diferencias
 * verticales. Por eso no basta con reconstruir texto usando una tolerancia
 * de 1 o 2 puntos. Este lector usa las posiciones X/Y reales de la tabla.
 */
function parsePieceItems(items) {
  const source = Array.isArray(items) ? items : [];
  const pieces = [];
  const seen = new Set();

  const numberCandidates = source
    .filter(
      (item) =>
        item.x < 80 &&
        /^\d+\.?$/.test(String(item.text || '').trim()) &&
        Number.parseInt(item.text, 10) > 0
    )
    .sort((a, b) => b.y - a.y);

  for (const numberItem of numberCandidates) {
    const numero = Number.parseInt(numberItem.text, 10);
    if (!Number.isInteger(numero) || seen.has(numero)) continue;

    // En los PDF de SketchCut los valores de una fila pueden variar hasta
    // aproximadamente 6 puntos en Y. Diez puntos sigue siendo seguro porque
    // las filas consecutivas están separadas por unos 25 puntos.
    const rowItems = source
      .filter((item) => Math.abs(item.y - numberItem.y) <= 10)
      .sort((a, b) => a.x - b.x);

    const largoItem = findTokenInRange(rowItems, 70, 150);
    const anchoItem = findTokenInRange(rowItems, 145, 220);
    const cantidadItem = findTokenInRange(rowItems, 215, 285);
    const rotationItem = findTokenInRange(
      rowItems,
      275,
      365,
      (value) => /^(?:S[ií]|No)$/i.test(String(value || '').trim())
    );

    if (!largoItem || !anchoItem || !cantidadItem || !rotationItem) continue;

    const largo = parseNumber(largoItem.text);
    const ancho = parseNumber(anchoItem.text);
    const cantidad = parseNumber(cantidadItem.text);

    if (!(largo > 0) || !(ancho > 0) || !(cantidad > 0)) continue;

    const name = rowItems
      .filter(
        (item) =>
          item.x >= 360 &&
          item.x < 535 &&
          !/^(?:PA|□)$/i.test(String(item.text || '').trim())
      )
      .map((item) => item.text)
      .join(' ')
      .trim();

    seen.add(numero);
    pieces.push({
      numero_pieza: numero,
      largo,
      ancho,
      cantidad,
      rotacion: /^s/i.test(rotationItem.text) ? 'SI' : 'NO',
      nombre: name,
    });
  }

  return pieces.sort((a, b) => a.numero_pieza - b.numero_pieza);
}

function parseMaterialAndThickness(text) {
  let material = '';
  let thickness = '';

  for (const line of normalizeText(text).split('\n')) {
    if (/\bMaterial:/i.test(line)) {
      const afterMaterial = line.replace(/^.*?\bMaterial:[ \t]*/i, '');
      const thicknessIndex = afterMaterial.search(/\bEspesor:/i);

      if (thicknessIndex >= 0) {
        material = afterMaterial.slice(0, thicknessIndex).trim();
        thickness = afterMaterial
          .slice(thicknessIndex)
          .replace(/^\bEspesor:[ \t]*/i, '')
          .trim();
      } else {
        material = afterMaterial.trim();
      }
      continue;
    }

    const thicknessMatch = line.match(/\bEspesor:[ \t]*(.*)$/i);
    if (thicknessMatch) thickness = String(thicknessMatch[1] || '').trim();
  }

  return { material, thickness };
}

function buildPageText(items) {
  const rows = [];

  for (const item of items) {
    // SketchCut usa distintas fuentes/tamaños dentro de una misma fila.
    // Una tolerancia de 8 puntos une correctamente número, medidas,
    // cantidad y rotación, sin mezclar filas consecutivas.
    let row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= 8);

    if (!row) {
      row = { y: item.y, items: [] };
      rows.push(row);
    } else {
      // Mantiene un centro estable cuando se agregan elementos a la fila.
      row.y = (row.y * row.items.length + item.y) / (row.items.length + 1);
    }

    row.items.push(item);
  }

  rows.sort((a, b) => b.y - a.y);

  return normalizeText(
    rows
      .map((row) =>
        row.items
          .sort((a, b) => a.x - b.x)
          .map((item) => item.text)
          .join(' ')
      )
      .join('\n')
  );
}

async function analyzeSketchCutPdf(buffer, originalName = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const error = new Error('El PDF está vacío o no pudo leerse.');
    error.statusCode = 400;
    throw error;
  }

  const { getDocument } = await getPdfJs();
  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    disableFontFace: true,
    useSystemFonts: true,
    isEvalSupported: false,
  });
  const pdf = await loadingTask.promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent({
      includeMarkedContent: false,
      disableNormalization: false,
    });

    const items = [];

    for (const item of content.items || []) {
      if (!item || typeof item.str !== 'string' || !item.str.trim()) continue;
      items.push({
        x: Number(item.transform?.[4] || 0),
        y: Number(item.transform?.[5] || 0),
        text: item.str.trim(),
      });
    }

    pages.push({
      pageNumber,
      items,
      text: buildPageText(items),
    });
    page.cleanup();
  }

  await pdf.destroy();

  const pageTexts = pages.map((page) => page.text);
  const allText = pageTexts.join('\n');
  if (!/SketchCut/i.test(allText)) {
    const error = new Error(
      'El archivo no parece ser un PDF de SketchCut. Verifica el documento seleccionado.'
    );
    error.statusCode = 400;
    throw error;
  }

  const summaryText = pageTexts[0] || allText;
  const boardMatch =
    summaryText.match(/Tama(?:ñ|n)o del tablero\s+(\d{3,5})\s*[xX]\s*(\d{3,5})/i) ||
    allText.match(/(\d{3,5})\s*[xX]\s*(\d{3,5})\s*-\s*\d+\s*\(\s*\d+\s*\)/i);

  const boardLength = boardMatch ? Number(boardMatch[1]) : null;
  const boardWidth = boardMatch ? Number(boardMatch[2]) : null;

  const summaryBoardCount = parseNumber(
    firstMatch(summaryText, [/Cantidad de tableros:[ \t]*(\d+(?:[.,]\d+)?)/i])
  );
  const summaryPieceCount = parseNumber(
    firstMatch(summaryText, [/Cantidad de Piezas:[ \t]*(\d+(?:[.,]\d+)?)/i])
  );

  // SketchCut puede dejar Material y Espesor vacíos en la misma línea.
  // Se separan explícitamente para impedir que "Resultados" termine
  // interpretándose como el espesor.
  const { material, thickness } = parseMaterialAndThickness(summaryText);

  const planPages = [];
  const partPages = [];
  const piecesByNumber = new Map();

  pages.forEach((page) => {
    const { text: pageText, pageNumber, items } = page;
    const titleMatch = pageText.match(
      /(\d{3,5})\s*[xX]\s*(\d{3,5})\s*-\s*(\d+)\s*\(\s*(\d+)\s*\)/i
    );
    const isPlan = /Piezas en el tablero/i.test(pageText) || Boolean(titleMatch);
    const isParts = /\bPartes\b/i.test(pageText) && /Rotaci(?:ó|o)n/i.test(pageText);

    if (isParts) {
      partPages.push(pageNumber);

      const positionalPieces = parsePieceItems(items);
      const textualPieces = parsePieceRows(pageText);
      const extractedPieces = positionalPieces.length
        ? positionalPieces
        : textualPieces;

      for (const piece of extractedPieces) {
        if (!piecesByNumber.has(piece.numero_pieza)) {
          piecesByNumber.set(piece.numero_pieza, piece);
        }
      }
    }

    if (isPlan) {
      const laminaNumber = titleMatch ? Number(titleMatch[3]) : planPages.length + 1;
      const totalLaminas = titleMatch ? Number(titleMatch[4]) : null;
      planPages.push({
        numero_lamina: laminaNumber,
        total_laminas: totalLaminas,
        pagina_pdf: pageNumber,
        titulo: titleMatch
          ? `${titleMatch[1]} X ${titleMatch[2]} - ${titleMatch[3]} (${titleMatch[4]})`
          : `Lámina ${laminaNumber}`,
      });
    }
  });

  planPages.sort((a, b) => a.numero_lamina - b.numero_lamina);
  const pieces = Array.from(piecesByNumber.values()).sort(
    (a, b) => a.numero_pieza - b.numero_pieza
  );
  const calculatedPieceCount = pieces.reduce(
    (total, piece) => total + Number(piece.cantidad || 0),
    0
  );

  const warnings = [];
  if (planPages.length === 0) {
    warnings.push('No se identificaron páginas de distribución de láminas.');
  }
  if (pieces.length === 0) {
    warnings.push('No se pudo extraer la tabla consolidada de medidas.');
  }
  if (
    summaryPieceCount &&
    calculatedPieceCount &&
    Math.abs(summaryPieceCount - calculatedPieceCount) > 0.01
  ) {
    warnings.push(
      `El resumen reporta ${summaryPieceCount} piezas, pero la tabla extraída suma ${calculatedPieceCount}. Revisa el PDF antes de imprimir.`
    );
  }
  if (summaryBoardCount && planPages.length && summaryBoardCount !== planPages.length) {
    warnings.push(
      `El resumen reporta ${summaryBoardCount} tableros y se detectaron ${planPages.length} planos.`
    );
  }

  return {
    archivo: path.basename(originalName || 'sketchcut.pdf'),
    total_paginas: pageTexts.length,
    pagina_resumen: pageTexts.length > 0 ? 1 : null,
    paginas_partes: partPages,
    tablero_largo: boardLength,
    tablero_ancho: boardWidth,
    cantidad_tableros: summaryBoardCount || planPages.length,
    cantidad_piezas: summaryPieceCount || calculatedPieceCount,
    cantidad_piezas_extraidas: calculatedPieceCount,
    material: String(material || '').trim(),
    espesor: String(thickness || '').trim(),
    piezas: pieces,
    laminas: planPages,
    advertencias: warnings,
  };
}

module.exports = {
  analyzeSketchCutPdf,
  parsePieceRows,
  parsePieceItems,
  buildPageText,
  parseMaterialAndThickness,
};
