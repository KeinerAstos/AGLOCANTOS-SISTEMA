const express = require('express');
const router = express.Router();
const db = require('../config/db');

const pool = db.promise();

function positiveInt(value, fallback = null) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) return fallback;
  return number;
}

function decimal(value, fallback = null) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return number;
}

async function ensureSchema() {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN (
         'bodegas',
         'existencias_bodega',
         'traslados_bodega',
         'traslado_bodega_detalle',
         'movimientos_inventario'
       )`
  );

  if (Number(rows[0]?.total || 0) < 5) {
    const error = new Error(
      'La estructura de bodegas no está instalada. Ejecuta la migración.'
    );
    error.statusCode = 409;
    throw error;
  }
}

async function getTransfer(idTransfer, connection = pool, forUpdate = false) {
  const [rows] = await connection.query(
    `SELECT
       t.id_traslado,
       t.codigo,
       t.id_bodega_origen,
       bo.nombre AS bodega_origen,
       t.id_bodega_destino,
       bd.nombre AS bodega_destino,
       t.estado,
       DATE_FORMAT(t.fecha_traslado, '%Y-%m-%d') AS fecha_traslado,
       DATE_FORMAT(t.fecha_envio, '%Y-%m-%d %H:%i:%s') AS fecha_envio,
       DATE_FORMAT(t.fecha_recepcion, '%Y-%m-%d %H:%i:%s') AS fecha_recepcion,
       t.responsable_envio,
       t.responsable_recibo,
       t.observacion,
       DATE_FORMAT(t.fecha_creacion, '%Y-%m-%d %H:%i:%s') AS fecha_creacion
     FROM traslados_bodega t
     INNER JOIN bodegas bo ON bo.id_bodega = t.id_bodega_origen
     INNER JOIN bodegas bd ON bd.id_bodega = t.id_bodega_destino
     WHERE t.id_traslado = ?
     LIMIT 1
     ${forUpdate ? 'FOR UPDATE' : ''}`,
    [idTransfer]
  );

  return rows[0] || null;
}

async function getTransferDetails(idTransfer, connection = pool, forUpdate = false) {
  const [rows] = await connection.query(
    `SELECT
       d.id_detalle,
       d.id_traslado,
       d.id_producto,
       i.nombre AS producto,
       d.id_lote,
       l.precio_compra,
       d.cantidad,
       eo.cantidad_actual AS stock_origen_actual,
       ed.cantidad_actual AS stock_destino_actual
     FROM traslado_bodega_detalle d
     INNER JOIN traslados_bodega t ON t.id_traslado = d.id_traslado
     INNER JOIN inventario i ON i.id_producto = d.id_producto
     INNER JOIN lotes l ON l.id_lote = d.id_lote
     LEFT JOIN existencias_bodega eo
       ON eo.id_bodega = t.id_bodega_origen
      AND eo.id_lote = d.id_lote
     LEFT JOIN existencias_bodega ed
       ON ed.id_bodega = t.id_bodega_destino
      AND ed.id_lote = d.id_lote
     WHERE d.id_traslado = ?
     ORDER BY d.id_detalle
     ${forUpdate ? 'FOR UPDATE' : ''}`,
    [idTransfer]
  );

  return rows;
}

router.get('/', async (req, res) => {
  try {
    await ensureSchema();

    const page = Math.max(positiveInt(req.query.page, 1), 1);
    const limit = Math.min(Math.max(positiveInt(req.query.limit, 15), 1), 100);
    const offset = (page - 1) * limit;
    const estado = String(req.query.estado || '').trim().toUpperCase();
    const idBodega = positiveInt(req.query.id_bodega);
    const q = String(req.query.q || '').trim();

    const conditions = [];
    const params = [];

    if (['BORRADOR', 'ENVIADO', 'RECIBIDO', 'CANCELADO'].includes(estado)) {
      conditions.push('t.estado = ?');
      params.push(estado);
    }

    if (idBodega) {
      conditions.push(
        '(t.id_bodega_origen = ? OR t.id_bodega_destino = ?)'
      );
      params.push(idBodega, idBodega);
    }

    if (q) {
      conditions.push(
        `(CAST(t.id_traslado AS CHAR) LIKE ?
          OR t.codigo LIKE ?
          OR bo.nombre LIKE ?
          OR bd.nombre LIKE ?)`
      );
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const whereSql = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM traslados_bodega t
       INNER JOIN bodegas bo ON bo.id_bodega = t.id_bodega_origen
       INNER JOIN bodegas bd ON bd.id_bodega = t.id_bodega_destino
       ${whereSql}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT
         t.id_traslado,
         t.codigo,
         t.id_bodega_origen,
         bo.nombre AS bodega_origen,
         t.id_bodega_destino,
         bd.nombre AS bodega_destino,
         t.estado,
         DATE_FORMAT(t.fecha_traslado, '%Y-%m-%d') AS fecha_traslado,
         DATE_FORMAT(t.fecha_envio, '%Y-%m-%d %H:%i:%s') AS fecha_envio,
         DATE_FORMAT(t.fecha_recepcion, '%Y-%m-%d %H:%i:%s') AS fecha_recepcion,
         t.responsable_envio,
         t.responsable_recibo,
         t.observacion,
         COUNT(d.id_detalle) AS items,
         COALESCE(SUM(d.cantidad), 0) AS unidades
       FROM traslados_bodega t
       INNER JOIN bodegas bo ON bo.id_bodega = t.id_bodega_origen
       INNER JOIN bodegas bd ON bd.id_bodega = t.id_bodega_destino
       LEFT JOIN traslado_bodega_detalle d ON d.id_traslado = t.id_traslado
       ${whereSql}
       GROUP BY
         t.id_traslado,
         t.codigo,
         t.id_bodega_origen,
         bo.nombre,
         t.id_bodega_destino,
         bd.nombre,
         t.estado,
         t.fecha_traslado,
         t.fecha_envio,
         t.fecha_recepcion,
         t.responsable_envio,
         t.responsable_recibo,
         t.observacion
       ORDER BY t.id_traslado DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const totalRows = Number(countRows[0]?.total || 0);

    return res.json({
      success: true,
      page,
      limit,
      totalRows,
      totalPages: Math.max(Math.ceil(totalRows / limit), 1),
      items: rows.map((row) => ({
        ...row,
        id_traslado: Number(row.id_traslado),
        id_bodega_origen: Number(row.id_bodega_origen),
        id_bodega_destino: Number(row.id_bodega_destino),
        items: Number(row.items || 0),
        unidades: Number(row.unidades || 0),
      })),
    });
  } catch (error) {
    console.error('Error listando traslados:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error listando traslados',
    });
  }
});

router.get('/productos', async (req, res) => {
  try {
    await ensureSchema();

    const idBodega = positiveInt(req.query.id_bodega);
    const q = String(req.query.q || '').trim();

    if (!idBodega) {
      return res.status(400).json({
        success: false,
        message: 'Selecciona la bodega de origen.',
      });
    }

    if (q.length < 1) {
      return res.json([]);
    }

    const like = `%${q.toLowerCase()}%`;

    const [rows] = await pool.query(
      `SELECT
         i.id_producto,
         i.nombre,
         COUNT(DISTINCT CASE WHEN eb.cantidad_actual > 0 THEN eb.id_lote END)
           AS lotes_disponibles,
         COALESCE(SUM(CASE WHEN eb.cantidad_actual > 0 THEN eb.cantidad_actual ELSE 0 END), 0)
           AS stock
       FROM inventario i
       INNER JOIN lotes l ON l.id_producto = i.id_producto
       INNER JOIN existencias_bodega eb
         ON eb.id_lote = l.id_lote
        AND eb.id_bodega = ?
       WHERE
         (LOWER(i.nombre) LIKE ? OR CAST(i.id_producto AS CHAR) LIKE ?)
       GROUP BY i.id_producto, i.nombre
       HAVING stock > 0
       ORDER BY i.nombre
       LIMIT 20`,
      [idBodega, like, like]
    );

    return res.json(
      rows.map((row) => ({
        id_producto: Number(row.id_producto),
        nombre: row.nombre,
        lotes_disponibles: Number(row.lotes_disponibles || 0),
        stock: Number(row.stock || 0),
      }))
    );
  } catch (error) {
    console.error('Error buscando productos para traslado:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error buscando productos',
    });
  }
});

router.get('/lotes/:idProducto', async (req, res) => {
  try {
    await ensureSchema();

    const idProducto = positiveInt(req.params.idProducto);
    const idBodega = positiveInt(req.query.id_bodega);

    if (!idProducto || !idBodega) {
      return res.status(400).json({
        success: false,
        message: 'Producto o bodega inválidos.',
      });
    }

    const [rows] = await pool.query(
      `SELECT
         l.id_lote,
         l.id_producto,
         l.id_compra,
         l.precio_compra,
         DATE_FORMAT(l.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso,
         eb.cantidad_actual
       FROM lotes l
       INNER JOIN existencias_bodega eb
         ON eb.id_lote = l.id_lote
        AND eb.id_bodega = ?
       WHERE l.id_producto = ?
         AND eb.cantidad_actual > 0
       ORDER BY l.fecha_ingreso, l.id_lote`,
      [idBodega, idProducto]
    );

    return res.json(
      rows.map((row) => ({
        ...row,
        id_lote: Number(row.id_lote),
        id_producto: Number(row.id_producto),
        precio_compra: Number(row.precio_compra || 0),
        cantidad_actual: Number(row.cantidad_actual || 0),
      }))
    );
  } catch (error) {
    console.error('Error cargando lotes para traslado:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando lotes',
    });
  }
});

router.get('/:id', async (req, res) => {
  try {
    await ensureSchema();

    const idTransfer = positiveInt(req.params.id);
    if (!idTransfer) {
      return res.status(400).json({
        success: false,
        message: 'Traslado inválido.',
      });
    }

    const transfer = await getTransfer(idTransfer);
    if (!transfer) {
      return res.status(404).json({
        success: false,
        message: 'El traslado no existe.',
      });
    }

    const details = await getTransferDetails(idTransfer);

    return res.json({
      success: true,
      item: {
        ...transfer,
        id_traslado: Number(transfer.id_traslado),
        id_bodega_origen: Number(transfer.id_bodega_origen),
        id_bodega_destino: Number(transfer.id_bodega_destino),
        detalles: details.map((row) => ({
          ...row,
          id_detalle: Number(row.id_detalle),
          id_traslado: Number(row.id_traslado),
          id_producto: Number(row.id_producto),
          id_lote: Number(row.id_lote),
          precio_compra: Number(row.precio_compra || 0),
          cantidad: Number(row.cantidad || 0),
          stock_origen_actual: Number(row.stock_origen_actual || 0),
          stock_destino_actual: Number(row.stock_destino_actual || 0),
        })),
      },
    });
  } catch (error) {
    console.error('Error cargando traslado:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando traslado',
    });
  }
});

router.post('/', async (req, res) => {
  const idOrigin = positiveInt(req.body.id_bodega_origen);
  const idDestination = positiveInt(req.body.id_bodega_destino);
  const date = String(req.body.fecha_traslado || '').trim();
  const observation = String(req.body.observacion || '').trim() || null;
  const items = Array.isArray(req.body.items) ? req.body.items : [];

  if (!idOrigin || !idDestination || idOrigin === idDestination) {
    return res.status(400).json({
      success: false,
      message: 'Selecciona bodegas de origen y destino diferentes.',
    });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({
      success: false,
      message: 'La fecha del traslado es obligatoria.',
    });
  }

  if (items.length === 0 || items.length > 200) {
    return res.status(400).json({
      success: false,
      message: 'Agrega entre 1 y 200 líneas al traslado.',
    });
  }

  const normalized = [];
  const grouped = new Map();

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index] || {};
    const idProduct = positiveInt(item.id_producto);
    const idLot = positiveInt(item.id_lote);
    const quantity = decimal(item.cantidad);

    if (!idProduct || !idLot || quantity == null || quantity <= 0) {
      return res.status(400).json({
        success: false,
        message: `La fila ${index + 1} tiene datos inválidos.`,
      });
    }

    const key = String(idLot);
    if (!grouped.has(key)) {
      grouped.set(key, {
        id_producto: idProduct,
        id_lote: idLot,
        cantidad: quantity,
      });
    } else {
      grouped.get(key).cantidad += quantity;
    }
  }

  normalized.push(...grouped.values());

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [warehouses] = await connection.query(
      `SELECT id_bodega, activa
       FROM bodegas
       WHERE id_bodega IN (?, ?)
       FOR UPDATE`,
      [idOrigin, idDestination]
    );

    if (
      warehouses.length !== 2 ||
      warehouses.some((row) => !Number(row.activa))
    ) {
      throw Object.assign(
        new Error('Una de las bodegas no existe o está inactiva.'),
        { statusCode: 400 }
      );
    }

    for (const item of normalized) {
      const [rows] = await connection.query(
        `SELECT
           l.id_producto,
           COALESCE(eb.cantidad_actual, 0) AS disponible
         FROM lotes l
         LEFT JOIN existencias_bodega eb
           ON eb.id_lote = l.id_lote
          AND eb.id_bodega = ?
         WHERE l.id_lote = ?
         LIMIT 1
         FOR UPDATE`,
        [idOrigin, item.id_lote]
      );

      if (rows.length === 0 || Number(rows[0].id_producto) !== item.id_producto) {
        throw Object.assign(
          new Error(`El lote ${item.id_lote} no corresponde al producto.`),
          { statusCode: 400 }
        );
      }

      if (item.cantidad > Number(rows[0].disponible || 0)) {
        throw Object.assign(
          new Error(
            `Stock insuficiente en el lote ${item.id_lote}. Disponible: ${Number(
              rows[0].disponible || 0
            )}.`
          ),
          { statusCode: 400 }
        );
      }
    }

    const [insertResult] = await connection.query(
      `INSERT INTO traslados_bodega
        (
          id_bodega_origen,
          id_bodega_destino,
          estado,
          fecha_traslado,
          id_usuario_crea,
          observacion
        )
       VALUES (?, ?, 'BORRADOR', ?, ?, ?)`,
      [
        idOrigin,
        idDestination,
        date,
        req.user?.id_usuario || null,
        observation,
      ]
    );

    const idTransfer = Number(insertResult.insertId);
    const code = `TR-${String(idTransfer).padStart(6, '0')}`;

    await connection.query(
      `UPDATE traslados_bodega
       SET codigo = ?
       WHERE id_traslado = ?`,
      [code, idTransfer]
    );

    const values = normalized.map((item) => [
      idTransfer,
      item.id_producto,
      item.id_lote,
      item.cantidad,
    ]);

    await connection.query(
      `INSERT INTO traslado_bodega_detalle
        (id_traslado, id_producto, id_lote, cantidad)
       VALUES ?`,
      [values]
    );

    await connection.commit();

    return res.status(201).json({
      success: true,
      message: `Traslado ${code} creado como borrador.`,
      id_traslado: idTransfer,
      codigo: code,
    });
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(() => {});
    }

    console.error('Error creando traslado:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error creando traslado',
    });
  } finally {
    connection?.release();
  }
});

router.post('/:id/enviar', async (req, res) => {
  const idTransfer = positiveInt(req.params.id);
  const responsible = String(req.body.responsable || '').trim() || null;

  if (!idTransfer) {
    return res.status(400).json({
      success: false,
      message: 'Traslado inválido.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const transfer = await getTransfer(idTransfer, connection, true);
    if (!transfer) {
      throw Object.assign(new Error('El traslado no existe.'), {
        statusCode: 404,
      });
    }

    if (transfer.estado !== 'BORRADOR') {
      throw Object.assign(
        new Error('Solo los traslados en borrador pueden enviarse.'),
        { statusCode: 409 }
      );
    }

    const details = await getTransferDetails(idTransfer, connection, true);
    if (details.length === 0) {
      throw Object.assign(new Error('El traslado no tiene productos.'), {
        statusCode: 400,
      });
    }

    for (const item of details) {
      const [stocks] = await connection.query(
        `SELECT cantidad_actual
         FROM existencias_bodega
         WHERE id_bodega = ?
           AND id_lote = ?
         LIMIT 1
         FOR UPDATE`,
        [transfer.id_bodega_origen, item.id_lote]
      );

      const available = Number(stocks[0]?.cantidad_actual || 0);
      const quantity = Number(item.cantidad || 0);

      if (quantity > available) {
        throw Object.assign(
          new Error(
            `Stock insuficiente para ${item.producto}, lote ${item.id_lote}. Disponible: ${available}.`
          ),
          { statusCode: 400 }
        );
      }
    }

    for (const item of details) {
      const quantity = Number(item.cantidad || 0);

      await connection.query(
        `UPDATE existencias_bodega
         SET cantidad_actual = cantidad_actual - ?,
             saldo_historico = 0
         WHERE id_bodega = ?
           AND id_lote = ?`,
        [quantity, transfer.id_bodega_origen, item.id_lote]
      );

      const [stockRows] = await connection.query(
        `SELECT cantidad_actual
         FROM existencias_bodega
         WHERE id_bodega = ?
           AND id_lote = ?`,
        [transfer.id_bodega_origen, item.id_lote]
      );

      await connection.query(
        `INSERT INTO movimientos_inventario
          (
            tipo,
            id_bodega_origen,
            id_bodega_destino,
            id_producto,
            id_lote,
            cantidad,
            referencia_tipo,
            referencia_id,
            id_usuario,
            observacion,
            saldo_resultante
          )
         VALUES
          ('TRASLADO_SALIDA', ?, ?, ?, ?, ?, 'TRASLADO', ?, ?, ?, ?)`,
        [
          transfer.id_bodega_origen,
          transfer.id_bodega_destino,
          item.id_producto,
          item.id_lote,
          quantity,
          String(idTransfer),
          req.user?.id_usuario || null,
          transfer.observacion || 'Mercancía enviada',
          Number(stockRows[0]?.cantidad_actual || 0),
        ]
      );
    }

    await connection.query(
      `UPDATE traslados_bodega
       SET estado = 'ENVIADO',
           fecha_envio = NOW(),
           id_usuario_envia = ?,
           responsable_envio = ?
       WHERE id_traslado = ?`,
      [req.user?.id_usuario || null, responsible, idTransfer]
    );

    await connection.commit();

    return res.json({
      success: true,
      message: `Traslado ${transfer.codigo} marcado como enviado.`,
    });
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(() => {});
    }

    console.error('Error enviando traslado:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error enviando traslado',
    });
  } finally {
    connection?.release();
  }
});

router.post('/:id/recibir', async (req, res) => {
  const idTransfer = positiveInt(req.params.id);
  const responsible = String(req.body.responsable || '').trim() || null;

  if (!idTransfer) {
    return res.status(400).json({
      success: false,
      message: 'Traslado inválido.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const transfer = await getTransfer(idTransfer, connection, true);
    if (!transfer) {
      throw Object.assign(new Error('El traslado no existe.'), {
        statusCode: 404,
      });
    }

    if (transfer.estado !== 'ENVIADO') {
      throw Object.assign(
        new Error('Solo los traslados enviados pueden recibirse.'),
        { statusCode: 409 }
      );
    }

    const details = await getTransferDetails(idTransfer, connection, true);

    for (const item of details) {
      const quantity = Number(item.cantidad || 0);

      await connection.query(
        `INSERT INTO existencias_bodega
          (id_bodega, id_lote, cantidad_actual, saldo_historico)
         VALUES (?, ?, ?, 0)
         ON DUPLICATE KEY UPDATE
           cantidad_actual = cantidad_actual + VALUES(cantidad_actual),
           saldo_historico = 0`,
        [transfer.id_bodega_destino, item.id_lote, quantity]
      );

      const [stockRows] = await connection.query(
        `SELECT cantidad_actual
         FROM existencias_bodega
         WHERE id_bodega = ?
           AND id_lote = ?`,
        [transfer.id_bodega_destino, item.id_lote]
      );

      await connection.query(
        `INSERT INTO movimientos_inventario
          (
            tipo,
            id_bodega_origen,
            id_bodega_destino,
            id_producto,
            id_lote,
            cantidad,
            referencia_tipo,
            referencia_id,
            id_usuario,
            observacion,
            saldo_resultante
          )
         VALUES
          ('TRASLADO_ENTRADA', ?, ?, ?, ?, ?, 'TRASLADO', ?, ?, ?, ?)`,
        [
          transfer.id_bodega_origen,
          transfer.id_bodega_destino,
          item.id_producto,
          item.id_lote,
          quantity,
          String(idTransfer),
          req.user?.id_usuario || null,
          transfer.observacion || 'Mercancía recibida',
          Number(stockRows[0]?.cantidad_actual || 0),
        ]
      );
    }

    await connection.query(
      `UPDATE traslados_bodega
       SET estado = 'RECIBIDO',
           fecha_recepcion = NOW(),
           id_usuario_recibe = ?,
           responsable_recibo = ?
       WHERE id_traslado = ?`,
      [req.user?.id_usuario || null, responsible, idTransfer]
    );

    await connection.commit();

    return res.json({
      success: true,
      message: `Traslado ${transfer.codigo} recibido correctamente.`,
    });
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(() => {});
    }

    console.error('Error recibiendo traslado:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error recibiendo traslado',
    });
  } finally {
    connection?.release();
  }
});

router.post('/:id/cancelar', async (req, res) => {
  const idTransfer = positiveInt(req.params.id);
  const reason = String(req.body.observacion || '').trim();

  if (!idTransfer) {
    return res.status(400).json({
      success: false,
      message: 'Traslado inválido.',
    });
  }

  if (!reason || reason.length < 5) {
    return res.status(400).json({
      success: false,
      message: 'Indica el motivo de cancelación.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const transfer = await getTransfer(idTransfer, connection, true);
    if (!transfer) {
      throw Object.assign(new Error('El traslado no existe.'), {
        statusCode: 404,
      });
    }

    if (!['BORRADOR', 'ENVIADO'].includes(transfer.estado)) {
      throw Object.assign(
        new Error('Un traslado recibido o cancelado no puede cancelarse.'),
        { statusCode: 409 }
      );
    }

    const details = await getTransferDetails(idTransfer, connection, true);

    if (transfer.estado === 'ENVIADO') {
      for (const item of details) {
        const quantity = Number(item.cantidad || 0);

        await connection.query(
          `INSERT INTO existencias_bodega
            (id_bodega, id_lote, cantidad_actual, saldo_historico)
           VALUES (?, ?, ?, 0)
           ON DUPLICATE KEY UPDATE
             cantidad_actual = cantidad_actual + VALUES(cantidad_actual),
             saldo_historico = 0`,
          [transfer.id_bodega_origen, item.id_lote, quantity]
        );

        const [stockRows] = await connection.query(
          `SELECT cantidad_actual
           FROM existencias_bodega
           WHERE id_bodega = ?
             AND id_lote = ?`,
          [transfer.id_bodega_origen, item.id_lote]
        );

        await connection.query(
          `INSERT INTO movimientos_inventario
            (
              tipo,
              id_bodega_origen,
              id_bodega_destino,
              id_producto,
              id_lote,
              cantidad,
              referencia_tipo,
              referencia_id,
              id_usuario,
              observacion,
              saldo_resultante
            )
           VALUES
            ('TRASLADO_CANCELADO', ?, ?, ?, ?, ?, 'TRASLADO', ?, ?, ?, ?)`,
          [
            transfer.id_bodega_destino,
            transfer.id_bodega_origen,
            item.id_producto,
            item.id_lote,
            quantity,
            String(idTransfer),
            req.user?.id_usuario || null,
            reason,
            Number(stockRows[0]?.cantidad_actual || 0),
          ]
        );
      }
    }

    await connection.query(
      `UPDATE traslados_bodega
       SET estado = 'CANCELADO',
           observacion = CONCAT(COALESCE(observacion, ''), ?, ?)
       WHERE id_traslado = ?`,
      [
        transfer.observacion ? ' | Cancelación: ' : 'Cancelación: ',
        reason,
        idTransfer,
      ]
    );

    await connection.commit();

    return res.json({
      success: true,
      message: `Traslado ${transfer.codigo} cancelado.`,
    });
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(() => {});
    }

    console.error('Error cancelando traslado:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cancelando traslado',
    });
  } finally {
    connection?.release();
  }
});

module.exports = router;
