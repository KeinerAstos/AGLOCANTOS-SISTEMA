const path = require('path');
require('dotenv').config({
  path: path.resolve(__dirname, '../../.env'),
  quiet: true,
});

const db = require('../config/db').promise();

function positiveInt(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

async function main() {
  const idLote = positiveInt(process.argv[2]);
  if (!idLote) {
    throw new Error('Uso: node scripts/diagnosticar_lote.js <id_lote>');
  }

  console.log(`\nDIAGNOSTICO DEL LOTE ${idLote}\n`);

  const [lote] = await db.query(`
    SELECT
      l.id_lote,
      l.id_producto,
      i.nombre AS producto,
      l.cantidad_inicial,
      l.cantidad_actual AS cantidad_consolidada,
      l.precio_compra,
      DATE_FORMAT(l.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso
    FROM lotes l
    INNER JOIN inventario i ON i.id_producto = l.id_producto
    WHERE l.id_lote = ?
  `, [idLote]);
  console.log('1. LOTE CONSOLIDADO');
  console.table(lote);

  const [bodegas] = await db.query(`
    SELECT
      eb.id_bodega,
      b.nombre AS bodega,
      eb.cantidad_actual,
      eb.saldo_historico,
      eb.fecha_actualizacion
    FROM existencias_bodega eb
    INNER JOIN bodegas b ON b.id_bodega = eb.id_bodega
    WHERE eb.id_lote = ?
    ORDER BY eb.id_bodega
  `, [idLote]);
  console.log('\n2. EXISTENCIA POR BODEGA');
  console.table(bodegas);

  const [movimientos] = await db.query(`
    SELECT
      id_movimiento,
      tipo,
      id_bodega_origen,
      id_bodega_destino,
      cantidad,
      referencia_tipo,
      referencia_id,
      saldo_resultante,
      fecha_movimiento
    FROM movimientos_inventario
    WHERE id_lote = ?
    ORDER BY id_movimiento DESC
    LIMIT 40
  `, [idLote]);
  console.log('\n3. ULTIMOS MOVIMIENTOS');
  console.table(movimientos);

  const [resumen] = await db.query(`
    SELECT
      l.id_lote,
      l.cantidad_actual AS consolidado,
      COALESCE(SUM(eb.cantidad_actual), 0) AS suma_bodegas,
      l.cantidad_actual - COALESCE(SUM(eb.cantidad_actual), 0) AS diferencia
    FROM lotes l
    LEFT JOIN existencias_bodega eb ON eb.id_lote = l.id_lote
    WHERE l.id_lote = ?
    GROUP BY l.id_lote, l.cantidad_actual
  `, [idLote]);
  console.log('\n4. CONSISTENCIA');
  console.table(resumen);
}

main()
  .catch((error) => {
    console.error('\nERROR:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
