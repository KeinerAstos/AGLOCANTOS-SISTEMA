const express = require('express');
const PDFDocument = require('pdfkit');
const db = require('../config/db');
const { optimizeCutPlan } = require('../services/cutOptimizer');

const router = express.Router();
const pool = db.promise();

function safeString(value, max = 255) {
  return String(value ?? '').trim().slice(0, max);
}

function numberOr(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function normalizeCantoType(value) {
  const text = safeString(value, 20).toUpperCase();
  if (['R', 'RIGIDO', 'RÍGIDO', 'RIGID'].includes(text)) return 'RIGIDO';
  if (['F', 'FLEXIBLE', 'FLEX'].includes(text)) return 'FLEXIBLE';
  return 'NINGUNO';
}

function parseCantoSpec(value) {
  const result = {
    L1: 'NINGUNO',
    L2: 'NINGUNO',
    A1: 'NINGUNO',
    A2: 'NINGUNO',
  };

  const text = safeString(value, 160);
  if (!text) return result;

  text.split(/[;|]/).forEach((chunk) => {
    const match = chunk.trim().match(/^(L1|L2|A1|A2)\s*[:=]\s*(.+)$/i);
    if (!match) return;
    result[match[1].toUpperCase()] = normalizeCantoType(match[2]);
  });

  return result;
}

function cantoFieldsFromRow(row = {}) {
  const legacy = parseCantoSpec(row.canto);
  return {
    canto_largo_1: normalizeCantoType(row.canto_largo_1 || legacy.L1),
    canto_largo_2: normalizeCantoType(row.canto_largo_2 || legacy.L2),
    canto_ancho_1: normalizeCantoType(row.canto_ancho_1 || legacy.A1),
    canto_ancho_2: normalizeCantoType(row.canto_ancho_2 || legacy.A2),
  };
}

function serializeCanto(fields = {}) {
  return [
    `L1=${normalizeCantoType(fields.canto_largo_1)}`,
    `L2=${normalizeCantoType(fields.canto_largo_2)}`,
    `A1=${normalizeCantoType(fields.canto_ancho_1)}`,
    `A2=${normalizeCantoType(fields.canto_ancho_2)}`,
  ].join(';');
}

function currentUserId(req) {
  const candidates = [
    req.user?.id_usuario,
    req.user?.id,
    req.usuario?.id_usuario,
    req.usuario?.id,
  ];
  for (const candidate of candidates) {
    const parsed = Number(candidate);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

async function nextCode(connection) {
  const year = new Date().getFullYear();
  const prefix = `DSP-${year}-`;
  const [rows] = await connection.query(
    `SELECT codigo
       FROM produccion_despieces
      WHERE codigo LIKE ?
      ORDER BY id_despiece DESC
      LIMIT 1`,
    [`${prefix}%`]
  );

  let sequence = 1;
  if (rows.length) {
    const match = String(rows[0].codigo || '').match(/(\d+)$/);
    if (match) sequence = Number(match[1]) + 1;
  }

  return `${prefix}${String(sequence).padStart(5, '0')}`;
}

function normalizeProjectPayload(body = {}) {
  return {
    id_despiece: Number(body.id_despiece) || null,
    nombre: safeString(body.nombre, 180),
    cliente: safeString(body.cliente, 180),
    material: safeString(body.material, 120),
    espesor_mm: Math.max(0, numberOr(body.espesor_mm, 15)),
    lamina_largo_mm: Math.max(1, numberOr(body.lamina_largo_mm, 2440)),
    lamina_ancho_mm: Math.max(1, numberOr(body.lamina_ancho_mm, 1830)),
    kerf_mm: Math.max(0, numberOr(body.kerf_mm, 3.2)),
    margen_mm: Math.max(0, numberOr(body.margen_mm, 10)),
    retal_min_largo_mm: Math.max(0, numberOr(body.retal_min_largo_mm, 300)),
    retal_min_ancho_mm: Math.max(0, numberOr(body.retal_min_ancho_mm, 200)),
    notas: safeString(body.notas, 1200),
  };
}

function normalizePiecePayload(row = {}, index = 0) {
  const codigo = safeString(row.codigo_pieza || `${index + 1}`, 60);
  const cantos = cantoFieldsFromRow(row);

  return {
    id_pieza: Number(row.id_pieza) || null,
    codigo_pieza: codigo,
    descripcion: safeString(row.descripcion || `Pieza ${codigo}`, 180),
    largo_mm: Math.max(0, numberOr(row.largo_mm)),
    ancho_mm: Math.max(0, numberOr(row.ancho_mm)),
    cantidad: Math.max(0, Math.floor(numberOr(row.cantidad, 1))),
    rotar: bool(row.rotar),
    veta: safeString(row.veta || 'LIBRE', 20).toUpperCase() === 'FIJA' ? 'FIJA' : 'LIBRE',
    ...cantos,
    canto: serializeCanto(cantos),
    orden: index,
  };
}

function validatePayload(project, pieces) {
  if (!project.nombre) throw new Error('Escribe un nombre para el proyecto.');
  if (!pieces.length) throw new Error('Agrega al menos una pieza.');

  const invalid = pieces.find(
    (piece) => !piece.largo_mm || !piece.ancho_mm || !piece.cantidad
  );
  if (invalid) {
    throw new Error(`Revisa las medidas/cantidad de ${invalid.descripcion || invalid.codigo_pieza}.`);
  }
}

async function saveProject(connection, req, body, desiredStatus = null) {
  const project = normalizeProjectPayload(body);
  const pieces = (Array.isArray(body.piezas) ? body.piezas : []).map(normalizePiecePayload);
  validatePayload(project, pieces);

  let id = project.id_despiece;
  let codigo = safeString(body.codigo, 40);

  if (id) {
    const [existing] = await connection.query(
      `SELECT id_despiece, codigo
         FROM produccion_despieces
        WHERE id_despiece = ?
        LIMIT 1`,
      [id]
    );
    if (!existing.length) throw new Error('El despiece ya no existe.');
    codigo = existing[0].codigo;

    await connection.query(
      `UPDATE produccion_despieces
          SET nombre = ?, cliente = ?, material = ?, espesor_mm = ?,
              lamina_largo_mm = ?, lamina_ancho_mm = ?, kerf_mm = ?, margen_mm = ?,
              retal_min_largo_mm = ?, retal_min_ancho_mm = ?, notas = ?,
              estado = COALESCE(?, estado), actualizado_en = CURRENT_TIMESTAMP
        WHERE id_despiece = ?`,
      [
        project.nombre,
        project.cliente || null,
        project.material || null,
        project.espesor_mm,
        project.lamina_largo_mm,
        project.lamina_ancho_mm,
        project.kerf_mm,
        project.margen_mm,
        project.retal_min_largo_mm,
        project.retal_min_ancho_mm,
        project.notas || null,
        desiredStatus,
        id,
      ]
    );

    await connection.query(
      'DELETE FROM produccion_despiece_piezas WHERE id_despiece = ?',
      [id]
    );
  } else {
    codigo = await nextCode(connection);
    const [result] = await connection.query(
      `INSERT INTO produccion_despieces
       (codigo, nombre, cliente, material, espesor_mm,
        lamina_largo_mm, lamina_ancho_mm, kerf_mm, margen_mm,
        retal_min_largo_mm, retal_min_ancho_mm, notas, estado, creado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        codigo,
        project.nombre,
        project.cliente || null,
        project.material || null,
        project.espesor_mm,
        project.lamina_largo_mm,
        project.lamina_ancho_mm,
        project.kerf_mm,
        project.margen_mm,
        project.retal_min_largo_mm,
        project.retal_min_ancho_mm,
        project.notas || null,
        desiredStatus || 'BORRADOR',
        currentUserId(req),
      ]
    );
    id = Number(result.insertId);
  }

  // BULK_INSERT_PIEZAS_V1
  // Guardamos todas las referencias del despiece en una sola consulta SQL.
  // Mantiene la misma transaccion del proyecto y evita un round-trip a MySQL por pieza.
  if (pieces.length) {
    const placeholders = pieces
      .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .join(', ');

    const values = pieces.flatMap((piece) => [
      id,
      piece.codigo_pieza,
      piece.descripcion,
      piece.largo_mm,
      piece.ancho_mm,
      piece.cantidad,
      piece.rotar ? 1 : 0,
      piece.veta,
      piece.canto || null,
      piece.canto_largo_1,
      piece.canto_largo_2,
      piece.canto_ancho_1,
      piece.canto_ancho_2,
      piece.orden,
    ]);

    await connection.query(
      `INSERT INTO produccion_despiece_piezas
       (id_despiece, codigo_pieza, descripcion, largo_mm, ancho_mm, cantidad,
        rotar, veta, canto, canto_largo_1, canto_largo_2, canto_ancho_1, canto_ancho_2, orden)
       VALUES ${placeholders}`,
      values
    );
  }

  return { id, codigo, project, pieces };
}

async function loadProject(id) {
  const [projects] = await pool.query(
    `SELECT * FROM produccion_despieces WHERE id_despiece = ? LIMIT 1`,
    [id]
  );
  if (!projects.length) return null;

  const [pieces] = await pool.query(
    `SELECT *
       FROM produccion_despiece_piezas
      WHERE id_despiece = ?
      ORDER BY orden, id_pieza`,
    [id]
  );

  const [results] = await pool.query(
    `SELECT id_resultado, estrategia, estrategia_nombre, laminas,
            piezas_colocadas, piezas_rechazadas, aprovechamiento_pct,
            desperdicio_pct, longitud_corte_mm_estimada, aprobado,
            creado_en, resultado_json
       FROM produccion_despiece_resultados
      WHERE id_despiece = ?
      ORDER BY aprobado DESC, id_resultado DESC
      LIMIT 1`,
    [id]
  );

  let latestResult = null;
  if (results.length) {
    latestResult = {
      ...results[0],
      resultado: JSON.parse(results[0].resultado_json || '{}'),
    };
    delete latestResult.resultado_json;
  }

  return {
    proyecto: projects[0],
    piezas: pieces.map((piece) => ({
      ...piece,
      rotar: Boolean(piece.rotar),
    })),
    resultado: latestResult,
  };
}

router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT d.*,
              COUNT(DISTINCT p.id_pieza) AS referencias,
              COALESCE(SUM(p.cantidad), 0) AS piezas,
              (
                SELECT r.laminas
                  FROM produccion_despiece_resultados r
                 WHERE r.id_despiece = d.id_despiece
                 ORDER BY r.aprobado DESC, r.id_resultado DESC
                 LIMIT 1
              ) AS laminas,
              (
                SELECT r.aprovechamiento_pct
                  FROM produccion_despiece_resultados r
                 WHERE r.id_despiece = d.id_despiece
                 ORDER BY r.aprobado DESC, r.id_resultado DESC
                 LIMIT 1
              ) AS aprovechamiento_pct
         FROM produccion_despieces d
         LEFT JOIN produccion_despiece_piezas p
           ON p.id_despiece = d.id_despiece
        GROUP BY d.id_despiece
        ORDER BY d.actualizado_en DESC, d.id_despiece DESC
        LIMIT 250`
    );

    res.json({ ok: true, proyectos: rows });
  } catch (error) {
    console.error('[produccion/despieces] listar', error);
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const data = await loadProject(id);
    if (!data) return res.status(404).json({ ok: false, message: 'Despiece no encontrado.' });
    res.json({ ok: true, ...data });
  } catch (error) {
    console.error('[produccion/despieces] detalle', error);
    res.status(500).json({ ok: false, message: error.message });
  }
});

router.post('/', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const saved = await saveProject(connection, req, req.body, 'BORRADOR');
    await connection.commit();
    const data = await loadProject(saved.id);
    res.status(saved.project.id_despiece ? 200 : 201).json({ ok: true, ...data });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ ok: false, message: error.message });
  } finally {
    connection.release();
  }
});

