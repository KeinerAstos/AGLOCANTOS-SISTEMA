const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env"),
  quiet: true
});

const db = require("../config/db").promise();

async function main() {
  const [resumen] = await db.query(`
    SELECT
      b.id_bodega,
      b.nombre,
      COUNT(
        CASE
          WHEN eb.cantidad_actual <> 0
          THEN 1
        END
      ) AS lotes_con_saldo,
      SUM(
        CASE
          WHEN eb.cantidad_actual < 0
          THEN 1
          ELSE 0
        END
      ) AS lotes_negativos,
      COALESCE(
        SUM(eb.cantidad_actual),
        0
      ) AS unidades
    FROM bodegas b
    LEFT JOIN existencias_bodega eb
      ON eb.id_bodega = b.id_bodega
    GROUP BY
      b.id_bodega,
      b.nombre
    ORDER BY b.id_bodega
  `);

  console.log("");
  console.log("INVENTARIO POR BODEGA");
  console.table(resumen);

  const [diferencias] = await db.query(`
    SELECT *
    FROM (
      SELECT
        l.id_lote,
        i.nombre AS producto,
        l.cantidad_actual AS stock_consolidado,
        COALESCE(
          SUM(eb.cantidad_actual),
          0
        ) AS stock_en_bodegas,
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
    ) control
    WHERE ABS(control.diferencia) > 0.001
    ORDER BY ABS(control.diferencia) DESC
  `);

  console.log("");
  console.log("DIFERENCIAS DE CONSISTENCIA");

  if (diferencias.length === 0) {
    console.log(
      "OK: el stock consolidado coincide con las bodegas."
    );
  } else {
    console.table(diferencias);
  }
}

main()
  .catch((error) => {
    console.error("ERROR:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
