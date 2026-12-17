const fs = require('fs');
const path = require('path');

function getProjectPath() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--project');
  if (index >= 0 && args[index + 1]) {
    return path.resolve(args[index + 1]);
  }
  return path.resolve(__dirname, '..', '..');
}

function stamp() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '_',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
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
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASS || process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  multipleStatements: false,
};

if (String(process.env.DB_SSL || 'false').toLowerCase() === 'true') {
  config.ssl = {
    rejectUnauthorized:
      String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'false').toLowerCase() ===
      'true',
  };
}

const triggerNames = [
  'bi_facturasf_bodega_stock',
  'ai_facturasf_bodega_stock',
  'bi_facturasc_bodega_stock',
  'ai_facturasc_bodega_stock',
  // venta rápida (2026-12-17): antes no se corregía y seguía rechazando "Stock insuficiente en la bodega
  // seleccionada"; además su AFTER INSERT hacía UPDATE y no descontaba si el lote no tenía fila en la bodega.
  'bi_ventas_bodega_stock',
  'ai_ventas_bodega_stock',
];

async function backupTriggers(connection) {
  const backupDir = path.join(
    projectPath,
    'backups',
    `triggers_stock_negativo_${stamp()}`
  );
  fs.mkdirSync(backupDir, { recursive: true });

  const lines = [
    '-- Respaldo de triggers antes de permitir inventario negativo',
    `-- Base de datos: ${config.database}`,
    `-- Fecha: ${new Date().toISOString()}`,
    '',
  ];

  for (const name of triggerNames) {
    const [rows] = await connection.query(`SHOW CREATE TRIGGER \`${name}\``);
    if (!rows.length) {
      lines.push(`-- El trigger ${name} no existia.`);
      lines.push('');
      continue;
    }

    const row = rows[0];
    const createSql =
      row['SQL Original Statement'] ||
      row['Create Trigger'] ||
      row['CREATE TRIGGER'] ||
      null;

    if (createSql) {
      lines.push(`DROP TRIGGER IF EXISTS \`${name}\`;`);
      lines.push(`${createSql};`);
      lines.push('');
    }
  }

  const backupFile = path.join(backupDir, 'triggers_anteriores.sql');
  fs.writeFileSync(backupFile, lines.join('\n'), 'utf8');
  return backupFile;
}

async function recreateTrigger(connection, name, sql) {
  await connection.query(`DROP TRIGGER IF EXISTS \`${name}\``);
  await connection.query(sql);
  console.log(`  OK ${name}`);
}

async function patchMigrationFile() {
  const migrationPath = path.join(
    projectPath,
    'backend',
    'scripts',
    'migrate_bodegas.js'
  );

  if (!fs.existsSync(migrationPath)) {
    console.warn('  AVISO: no se encontro migrate_bodegas.js para actualizarlo.');
    return false;
  }

  const original = fs.readFileSync(migrationPath, 'utf8');
  let updated = original;

  updated = updated.replace(
    /IF NEW\.cantidad > disponible THEN\s+SIGNAL SQLSTATE '45000'\s+SET MESSAGE_TEXT = 'Stock insuficiente para la venta a credito';\s+END IF;/g,
    `-- STR permite inventario negativo mientras se cargan las entradas historicas.\n        -- No se bloquea la venta a credito por saldo insuficiente.`
  );

  updated = updated.replace(
    /IF NEW\.cantidad > disponible THEN\s+SIGNAL SQLSTATE '45000'\s+SET MESSAGE_TEXT = 'Stock insuficiente para la venta facturada';\s+END IF;/g,
    `-- STR permite inventario negativo mientras se cargan las entradas historicas.\n          -- No se bloquea la venta facturada por saldo insuficiente.`
  );

  updated = updated.replace(
    /IF NEW\.cantidad_venta > disponible THEN\s+SIGNAL SQLSTATE '45000'\s+SET MESSAGE_TEXT = 'Stock insuficiente en la bodega seleccionada';\s+END IF;/g,
    `-- STR permite inventario negativo mientras se cargan las entradas historicas.\n        -- No se bloquea la venta rapida por saldo insuficiente.`
  );

  updated = updated.replace(
    /UPDATE existencias_bodega\s+SET cantidad_actual = cantidad_actual - NEW\.cantidad_venta,\s+saldo_historico = 0\s+WHERE id_bodega = NEW\.id_bodega\s+AND id_lote = NEW\.id_lote;/g,
    `INSERT INTO existencias_bodega\n          (id_bodega, id_lote, cantidad_actual, saldo_historico)\n        VALUES\n          (NEW.id_bodega, NEW.id_lote, -NEW.cantidad_venta, 0)\n        ON DUPLICATE KEY UPDATE\n          cantidad_actual = cantidad_actual - NEW.cantidad_venta,\n          saldo_historico = 0;`
  );

  if (updated === original) {
    console.warn(
      '  AVISO: migrate_bodegas.js no tenia los bloques esperados; no se modifico.'
    );
    return false;
  }

  const backupPath = `${migrationPath}.bak_stock_negativo_${stamp()}`;
  fs.copyFileSync(migrationPath, backupPath);
  fs.writeFileSync(migrationPath, updated, 'utf8');
  console.log(`  OK migracion futura actualizada: ${migrationPath}`);
  console.log(`  Respaldo: ${backupPath}`);
  return true;
}

