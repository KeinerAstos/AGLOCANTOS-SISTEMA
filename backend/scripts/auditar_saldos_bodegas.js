const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env"),
  quiet: true
});

const db = require("../config/db").promise();

async function main() {
  console.log("");
  console.log("==================================================");
  console.log("1. EXISTENCIA PRESENTE EN BODEGA AUXILIAR");
  console.log("==================================================");

  const [auxiliar] = await db.query(`
    SELECT
      eb.id_existencia,
      eb.id_bodega,
      b.nombre AS bodega,
      i.id_producto,
      i.nombre AS producto,
      l.id_lote,
      eb.cantidad_actual,
      eb.ubicacion,
      eb.saldo_historico,
      eb.fecha_actualizacion
    FROM existencias_bodega eb
    INNER JOIN bodegas b
      ON b.id_bodega = eb.id_bodega
    INNER JOIN lotes l
      ON l.id_lote = eb.id_lote
    INNER JOIN inventario i
      ON i.id_producto = l.id_producto
    WHERE eb.id_bodega = 2
      AND eb.cantidad_actual <> 0
    ORDER BY eb.fecha_actualizacion DESC
  `);

  console.table(auxiliar);

  console.log("");
  console.log("==================================================");
  console.log("2. MOVIMIENTOS RELACIONADOS CON LA AUXILIAR");
  console.log("==================================================");

  const [movimientos] = await db.query(`
    SELECT
      m.id_movimiento,
      m.tipo,
      bo.nombre AS bodega_origen,
      bd.nombre AS bodega_destino,
      m.id_producto,
      i.nombre AS producto,
      m.id_lote,
      m.cantidad,
      m.referencia_tipo,
      m.referencia_id,
      m.observacion,
      m.saldo_resultante,
      m.fecha_movimiento
    FROM movimientos_inventario m
    LEFT JOIN bodegas bo
      ON bo.id_bodega = m.id_bodega_origen
    LEFT JOIN bodegas bd
      ON bd.id_bodega = m.id_bodega_destino
    INNER JOIN inventario i
      ON i.id_producto = m.id_producto
    WHERE m.id_bodega_origen = 2
       OR m.id_bodega_destino = 2
    ORDER BY m.id_movimiento DESC
    LIMIT 30
  `);

  console.table(movimientos);

  console.log("");
  console.log("==================================================");
  console.log("3. ULTIMAS ENTRADAS REGISTRADAS");
  console.log("==================================================");

  const [entradas] = await db.query(`
    SELECT
      e.*,
      i.nombre AS producto,
      b.nombre AS bodega
    FROM entrada e
    LEFT JOIN inventario i
      ON i.id_producto = e.id_producto
    LEFT JOIN bodegas b
      ON b.id_bodega = e.id_bodega
    ORDER BY e.id_entrada DESC
    LIMIT 15
  `);

  console.table(entradas);

  console.log("");
  console.log("==================================================");
  console.log("4. DIFERENCIAS ENTRE LOTES Y BODEGAS");
  console.log("==================================================");

  const [consistencia] = await db.query(`
    SELECT
      l.id_lote,
      i.nombre AS producto,
      l.cantidad_actual AS total_lote,

      COALESCE(
        SUM(eb.cantidad_actual),
        0
      ) AS total_en_bodegas,

      l.cantidad_actual -
      COALESCE(
        SUM(eb.cantidad_actual),
        0
      ) AS diferencia

    FROM lotes l

    INNER JOIN inventario i
      ON i.id_producto = l.id_producto

    LEFT JOIN existencias_bodega eb
      ON eb.id_lote = l.id_lote

    GROUP BY
      l.id_lote,
      i.nombre,
      l.cantidad_actual

    HAVING ABS(diferencia) > 0.001

    ORDER BY ABS(diferencia) DESC
  `);

  if (consistencia.length === 0) {
    console.log(
      "No existen diferencias entre lotes y existencias por bodega."
    );
  } else {
    console.table(consistencia);
  }
}

main()
  .catch((error) => {
    console.error("");
    console.error("ERROR:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
