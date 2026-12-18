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
    background: '#ffffff',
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
    // tablero estilo SketchCut; misma paleta y orden que PALETA_SKETCH en frontend/src/components/TableroSketch.jsx
    pieces: ['#ffd98a', '#d9f7a6', '#ffc88f', '#fff59d', '#ffb9a6', '#c9f2d2', '#ffc4c4', '#f0f7a0', '#ffcf6e', '#d4f5ec', '#ffdcb8', '#e2f7b5'],
    dim: '#1f3fd8',
    waste: '#e0413a',
    kerf: '#8d8d8d',
    frame: '#3a3a3a',
    pieceStroke: '#262626',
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
    // mismo dibujo que SketchCut en grises claros: poca tinta y números negros legibles
    pieces: ['#ffffff', '#f1f1f1', '#e6e6e6', '#f7f7f7', '#ebebeb', '#fafafa', '#e1e1e1', '#f4f4f4', '#ececec', '#fdfdfd', '#e8e8e8', '#f3f3f3'],
    dim: '#111111',
    waste: '#666666',
    kerf: '#9a9a9a',
    frame: '#222222',
    pieceStroke: '#111111',
  },
};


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

// Tamaño de letra lo más grande posible (hasta `max`) para que `text` quepa en maxW × maxH.
// Las hojas se imprimen y se leen en el taller: los números deben verse grandes.
function fitFont(doc, text, font, maxW, maxH, min, max) {
  let size = clampFont(maxH, min, max);
  doc.font(font).fontSize(size);
  const width = doc.widthOfString(text);
  if (width > maxW && width > 0) size = Math.max(min, size * (maxW / width));
  return size;
}

// ── Tablero estilo SketchCut (igual que frontend/src/components/TableroSketch.jsx) ──
// ancho arriba al centro y alto parado a la izquierda (azul en piezas, rojo en sobrantes); "#código" abajo a la derecha.
function sketchMedidas(doc, x, y, w, h, ancho, alto, color, base, cantoArriba = false, cantoIzq = false) {
  const font = 'Helvetica';
  const dy = cantoArriba ? 3 : 1.2;                      // deja ver la línea de canto
  const dx = cantoIzq ? 3 : 1;
  const fw = fitFont(doc, ancho, font, w - 3, Math.min(base, h * 0.42), 0, base);
  if (fw >= 4.5) {
    doc.fillColor(color).font(font).fontSize(fw).text(ancho, x, y + dy, { width: w, align: 'center', lineBreak: false });
  }
  const fh = fitFont(doc, alto, font, h - 3, Math.min(base, w * 0.42), 0, base);
  if (fh >= 4.5) {
    doc.font(font).fontSize(fh);
    const tw = doc.widthOfString(alto);
    const cx = x + dx + fh * 0.5;
    const cy = y + h / 2;
    doc.save();
    doc.rotate(-90, { origin: [cx, cy] });
    doc.fillColor(color).text(alto, cx - tw / 2, cy - fh * 0.42, { lineBreak: false });
    doc.restore();
  }
}

function sketchRayado(doc, x, y, w, h, theme) {
  doc.save();
  doc.rect(x, y, w, h).fill('#ffffff');
  doc.rect(x, y, w, h).clip();
  doc.lineWidth(0.5).strokeColor(theme.waste).opacity(0.85);
  const paso = 9;
  for (let d = -h; d < w + h; d += paso) doc.moveTo(x + d, y + h).lineTo(x + d + h, y).stroke();
  doc.restore();
  doc.save();
  doc.lineWidth(0.4).strokeColor('#6a6a6a').rect(x, y, w, h).stroke();
  doc.restore();
}