async function main() {
  let connection;

  try {
    console.log('');
    console.log('============================================================');
    console.log('CORRECCION DE TRIGGERS - INVENTARIO NEGATIVO');
    console.log('============================================================');
    console.log(`Proyecto: ${projectPath}`);
    console.log(`Base de datos: ${config.database}`);

    connection = await mysql.createConnection(config);

    const [dbRows] = await connection.query(
      'SELECT DATABASE() AS base_datos, VERSION() AS version_mysql'
    );
    console.table(dbRows);

    const backupFile = await backupTriggers(connection);
    console.log(`Respaldo SQL: ${backupFile}`);
    console.log('');
    console.log('Recreando triggers...');

    await recreateTrigger(
      connection,
      'bi_facturasf_bodega_stock',
      `
      CREATE TRIGGER bi_facturasf_bodega_stock
      BEFORE INSERT ON facturas_f
      FOR EACH ROW
      BEGIN
        IF NEW.id_bodega IS NULL OR NEW.id_bodega = 0 THEN
          SET NEW.id_bodega = 1;
        END IF;

        IF NEW.id_lote IS NULL OR NEW.id_lote = 0 THEN
          SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La venta a credito debe indicar un lote';
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ai_facturasf_bodega_stock',
      `
      CREATE TRIGGER ai_facturasf_bodega_stock
      AFTER INSERT ON facturas_f
      FOR EACH ROW
      BEGIN
        INSERT INTO existencias_bodega
          (id_bodega, id_lote, cantidad_actual, saldo_historico)
        VALUES
          (NEW.id_bodega, NEW.id_lote, -NEW.cantidad, 0)
        ON DUPLICATE KEY UPDATE
          cantidad_actual = cantidad_actual - NEW.cantidad,
          saldo_historico = 0;

        INSERT INTO movimientos_inventario
          (
            tipo,
            id_bodega_origen,
            id_producto,
            id_lote,
            cantidad,
            referencia_tipo,
            referencia_id,
            observacion,
            saldo_resultante
          )
        SELECT
          'VENTA_CREDITO',
          NEW.id_bodega,
          NEW.id_producto,
          NEW.id_lote,
          NEW.cantidad,
          'FACTURA_FIANZA',
          CAST(NEW.id_factura AS CHAR),
          'Salida por venta a credito; se permite saldo negativo',
          eb.cantidad_actual
        FROM existencias_bodega eb
        WHERE eb.id_bodega = NEW.id_bodega
          AND eb.id_lote = NEW.id_lote;
      END
      `
    );

    await recreateTrigger(
      connection,
      'bi_facturasc_bodega_stock',
      `
      CREATE TRIGGER bi_facturasc_bodega_stock
      BEFORE INSERT ON facturas_c
      FOR EACH ROW
      BEGIN
        DECLARE bodega_fianza INT DEFAULT NULL;

        IF NEW.origen_operacion IS NULL
           OR NEW.origen_operacion = ''
           OR NEW.origen_operacion = 'AUTO' THEN

          SELECT MAX(ff.id_bodega) INTO bodega_fianza
          FROM facturas_f ff
          WHERE ff.id_factura = NEW.id_factura
            AND ff.id_cliente = NEW.id_cliente
            AND ff.id_producto = NEW.id_producto
            AND ff.id_lote = NEW.id_lote;

          IF bodega_fianza IS NOT NULL THEN
            SET NEW.origen_operacion = 'PAGO_FIANZA';
            SET NEW.id_bodega = bodega_fianza;
          ELSE
            SET NEW.origen_operacion = 'VENTA_DIRECTA';
          END IF;
        END IF;

        IF NEW.id_bodega IS NULL OR NEW.id_bodega = 0 THEN
          SET NEW.id_bodega = 1;
        END IF;

        IF NEW.id_lote IS NULL OR NEW.id_lote = 0 THEN
          SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La venta facturada debe indicar un lote';
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ai_facturasc_bodega_stock',
      `
      CREATE TRIGGER ai_facturasc_bodega_stock
      AFTER INSERT ON facturas_c
      FOR EACH ROW
      BEGIN
        IF NEW.origen_operacion = 'VENTA_DIRECTA' THEN
          INSERT INTO existencias_bodega
            (id_bodega, id_lote, cantidad_actual, saldo_historico)
          VALUES
            (NEW.id_bodega, NEW.id_lote, -NEW.cantidad, 0)
          ON DUPLICATE KEY UPDATE
            cantidad_actual = cantidad_actual - NEW.cantidad,
            saldo_historico = 0;

          INSERT INTO movimientos_inventario
            (
              tipo,
              id_bodega_origen,
              id_producto,
              id_lote,
              cantidad,
              referencia_tipo,
              referencia_id,
              observacion,
              saldo_resultante
            )
          SELECT
            'VENTA_FACTURADA',
            NEW.id_bodega,
            NEW.id_producto,
            NEW.id_lote,
            NEW.cantidad,
            'FACTURA_CANCELADA',
            CAST(NEW.id_factura AS CHAR),
            'Salida por venta facturada; se permite saldo negativo',
            eb.cantidad_actual
          FROM existencias_bodega eb
          WHERE eb.id_bodega = NEW.id_bodega
            AND eb.id_lote = NEW.id_lote;
        ELSEIF NEW.origen_operacion = 'PAGO_FIANZA' THEN
          INSERT INTO movimientos_inventario
            (
              tipo,
              id_bodega_origen,
              id_producto,
              id_lote,
              cantidad,
              referencia_tipo,
              referencia_id,
              observacion,
              saldo_resultante
            )
          SELECT
            'PAGO_FIANZA',
            NEW.id_bodega,
            NEW.id_producto,
            NEW.id_lote,
            0,
            'FACTURA_FIANZA',
            CAST(NEW.id_factura AS CHAR),
            'Pago de credito; no modifica nuevamente el inventario',
            eb.cantidad_actual
          FROM existencias_bodega eb
          WHERE eb.id_bodega = NEW.id_bodega
            AND eb.id_lote = NEW.id_lote;
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'bi_ventas_bodega_stock',
      `
      CREATE TRIGGER bi_ventas_bodega_stock
      BEFORE INSERT ON ventas
      FOR EACH ROW
      BEGIN
        DECLARE lote_producto INT DEFAULT 0;
        DECLARE bodega_activa INT DEFAULT 0;

        IF NEW.id_bodega IS NULL OR NEW.id_bodega = 0 THEN
          SET NEW.id_bodega = 1;
        END IF;

        SELECT COUNT(*) INTO bodega_activa
        FROM bodegas
        WHERE id_bodega = NEW.id_bodega
          AND activa = 1;

        IF bodega_activa = 0 THEN
          SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La bodega seleccionada no existe o esta inactiva';
        END IF;

        SELECT COUNT(*) INTO lote_producto
        FROM lotes
        WHERE id_lote = NEW.id_lote
          AND id_producto = NEW.id_producto;

        IF lote_producto = 0 THEN
          SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'El lote no pertenece al producto seleccionado';
        END IF;

        -- STR permite inventario negativo mientras se cargan las entradas historicas.
        -- No se bloquea la venta rapida por saldo insuficiente.
      END
      `
    );

    await recreateTrigger(
      connection,
      'ai_ventas_bodega_stock',
      `
      CREATE TRIGGER ai_ventas_bodega_stock
      AFTER INSERT ON ventas
      FOR EACH ROW
      BEGIN
        INSERT INTO existencias_bodega
          (id_bodega, id_lote, cantidad_actual, saldo_historico)
        VALUES
          (NEW.id_bodega, NEW.id_lote, -NEW.cantidad_venta, 0)
        ON DUPLICATE KEY UPDATE
          cantidad_actual = cantidad_actual - NEW.cantidad_venta,
          saldo_historico = 0;

        INSERT INTO movimientos_inventario
          (
            tipo,
            id_bodega_origen,
            id_producto,
            id_lote,
            cantidad,
            referencia_tipo,
            referencia_id,
            observacion,
            saldo_resultante
          )
        SELECT
          'VENTA_RAPIDA',
          NEW.id_bodega,
          NEW.id_producto,
          NEW.id_lote,
          NEW.cantidad_venta,
          'VENTA',
          CAST(NEW.id_venta AS CHAR),
          'Salida por venta rapida; se permite saldo negativo',
          eb.cantidad_actual
        FROM existencias_bodega eb
        WHERE eb.id_bodega = NEW.id_bodega
          AND eb.id_lote = NEW.id_lote;
      END
      `
    );

    console.log('');
    console.log('Verificando triggers...');

    const [triggerRows] = await connection.query(
      `SELECT TRIGGER_NAME, EVENT_MANIPULATION, ACTION_TIMING, ACTION_STATEMENT
       FROM information_schema.TRIGGERS
       WHERE TRIGGER_SCHEMA = DATABASE()
         AND TRIGGER_NAME IN (?)
       ORDER BY TRIGGER_NAME`,
      [triggerNames]
    );

    if (triggerRows.length !== triggerNames.length) {
      throw new Error(
        `Se esperaban ${triggerNames.length} triggers y se encontraron ${triggerRows.length}.`
      );
    }

    const blockers = triggerRows.filter((row) =>
      String(row.ACTION_STATEMENT || '').includes('Stock insuficiente')
    );

    if (blockers.length > 0) {
      throw new Error(
        `Todavia existen validaciones de stock en: ${blockers
          .map((row) => row.TRIGGER_NAME)
          .join(', ')}`
      );
    }

    console.table(
      triggerRows.map((row) => ({
        trigger: row.TRIGGER_NAME,
        momento: row.ACTION_TIMING,
        evento: row.EVENT_MANIPULATION,
        permite_negativo: !String(row.ACTION_STATEMENT || '').includes(
          'Stock insuficiente'
        ),
      }))
    );

    await patchMigrationFile();

    console.log('');
    console.log('CORRECCION APLICADA CORRECTAMENTE');
    console.log('- La base de datos ya no bloquea ventas por stock insuficiente.');
    console.log('- Si el lote no tiene existencia en la bodega, se crea en negativo.');
    console.log('- Aplica a venta rapida, venta facturada y venta a credito.');
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}

main().catch((error) => {
  console.error('');
  console.error('NO SE PUDO APLICAR LA CORRECCION');
  console.error(error);
  process.exitCode = 1;
});
