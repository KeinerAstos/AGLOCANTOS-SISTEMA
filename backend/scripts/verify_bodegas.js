const path = require('path');

function getProjectPath() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--project');
  if (index >= 0 && args[index + 1]) return path.resolve(args[index + 1]);
  return path.resolve(__dirname, '..', '..');
}

const projectPath = getProjectPath();
require('dotenv').config({
  path: path.join(projectPath, '.env'),
  quiet: true,
});

const mysql = require(
  path.join(projectPath, 'backend', 'node_modules', 'mysql2', 'promise')
);

const config = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASS || process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
};

if (String(process.env.DB_SSL || 'false').toLowerCase() === 'true') {
  config.ssl = {
    rejectUnauthorized:
      String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'false').toLowerCase() === 'true',
  };
}

async function main() {
  const connection = await mysql.createConnection(config);

  try {
    console.log('');
    console.log('============================================================');
    console.log('MULTI-WAREHOUSE POST-MIGRATION VERIFICATION');
    console.log('============================================================');

    const [database] = await connection.query(
      `SELECT DATABASE() AS base_actual, VERSION() AS version`
    );
    console.table(database);

    const [tables] = await connection.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name IN (
          'bodegas',
          'existencias_bodega',
          'movimientos_inventario',
          'traslados_bodega',
          'traslado_bodega_detalle'
        )
      ORDER BY table_name
    `);
    console.log('Warehouse tables:');
    console.table(tables);

    const [warehouses] = await connection.query(`
      SELECT
        id_bodega,
        codigo,
        nombre,
        es_principal,
        activa
      FROM bodegas
      ORDER BY es_principal DESC, id_bodega
    `);
    console.log('Configured warehouses:');
    console.table(warehouses);

    const [columns] = await connection.query(`
      SELECT table_name, column_name, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND column_name = 'id_bodega'
        AND table_name IN ('entrada','ventas','facturas_c','facturas_f','salida')
      ORDER BY table_name
    `);
    console.log('Operational warehouse columns:');
    console.table(columns);

    const [triggers] = await connection.query(`
      SELECT trigger_name, event_manipulation, event_object_table, action_timing
      FROM information_schema.triggers
      WHERE trigger_schema = DATABASE()
        AND trigger_name IN (
          'bi_entrada_bodega_validar',
          'ai_entrada_bodega_stock',
          'bi_ventas_bodega_stock',
          'ai_ventas_bodega_stock',
          'ad_ventas_bodega_stock',
          'bi_facturasf_bodega_stock',
          'ai_facturasf_bodega_stock',
          'bi_facturasc_bodega_stock',
          'ai_facturasc_bodega_stock'
        )
      ORDER BY event_object_table, trigger_name
    `);
    console.log('Warehouse stock triggers:');
    console.table(triggers);

    const [consistency] = await connection.query(`
      SELECT
        COUNT(*) AS lotes,
        SUM(
          CASE
            WHEN ABS(
              COALESCE(l.cantidad_actual, 0) -
              (COALESCE(x.stock_bodegas, 0) + COALESCE(tr.stock_transito, 0))
            ) > 0.009
            THEN 1 ELSE 0
          END
        ) AS diferencias,
        COALESCE(SUM(l.cantidad_actual), 0) AS stock_consolidado,
        COALESCE(SUM(x.stock_bodegas), 0) AS stock_fisico,
        COALESCE(SUM(tr.stock_transito), 0) AS stock_transito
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
    console.log('Stock consistency:');
    console.table(consistency);

    const [historical] = await connection.query(`
      SELECT
        (SELECT COUNT(*) FROM entrada WHERE id_bodega IS NULL OR id_bodega = 0)
          AS entradas_sin_bodega,
        (SELECT COUNT(*) FROM ventas WHERE id_bodega IS NULL OR id_bodega = 0)
          AS ventas_sin_bodega,
        (SELECT COUNT(*) FROM facturas_c WHERE id_bodega IS NULL OR id_bodega = 0)
          AS facturas_c_sin_bodega,
        (SELECT COUNT(*) FROM facturas_f WHERE id_bodega IS NULL OR id_bodega = 0)
          AS facturas_f_sin_bodega,
        (SELECT COUNT(*) FROM salida WHERE id_bodega IS NULL OR id_bodega = 0)
          AS salidas_sin_bodega
    `);
    console.log('Operations without warehouse:');
    console.table(historical);

    const expectedTables = 5;
    const expectedTriggers = 9;
    const differences = Number(consistency[0]?.diferencias || 0);
    const missingAssignments = Object.values(historical[0] || {}).reduce(
      (sum, value) => sum + Number(value || 0),
      0
    );

    if (
      tables.length !== expectedTables ||
      triggers.length !== expectedTriggers ||
      warehouses.length < 2 ||
      columns.length !== 5 ||
      differences !== 0 ||
      missingAssignments !== 0
    ) {
      throw new Error(
        'Verification found an incomplete warehouse migration. Do not start operations until the reported difference is reviewed.'
      );
    }

    console.log('');
    console.log('VERIFICATION COMPLETED: OK');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('');
  console.error('VERIFICATION ERROR');
  console.error(error.message || error);
  process.exitCode = 1;
});
