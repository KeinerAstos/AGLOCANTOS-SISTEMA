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

function pageValue(value, fallback = 1) {
  return Math.max(positiveInt(value, fallback), 1);
}

function limitValue(value, fallback = 20, max = 100) {
  return Math.min(Math.max(positiveInt(value, fallback), 1), max);
}

async function ensureWarehouseSchema() {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN ('bodegas', 'existencias_bodega', 'movimientos_inventario')`
  );

  if (Number(rows[0]?.total || 0) < 3) {
    const error = new Error(
      'La estructura de bodegas no está instalada. Ejecuta backend/scripts/migrate_bodegas.js.'
    );
    error.statusCode = 409;
    throw error;
  }
}

async function getWarehouse(idBodega, connection = pool) {
  const [rows] = await connection.query(
    `SELECT
       id_bodega,
       codigo,
       nombre,
       direccion,
       telefono,
       responsable,
       es_principal,
       activa
     FROM bodegas
     WHERE id_bodega = ?
     LIMIT 1`,
    [idBodega]
  );
  return rows[0] || null;
}

router.get('/', async (req, res) => {
  try {
    await ensureWarehouseSchema();

    const onlyActive = String(req.query.activas || '') === '1';

    const [rows] = await pool.query(
      `SELECT
         b.id_bodega,
         b.codigo,
         b.nombre,
         b.direccion,
         b.telefono,
         b.responsable,
         b.es_principal,
         b.activa,
         b.fecha_creacion,
         b.fecha_actualizacion,
         COUNT(DISTINCT eb.id_lote) AS lotes_con_existencia,
         COUNT(DISTINCT CASE WHEN eb.cantidad_actual <> 0 THEN l.id_producto END)
           AS productos_con_existencia,
         COALESCE(SUM(eb.cantidad_actual), 0) AS unidades,
         COALESCE(SUM(eb.cantidad_actual * l.precio_compra), 0) AS valor_inventario,
         SUM(CASE WHEN eb.cantidad_actual < 0 THEN 1 ELSE 0 END) AS lotes_negativos
       FROM bodegas b
       LEFT JOIN existencias_bodega eb
         ON eb.id_bodega = b.id_bodega
       LEFT JOIN lotes l
         ON l.id_lote = eb.id_lote
       ${onlyActive ? 'WHERE b.activa = 1' : ''}
       GROUP BY
         b.id_bodega,
         b.codigo,
         b.nombre,
         b.direccion,
         b.telefono,
         b.responsable,
         b.es_principal,
         b.activa,
         b.fecha_creacion,
         b.fecha_actualizacion
       ORDER BY b.es_principal DESC, b.nombre ASC`
    );

    return res.json({
      success: true,
      items: rows.map((row) => ({
        ...row,
        id_bodega: Number(row.id_bodega),
        es_principal: Boolean(row.es_principal),
        activa: Boolean(row.activa),
        lotes_con_existencia: Number(row.lotes_con_existencia || 0),
        productos_con_existencia: Number(row.productos_con_existencia || 0),
        unidades: Number(row.unidades || 0),
        valor_inventario: Number(row.valor_inventario || 0),
        lotes_negativos: Number(row.lotes_negativos || 0),
      })),
    });
  } catch (error) {
    console.error('Error listando bodegas:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error listando bodegas',
    });
  }
});

router.post('/', async (req, res) => {
  try {
    await ensureWarehouseSchema();

    const codigo = String(req.body.codigo || '').trim().toUpperCase();
    const nombre = String(req.body.nombre || '').trim();
    const direccion = String(req.body.direccion || '').trim() || null;
    const telefono = String(req.body.telefono || '').trim() || null;
    const responsable = String(req.body.responsable || '').trim() || null;

    if (!codigo || !/^[A-Z0-9_-]{2,30}$/.test(codigo)) {
      return res.status(400).json({
        success: false,
        message:
          'El código debe tener entre 2 y 30 caracteres y usar letras, números, guion o guion bajo.',
      });
    }

    if (!nombre) {
      return res.status(400).json({
        success: false,
        message: 'El nombre de la bodega es obligatorio.',
      });
    }

    const [result] = await pool.query(
      `INSERT INTO bodegas
        (codigo, nombre, direccion, telefono, responsable, es_principal, activa)
       VALUES (?, ?, ?, ?, ?, 0, 1)`,
      [codigo, nombre, direccion, telefono, responsable]
    );

    const warehouse = await getWarehouse(result.insertId);
    return res.status(201).json({
      success: true,
      message: 'Bodega creada correctamente.',
      item: warehouse,
    });
  } catch (error) {
    console.error('Error creando bodega:', error);

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: 'Ya existe una bodega con ese código.',
      });
    }

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error creando bodega',
    });
  }
});

router.put('/:id', async (req, res) => {
  const idBodega = positiveInt(req.params.id);

  if (!idBodega) {
    return res.status(400).json({
      success: false,
      message: 'Bodega inválida.',
    });
  }

  try {
    await ensureWarehouseSchema();

    const current = await getWarehouse(idBodega);
    if (!current) {
      return res.status(404).json({
        success: false,
        message: 'La bodega no existe.',
      });
    }

    const codigo = String(req.body.codigo ?? current.codigo)
      .trim()
      .toUpperCase();
    const nombre = String(req.body.nombre ?? current.nombre).trim();
    const direccion =
      String(req.body.direccion ?? current.direccion ?? '').trim() || null;
    const telefono =
      String(req.body.telefono ?? current.telefono ?? '').trim() || null;
    const responsable =
      String(req.body.responsable ?? current.responsable ?? '').trim() || null;
    const activa =
      current.es_principal
        ? 1
        : req.body.activa === undefined
          ? Number(current.activa)
          : req.body.activa
            ? 1
            : 0;

    if (!codigo || !/^[A-Z0-9_-]{2,30}$/.test(codigo)) {
      return res.status(400).json({
        success: false,
        message: 'Código de bodega inválido.',
      });
    }

    if (!nombre) {
      return res.status(400).json({
        success: false,
        message: 'El nombre es obligatorio.',
      });
    }

    await pool.query(
      `UPDATE bodegas
       SET codigo = ?,
           nombre = ?,
           direccion = ?,
           telefono = ?,
           responsable = ?,
           activa = ?
       WHERE id_bodega = ?`,
      [codigo, nombre, direccion, telefono, responsable, activa, idBodega]
    );

    return res.json({
      success: true,
      message: 'Bodega actualizada correctamente.',
      item: await getWarehouse(idBodega),
    });
  } catch (error) {
    console.error('Error actualizando bodega:', error);

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: 'Ya existe una bodega con ese código.',
      });
    }

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error actualizando bodega',
    });
  }
});

router.get('/resumen', async (req, res) => {
  try {
    await ensureWarehouseSchema();

    const [totals] = await pool.query(`
      SELECT
        COUNT(DISTINCT i.id_producto) AS productos_catalogo,
        COUNT(DISTINCT l.id_lote) AS lotes_catalogo,
        COALESCE(SUM(l.cantidad_actual), 0) AS stock_consolidado,
        COALESCE(SUM(l.cantidad_actual * l.precio_compra), 0) AS valor_consolidado,
        SUM(CASE WHEN l.cantidad_actual < 0 THEN 1 ELSE 0 END) AS lotes_negativos
      FROM inventario i
      LEFT JOIN lotes l ON l.id_producto = i.id_producto
    `);

    const [warehouses] = await pool.query(`
      SELECT
        b.id_bodega,
        b.codigo,
        b.nombre,
        b.es_principal,
        b.activa,
        COUNT(DISTINCT CASE WHEN eb.cantidad_actual <> 0 THEN l.id_producto END)
          AS productos,
        COUNT(DISTINCT CASE WHEN eb.cantidad_actual <> 0 THEN eb.id_lote END)
          AS lotes,
        COALESCE(SUM(eb.cantidad_actual), 0) AS unidades,
        COALESCE(SUM(eb.cantidad_actual * l.precio_compra), 0) AS valor,
        SUM(CASE WHEN eb.cantidad_actual < 0 THEN 1 ELSE 0 END) AS negativos
      FROM bodegas b
      LEFT JOIN existencias_bodega eb ON eb.id_bodega = b.id_bodega
      LEFT JOIN lotes l ON l.id_lote = eb.id_lote
      GROUP BY
        b.id_bodega,
        b.codigo,
        b.nombre,
        b.es_principal,
        b.activa
      ORDER BY b.es_principal DESC, b.nombre
    `);

    const [transit] = await pool.query(`
      SELECT
        COUNT(DISTINCT t.id_traslado) AS traslados_en_transito,
        COALESCE(SUM(d.cantidad), 0) AS unidades_en_transito
      FROM traslados_bodega t
      LEFT JOIN traslado_bodega_detalle d
        ON d.id_traslado = t.id_traslado
      WHERE t.estado = 'ENVIADO'
    `);

    const [consistency] = await pool.query(`
      SELECT
        SUM(
          CASE
            WHEN ABS(
              COALESCE(l.cantidad_actual, 0) -
              (COALESCE(x.stock_bodegas, 0) + COALESCE(tr.stock_transito, 0))
            ) > 0.009
            THEN 1
            ELSE 0
          END
        ) AS lotes_con_diferencia
      FROM lotes l
      LEFT JOIN (
        SELECT id_lote, SUM(cantidad_actual) AS stock_bodegas
        FROM existencias_bodega
        GROUP BY id_lote
      ) x ON x.id_lote = l.id_lote
      LEFT JOIN (
        SELECT d.id_lote, SUM(d.cantidad) AS stock_transito
        FROM traslado_bodega_detalle d
        INNER JOIN traslados_bodega t
          ON t.id_traslado = d.id_traslado
         AND t.estado = 'ENVIADO'
        GROUP BY d.id_lote
      ) tr ON tr.id_lote = l.id_lote
    `);

    return res.json({
      success: true,
      total: {
        productos_catalogo: Number(totals[0]?.productos_catalogo || 0),
        lotes_catalogo: Number(totals[0]?.lotes_catalogo || 0),
        stock_consolidado: Number(totals[0]?.stock_consolidado || 0),
        valor_consolidado: Number(totals[0]?.valor_consolidado || 0),
        lotes_negativos: Number(totals[0]?.lotes_negativos || 0),
        traslados_en_transito: Number(transit[0]?.traslados_en_transito || 0),
        unidades_en_transito: Number(transit[0]?.unidades_en_transito || 0),
        lotes_con_diferencia: Number(
          consistency[0]?.lotes_con_diferencia || 0
        ),
      },
      bodegas: warehouses.map((row) => ({
        ...row,
        id_bodega: Number(row.id_bodega),
        es_principal: Boolean(row.es_principal),
        activa: Boolean(row.activa),
        productos: Number(row.productos || 0),
        lotes: Number(row.lotes || 0),
        unidades: Number(row.unidades || 0),
        valor: Number(row.valor || 0),
        negativos: Number(row.negativos || 0),
      })),
    });
  } catch (error) {
    console.error('Error cargando resumen de bodegas:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando resumen de bodegas',
    });
  }
});

router.get('/inventario', async (req, res) => {
  try {
    await ensureWarehouseSchema();

    const page = pageValue(req.query.page);
    const limit = limitValue(req.query.limit, 20, 100);
    const offset = (page - 1) * limit;
    const idBodega = positiveInt(req.query.id_bodega);
    const q = String(req.query.q || '').trim();
    const stock = ['all', 'positive', 'zero', 'negative'].includes(
      String(req.query.stock || 'all')
    )
      ? String(req.query.stock || 'all')
      : 'all';

    const conditions = [];
    const params = [];

    if (q) {
      conditions.push(
        `(LOWER(i.nombre) LIKE ? OR CAST(i.id_producto AS CHAR) LIKE ? OR CAST(l.id_lote AS CHAR) LIKE ?)`
      );
      const like = `%${q.toLowerCase()}%`;
      params.push(like, like, like);
    }

    if (idBodega) {
      conditions.push('eb.id_bodega = ?');
      params.push(idBodega);
    }

    if (stock === 'positive') conditions.push('eb.cantidad_actual > 0');
    if (stock === 'zero') conditions.push('COALESCE(eb.cantidad_actual, 0) = 0');
    if (stock === 'negative') conditions.push('eb.cantidad_actual < 0');

    const whereSql = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM existencias_bodega eb
       INNER JOIN lotes l ON l.id_lote = eb.id_lote
       INNER JOIN inventario i ON i.id_producto = l.id_producto
       INNER JOIN bodegas b ON b.id_bodega = eb.id_bodega
       ${whereSql}`,
      params
    );

    const totalRows = Number(countRows[0]?.total || 0);
    const totalPages = Math.max(Math.ceil(totalRows / limit), 1);

    const [rows] = await pool.query(
      `SELECT
         eb.id_existencia,
         b.id_bodega,
         b.codigo AS bodega_codigo,
         b.nombre AS bodega_nombre,
         i.id_producto,
         i.nombre AS producto,
         l.id_lote,
         l.id_compra,
         DATE_FORMAT(l.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso,
         l.precio_compra,
         eb.cantidad_actual,
         eb.ubicacion,
         eb.saldo_historico,
         (eb.cantidad_actual * l.precio_compra) AS valor,
         (
           SELECT COALESCE(SUM(eb2.cantidad_actual), 0)
           FROM existencias_bodega eb2
           WHERE eb2.id_lote = l.id_lote
         ) AS stock_consolidado_bodegas,
         l.cantidad_actual AS stock_consolidado_lote
       FROM existencias_bodega eb
       INNER JOIN lotes l ON l.id_lote = eb.id_lote
       INNER JOIN inventario i ON i.id_producto = l.id_producto
       INNER JOIN bodegas b ON b.id_bodega = eb.id_bodega
       ${whereSql}
       ORDER BY i.nombre, l.id_lote DESC, b.es_principal DESC, b.nombre
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return res.json({
      success: true,
      page,
      limit,
      totalRows,
      totalPages,
      items: rows.map((row) => ({
        ...row,
        id_existencia: Number(row.id_existencia),
        id_bodega: Number(row.id_bodega),
        id_producto: Number(row.id_producto),
        id_lote: Number(row.id_lote),
        precio_compra: Number(row.precio_compra || 0),
        cantidad_actual: Number(row.cantidad_actual || 0),
        saldo_historico: Boolean(row.saldo_historico),
        valor: Number(row.valor || 0),
        stock_consolidado_bodegas: Number(
          row.stock_consolidado_bodegas || 0
        ),
        stock_consolidado_lote: Number(row.stock_consolidado_lote || 0),
      })),
    });
  } catch (error) {
    console.error('Error cargando inventario por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando inventario por bodega',
    });
  }
});

router.get('/movimientos', async (req, res) => {
  try {
    await ensureWarehouseSchema();

    const page = pageValue(req.query.page);
    const limit = limitValue(req.query.limit, 25, 100);
    const offset = (page - 1) * limit;
    const idBodega = positiveInt(req.query.id_bodega);
    const idProducto = positiveInt(req.query.id_producto);
    const idLote = positiveInt(req.query.id_lote);
    const tipo = String(req.query.tipo || '').trim().toUpperCase();

    const conditions = [];
    const params = [];

    if (idBodega) {
      conditions.push(
        '(m.id_bodega_origen = ? OR m.id_bodega_destino = ?)'
      );
      params.push(idBodega, idBodega);
    }

    if (idProducto) {
      conditions.push('m.id_producto = ?');
      params.push(idProducto);
    }

    if (idLote) {
      conditions.push('m.id_lote = ?');
      params.push(idLote);
    }

    if (tipo) {
      conditions.push('m.tipo = ?');
      params.push(tipo);
    }

    const whereSql = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM movimientos_inventario m
       ${whereSql}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT
         m.id_movimiento,
         m.tipo,
         m.id_bodega_origen,
         bo.nombre AS bodega_origen,
         m.id_bodega_destino,
         bd.nombre AS bodega_destino,
         m.id_producto,
         i.nombre AS producto,
         m.id_lote,
         m.cantidad,
         m.referencia_tipo,
         m.referencia_id,
         m.observacion,
         m.saldo_resultante,
         DATE_FORMAT(m.fecha_movimiento, '%Y-%m-%d %H:%i:%s') AS fecha_movimiento
       FROM movimientos_inventario m
       INNER JOIN inventario i ON i.id_producto = m.id_producto
       LEFT JOIN bodegas bo ON bo.id_bodega = m.id_bodega_origen
       LEFT JOIN bodegas bd ON bd.id_bodega = m.id_bodega_destino
       ${whereSql}
       ORDER BY m.id_movimiento DESC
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
        id_movimiento: Number(row.id_movimiento),
        id_bodega_origen:
          row.id_bodega_origen == null
            ? null
            : Number(row.id_bodega_origen),
        id_bodega_destino:
          row.id_bodega_destino == null
            ? null
            : Number(row.id_bodega_destino),
        id_producto: Number(row.id_producto),
        id_lote: Number(row.id_lote),
        cantidad: Number(row.cantidad || 0),
        saldo_resultante:
          row.saldo_resultante == null
            ? null
            : Number(row.saldo_resultante),
      })),
    });
  } catch (error) {
    console.error('Error cargando movimientos:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando movimientos',
    });
  }
});

router.post('/ajustes', async (req, res) => {
  const idBodega = positiveInt(req.body.id_bodega);
  const idLote = positiveInt(req.body.id_lote);
  const cantidadObjetivo = decimal(req.body.cantidad_objetivo);
  const observacion = String(req.body.observacion || '').trim();

  if (!idBodega || !idLote || cantidadObjetivo == null) {
    return res.status(400).json({
      success: false,
      message: 'Bodega, lote y cantidad objetivo son obligatorios.',
    });
  }

  if (!observacion || observacion.length < 5) {
    return res.status(400).json({
      success: false,
      message: 'Indica una justificación de al menos 5 caracteres.',
    });
  }

  let connection;

  try {
    await ensureWarehouseSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const warehouse = await getWarehouse(idBodega, connection);
    if (!warehouse || !warehouse.activa) {
      throw Object.assign(new Error('La bodega no existe o está inactiva.'), {
        statusCode: 400,
      });
    }

    const [lots] = await connection.query(
      `SELECT id_lote, id_producto, cantidad_actual
       FROM lotes
       WHERE id_lote = ?
       LIMIT 1
       FOR UPDATE`,
      [idLote]
    );

    if (lots.length === 0) {
      throw Object.assign(new Error('El lote no existe.'), {
        statusCode: 404,
      });
    }

    const [stocks] = await connection.query(
      `SELECT cantidad_actual
       FROM existencias_bodega
       WHERE id_bodega = ?
         AND id_lote = ?
       LIMIT 1
       FOR UPDATE`,
      [idBodega, idLote]
    );

    const current = Number(stocks[0]?.cantidad_actual || 0);
    const delta = cantidadObjetivo - current;

    await connection.query(
      `INSERT INTO existencias_bodega
        (id_bodega, id_lote, cantidad_actual, saldo_historico)
       VALUES (?, ?, ?, 0)
       ON DUPLICATE KEY UPDATE
         cantidad_actual = VALUES(cantidad_actual),
         saldo_historico = 0`,
      [idBodega, idLote, cantidadObjetivo]
    );

    await connection.query(
      `UPDATE lotes
       SET cantidad_actual = COALESCE(cantidad_actual, 0) + ?
       WHERE id_lote = ?`,
      [delta, idLote]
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
       VALUES (?, ?, ?, ?, ?, ?, 'AJUSTE_MANUAL', ?, ?, ?, ?)`,
      [
        'AJUSTE',
        delta < 0 ? idBodega : null,
        delta > 0 ? idBodega : null,
        lots[0].id_producto,
        idLote,
        Math.abs(delta),
        String(idLote),
        req.user?.id_usuario || null,
        observacion,
        cantidadObjetivo,
      ]
    );

    await connection.commit();

    return res.json({
      success: true,
      message: 'Existencia ajustada correctamente.',
      anterior: current,
      actual: cantidadObjetivo,
      diferencia: delta,
    });
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(() => {});
    }

    console.error('Error ajustando existencia:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error ajustando existencia',
    });
  } finally {
    connection?.release();
  }
});

