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
       AND table_name = 'ventas'
       AND column_name = 'id_bodega'`
  );

  if (Number(rows[0]?.total || 0) === 0) {
    const error = new Error(
      'La estructura de bodegas no estÃ¡ instalada. Ejecuta la migraciÃ³n.'
    );
    error.statusCode = 409;
    throw error;
  }
}

router.post('/', async (req, res, next) => {
  if (req.path !== '/') return next();

  const idProduct = positiveInt(req.body.id_producto);
  const idLot = positiveInt(req.body.id_lote);
  const idWarehouse = positiveInt(req.body.id_bodega, 1);
  const quantity = decimal(req.body.cantidad_venta);
  const price = decimal(req.body.precio_venta);
  const date = String(req.body.fecha_venta || '').trim();

  if (
    !idProduct ||
    !idLot ||
    !idWarehouse ||
    quantity == null ||
    quantity <= 0 ||
    price == null ||
    price <= 0 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return res.status(400).json({
      success: false,
      message: 'Faltan datos vÃ¡lidos para registrar la venta.',
    });
  }

  let connection;

  try {
    await ensureSchema();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT
         l.id_lote,
         l.id_producto,
         l.cantidad_actual AS stock_consolidado,
         COALESCE(eb.cantidad_actual, 0) AS stock_bodega,
         b.nombre AS bodega
       FROM lotes l
       INNER JOIN bodegas b
         ON b.id_bodega = ?
        AND b.activa = 1
       LEFT JOIN existencias_bodega eb
         ON eb.id_lote = l.id_lote
        AND eb.id_bodega = b.id_bodega
       WHERE l.id_lote = ?
         AND l.id_producto = ?
       LIMIT 1
       FOR UPDATE`,
      [idWarehouse, idLot, idProduct]
    );

    if (rows.length === 0) {
      const error = new Error('El lote, producto o bodega no son vÃ¡lidos.');
      error.statusCode = 400;
      throw error;
    }

    const available = Number(rows[0].stock_bodega || 0);

    // STR permite inventario negativo.
    // Mientras se cargan los ingresos historicos, una venta nunca se
    // bloquea por saldo insuficiente. Ejemplo: -825 - 3 = -828.

    const [insertResult] = await connection.query(
      `INSERT INTO ventas
        (
          id_producto,
          id_lote,
          id_bodega,
          cantidad_venta,
          precio_venta,
          fecha_venta
        )
       VALUES (?, ?, ?, ?, ?, ?)`,
      [idProduct, idLot, idWarehouse, quantity, price, date]
    );

    /*
      The trigger updates existencias_bodega.
      The legacy consolidated balance remains in lotes.cantidad_actual.
    */
    await connection.query(
      `UPDATE lotes
       SET cantidad_actual = cantidad_actual - ?
       WHERE id_lote = ?`,
      [quantity, idLot]
    );

    await connection.commit();

    return res.status(201).json({
      success: true,
      message: `Venta registrada en ${rows[0].bodega}.`,
      id_venta: Number(insertResult.insertId),
      id_bodega: idWarehouse,
      bodega: rows[0].bodega,
      stock_bodega_restante: available - quantity,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});

    console.error('Error registrando venta por bodega:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.sqlMessage || error.message || 'Error registrando venta',
    });
  } finally {
    connection?.release();
  }
});

module.exports = router;

