const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, "..", "..", ".env")
});

const db = require("../config/db").promise();

async function existeTabla(nombre) {
  const [rows] = await db.query(
    `
      SELECT COUNT(*) AS existe
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name = ?
    `,
    [nombre]
  );

  return Number(rows[0].existe) === 1;
}

async function main() {
  console.log("");
  console.log("==================================================");
  console.log("1. CONFIGURACIÓN LEÍDA DESDE .env");
  console.log("==================================================");

  console.table([{
    DB_HOST: process.env.DB_HOST,
    DB_PORT: process.env.DB_PORT || "3306",
    DB_NAME: process.env.DB_NAME,
    DB_USER: process.env.DB_USER,
    DB_SSL: process.env.DB_SSL || "false",
    NODE_ENV: process.env.NODE_ENV || "sin definir"
  }]);

  console.log("");
  console.log("==================================================");
  console.log("2. SERVIDOR Y BASE REALMENTE CONECTADOS");
  console.log("==================================================");

  const [conexion] = await db.query(`
    SELECT
      DATABASE() AS base_actual,
      @@hostname AS servidor_mysql,
      @@port AS puerto_mysql,
      VERSION() AS version_mysql,
      CURRENT_USER() AS usuario_autenticado,
      USER() AS usuario_conexion,
      @@sql_mode AS sql_mode
  `);

  console.table(conexion);

  const tablas = [
    "usuarios",
    "clientes",
    "inventario",
    "lotes",
    "entrada",
    "ventas",
    "facturas_c",
    "facturas_f",
    "salida"
  ];

  console.log("");
  console.log("==================================================");
  console.log("3. TABLAS Y CANTIDAD EXACTA DE REGISTROS");
  console.log("==================================================");

  const conteos = [];

  for (const tabla of tablas) {
    if (await existeTabla(tabla)) {
      const [rows] = await db.query(
        `SELECT COUNT(*) AS total FROM \`${tabla}\``
      );

      conteos.push({
        tabla,
        existe: "Sí",
        registros: Number(rows[0].total)
      });
    } else {
      conteos.push({
        tabla,
        existe: "No",
        registros: null
      });
    }
  }

  console.table(conteos);

  console.log("");
  console.log("==================================================");
  console.log("4. USUARIOS");
  console.log("==================================================");

  if (await existeTabla("usuarios")) {
    const [usuarios] = await db.query(`
      SELECT
        id_usuario,
        nombre,
        email,
        rol,
        estado,
        LENGTH(password) AS longitud_hash,
        LEFT(password, 4) AS inicio_hash
      FROM usuarios
      ORDER BY id_usuario
    `);

    console.table(usuarios);
  }

  console.log("");
  console.log("==================================================");
  console.log("5. INVENTARIO Y LOTES");
  console.log("==================================================");

  const [inventario] = await db.query(`
    SELECT
      COUNT(*) AS productos,
      SUM(
        CASE
          WHEN nombre IS NULL OR TRIM(nombre) = '' THEN 1
          ELSE 0
        END
      ) AS productos_sin_nombre
    FROM inventario
  `);

  console.table(inventario);

  const [lotes] = await db.query(`
    SELECT
      COUNT(*) AS lotes,
      SUM(CASE WHEN id_producto IS NULL THEN 1 ELSE 0 END)
        AS lotes_sin_producto,
      SUM(CASE WHEN cantidad_actual < 0 THEN 1 ELSE 0 END)
        AS lotes_negativos,
      SUM(CASE WHEN precio_compra IS NULL THEN 1 ELSE 0 END)
        AS lotes_sin_precio,
      SUM(COALESCE(cantidad_actual, 0)) AS stock_total,
      SUM(
        COALESCE(cantidad_actual, 0) *
        COALESCE(precio_compra, 0)
      ) AS valor_inventario
    FROM lotes
  `);

  console.table(lotes);

  const fuentes = [
    {
      tabla: "ventas",
      cantidad: "cantidad_venta",
      fecha: "fecha_venta",
      identificador: "id_venta"
    },
    {
      tabla: "facturas_c",
      cantidad: "cantidad",
      fecha: "fecha_cancelacion",
      identificador: "id_factura"
    },
    {
      tabla: "facturas_f",
      cantidad: "cantidad",
      fecha: "fecha_venta",
      identificador: "id_factura"
    }
  ];

  console.log("");
  console.log("==================================================");
  console.log("6. INTEGRIDAD DE LAS FUENTES DE VENTA");
  console.log("==================================================");

  for (const fuente of fuentes) {
    if (!(await existeTabla(fuente.tabla))) {
      continue;
    }

    const [integridad] = await db.query(`
      SELECT
        COUNT(*) AS filas_totales,

        SUM(
          CASE WHEN t.${fuente.fecha} IS NULL
          THEN 1 ELSE 0 END
        ) AS sin_fecha_reporte,

        SUM(
          CASE WHEN t.id_producto IS NULL
          THEN 1 ELSE 0 END
        ) AS sin_id_producto,

        SUM(
          CASE WHEN i.id_producto IS NULL
          THEN 1 ELSE 0 END
        ) AS producto_no_existe,

        SUM(
          CASE WHEN t.id_lote IS NULL OR t.id_lote = 0
          THEN 1 ELSE 0 END
        ) AS sin_id_lote,

        SUM(
          CASE
            WHEN t.id_lote IS NOT NULL
             AND t.id_lote <> 0
             AND l.id_lote IS NULL
            THEN 1
            ELSE 0
          END
        ) AS lote_no_existe,

        SUM(
          CASE
            WHEN l.id_lote IS NOT NULL
             AND l.id_producto <> t.id_producto
            THEN 1
            ELSE 0
          END
        ) AS lote_de_otro_producto,

        MIN(t.${fuente.fecha}) AS fecha_minima,
        MAX(t.${fuente.fecha}) AS fecha_maxima

      FROM ${fuente.tabla} t

      LEFT JOIN inventario i
        ON i.id_producto = t.id_producto

      LEFT JOIN lotes l
        ON l.id_lote = t.id_lote
    `);

    console.log("");
    console.log(`FUENTE: ${fuente.tabla}`);
    console.table(integridad);
  }

  console.log("");
  console.log("==================================================");
  console.log("7. TOTALES CRUDOS VS TOTALES QUE ENTRAN AL REPORTE");
  console.log("==================================================");

  for (const fuente of fuentes) {
    if (!(await existeTabla(fuente.tabla))) {
      continue;
    }

    const [crudo] = await db.query(`
      SELECT
        COUNT(*) AS filas_con_fecha,
        COUNT(DISTINCT ${fuente.identificador}) AS documentos,
        SUM(COALESCE(${fuente.cantidad}, 0)) AS unidades,
        SUM(
          COALESCE(precio_venta, 0) *
          COALESCE(${fuente.cantidad}, 0)
        ) AS ventas
      FROM ${fuente.tabla}
      WHERE ${fuente.fecha} IS NOT NULL
    `);

    const [reporte] = await db.query(`
      SELECT
        COUNT(*) AS filas_que_entran_reporte,
        COUNT(DISTINCT t.${fuente.identificador}) AS documentos,
        SUM(COALESCE(t.${fuente.cantidad}, 0)) AS unidades,

        SUM(
          COALESCE(t.precio_venta, 0) *
          COALESCE(t.${fuente.cantidad}, 0)
        ) AS ventas,

        SUM(
          COALESCE(l.precio_compra, 0) *
          COALESCE(t.${fuente.cantidad}, 0)
        ) AS costo,

        SUM(
          (
            COALESCE(t.precio_venta, 0) -
            COALESCE(l.precio_compra, 0)
          ) *
          COALESCE(t.${fuente.cantidad}, 0)
        ) AS ganancia

      FROM ${fuente.tabla} t

      INNER JOIN lotes l
        ON l.id_lote = t.id_lote

      WHERE t.${fuente.fecha} IS NOT NULL
    `);

    console.log("");
    console.log(`FUENTE: ${fuente.tabla}`);
    console.log("TOTAL DIRECTO DE LA TABLA:");
    console.table(crudo);
    console.log("TOTAL DESPUÉS DEL INNER JOIN CON LOTES:");
    console.table(reporte);
  }

  console.log("");
  console.log("==================================================");
  console.log("8. FACTURAS PRESENTES A LA VEZ COMO PENDIENTES Y PAGADAS");
  console.log("==================================================");

  if (
    await existeTabla("facturas_f") &&
    await existeTabla("facturas_c")
  ) {
    const [duplicadas] = await db.query(`
      SELECT
        f.id_factura,
        f.id_cliente,
        COUNT(DISTINCT f.id_codigo) AS filas_pendientes,
        COUNT(DISTINCT c.id_codigo) AS filas_pagadas
      FROM facturas_f f

      INNER JOIN facturas_c c
        ON c.id_factura = f.id_factura
       AND c.id_cliente = f.id_cliente

      GROUP BY
        f.id_factura,
        f.id_cliente

      ORDER BY f.id_factura
    `);

    if (duplicadas.length === 0) {
      console.log(
        "No hay facturas simultáneamente en facturas_f y facturas_c."
      );
    } else {
      console.table(duplicadas);
    }
  }

  console.log("");
  console.log("==================================================");
  console.log("9. RESUMEN DE INTERPRETACIÓN");
  console.log("==================================================");

  console.log(
    "ventas     = ventas rápidas"
  );

  console.log(
    "facturas_c = facturas pagadas, agrupadas por fecha_cancelacion"
  );

  console.log(
    "facturas_f = cartera pendiente, pero actualmente incluida como venta"
  );

  console.log(
    "Las filas sin un lote válido no entran en los reportes."
  );
}

main()
  .catch((error) => {
    console.error("");
    console.error("ERROR DEL DIAGNÓSTICO:");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end();
  });
