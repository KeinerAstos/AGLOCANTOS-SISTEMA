const path = require('path');

function getProjectPath() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--project');
  if (index >= 0 && args[index + 1]) return path.resolve(args[index + 1]);
  return path.resolve(__dirname, '..', '..');
}

const projectPath = getProjectPath();
require('dotenv').config({ path: path.join(projectPath, '.env'), quiet: true });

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
      String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'false').toLowerCase() ===
      'true',
  };
}

async function main() {
  const connection = await mysql.createConnection(config);

  try {
    console.log('');
    console.log('============================================================');
    console.log('VERIFICACION MODULO DE INVERSIONES');
    console.log('============================================================');

    const [database] = await connection.query(
      `SELECT DATABASE() AS base_actual, VERSION() AS version`
    );
    console.table(database);

    const expectedTables = [
      'propietarios_inventario',
      'inversiones',
      'aportes_inversion',
      'compras_inversion',
      'operaciones_inversion',
      'liquidaciones_inversion',
      'liquidacion_inversion_detalle',
    ];

    const [tables] = await connection.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = DATABASE()
         AND table_name IN (?)
       ORDER BY table_name`,
      [expectedTables]
    );
    console.log('Investment tables:');
    console.table(tables);

    const [columns] = await connection.query(`
      SELECT column_name, column_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'lotes'
        AND column_name IN (
          'id_propietario_inventario',
          'id_inversion',
          'codigo_lote_inversion'
        )
      ORDER BY ordinal_position
    `);
    console.log('Lot ownership columns:');
    console.table(columns);

    const [owners] = await connection.query(`
      SELECT id_propietario, tipo, codigo, nombre, activo
      FROM propietarios_inventario
      ORDER BY id_propietario
    `);
    console.log('Inventory owners:');
    console.table(owners);

    const [lots] = await connection.query(`
      SELECT
        COUNT(*) AS lotes,
        SUM(CASE WHEN id_propietario_inventario IS NULL THEN 1 ELSE 0 END)
          AS sin_propietario,
        SUM(CASE WHEN id_propietario_inventario = 1 THEN 1 ELSE 0 END)
          AS propiedad_empresa,
        SUM(CASE WHEN id_inversion IS NOT NULL THEN 1 ELSE 0 END)
          AS lotes_inversion
      FROM lotes
    `);
    console.log('Lot ownership summary:');
    console.table(lots);

    const expectedTriggers = [
      'bi_lotes_propietario_inversion',
      'bu_lotes_propietario_inversion',
      'ai_ventas_inversion',
      'ad_ventas_inversion',
      'ai_facturasf_inversion',
      'ad_facturasf_inversion',
      'ai_facturasc_inversion',
      'ad_facturasc_inversion',
    ];

    const [triggers] = await connection.query(
      `SELECT trigger_name, event_manipulation, event_object_table, action_timing
       FROM information_schema.triggers
       WHERE trigger_schema = DATABASE()
         AND trigger_name IN (?)
       ORDER BY trigger_name`,
      [expectedTriggers]
    );
    console.log('Investment tracking triggers:');
    console.table(triggers);

    const ok =
      tables.length === expectedTables.length &&
      columns.length === 3 &&
      triggers.length === expectedTriggers.length &&
      Number(lots[0]?.sin_propietario || 0) === 0 &&
      owners.some((item) => item.codigo === 'EMPRESA');

    if (!ok) {
      throw new Error('La verificacion encontro una instalacion incompleta.');
    }

    console.log('');
    console.log('VERIFICATION COMPLETED: OK');
  } catch (error) {
    console.error('');
    console.error('VERIFICATION ERROR');
    console.error(error);
    process.exitCode = 1;
  } finally {
    await connection.end();
  }
}

main();
