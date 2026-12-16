const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const PDFDocument = require('pdfkit');
const db = require('../config/db');
const { analyzeSketchCutPdf } = require('../services/sketchcutParser');
const { buildCroppedProductionPdf } = require('../services/despieceProductionCrop');

const router = express.Router();
const pool = db.promise();
const storageDir = process.env.DESPIECES_STORAGE_DIR
  ? path.resolve(process.env.DESPIECES_STORAGE_DIR)
  : path.join(__dirname, '..', 'storage', 'despieces');

fs.mkdirSync(storageDir, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const extension = path.extname(file.originalname || '').toLowerCase();
    const isPdf = file.mimetype === 'application/pdf' || extension === '.pdf';
    if (!isPdf) {
      const error = new Error('Solo se permiten archivos PDF de SketchCut.');
      error.statusCode = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

const allowedDocumentTypes = new Set(['FACTURA_VENTA', 'VENTA_CREDITO']);

function positiveInt(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function safeString(value, maxLength = 500) {
  return String(value || '').trim().slice(0, maxLength);
}

function parseJson(value, fallback) {
  try {
    return JSON.parse(String(value || ''));
  } catch {
    return fallback;
  }
}

function getPdfLib() {
  try {
    return require('pdf-lib');
  } catch (error) {
    const missing = new Error(
      'Falta la dependencia pdf-lib. Ejecuta npm install dentro de backend.'
    );
    missing.statusCode = 500;
    missing.cause = error;
    throw missing;
  }
}

async function ensureSchema() {
  const [rows] = await pool.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN ('despieces', 'despiece_piezas', 'despiece_laminas')`
  );

  if (rows.length !== 3) {
    const error = new Error(
      'El módulo de despieces no está instalado. Ejecuta npm run migrate:despieces en backend.'
    );
    error.statusCode = 409;
    throw error;
  }
}

function normalizeDocumentType(value) {
  const type = safeString(value, 30).toUpperCase();
  return allowedDocumentTypes.has(type) ? type : null;
}

async function getInvoiceContext(connection, documentType, documentId) {
  if (documentType === 'FACTURA_VENTA') {
    const [headerRows] = await connection.query(
      `SELECT
         fc.id_factura AS documento_id,
         DATE_FORMAT(COALESCE(fc.fecha_cancelacion, fc.fecha_venta), '%Y-%m-%d') AS fecha,
         c.id_cliente,
         c.nombre AS cliente_nombre,
         c.direccion,
         c.telefono
       FROM facturas_c fc
       INNER JOIN clientes c ON c.id_cliente = fc.id_cliente
       WHERE fc.id_factura = ?
       LIMIT 1`,
      [documentId]
    );

    if (headerRows.length === 0) return null;

    const [products] = await connection.query(
      `SELECT
         fc.id_producto,
         i.nombre,
         fc.id_lote,
         fc.cantidad,
         fc.precio_venta,
         (fc.cantidad * fc.precio_venta) AS total
       FROM facturas_c fc
       INNER JOIN inventario i ON i.id_producto = fc.id_producto
       WHERE fc.id_factura = ?
       ORDER BY fc.id_codigo`,
      [documentId]
    );

    return {
      ...headerRows[0],
      documento_tipo: documentType,
      documento_nombre: 'VENTA FACTURADA',
      productos: products,
    };
  }

  const [headerRows] = await connection.query(
    `SELECT
       ff.id_factura AS documento_id,
       DATE_FORMAT(ff.fecha_venta, '%Y-%m-%d') AS fecha,
       c.id_cliente,
       c.nombre AS cliente_nombre,
       c.direccion,
       c.telefono
     FROM facturas_f ff
     INNER JOIN clientes c ON c.id_cliente = ff.id_cliente
     WHERE ff.id_factura = ?
     LIMIT 1`,
    [documentId]
  );

  if (headerRows.length === 0) return null;

  const [products] = await connection.query(
    `SELECT
       ff.id_producto,
       i.nombre,
       ff.id_lote,
       ff.cantidad,
       ff.precio_venta,
       (ff.cantidad * ff.precio_venta) AS total
     FROM facturas_f ff
     INNER JOIN inventario i ON i.id_producto = ff.id_producto
     WHERE ff.id_factura = ?
     ORDER BY ff.id_codigo`,
    [documentId]
  );

  return {
    ...headerRows[0],
    documento_tipo: documentType,
    documento_nombre: 'VENTA A CRÉDITO',
    productos: products,
  };
}

async function loadFullDespieceById(connection, idDespiece) {
  const [rows] = await connection.query(
    `SELECT *
     FROM despieces
     WHERE id_despiece = ?
     LIMIT 1`,
    [idDespiece]
  );

  if (rows.length === 0) return null;

  const [pieces] = await connection.query(
    `SELECT
       numero_pieza,
       largo,
       ancho,
       cantidad,
       rotacion,
       nombre
     FROM despiece_piezas
     WHERE id_despiece = ?
     ORDER BY numero_pieza`,
    [idDespiece]
  );

  const [boards] = await connection.query(
    `SELECT
       numero_lamina,
       pagina_pdf,
       titulo,
       descripcion,
       observaciones
     FROM despiece_laminas
     WHERE id_despiece = ?
     ORDER BY numero_lamina`,
    [idDespiece]
  );

  return {
    ...rows[0],
    tablero_largo: Number(rows[0].tablero_largo || 0) || null,
    tablero_ancho: Number(rows[0].tablero_ancho || 0) || null,
    cantidad_tableros: Number(rows[0].cantidad_tableros || 0),
    cantidad_piezas: Number(rows[0].cantidad_piezas || 0),
    total_paginas: Number(rows[0].total_paginas || 0),
    total_laminas: Number(rows[0].total_laminas || 0),
    piezas: pieces.map((piece) => ({
      ...piece,
      largo: Number(piece.largo || 0),
      ancho: Number(piece.ancho || 0),
      cantidad: Number(piece.cantidad || 0),
    })),
    laminas: boards.map((board) => ({
      ...board,
      numero_lamina: Number(board.numero_lamina),
      pagina_pdf: Number(board.pagina_pdf),
    })),
  };
}

async function loadFullDespieceByDocument(connection, type, documentId) {
  const [rows] = await connection.query(
    `SELECT id_despiece
     FROM despieces
     WHERE documento_tipo = ?
       AND documento_id = ?
     LIMIT 1`,
    [type, documentId]
  );

  if (rows.length === 0) return null;
  return loadFullDespieceById(connection, rows[0].id_despiece);
}

router.post('/analizar', upload.single('archivo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Selecciona un archivo PDF de SketchCut.',
      });
    }

    const analysis = await analyzeSketchCutPdf(
      req.file.buffer,
      req.file.originalname
    );

    return res.json({ success: true, analisis: analysis });
  } catch (error) {
    console.error('Error analizando PDF de SketchCut:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'No se pudo analizar el PDF.',
    });
  }
});

router.post('/', upload.single('archivo'), async (req, res) => {
  let connection;
  let newStoredPath = null;
  let oldStoredPath = null;

  try {
    await ensureSchema();

    const documentType = normalizeDocumentType(req.body.documento_tipo);
    const documentId = positiveInt(req.body.documento_id);

    if (!documentType || !documentId) {
      return res.status(400).json({
        success: false,
        message: 'El tipo y el número de factura son obligatorios.',
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Adjunta el PDF original de SketchCut.',
      });
    }

    const analysis = await analyzeSketchCutPdf(
      req.file.buffer,
      req.file.originalname
    );

    if (analysis.laminas.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No se detectaron planos de corte dentro del PDF.',
        analisis: analysis,
      });
    }

    const descriptions = parseJson(req.body.laminas_json, []);
    const descriptionMap = new Map(
      (Array.isArray(descriptions) ? descriptions : []).map((item) => [
        Number(item.numero_lamina),
        {
          descripcion: safeString(item.descripcion, 500),
          observaciones: safeString(item.observaciones, 1000),
        },
      ])
    );

    const storedFile = `${Date.now()}_${crypto.randomUUID()}.pdf`;
    newStoredPath = path.join(storageDir, storedFile);
    await fs.promises.writeFile(newStoredPath, req.file.buffer, { flag: 'wx' });

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const invoice = await getInvoiceContext(connection, documentType, documentId);
    if (!invoice) {
      const error = new Error(
        `No existe la factura #${documentId}. Guarda primero la venta y vuelve a intentar.`
      );
      error.statusCode = 404;
      throw error;
    }

    const [existingRows] = await connection.query(
      `SELECT id_despiece, archivo_guardado
       FROM despieces
       WHERE documento_tipo = ?
         AND documento_id = ?
       LIMIT 1
       FOR UPDATE`,
      [documentType, documentId]
    );

    if (existingRows.length > 0) {
      oldStoredPath = path.join(storageDir, path.basename(existingRows[0].archivo_guardado));
      await connection.query(
        `DELETE FROM despieces WHERE id_despiece = ?`,
        [existingRows[0].id_despiece]
      );
    }

    const material = safeString(req.body.material || analysis.material, 150);
    const thickness = safeString(req.body.espesor || analysis.espesor, 80);
    const generalDescription = safeString(req.body.descripcion_general, 500);

    const [insertResult] = await connection.query(
      `INSERT INTO despieces
        (
          documento_tipo,
          documento_id,
          archivo_original,
          archivo_guardado,
          material,
          espesor,
          tablero_largo,
          tablero_ancho,
          cantidad_tableros,
          cantidad_piezas,
          total_paginas,
          total_laminas,
          descripcion_general,
          analisis_json,
          creado_por
        )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        documentType,
        documentId,
        path.basename(req.file.originalname || 'sketchcut.pdf'),
        storedFile,
        material || null,
        thickness || null,
        analysis.tablero_largo,
        analysis.tablero_ancho,
        analysis.cantidad_tableros,
        analysis.cantidad_piezas,
        analysis.total_paginas,
        analysis.laminas.length,
        generalDescription || null,
        JSON.stringify(analysis),
        positiveInt(req.user?.id_usuario),
      ]
    );

    const idDespiece = Number(insertResult.insertId);

    if (analysis.piezas.length > 0) {
      const pieceValues = analysis.piezas.map((piece) => [
        idDespiece,
        piece.numero_pieza,
        piece.largo,
        piece.ancho,
        piece.cantidad,
        piece.rotacion,
        safeString(piece.nombre, 255) || null,
      ]);

      await connection.query(
        `INSERT INTO despiece_piezas
          (
            id_despiece,
            numero_pieza,
            largo,
            ancho,
            cantidad,
            rotacion,
            nombre
          )
         VALUES ?`,
        [pieceValues]
      );
    }

    const boardValues = analysis.laminas.map((board) => {
      const custom = descriptionMap.get(Number(board.numero_lamina)) || {};
      return [
        idDespiece,
        board.numero_lamina,
        board.pagina_pdf,
        safeString(board.titulo, 255) || null,
        custom.descripcion || generalDescription || invoice.cliente_nombre || null,
        custom.observaciones || null,
      ];
    });

    await connection.query(
      `INSERT INTO despiece_laminas
        (
          id_despiece,
          numero_lamina,
          pagina_pdf,
          titulo,
          descripcion,
          observaciones
        )
       VALUES ?`,
      [boardValues]
    );

    await connection.commit();

    if (oldStoredPath && oldStoredPath !== newStoredPath) {
      await fs.promises.unlink(oldStoredPath).catch(() => {});
    }

    const saved = await loadFullDespieceById(connection, idDespiece);

    return res.status(201).json({
      success: true,
      message: `Despiece guardado para la factura #${documentId}.`,
      despiece: saved,
      advertencias: analysis.advertencias,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    if (newStoredPath) await fs.promises.unlink(newStoredPath).catch(() => {});

    console.error('Error guardando despiece:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.sqlMessage || error.message || 'No se pudo guardar el despiece.',
    });
  } finally {
    connection?.release();
  }
});