function drawSketchBoard(doc, project, board, originX, originY, scale, theme) {
  const W = numberOr(project.lamina_largo_mm, 2440);
  const H = numberOr(project.lamina_ancho_mm, 1830);
  const m = numberOr(project.margen_mm, 0);
  const base = Math.max(W, H) * 0.027 * scale;                 // ≈ 66 mm de la lámina, como SketchCut
  const placements = Array.isArray(board?.placements) ? board.placements : [];
  const offcuts = board?.cutPlan?.offcuts?.length ? board.cutPlan.offcuts : [{ x: m, y: m, w: W - 2 * m, h: H - 2 * m }];

  // marco gris de la lámina; lo gris que queda entre piezas es el kerf
  doc.save();
  doc.rect(originX, originY, W * scale, H * scale).fill(theme.kerf);
  doc.lineWidth(1.8).strokeColor(theme.frame).rect(originX + 0.9, originY + 0.9, W * scale - 1.8, H * scale - 1.8).stroke();
  doc.restore();

  offcuts.forEach((r) => {
    const x = originX + r.x * scale; const y = originY + r.y * scale;
    const w = r.w * scale; const h = r.h * scale;
    sketchRayado(doc, x, y, w, h, theme);
    if (r.w >= 40 && r.h >= 40) sketchMedidas(doc, x, y, w, h, String(Math.round(r.w)), String(Math.round(r.h)), theme.waste, base * 0.8);
  });

  placements.forEach((p) => {
    const x = originX + numberOr(p.x, 0) * scale;
    const y = originY + numberOr(p.y, 0) * scale;
    const w = numberOr(p.width, 0) * scale;
    const h = numberOr(p.height, 0) * scale;
    doc.save();
    doc.lineWidth(0.7).rect(x, y, w, h).fillAndStroke(theme.pieces[colorIndexForCode(p.codigo, theme.pieces.length)], theme.pieceStroke);
    doc.restore();

    const cantos = placementCantos(p);
    ['top', 'bottom', 'left', 'right'].forEach((edge) => drawCantoEdge(doc, edge, x, y, w, h, cantos[edge], theme));

    sketchMedidas(doc, x, y, w, h, String(Math.round(numberOr(p.width))), String(Math.round(numberOr(p.height))), theme.dim, base,
      cantos.top && cantos.top !== 'NINGUNO', cantos.left && cantos.left !== 'NINGUNO');

    // "#código" abajo a la derecha; si la pieza va girada, la flechita ↻ de SketchCut a su izquierda
    const texto = `#${p.codigo || ''}${p.veta === 'FIJA' ? ' V' : ''}`;
    const fc = fitFont(doc, texto, 'Helvetica', w * (p.rotated ? 0.5 : 0.62), Math.min(base * 0.92, h * 0.4), 0, base * 0.92);
    if (fc >= 4.5) {
      const abajo = cantos.bottom && cantos.bottom !== 'NINGUNO' ? 2.6 : 1.2;
      const derecha = cantos.right && cantos.right !== 'NINGUNO' ? 4 : 2;
      doc.fillColor('#111111').font('Helvetica').fontSize(fc)
        .text(texto, x, y + h - fc * 0.95 - abajo, { width: w - derecha, align: 'right', lineBreak: false });
      if (p.rotated) {
        const r = fc * 0.3;
        const cx = x + w - derecha - doc.widthOfString(texto) - r - 3;
        const cy = y + h - abajo - fc * 0.42;
        doc.save();
        doc.lineWidth(Math.max(0.5, fc * 0.07)).strokeColor('#777777')
          .path(`M ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx} ${cy - r}`).stroke();
        doc.path(`M ${cx - r * 0.45} ${cy - r * 1.45} L ${cx + r * 0.25} ${cy - r} L ${cx - r * 0.45} ${cy - r * 0.55} Z`).fill('#777777');
        doc.restore();
      }
    }
  });
}