router.post('/optimizar', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const saved = await saveProject(connection, req, req.body, 'OPTIMIZADO');

    const optimization = optimizeCutPlan(saved.pieces, {
      lamina_largo_mm: saved.project.lamina_largo_mm,
      lamina_ancho_mm: saved.project.lamina_ancho_mm,
      kerf_mm: saved.project.kerf_mm,
      margen_mm: saved.project.margen_mm,
    });

    const best = optimization.best;
    const [result] = await connection.query(
      `INSERT INTO produccion_despiece_resultados
       (id_despiece, estrategia, estrategia_nombre, laminas,
        piezas_colocadas, piezas_rechazadas, aprovechamiento_pct,
        desperdicio_pct, longitud_corte_mm_estimada, resultado_json, aprobado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        saved.id,
        best.strategy,
        best.strategyLabel,
        best.summary.boardCount,
        best.summary.pieceCount,
        best.summary.rejectedCount,
        best.summary.efficiencyPct,
        best.summary.wastePct,
        best.summary.cutLengthMmEstimated,
        JSON.stringify(best),
      ]
    );

    await connection.commit();

    res.json({
      ok: true,
      id_despiece: saved.id,
      codigo: saved.codigo,
      id_resultado: Number(result.insertId),
      resultado: best,
      alternativas: optimization.alternatives,
    });
  } catch (error) {
    await connection.rollback();
    console.error('[produccion/despieces] optimizar', error);
    res.status(400).json({ ok: false, message: error.message });
  } finally {
    connection.release();
  }
});

router.post('/:id/aprobar', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    await connection.beginTransaction();

    const [results] = await connection.query(
      `SELECT id_resultado
         FROM produccion_despiece_resultados
        WHERE id_despiece = ?
        ORDER BY id_resultado DESC
        LIMIT 1`,
      [id]
    );
    if (!results.length) throw new Error('Optimiza el proyecto antes de aprobarlo.');

    await connection.query(
      'UPDATE produccion_despiece_resultados SET aprobado = 0 WHERE id_despiece = ?',
      [id]
    );
    await connection.query(
      'UPDATE produccion_despiece_resultados SET aprobado = 1 WHERE id_resultado = ?',
      [results[0].id_resultado]
    );
    await connection.query(
      `UPDATE produccion_despieces
          SET estado = 'APROBADO', actualizado_en = CURRENT_TIMESTAMP
        WHERE id_despiece = ?`,
      [id]
    );

    await connection.commit();
    const data = await loadProject(id);
    res.json({ ok: true, ...data });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ ok: false, message: error.message });
  } finally {
    connection.release();
  }
});

router.delete('/:id', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    await connection.beginTransaction();
    await connection.query('DELETE FROM produccion_despiece_resultados WHERE id_despiece = ?', [id]);
    await connection.query('DELETE FROM produccion_despiece_piezas WHERE id_despiece = ?', [id]);
    const [result] = await connection.query('DELETE FROM produccion_despieces WHERE id_despiece = ?', [id]);
    await connection.commit();
    res.json({ ok: true, deleted: Number(result.affectedRows || 0) });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ ok: false, message: error.message });
  } finally {
    connection.release();
  }
});

function normalizePdfMode(value) {
  const mode = String(value || '').trim().toLowerCase();
  return mode === 'bn' || mode === 'b/n' || mode === 'bw' || mode === 'grises' || mode === 'gris'
    ? 'bn'
    : 'color';
}

function mm(value) {
  return `${Math.round(numberOr(value, 0)).toLocaleString('es-CO')} mm`;
}

function percent(value) {
  return `${numberOr(value, 0).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
}

function meters(valueMm) {
  return `${numberOr(valueMm, 0) / 1000}`.replace(/\.?0+$/, '');
}

function boardAreaOccupancy(board, project) {
  const boardArea = Math.max(1, numberOr(project.lamina_largo_mm) * numberOr(project.lamina_ancho_mm));
  const used = (board?.placements || []).reduce((sum, placement) => sum + numberOr(placement.width) * numberOr(placement.height), 0);
  return (used / boardArea) * 100;
}

function sumBoardCuts(board) {
  return numberOr(board?.cuts?.estimatedLength, 0);
}

function joinCutList(values = []) {
  if (!Array.isArray(values) || !values.length) return 'Sin líneas internas';
  return values.map((value) => `${Math.round(numberOr(value))} mm`).join(' · ');
}

function clampFont(size, min, max) {
  return Math.max(min, Math.min(max, size));
}

function roundedPanel(doc, x, y, width, height, radius, fill, stroke = null, lineWidth = 1) {
  doc.save();
  doc.roundedRect(x, y, width, height, radius);
  if (fill && stroke) {
    doc.lineWidth(lineWidth).fillAndStroke(fill, stroke);
  } else if (fill) {
    doc.fill(fill);
  } else if (stroke) {
    doc.lineWidth(lineWidth).stroke(stroke);
  }
  doc.restore();
}

const PDF_THEMES = {
  color: {
    background: '#f7f1e8',
    panel: '#fffaf4',
    panelAlt: '#f1e4d0',
    border: '#d7c6b2',
    boardFill: '#f2e7d8',
    boardStroke: '#2f231d',
    usableFill: '#fffaf1',
    usableStroke: '#c9b398',
    text: '#1f1712',
    muted: '#6f6358',
    accent: '#b84a34',
    accentSoft: '#f1ddd0',
    success: '#2c8b66',
    chipBg: '#efe1cf',
    chipText: '#3b2f27',
    footer: '#efe3d3',
    footerStroke: '#d9c6b2',
    cutLine: '#9f8466',
    pieces: ['#e6c16d', '#d99773', '#c7d79f', '#97c6c7', '#baa9dc', '#e5b5c3', '#d8c49d', '#a7c5a6'],
  },
  bn: {
    background: '#ffffff',
    panel: '#ffffff',
    panelAlt: '#f2f2f2',
    border: '#b9b9b9',
    boardFill: '#efefef',
    boardStroke: '#111111',
    usableFill: '#fafafa',
    usableStroke: '#8c8c8c',
    text: '#111111',
    muted: '#555555',
    accent: '#1f1f1f',
    accentSoft: '#ebebeb',
    success: '#333333',
    chipBg: '#efefef',
    chipText: '#111111',
    footer: '#f8f8f8',
    footerStroke: '#d7d7d7',
    cutLine: '#9d9d9d',
    pieces: ['#ededed', '#dcdcdc', '#cbcbcb', '#bbbbbb', '#ababab', '#9b9b9b', '#8b8b8b', '#7b7b7b'],
  },
};

function drawBadge(doc, x, y, label, value, theme, width = 136) {
  roundedPanel(doc, x, y, width, 32, 10, theme.panelAlt, theme.border, 1);
  doc.fillColor(theme.muted).font('Helvetica').fontSize(7).text(label, x + 10, y + 7, { width: width - 20 });
  doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(9).text(value, x + 10, y + 16, { width: width - 20 });
}

function drawMetricCard(doc, x, y, width, label, value, help, theme) {
  roundedPanel(doc, x, y, width, 40, 10, theme.panel, theme.border, 1);
  doc.fillColor(theme.muted).font('Helvetica').fontSize(7).text(label, x + 10, y + 7, { width: width - 20 });
  doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(13).text(value, x + 10, y + 16, { width: width - 20 });
  if (help) {
    doc.fillColor(theme.muted).font('Helvetica').fontSize(6.5).text(help, x + 10, y + 29, { width: width - 20 });
  }
}


function colorIndexForCode(value, length) {
  const text = String(value ?? '');
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % Math.max(1, length);
}

function placementCantos(placement = {}) {
  const spec = parseCantoSpec(placement.canto);

  if (!placement.rotated) {
    return {
      top: spec.L1,
      bottom: spec.L2,
      left: spec.A1,
      right: spec.A2,
    };
  }

  // El optimizador rota la pieza 90° en sentido horario para la representación.
  // Por eso los dos largos pasan a los laterales y los dos anchos arriba/abajo.
  return {
    top: spec.A1,
    right: spec.L1,
    bottom: spec.A2,
    left: spec.L2,
  };
}

function drawCantoEdge(doc, edge, x, y, w, h, type, theme) {
  if (!type || type === 'NINGUNO') return;

  const inset = 1.6;
  doc.save();
  doc.lineWidth(type === 'RIGIDO' ? 2.4 : 2.0).strokeColor(theme.text);

  if (type === 'FLEXIBLE') {
    doc.dash(5, { space: 3 });
  }

  if (edge === 'top') doc.moveTo(x + 1, y + inset).lineTo(x + w - 1, y + inset);
  if (edge === 'bottom') doc.moveTo(x + 1, y + h - inset).lineTo(x + w - 1, y + h - inset);
  if (edge === 'left') doc.moveTo(x + inset, y + 1).lineTo(x + inset, y + h - 1);
  if (edge === 'right') doc.moveTo(x + w - inset, y + 1).lineTo(x + w - inset, y + h - 1);

  doc.stroke();
  if (type === 'FLEXIBLE') doc.undash();
  doc.restore();
}

function drawPieceDimensionLabels(doc, placement, x, y, w, h, theme) {
  const horizontal = `${Math.round(numberOr(placement.width))}`;
  const vertical = `${Math.round(numberOr(placement.height))}`;
  const minSide = Math.min(w, h);
  const dimFont = clampFont(minSide / 3.9, 5.8, 9.2);
  const codeFont = clampFont(minSide / 3.2, 6.5, 11.5);

  // Número de pieza al centro. Siempre completo, nunca con puntos suspensivos.
  doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(codeFont)
    .text(`#${placement.codigo || ''}`, x + 3, y + Math.max(3, h / 2 - codeFont / 2), {
      width: Math.max(1, w - 6),
      align: 'center',
      lineBreak: false,
    });

  // Medida horizontal sobre el lateral inferior, estilo plano técnico.
  const horizontalWidth = Math.max(18, Math.min(w - 6, doc.widthOfString(horizontal) + 10));
  const hx = x + (w - horizontalWidth) / 2;
  const hy = y + h - dimFont - 3;
  doc.save();
  doc.fillColor(theme.panel).rect(hx, hy - 1, horizontalWidth, dimFont + 3).fill();
  doc.fillColor(theme.text).font('Helvetica').fontSize(dimFont)
    .text(horizontal, hx, hy, { width: horizontalWidth, align: 'center', lineBreak: false });
  doc.restore();

  // Medida vertical parada sobre el lateral izquierdo, igual al lenguaje de SketchCut.
  // Se imprime siempre, incluso cuando el ancho físico de la pieza es muy pequeño.
  const verticalTextWidth = doc.widthOfString(vertical);
  const labelWidth = Math.max(20, verticalTextWidth + 10);
  const cx = x + Math.min(8, Math.max(4, w * 0.11));
  const cy = y + h / 2;
  doc.save();
  doc.rotate(-90, { origin: [cx, cy] });
  doc.fillColor(theme.panel).rect(cx - labelWidth / 2, cy - dimFont - 2, labelWidth, dimFont + 4).fill();
  doc.fillColor(theme.text).font('Helvetica').fontSize(dimFont)
    .text(vertical, cx - labelWidth / 2, cy - dimFont - 1, {
      width: labelWidth,
      align: 'center',
      lineBreak: false,
    });
  doc.restore();
}

function drawBoardPage(doc, project, board, boardNumber, boardCount, result, mode = 'color') {
  const theme = PDF_THEMES[mode] || PDF_THEMES.color;
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const pageMargin = 18;
  const headerHeight = 100;
  const footerHeight = 72;
  const headerY = pageMargin;
  const contentY = pageMargin + headerHeight + 10;
  const footerY = pageHeight - pageMargin - footerHeight;
  const availableWidth = pageWidth - pageMargin * 2;
  const availableHeight = footerY - contentY - 10;
  const boardOuterWidth = numberOr(project.lamina_largo_mm, 2440);
  const boardOuterHeight = numberOr(project.lamina_ancho_mm, 1830);
  const scale = Math.min(availableWidth / boardOuterWidth, availableHeight / boardOuterHeight);
  const boardWidth = boardOuterWidth * scale;
  const boardHeight = boardOuterHeight * scale;
  const originX = pageMargin + (availableWidth - boardWidth) / 2;
  const originY = contentY + (availableHeight - boardHeight) / 2;
  const usableX = originX + numberOr(project.margen_mm, 0) * scale;
  const usableY = originY + numberOr(project.margen_mm, 0) * scale;
  const usableW = Math.max(0, boardOuterWidth - numberOr(project.margen_mm, 0) * 2) * scale;
  const usableH = Math.max(0, boardOuterHeight - numberOr(project.margen_mm, 0) * 2) * scale;
  const placements = Array.isArray(board?.placements) ? board.placements : [];
  const occupancy = boardAreaOccupancy(board, project);

  roundedPanel(doc, 0, 0, pageWidth, pageHeight, 0, theme.background);
  roundedPanel(doc, pageMargin, headerY, availableWidth, headerHeight, 16, theme.panel, theme.border, 1);

  doc.fillColor(theme.accent).font('Helvetica-Bold').fontSize(8)
    .text('PRODUCCIÓN · ORDEN DE CORTE', pageMargin + 18, headerY + 14);
  doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(18)
    .text(project.nombre || 'Despiece de producción', pageMargin + 18, headerY + 28, {
      width: availableWidth - 230,
      ellipsis: true,
    });
  doc.fillColor(theme.muted).font('Helvetica').fontSize(9)
    .text(`${project.codigo || ''}${project.cliente ? ` · ${project.cliente}` : ''}`, pageMargin + 18, headerY + 50, {
      width: availableWidth - 240,
      ellipsis: true,
    })
    .text(`${project.material || 'Material sin definir'} · ${numberOr(project.espesor_mm, 0)} mm · Lámina ${mm(project.lamina_largo_mm)} × ${mm(project.lamina_ancho_mm)}`,
      pageMargin + 18, headerY + 64, { width: availableWidth - 240, ellipsis: true });

  drawBadge(doc, pageWidth - pageMargin - 150, headerY + 14, 'HOJA', `${boardNumber} de ${boardCount}`, theme, 150);
  drawBadge(doc, pageWidth - pageMargin - 150, headerY + 50, 'ESTILO PDF', mode === 'bn' ? 'Blanco y negro' : 'Color', theme, 150);

  const metricWidth = (availableWidth - 18 * 5) / 4;
  const metricY = headerY + headerHeight - 52;
  drawMetricCard(doc, pageMargin + 18, metricY, metricWidth, 'Piezas en lámina', String(placements.length), 'Referencias ubicadas', theme);
  drawMetricCard(doc, pageMargin + 18 + metricWidth + 18, metricY, metricWidth, 'Área ocupada', percent(occupancy), 'En esta lámina', theme);
  drawMetricCard(doc, pageMargin + 18 + (metricWidth + 18) * 2, metricY, metricWidth, 'Cortes internos', `${board?.cuts?.verticalCuts?.length || 0} V · ${board?.cuts?.horizontalCuts?.length || 0} H`, 'Líneas sugeridas', theme);
  drawMetricCard(doc, pageMargin + 18 + (metricWidth + 18) * 3, metricY, metricWidth, 'Longitud corte', `${meters(sumBoardCuts(board))} m`, 'Estimación operativa', theme);

  roundedPanel(doc, originX - 10, originY - 10, boardWidth + 20, boardHeight + 20, 16, theme.panel, theme.border, 1);
  roundedPanel(doc, originX, originY, boardWidth, boardHeight, 12, theme.boardFill, theme.boardStroke, 1.2);

  if (usableW > 0 && usableH > 0) {
    roundedPanel(doc, usableX, usableY, usableW, usableH, 8, theme.usableFill, theme.usableStroke, 0.9);
    doc.save();
    doc.dash(6, { space: 4 })
      .lineWidth(0.7)
      .strokeColor(theme.usableStroke)
      .roundedRect(usableX, usableY, usableW, usableH, 8)
      .stroke();
    doc.undash();
    doc.restore();
  }

  doc.fillColor(theme.muted).font('Helvetica').fontSize(7)
    .text(`${mm(project.lamina_largo_mm)} de largo`, originX + boardWidth / 2 - 40, originY - 18, { width: 80, align: 'center' })
    .text(`${mm(project.lamina_ancho_mm)} de ancho`, originX - 50, originY + boardHeight / 2 - 4, { width: 42, align: 'center' });

  if (board?.cuts?.verticalCuts?.length || board?.cuts?.horizontalCuts?.length) {
    doc.save();
    doc.dash(3, { space: 3 }).lineWidth(0.8).strokeColor(theme.cutLine);
    (board.cuts?.verticalCuts || []).forEach((value) => {
      const x = originX + numberOr(value, 0) * scale;
      doc.moveTo(x, usableY).lineTo(x, usableY + usableH).stroke();
    });
    (board.cuts?.horizontalCuts || []).forEach((value) => {
      const y = originY + numberOr(value, 0) * scale;
      doc.moveTo(usableX, y).lineTo(usableX + usableW, y).stroke();
    });
    doc.undash();
    doc.restore();
  }

  placements.forEach((placement, index) => {
    const x = originX + numberOr(placement.x, 0) * scale;
    const y = originY + numberOr(placement.y, 0) * scale;
    const w = numberOr(placement.width, 0) * scale;
    const h = numberOr(placement.height, 0) * scale;
    const fill = theme.pieces[colorIndexForCode(placement.codigo, theme.pieces.length)];

    // Las piezas se dibujan como rectángulos técnicos: poco radio y borde definido.
    roundedPanel(doc, x, y, w, h, 1.5, fill, theme.boardStroke, 0.75);

    const cantos = placementCantos(placement);
    drawCantoEdge(doc, 'top', x, y, w, h, cantos.top, theme);
    drawCantoEdge(doc, 'bottom', x, y, w, h, cantos.bottom, theme);
    drawCantoEdge(doc, 'left', x, y, w, h, cantos.left, theme);
    drawCantoEdge(doc, 'right', x, y, w, h, cantos.right, theme);

    drawPieceDimensionLabels(doc, placement, x, y, w, h, theme);
  });

  roundedPanel(doc, pageMargin, footerY, availableWidth, footerHeight, 14, theme.footer, theme.footerStroke, 1);
  doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(8)
    .text('CORTES SUGERIDOS', pageMargin + 14, footerY + 10)
    .text('RECOMENDACIÓN OPERATIVA', pageMargin + availableWidth - 190, footerY + 10, { width: 176, align: 'left' });

  doc.fillColor(theme.muted).font('Helvetica').fontSize(7)
    .text(`Verticales: ${joinCutList(board?.cuts?.verticalCuts || [])}`, pageMargin + 14, footerY + 24, {
      width: availableWidth - 230,
      height: 15,
      ellipsis: true,
    })
    .text(`Horizontales: ${joinCutList(board?.cuts?.horizontalCuts || [])}`, pageMargin + 14, footerY + 38, {
      width: availableWidth - 230,
      height: 15,
      ellipsis: true,
    });

  doc.fillColor(theme.muted).font('Helvetica').fontSize(7)
    .text(
      'Canto rígido = línea continua gruesa · Canto flexible = línea segmentada. Las medidas horizontales y verticales se leen sobre los laterales de cada pieza. Siempre valida veta y secuencia real antes de cortar.',
      pageMargin + availableWidth - 190,
      footerY + 24,
      { width: 176, align: 'left' }
    );

  doc.fillColor(theme.muted).font('Helvetica').fontSize(6.5)
    .text(`Página ${boardNumber} / ${boardCount}`, pageWidth - pageMargin - 70, pageHeight - pageMargin - 10, { width: 70, align: 'right' });

  if (result?.summary?.boardCount) {
    doc.fillColor(theme.muted).font('Helvetica').fontSize(6.5)
      .text(
        `Global: ${result.summary.boardCount} láminas · ${percent(result.summary.efficiencyPct)} de aprovechamiento · ${meters(result.summary.cutLengthMmEstimated)} m estimados`,
        pageMargin,
        pageHeight - pageMargin - 10,
        { width: availableWidth - 85, align: 'left' }
      );
  }
}

router.get('/:id/pdf', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const mode = normalizePdfMode(req.query.modo);
    const data = await loadProject(id);
    if (!data) return res.status(404).json({ ok: false, message: 'Despiece no encontrado.' });
    if (!data.resultado?.resultado?.boards?.length) {
      return res.status(400).json({ ok: false, message: 'El proyecto no tiene una optimizacion disponible.' });
    }

    const project = data.proyecto;
    const result = data.resultado.resultado;
    const suffix = mode === 'bn' ? 'bn' : 'color';
    const filename = `${safeString(project.codigo || `despiece_${id}`, 70).replace(/[^A-Za-z0-9_-]+/g, '_')}_produccion_${suffix}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, autoFirstPage: false, info: {
      Title: `${project.codigo || 'Despiece'} · Producción`,
      Author: 'STR',
      Subject: mode === 'bn' ? 'Orden de corte B/N' : 'Orden de corte a color',
    } });
    doc.pipe(res);

    result.boards.forEach((board, index) => {
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 0 });
      drawBoardPage(doc, project, board, index + 1, result.boards.length, result, mode);
    });

    doc.end();
  } catch (error) {
    console.error('[produccion/despieces] pdf', error);
    if (!res.headersSent) res.status(500).json({ ok: false, message: error.message });
  }
});

module.exports = router;