router.get('/documento/:type/:documentId', async (req, res) => {
  try {
    await ensureSchema();
    const type = normalizeDocumentType(req.params.type);
    const documentId = positiveInt(req.params.documentId);

    if (!type || !documentId) {
      return res.status(400).json({ success: false, message: 'Documento inválido.' });
    }

    const despiece = await loadFullDespieceByDocument(pool, type, documentId);
    if (!despiece) {
      return res.status(404).json({ success: false, message: 'La factura no tiene despiece.' });
    }

    return res.json({ success: true, despiece });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.sqlMessage || error.message || 'Error consultando despiece.',
    });
  }
});

router.get('/:id/original', async (req, res) => {
  try {
    await ensureSchema();
    const id = positiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'ID inválido.' });

    const despiece = await loadFullDespieceById(pool, id);
    if (!despiece) return res.status(404).json({ success: false, message: 'Despiece no encontrado.' });

    const filePath = path.join(storageDir, path.basename(despiece.archivo_guardado));
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'El PDF original no está disponible.' });
    }

    return res.sendFile(filePath, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${path.basename(despiece.archivo_original)}"`,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error abriendo el PDF original.',
    });
  }
});

function formatMoney(value) {
  return Number(value || 0).toLocaleString('es-CO', {
    maximumFractionDigits: 0,
  });
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('es-CO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function drawClientHeader(doc, invoice, despiece, title) {
  doc.font('Helvetica-Bold').fontSize(15).text('AGLO CANTOS', 40, 32);
  doc.font('Helvetica').fontSize(8).text('Sistema STR · Documento generado automáticamente', 40, 51);

  doc.roundedRect(372, 28, 180, 72, 5).stroke();
  doc.font('Helvetica-Bold').fontSize(11).text(title, 384, 39, {
    width: 156,
    align: 'center',
  });
  doc.font('Helvetica').fontSize(9).text(`Factura No. ${invoice.documento_id}`, 384, 62, {
    width: 156,
    align: 'center',
  });
  doc.text(`Fecha: ${invoice.fecha || ''}`, 384, 78, {
    width: 156,
    align: 'center',
  });

  doc.moveTo(40, 112).lineTo(552, 112).stroke();
  doc.font('Helvetica-Bold').fontSize(10).text('CLIENTE', 40, 124);
  doc.font('Helvetica').fontSize(9);
  doc.text(`Nombre: ${invoice.cliente_nombre || ''}`, 40, 142);
  doc.text(`Identificación interna: ${invoice.id_cliente || ''}`, 40, 157);
  doc.text(`Dirección: ${invoice.direccion || ''}`, 40, 172, { width: 320 });
  doc.text(`Teléfono: ${invoice.telefono || ''}`, 365, 142, { width: 185 });
  doc.text(`Tipo: ${invoice.documento_nombre}`, 365, 157, { width: 185 });
  doc.text(
    `Lámina: ${despiece.tablero_largo || '—'} × ${despiece.tablero_ancho || '—'} mm`,
    365,
    172,
    { width: 185 }
  );
}

function ensurePdfSpace(doc, y, required, headerCallback) {
  if (y + required <= 785) return y;
  doc.addPage();
  if (headerCallback) {
    const nextY = headerCallback();
    if (Number.isFinite(nextY)) return nextY;
  }
  return 52;
}

router.get('/:id/pdf/cliente', async (req, res) => {
  let connection;
  try {
    await ensureSchema();
    const id = positiveInt(req.params.id);
    if (!id) return res.status(400).send('ID de despiece inválido.');

    connection = await pool.getConnection();
    const despiece = await loadFullDespieceById(connection, id);
    if (!despiece) return res.status(404).send('Despiece no encontrado.');

    const invoice = await getInvoiceContext(
      connection,
      despiece.documento_tipo,
      Number(despiece.documento_id)
    );
    if (!invoice) return res.status(404).send('Factura asociada no encontrada.');

    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="factura_${invoice.documento_id}_con_piezas.pdf"`
    );
    doc.pipe(res);

    drawClientHeader(
      doc,
      invoice,
      despiece,
      invoice.documento_tipo === 'VENTA_CREDITO'
        ? 'COMPROBANTE DE VENTA A CRÉDITO'
        : 'FACTURA DE VENTA'
    );

    let y = 215;
    doc.font('Helvetica-Bold').fontSize(10).text('PRODUCTOS FACTURADOS', 40, y);
    y += 18;

    const drawProductColumns = () => {
      doc.font('Helvetica-Bold').fontSize(8);
      doc.rect(40, y, 512, 20).stroke();
      doc.text('Producto', 45, y + 6, { width: 210 });
      doc.text('Lote', 260, y + 6, { width: 45, align: 'center' });
      doc.text('Cant.', 310, y + 6, { width: 50, align: 'right' });
      doc.text('V. unitario', 365, y + 6, { width: 80, align: 'right' });
      doc.text('Total', 450, y + 6, { width: 95, align: 'right' });
      y += 20;
    };

    drawProductColumns();
    let invoiceTotal = 0;
    doc.font('Helvetica').fontSize(8);

    for (const product of invoice.productos) {
      y = ensurePdfSpace(doc, y, 23, () => {
        doc.font('Helvetica-Bold').fontSize(10).text('PRODUCTOS FACTURADOS (continuación)', 40, 32);
        y = 52;
        drawProductColumns();
        return y;
      });
      const total = Number(product.total || 0);
      invoiceTotal += total;
      doc.rect(40, y, 512, 21).stroke();
      doc.text(product.nombre || '', 45, y + 6, { width: 210, ellipsis: true });
      doc.text(String(product.id_lote || ''), 260, y + 6, { width: 45, align: 'center' });
      doc.text(formatNumber(product.cantidad), 310, y + 6, { width: 50, align: 'right' });
      doc.text(formatMoney(product.precio_venta), 365, y + 6, { width: 80, align: 'right' });
      doc.text(formatMoney(total), 450, y + 6, { width: 95, align: 'right' });
      y += 21;
    }

    y += 10;
    doc.font('Helvetica-Bold').fontSize(10).text(
      `TOTAL FACTURA: $ ${formatMoney(invoiceTotal)}`,
      340,
      y,
      { width: 212, align: 'right' }
    );
    y += 30;

    y = ensurePdfSpace(doc, y, 70);
    doc.font('Helvetica-Bold').fontSize(10).text('PIEZAS ENVIADAS A CORTE', 40, y);
    y += 18;
    doc.font('Helvetica').fontSize(9);
    doc.text(`Material: ${despiece.material || 'No especificado'}`, 40, y);
    doc.text(`Espesor: ${despiece.espesor || 'No especificado'}`, 310, y);
    y += 15;
    doc.text(`Cantidad de láminas: ${despiece.total_laminas}`, 40, y);
    doc.text(`Cantidad total de piezas: ${formatNumber(despiece.cantidad_piezas)}`, 310, y);
    y += 15;
    doc.text(`Descripción: ${despiece.descripcion_general || 'Sin observación general'}`, 40, y, {
      width: 512,
    });
    y += 30;

    const drawPieceColumns = () => {
      doc.font('Helvetica-Bold').fontSize(8);
      doc.rect(40, y, 512, 20).stroke();
      doc.text('#', 45, y + 6, { width: 30, align: 'center' });
      doc.text('Largo (mm)', 80, y + 6, { width: 90, align: 'right' });
      doc.text('Ancho (mm)', 175, y + 6, { width: 90, align: 'right' });
      doc.text('Cantidad', 270, y + 6, { width: 70, align: 'right' });
      doc.text('Rotación', 350, y + 6, { width: 65, align: 'center' });
      doc.text('Nombre / referencia', 420, y + 6, { width: 125 });
      y += 20;
    };

    doc.font('Helvetica-Bold').fontSize(10).text('LISTA COMPLETA DE MEDIDAS', 40, y);
    y += 18;
    drawPieceColumns();

    for (const piece of despiece.piezas) {
      y = ensurePdfSpace(doc, y, 21, () => {
        doc.font('Helvetica-Bold').fontSize(10).text('LISTA DE CORTES (continuación)', 40, 32);
        y = 52;
        drawPieceColumns();
        return y;
      });
      doc.font('Helvetica').fontSize(8);
      doc.rect(40, y, 512, 20).stroke();
      doc.text(String(piece.numero_pieza), 45, y + 6, { width: 30, align: 'center' });
      doc.text(formatNumber(piece.largo), 80, y + 6, { width: 90, align: 'right' });
      doc.text(formatNumber(piece.ancho), 175, y + 6, { width: 90, align: 'right' });
      doc.text(formatNumber(piece.cantidad), 270, y + 6, { width: 70, align: 'right' });
      doc.text(piece.rotacion || 'NO', 350, y + 6, { width: 65, align: 'center' });
      doc.text(piece.nombre || '', 420, y + 6, { width: 125, ellipsis: true });
      y += 20;
    }

    y = ensurePdfSpace(doc, y, 75);
    y += 28;
    doc.font('Helvetica').fontSize(9);
    doc.text('Firma cliente: ______________________________', 40, y);
    doc.text('Firma responsable: ______________________________', 305, y);
    y += 35;
    doc.fontSize(7).text(
      'Este documento conserva la lista de medidas extraída del PDF de SketchCut asociado a la factura.',
      40,
      y,
      { width: 512, align: 'center' }
    );

    const range = doc.bufferedPageRange();
    for (let pageIndex = 0; pageIndex < range.count; pageIndex += 1) {
      doc.switchToPage(pageIndex);
      doc.font('Helvetica').fontSize(7).text(
        `Página ${pageIndex + 1} de ${range.count}`,
        40,
        806,
        { width: 512, align: 'right' }
      );
    }

    doc.end();
  } catch (error) {
    console.error('Error generando factura con medidas:', error);
    if (!res.headersSent) {
      return res.status(error.statusCode || 500).send(error.message || 'Error generando PDF.');
    }
    return res.end();
  } finally {
    connection?.release();
  }
});

function truncateText(text, maxLength) {
  const value = String(text || '').trim();
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(0, maxLength - 1))}…`;
}

router.get('/:id/pdf/produccion', async (req, res) => {
  let connection;

  try {
    await ensureSchema();

    const id = positiveInt(req.params.id);

    if (!id) {
      return res.status(400).send('ID de despiece invalido.');
    }

    connection = await pool.getConnection();

    const despiece = await loadFullDespieceById(
      connection,
      id
    );

    if (!despiece) {
      return res.status(404).send('Despiece no encontrado.');
    }

    const invoice = await getInvoiceContext(
      connection,
      despiece.documento_tipo,
      Number(despiece.documento_id)
    );

    if (!invoice) {
      return res
        .status(404)
        .send('Factura asociada no encontrada.');
    }

    const originalPath = path.join(
      storageDir,
      path.basename(despiece.archivo_guardado)
    );

    const pdfBuffer = await buildCroppedProductionPdf({
      originalPath,
      boards: despiece.laminas,
      invoice,
      despiece,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="orden_corte_${invoice.documento_id}.pdf"`
    );

    return res.end(pdfBuffer);
  } catch (error) {
    console.error(
      'Error generando orden de corte recortada:',
      error
    );

    if (!res.headersSent) {
      return res
        .status(error.statusCode || 500)
        .send(
          error.message ||
          'Error generando orden de corte.'
        );
    }

    return res.end();
  } finally {
    connection?.release();
  }
});
router.delete('/:id', async (req, res) => {
  let connection;
  try {
    await ensureSchema();
    const id = positiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'ID inválido.' });

    connection = await pool.getConnection();
    await connection.beginTransaction();
    const despiece = await loadFullDespieceById(connection, id);
    if (!despiece) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Despiece no encontrado.' });
    }

    await connection.query('DELETE FROM despieces WHERE id_despiece = ?', [id]);
    await connection.commit();
    await fs.promises
      .unlink(path.join(storageDir, path.basename(despiece.archivo_guardado)))
      .catch(() => {});

    return res.json({ success: true, message: 'Despiece eliminado.' });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.sqlMessage || error.message || 'Error eliminando despiece.',
    });
  } finally {
    connection?.release();
  }
});

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message:
        error.code === 'LIMIT_FILE_SIZE'
          ? 'El PDF supera el límite de 30 MB.'
          : error.message,
    });
  }

  if (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message || 'Archivo inválido.',
    });
  }

  return next();
});

module.exports = router;