function drawBoardPage(doc, project, board, boardNumber, boardCount, result, mode = 'color') {
  const theme = PDF_THEMES[mode] || PDF_THEMES.color;
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const pageMargin = 16;
  const headerHeight = 54;
  const footerHeight = 40;
  const headerY = pageMargin;
  const contentY = pageMargin + headerHeight + 22;   // espacio para la cota del largo
  const footerY = pageHeight - pageMargin - footerHeight;
  const availableWidth = pageWidth - pageMargin * 2;
  const availableHeight = footerY - contentY - 8;
  const boardOuterWidth = numberOr(project.lamina_largo_mm, 2440);
  const boardOuterHeight = numberOr(project.lamina_ancho_mm, 1830);
  const scale = Math.min((availableWidth - 70) / boardOuterWidth, availableHeight / boardOuterHeight);
  const boardWidth = boardOuterWidth * scale;
  const boardHeight = boardOuterHeight * scale;
  const originX = pageMargin + (availableWidth - boardWidth) / 2;
  const originY = contentY + (availableHeight - boardHeight) / 2;
  const placements = Array.isArray(board?.placements) ? board.placements : [];
  const occupancy = boardAreaOccupancy(board, project);

  roundedPanel(doc, 0, 0, pageWidth, pageHeight, 0, theme.background);
  // Encabezado compacto: a la izquierda qué es, a la derecha los datos de esta lámina (sin montarse uno sobre otro)
  roundedPanel(doc, pageMargin, headerY, availableWidth, headerHeight, 12, theme.panel, theme.border, 1);
  const badgeW = 92;
  const badgesX = pageWidth - pageMargin - 10 - badgeW * 4 - 6 * 3;
  const titleW = badgesX - (pageMargin + 14) - 12;
  doc.fillColor(theme.accent).font('Helvetica-Bold').fontSize(7.5)
    .text(`PRODUCCIÓN · ORDEN DE CORTE · ${project.codigo || ''}`, pageMargin + 14, headerY + 8, { width: titleW, lineBreak: false, ellipsis: true });
  doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(15)
    .text(`${project.nombre || 'Despiece de producción'}${project.cliente ? ` · ${project.cliente}` : ''}`, pageMargin + 14, headerY + 18, {
      width: titleW, lineBreak: false, ellipsis: true,
    });
  doc.fillColor(theme.muted).font('Helvetica').fontSize(8.5)
    .text(`${project.material || 'Material sin definir'} · ${numberOr(project.espesor_mm, 0)} mm · Lámina ${mm(project.lamina_largo_mm)} × ${mm(project.lamina_ancho_mm)} · Medidas en mm`,
      pageMargin + 14, headerY + 37, { width: titleW, lineBreak: false, ellipsis: true });
  [
    ['HOJA', `${boardNumber} de ${boardCount}`],
    ['PIEZAS', String(placements.length)],
    ['ÁREA OCUPADA', percent(occupancy)],
    ['CORTES', `${board?.cuts?.verticalCuts?.length || 0} V · ${board?.cuts?.horizontalCuts?.length || 0} H`],
  ].forEach(([label, value], i) => {
    const bx = badgesX + i * (badgeW + 6);
    roundedPanel(doc, bx, headerY + 8, badgeW, headerHeight - 16, 8, i === 0 ? theme.accentSoft : theme.panelAlt, theme.border, 0.8);
    doc.fillColor(theme.muted).font('Helvetica').fontSize(6.5).text(label, bx + 8, headerY + 13, { width: badgeW - 16, lineBreak: false });
    doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(14).text(value, bx + 8, headerY + 23, { width: badgeW - 16, lineBreak: false, ellipsis: true });
  });

  // El tablero se dibuja igual que en SketchCut (y que la vista previa de la página)
  drawSketchBoard(doc, project, board, originX, originY, scale, theme);

  doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(11)
    .text(`${mm(project.lamina_largo_mm)} de largo`, originX + boardWidth / 2 - 80, originY - 16, { width: 160, align: 'center' })
    .text(`${mm(project.lamina_ancho_mm)}`, originX - 62, originY + boardHeight / 2 - 13, { width: 56, align: 'right' });
  doc.fillColor(theme.muted).font('Helvetica').fontSize(8)
    .text('de ancho', originX - 62, originY + boardHeight / 2 + 1, { width: 56, align: 'right' });

  // Pie compacto: cortes sugeridos a la izquierda, convención de cantos y página a la derecha
  roundedPanel(doc, pageMargin, footerY, availableWidth, footerHeight, 10, theme.footer, theme.footerStroke, 1);
  const notesW = 250;
  const cutsW = availableWidth - notesW - 36;
  [['CORTES V:', board?.cuts?.verticalCuts, 8], ['CORTES H:', board?.cuts?.horizontalCuts, 22]].forEach(([label, cuts, dy]) => {
    doc.fillColor(theme.text).font('Helvetica-Bold').fontSize(7.5).text(label, pageMargin + 12, footerY + dy, { lineBreak: false });
    doc.fillColor(theme.muted).font('Helvetica').fontSize(7.5);
    let texto = joinCutList(cuts || []);
    while (texto.length > 4 && doc.widthOfString(texto) > cutsW - 44) texto = `${texto.slice(0, texto.lastIndexOf(' ·'))} …`.replace(/ … …$/, ' …');
    doc.text(texto, pageMargin + 56, footerY + dy, { lineBreak: false });
  });
  const notesX = pageMargin + availableWidth - notesW - 12;
  doc.fillColor(theme.text).font('Helvetica').fontSize(7.5)
    .text('Canto rígido = línea continua gruesa · flexible = segmentada', notesX, footerY + 8, { width: notesW, align: 'right', lineBreak: false });
  doc.fillColor(theme.muted).font('Helvetica').fontSize(7)
    .text(`${result?.summary?.boardCount ? `${result.summary.boardCount} láminas · ${percent(result.summary.efficiencyPct)} aprovech. · ` : ''}${meters(sumBoardCuts(board))} m de corte · Página ${boardNumber}/${boardCount}`,
      notesX, footerY + 22, { width: notesW, align: 'right', lineBreak: false });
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
