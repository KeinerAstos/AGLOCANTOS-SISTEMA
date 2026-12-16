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
     FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = 'facturas_c'
       AND column_name IN ('id_bodega', 'origen_operacion')`
  );

  if (Number(rows[0]?.total || 0) < 2) {
    const error = new Error(
      'La estructura de bodegas no está instalada. Ejecuta la migración.'
    );
    error.statusCode = 409;
    throw error;
  }
}

router.get('/productos', async (req, res, next) => {
  if (req.path !== '/productos') return next();

  try {
    await ensureSchema();

    const idWarehouse = positiveInt(req.query.id_bodega, 1);
    const query = String(req.query.q || '').trim().toLowerCase();

    const like = `%${query}%`;

    const [rows] = await pool.query(
      `SELECT
         i.id_producto,
         i.nombre,
         MAX(l.precio_compra) AS precio_compra,
         COUNT(DISTINCT l.id_lote) AS cantidad_lotes,
         COALESCE(SUM(COALESCE(eb.cantidad_actual, 0)), 0) AS stock
       FROM inventario i
       INNER JOIN lotes l ON l.id_producto = i.id_producto
       INNER JOIN bodegas b
         ON b.id_bodega = ?
        AND b.activa = 1
       LEFT JOIN existencias_bodega eb
         ON eb.id_lote = l.id_lote
        AND eb.id_bodega = b.id_bodega
       WHERE
         LOWER(i.nombre) LIKE ?
         OR CAST(i.id_producto AS CHAR) LIKE ?
       GROUP BY i.id_producto, i.nombre
       ORDER BY i.nombre
       LIMIT 20`,
      [idWarehouse, like, like]
    );

    return res.json(
      rows.map((row) => ({
        id_producto: Number(row.id_producto),
        nombre: row.nombre,
        precio_compra: Number(row.precio_compra || 0),
        cantidad_lotes: Number(row.cantidad_lotes || 0),
        stock: Number(row.stock || 0),
      }))
    );
  } catch (error) {
    console.error('Error buscando productos facturados por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error buscando productos',
    });
  }
});

router.get('/lotes/:idProducto', async (req, res, next) => {
  const idProduct = positiveInt(req.params.idProducto);
  if (!idProduct) return next();

  try {
    await ensureSchema();

    const idWarehouse = positiveInt(req.query.id_bodega, 1);

    const [rows] = await pool.query(
      `SELECT
         l.id_lote,
         l.id_producto,
         l.precio_compra,
         l.id_propietario_inventario,
         l.id_inversion,
         l.codigo_lote_inversion,
         COALESCE(pi.nombre, 'Inventario de la empresa') AS propietario_nombre,
         COALESCE(pi.tipo, 'EMPRESA') AS propietario_tipo,
         inv.codigo AS inversion_codigo,
         COALESCE(eb.cantidad_actual, 0) AS cantidad_actual,
         l.cantidad_actual AS cantidad_consolidada,
         DATE_FORMAT(l.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso
       FROM lotes l
       INNER JOIN bodegas b
         ON b.id_bodega = ?
        AND b.activa = 1
       LEFT JOIN existencias_bodega eb
         ON eb.id_lote = l.id_lote
        AND eb.id_bodega = b.id_bodega
       LEFT JOIN propietarios_inventario pi
         ON pi.id_propietario = l.id_propietario_inventario
       LEFT JOIN inversiones inv
         ON inv.id_inversion = l.id_inversion
       WHERE l.id_producto = ?
       ORDER BY
         CASE WHEN COALESCE(eb.cantidad_actual, 0) > 0 THEN 0 ELSE 1 END,
         l.fecha_ingreso,
         l.id_lote`,
      [idWarehouse, idProduct]
    );

    return res.json(
      rows.map((row) => ({
        ...row,
        id_lote: Number(row.id_lote),
        id_producto: Number(row.id_producto),
        precio_compra: Number(row.precio_compra || 0),
        cantidad_actual: Number(row.cantidad_actual || 0),
        cantidad_consolidada: Number(row.cantidad_consolidada || 0),
        id_bodega: idWarehouse,
      }))
    );
  } catch (error) {
    console.error('Error cargando lotes facturados por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Error cargando lotes',
    });
  }
});

router.post('/', async (req, res, next) => {
  if (req.path !== '/') return next();

  const idInvoice = positiveInt(req.body.id_factura);
  const idClient = positiveInt(req.body.id_cliente);
  const idWarehouse = positiveInt(req.body.id_bodega, 1);
  const date = String(req.body.fecha_cancelacion || '').trim();
  const products = Array.isArray(req.body.productos)
    ? req.body.productos
    : [];

  if (
    !idInvoice ||
    !idClient ||
    !idWarehouse ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    products.length === 0
  ) {
    return res.status(400).json({
      success: false,
      ok: false,
      message: 'Faltan datos válidos para registrar la factura.',
    });
  }

  const normalized = [];

  for (let index = 0; index < products.length; index += 1) {
    const product = products[index] || {};
    const idProduct = positiveInt(product.id_producto);
    const idLot = positiveInt(product.id_lote);
    const quantity = decimal(product.cantidad);
    const price = decimal(product.precio_venta);

    if (
      !idProduct ||
      !idLot ||
      quantity == null ||
      quantity <= 0 ||
      price == null ||
      price <= 0
    ) {
      return res.status(400).json({
        success: false,
        ok: false,
        message: `La fila ${index + 1} tiene datos inválidos.`,
      });
    }

    normalized.push({
      id_producto: idProduct,
      id_lote: idLot,
      cantidad: quantity,
      precio_venta: price,
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [existing] = await connection.query(
      `SELECT id_factura
       FROM facturas_c
       WHERE id_factura = ?
       LIMIT 1`,
      [idInvoice]
    );

    if (existing.length > 0) {
      const error = new Error(`La factura cancelada #${idInvoice} ya existe.`);
      error.statusCode = 409;
      throw error;
    }

    const [warehouseRows] = await connection.query(
      `SELECT nombre
       FROM bodegas
       WHERE id_bodega = ?
         AND activa = 1
       LIMIT 1`,
      [idWarehouse]
    );

    if (warehouseRows.length === 0) {
      const error = new Error('La bodega no existe o está inactiva.');
      error.statusCode = 400;
      throw error;
    }

    for (const item of normalized) {
      const [stockRows] = await connection.query(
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
        [idWarehouse, item.id_lote]
      );

      if (
        stockRows.length === 0 ||
        Number(stockRows[0].id_producto) !== item.id_producto
      ) {
        const error = new Error(
          `El lote ${item.id_lote} no corresponde al producto.`
        );
        error.statusCode = 400;
        throw error;
      }
    }

    const values = normalized.map((item) => [
      idInvoice,
      item.id_producto,
      item.id_lote,
      idWarehouse,
      'VENTA_DIRECTA',
      item.cantidad,
      item.precio_venta,
      date,
      idClient,
      date,
    ]);

    const [insertResult] = await connection.query(
      `INSERT INTO facturas_c
        (
          id_factura,
          id_producto,
          id_lote,
          id_bodega,
          origen_operacion,
          cantidad,
          precio_venta,
          fecha_venta,
          id_cliente,
          fecha_cancelacion
        )
       VALUES ?`,
      [values]
    );

    for (const item of normalized) {
      await connection.query(
        `UPDATE lotes
         SET cantidad_actual = cantidad_actual - ?
         WHERE id_lote = ?`,
        [item.cantidad, item.id_lote]
      );
    }

    await connection.commit();

    return res.status(201).json({
      success: true,
      ok: true,
      id_factura: idInvoice,
      id_bodega: idWarehouse,
      bodega: warehouseRows[0].nombre,
      message: `Factura #${idInvoice} registrada en ${warehouseRows[0].nombre}.`,
      registros_insertados: Number(insertResult.affectedRows || 0),
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});

    console.error('Error registrando factura por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      ok: false,
      message:
        error.sqlMessage || error.message || 'Error registrando factura',
    });
  } finally {
    connection?.release();
  }
});

module.exports = router;