router.get('/consistencia', async (req, res) => {
  try {
    await ensureWarehouseSchema();

    const [rows] = await pool.query(`
      SELECT
        l.id_lote,
        l.id_producto,
        i.nombre AS producto,
        l.cantidad_actual AS stock_consolidado_lote,
        COALESCE(x.stock_bodegas, 0) AS stock_bodegas,
        COALESCE(tr.stock_transito, 0) AS stock_transito,
        (
          COALESCE(x.stock_bodegas, 0) +
          COALESCE(tr.stock_transito, 0) -
          COALESCE(l.cantidad_actual, 0)
        ) AS diferencia
      FROM lotes l
      INNER JOIN inventario i ON i.id_producto = l.id_producto
      LEFT JOIN (
        SELECT id_lote, SUM(cantidad_actual) AS stock_bodegas
        FROM existencias_bodega
        GROUP BY id_lote
      ) x ON x.id_lote = l.id_lote
      LEFT JOIN (
        SELECT d.id_lote, SUM(d.cantidad) AS stock_transito
        FROM traslado_bodega_detalle d
        INNER JOIN traslados_bodega t
          ON t.id_traslado = d.id_traslado
         AND t.estado = 'ENVIADO'
        GROUP BY d.id_lote
      ) tr ON tr.id_lote = l.id_lote
      WHERE ABS(
        COALESCE(x.stock_bodegas, 0) +
        COALESCE(tr.stock_transito, 0) -
        COALESCE(l.cantidad_actual, 0)
      ) > 0.009
      ORDER BY ABS(diferencia) DESC, i.nombre
    `);

    return res.json({
      success: true,
      consistente: rows.length === 0,
      diferencias: rows.map((row) => ({
        ...row,
        id_lote: Number(row.id_lote),
        id_producto: Number(row.id_producto),
        stock_consolidado_lote: Number(
          row.stock_consolidado_lote || 0
        ),
        stock_bodegas: Number(row.stock_bodegas || 0),
        stock_transito: Number(row.stock_transito || 0),
        diferencia: Number(row.diferencia || 0),
      })),
    });
  } catch (error) {
    console.error('Error validando consistencia:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error validando consistencia',
    });
  }
});

module.exports = router;
