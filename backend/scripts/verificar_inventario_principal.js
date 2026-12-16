const path = require("path");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env"),
  quiet: true
});

const db = require("../config/db").promise();

async function main() {
  console.log("");
  console.log("BODEGAS CONFIGURADAS");

  const [bodegas] = await db.query(`
    SELECT
      id_bodega,
      codigo,
      nombre,
      es_principal,
      activa
    FROM bodegas
    ORDER BY id_bodega
  `);

  console.table(bodegas);

  console.log("");
  console.log("EXISTENCIA FISICA POR BODEGA");

  const [existencias] = await db.query(`
    SELECT
      b.id_bodega,
      b.nombre,
      COUNT(eb.id_lote) AS lotes,
      COALESCE(SUM(eb.cantidad_actual), 0) AS unidades
    FROM bodegas b
    LEFT JOIN existencias_bodega eb
      ON eb.id_bodega = b.id_bodega
    GROUP BY
      b.id_bodega,
      b.nombre
    ORDER BY b.id_bodega
  `);

  console.table(existencias);

  console.log("");
  console.log("OPERACIONES HISTORICAS POR BODEGA");

  const [operaciones] = await db.query(`
    SELECT
      b.id_bodega,
      b.nombre,

      (
        SELECT COUNT(*)
        FROM entrada e
        WHERE e.id_bodega = b.id_bodega
      ) AS entradas,

      (
        SELECT COUNT(*)
        FROM ventas v
        WHERE v.id_bodega = b.id_bodega
      ) AS ventas,

      (
        SELECT COUNT(*)
        FROM facturas_c fc
        WHERE fc.id_bodega = b.id_bodega
      ) AS facturas_pagadas,

      (
        SELECT COUNT(*)
        FROM facturas_f ff
        WHERE ff.id_bodega = b.id_bodega
      ) AS facturas_pendientes,

      (
        SELECT COUNT(*)
        FROM salida s
        WHERE s.id_bodega = b.id_bodega
      ) AS salidas

    FROM bodegas b
    ORDER BY b.id_bodega
  `);

  console.table(operaciones);

  console.log("");
  console.log("REGISTROS HISTORICOS QUE NO ESTAN EN LA PRINCIPAL");

  const [fueraPrincipal] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM entrada
       WHERE id_bodega <> 1) AS entradas,

      (SELECT COUNT(*) FROM ventas
       WHERE id_bodega <> 1) AS ventas,

      (SELECT COUNT(*) FROM facturas_c
       WHERE id_bodega <> 1) AS facturas_pagadas,

      (SELECT COUNT(*) FROM facturas_f
       WHERE id_bodega <> 1) AS facturas_pendientes,

      (SELECT COUNT(*) FROM salida
       WHERE id_bodega <> 1) AS salidas
  `);

  console.table(fueraPrincipal);

  console.log("");
  console.log("STOCK EN BODEGA AUXILIAR");

  const [auxiliar] = await db.query(`
    SELECT
      COUNT(*) AS lotes_con_saldo,
      COALESCE(SUM(cantidad_actual), 0) AS unidades
    FROM existencias_bodega
    WHERE id_bodega = 2
      AND cantidad_actual <> 0
  `);

  console.table(auxiliar);
}

main()
  .catch((error) => {
    console.error("ERROR:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });

