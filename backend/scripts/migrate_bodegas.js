const path = require('path');

function getProjectPath() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--project');
  if (index >= 0 && args[index + 1]) {
    return path.resolve(args[index + 1]);
  }
  return path.resolve(__dirname, '..', '..');
}

const projectPath = getProjectPath();

require('dotenv').config({
  path: path.join(projectPath, '.env'),
  quiet: true,
});

const mysql = require(path.join(projectPath, 'backend', 'node_modules', 'mysql2', 'promise'));

const config = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASS || process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  multipleStatements: false,
};

if (String(process.env.DB_SSL || 'false').toLowerCase() === 'true') {
  config.ssl = {
    rejectUnauthorized:
      String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'false').toLowerCase() === 'true',
  };
}

function stamp() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
}

async function tableExists(connection, tableName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name = ?`,
    [tableName]
  );
  return Number(rows[0]?.total || 0) > 0;
}

async function columnExists(connection, tableName, columnName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.columns
     WHERE table_schema = DATABASE()
       AND table_name = ?
       AND column_name = ?`,
    [tableName, columnName]
  );
  return Number(rows[0]?.total || 0) > 0;
}

async function indexExists(connection, tableName, indexName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.statistics
     WHERE table_schema = DATABASE()
       AND table_name = ?
       AND index_name = ?`,
    [tableName, indexName]
  );
  return Number(rows[0]?.total || 0) > 0;
}

async function constraintExists(connection, tableName, constraintName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.table_constraints
     WHERE constraint_schema = DATABASE()
       AND table_name = ?
       AND constraint_name = ?`,
    [tableName, constraintName]
  );
  return Number(rows[0]?.total || 0) > 0;
}

async function addColumn(connection, tableName, columnName, definition) {
  if (!(await columnExists(connection, tableName, columnName))) {
    await connection.query(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${definition}`
    );
    console.log(`  + ${tableName}.${columnName}`);
  }
}

async function addIndex(connection, tableName, indexName, columnsSql) {
  if (!(await indexExists(connection, tableName, indexName))) {
    await connection.query(
      `ALTER TABLE \`${tableName}\` ADD INDEX \`${indexName}\` (${columnsSql})`
    );
    console.log(`  + index ${indexName}`);
  }
}

async function addForeignKey(
  connection,
  tableName,
  constraintName,
  columnName,
  referenceTable,
  referenceColumn
) {
  if (!(await constraintExists(connection, tableName, constraintName))) {
    await connection.query(
      `ALTER TABLE \`${tableName}\`
       ADD CONSTRAINT \`${constraintName}\`
       FOREIGN KEY (\`${columnName}\`)
       REFERENCES \`${referenceTable}\` (\`${referenceColumn}\`)
       ON UPDATE CASCADE
       ON DELETE RESTRICT`
    );
    console.log(`  + foreign key ${constraintName}`);
  }
}

async function backupTable(connection, tableName, suffix) {
  if (!(await tableExists(connection, tableName))) return null;

  const backupName = `${tableName}_backup_bodegas_${suffix}`;
  if (!(await tableExists(connection, backupName))) {
    await connection.query(`CREATE TABLE \`${backupName}\` LIKE \`${tableName}\``);
    await connection.query(
      `INSERT INTO \`${backupName}\` SELECT * FROM \`${tableName}\``
    );
  }
  return backupName;
}

async function recreateTrigger(connection, name, sql) {
  await connection.query(`DROP TRIGGER IF EXISTS \`${name}\``);
  await connection.query(sql);
  console.log(`  + trigger ${name}`);
}

async function main() {
  const connection = await mysql.createConnection(config);
  const suffix = stamp();
  const backups = [];

  try {
    console.log('');
    console.log('============================================================');
    console.log('MIGRACION MULTIPLES BODEGAS - ACN STR');
    console.log('============================================================');

    const [databaseRows] = await connection.query(
      `SELECT DATABASE() AS database_name, VERSION() AS version`
    );
    console.table(databaseRows);

    const targetTables = [
      'lotes',
      'entrada',
      'ventas',
      'facturas_c',
      'facturas_f',
      'salida',
    ];

    console.log('');
    console.log('Creating safety backups...');
    for (const tableName of targetTables) {
      const backup = await backupTable(connection, tableName, suffix);
      if (backup) backups.push(backup);
    }

    console.log('');
    console.log('Creating warehouse tables...');

    await connection.query(`
      CREATE TABLE IF NOT EXISTS bodegas (
        id_bodega INT NOT NULL AUTO_INCREMENT,
        codigo VARCHAR(30) NOT NULL,
        nombre VARCHAR(120) NOT NULL,
        direccion VARCHAR(255) NULL,
        telefono VARCHAR(40) NULL,
        responsable VARCHAR(120) NULL,
        es_principal TINYINT(1) NOT NULL DEFAULT 0,
        activa TINYINT(1) NOT NULL DEFAULT 1,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id_bodega),
        UNIQUE KEY uq_bodegas_codigo (codigo),
        KEY idx_bodegas_activa (activa),
        KEY idx_bodegas_principal (es_principal)
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS existencias_bodega (
        id_existencia BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        id_bodega INT NOT NULL,
        id_lote INT NOT NULL,
        cantidad_actual DECIMAL(14,2) NOT NULL DEFAULT 0,
        ubicacion VARCHAR(120) NULL,
        saldo_historico TINYINT(1) NOT NULL DEFAULT 0,
        fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id_existencia),
        UNIQUE KEY uq_existencia_bodega_lote (id_bodega, id_lote),
        KEY idx_existencia_lote (id_lote),
        KEY idx_existencia_bodega_cantidad (id_bodega, cantidad_actual),
        CONSTRAINT fk_existencia_bodega
          FOREIGN KEY (id_bodega) REFERENCES bodegas (id_bodega)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_existencia_lote
          FOREIGN KEY (id_lote) REFERENCES lotes (id_lote)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS movimientos_inventario (
        id_movimiento BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        tipo VARCHAR(40) NOT NULL,
        id_bodega_origen INT NULL,
        id_bodega_destino INT NULL,
        id_producto INT NOT NULL,
        id_lote INT NOT NULL,
        cantidad DECIMAL(14,2) NOT NULL DEFAULT 0,
        referencia_tipo VARCHAR(40) NULL,
        referencia_id VARCHAR(80) NULL,
        id_usuario INT NULL,
        observacion VARCHAR(500) NULL,
        saldo_resultante DECIMAL(14,2) NULL,
        fecha_movimiento DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id_movimiento),
        KEY idx_mov_fecha (fecha_movimiento),
        KEY idx_mov_tipo (tipo),
        KEY idx_mov_producto (id_producto),
        KEY idx_mov_lote (id_lote),
        KEY idx_mov_bodega_origen (id_bodega_origen),
        KEY idx_mov_bodega_destino (id_bodega_destino),
        CONSTRAINT fk_mov_producto
          FOREIGN KEY (id_producto) REFERENCES inventario (id_producto)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_mov_lote
          FOREIGN KEY (id_lote) REFERENCES lotes (id_lote)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_mov_bodega_origen
          FOREIGN KEY (id_bodega_origen) REFERENCES bodegas (id_bodega)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_mov_bodega_destino
          FOREIGN KEY (id_bodega_destino) REFERENCES bodegas (id_bodega)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS traslados_bodega (
        id_traslado BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        codigo VARCHAR(30) NULL,
        id_bodega_origen INT NOT NULL,
        id_bodega_destino INT NOT NULL,
        estado ENUM('BORRADOR','ENVIADO','RECIBIDO','CANCELADO')
          NOT NULL DEFAULT 'BORRADOR',
        fecha_traslado DATE NOT NULL,
        fecha_envio DATETIME NULL,
        fecha_recepcion DATETIME NULL,
        id_usuario_crea INT NULL,
        id_usuario_envia INT NULL,
        id_usuario_recibe INT NULL,
        responsable_envio VARCHAR(120) NULL,
        responsable_recibo VARCHAR(120) NULL,
        observacion VARCHAR(500) NULL,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id_traslado),
        UNIQUE KEY uq_traslado_codigo (codigo),
        KEY idx_traslado_estado (estado),
        KEY idx_traslado_fecha (fecha_traslado),
        KEY idx_traslado_origen (id_bodega_origen),
        KEY idx_traslado_destino (id_bodega_destino),
        CONSTRAINT fk_traslado_origen
          FOREIGN KEY (id_bodega_origen) REFERENCES bodegas (id_bodega)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_traslado_destino
          FOREIGN KEY (id_bodega_destino) REFERENCES bodegas (id_bodega)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS traslado_bodega_detalle (
        id_detalle BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        id_traslado BIGINT UNSIGNED NOT NULL,
        id_producto INT NOT NULL,
        id_lote INT NOT NULL,
        cantidad DECIMAL(14,2) NOT NULL,
        PRIMARY KEY (id_detalle),
        UNIQUE KEY uq_traslado_lote (id_traslado, id_lote),
        KEY idx_detalle_producto (id_producto),
        KEY idx_detalle_lote (id_lote),
        CONSTRAINT fk_detalle_traslado
          FOREIGN KEY (id_traslado) REFERENCES traslados_bodega (id_traslado)
          ON UPDATE CASCADE ON DELETE CASCADE,
        CONSTRAINT fk_detalle_producto
          FOREIGN KEY (id_producto) REFERENCES inventario (id_producto)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_detalle_lote
          FOREIGN KEY (id_lote) REFERENCES lotes (id_lote)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    console.log('');
    console.log('Seeding initial warehouses...');
    await connection.query(
      `INSERT INTO bodegas
        (id_bodega, codigo, nombre, es_principal, activa)
       VALUES
        (1, 'PRINCIPAL', 'Bodega principal', 1, 1)
       ON DUPLICATE KEY UPDATE
        codigo = VALUES(codigo),
        es_principal = 1,
        activa = 1`
    );

    await connection.query(
      `INSERT INTO bodegas
        (id_bodega, codigo, nombre, es_principal, activa)
       VALUES
        (2, 'AUXILIAR', 'Bodega auxiliar', 0, 1)
       ON DUPLICATE KEY UPDATE
        codigo = VALUES(codigo),
        activa = 1`
    );

    await connection.query(
      `UPDATE bodegas
       SET es_principal = CASE WHEN id_bodega = 1 THEN 1 ELSE 0 END`
    );

    console.log('');
    console.log('Adding warehouse columns...');

    await addColumn(connection, 'entrada', 'id_lote', 'INT NULL AFTER id_producto');
    await addColumn(
      connection,
      'entrada',
      'id_bodega',
      'INT NOT NULL DEFAULT 1 AFTER id_lote'
    );
    await addColumn(
      connection,
      'ventas',
      'id_bodega',
      'INT NOT NULL DEFAULT 1 AFTER id_lote'
    );
    await addColumn(
      connection,
      'facturas_c',
      'id_bodega',
      'INT NOT NULL DEFAULT 1 AFTER id_lote'
    );
    await addColumn(
      connection,
      'facturas_c',
      'origen_operacion',
      "VARCHAR(30) NOT NULL DEFAULT 'AUTO' AFTER id_bodega"
    );
    await addColumn(
      connection,
      'facturas_f',
      'id_bodega',
      'INT NOT NULL DEFAULT 1 AFTER id_lote'
    );
    await addColumn(
      connection,
      'salida',
      'id_bodega',
      'INT NOT NULL DEFAULT 1 AFTER id_lote'
    );

    await addIndex(connection, 'entrada', 'idx_entrada_lote', '`id_lote`');
    await addIndex(connection, 'entrada', 'idx_entrada_bodega', '`id_bodega`');
    await addIndex(connection, 'ventas', 'idx_ventas_bodega', '`id_bodega`');
    await addIndex(connection, 'facturas_c', 'idx_facturasc_bodega', '`id_bodega`');
    await addIndex(connection, 'facturas_f', 'idx_facturasf_bodega', '`id_bodega`');
    await addIndex(connection, 'salida', 'idx_salida_bodega', '`id_bodega`');

    await addForeignKey(
      connection,
      'entrada',
      'fk_entrada_lote_bodega',
      'id_lote',
      'lotes',
      'id_lote'
    );
    await addForeignKey(
      connection,
      'entrada',
      'fk_entrada_bodega',
      'id_bodega',
      'bodegas',
      'id_bodega'
    );
    await addForeignKey(
      connection,
      'ventas',
      'fk_ventas_bodega',
      'id_bodega',
      'bodegas',
      'id_bodega'
    );
    await addForeignKey(
      connection,
      'facturas_c',
      'fk_facturasc_bodega',
      'id_bodega',
      'bodegas',
      'id_bodega'
    );
    await addForeignKey(
      connection,
      'facturas_f',
      'fk_facturasf_bodega',
      'id_bodega',
      'bodegas',
      'id_bodega'
    );
    await addForeignKey(
      connection,
      'salida',
      'fk_salida_bodega',
      'id_bodega',
      'bodegas',
      'id_bodega'
    );

    console.log('');
    console.log('Backfilling historical records...');
    for (const tableName of ['entrada', 'ventas', 'facturas_c', 'facturas_f', 'salida']) {
      if (await columnExists(connection, tableName, 'id_bodega')) {
        await connection.query(
          `UPDATE \`${tableName}\`
           SET id_bodega = 1
           WHERE id_bodega IS NULL OR id_bodega = 0`
        );
      }
    }

    await connection.query(
      `UPDATE facturas_c
       SET origen_operacion = 'HISTORICO'
       WHERE origen_operacion IS NULL
          OR origen_operacion = ''
          OR origen_operacion = 'AUTO'`
    );

    await connection.query(`
      UPDATE entrada e
      SET e.id_lote = (
        SELECT MIN(l.id_lote)
        FROM lotes l
        WHERE l.id_producto = e.id_producto
          AND (
            l.id_compra = e.id_compra
            OR (l.id_compra IS NULL AND e.id_compra IS NULL)
          )
      )
      WHERE e.id_lote IS NULL
    `);

    console.log('');
    console.log('Migrating current stock to the principal warehouse...');

    const [existingWarehouseStock] = await connection.query(
      `SELECT COUNT(*) AS total FROM existencias_bodega`
    );

    if (Number(existingWarehouseStock[0]?.total || 0) === 0) {
      await connection.query(`
        INSERT INTO existencias_bodega
          (id_bodega, id_lote, cantidad_actual, saldo_historico)
        SELECT
          1,
          l.id_lote,
          COALESCE(l.cantidad_actual, 0),
          1
        FROM lotes l
      `);

      await connection.query(`
        INSERT INTO movimientos_inventario
          (
            tipo,
            id_bodega_destino,
            id_producto,
            id_lote,
            cantidad,
            referencia_tipo,
            referencia_id,
            observacion,
            saldo_resultante
          )
        SELECT
          'SALDO_INICIAL',
          1,
          l.id_producto,
          l.id_lote,
          COALESCE(l.cantidad_actual, 0),
          'MIGRACION_BODEGAS',
          CAST(l.id_lote AS CHAR),
          'Saldo historico heredado al activar multiples bodegas',
          COALESCE(l.cantidad_actual, 0)
        FROM lotes l
      `);
    } else {
      console.log(
        '  Existing warehouse balances detected. Initial stock migration was skipped.'
      );
    }

    console.log('');
    console.log('Replacing stock synchronization triggers...');

    await connection.query('DROP TRIGGER IF EXISTS tg_completar_lote_antes_insert');

    await recreateTrigger(
      connection,
      'bi_entrada_bodega_validar',
      `
      CREATE TRIGGER bi_entrada_bodega_validar
      BEFORE INSERT ON entrada
      FOR EACH ROW
      BEGIN
        IF NEW.id_bodega IS NULL OR NEW.id_bodega = 0 THEN
          SET NEW.id_bodega = 1;
        END IF;

        IF NEW.id_lote IS NULL OR NEW.id_lote = 0 THEN
          SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La entrada debe indicar el lote y la bodega';
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ai_entrada_bodega_stock',
      `
      CREATE TRIGGER ai_entrada_bodega_stock
      AFTER INSERT ON entrada
      FOR EACH ROW
      BEGIN
        INSERT INTO existencias_bodega
          (id_bodega, id_lote, cantidad_actual, saldo_historico)
        VALUES
          (NEW.id_bodega, NEW.id_lote, NEW.cantidad, 0)
        ON DUPLICATE KEY UPDATE
          cantidad_actual = cantidad_actual + NEW.cantidad,
          saldo_historico = 0;

        INSERT INTO movimientos_inventario
          (
            tipo,
            id_bodega_destino,
            id_producto,
            id_lote,
            cantidad,
            referencia_tipo,
            referencia_id,
            observacion,
            saldo_resultante
          )
        SELECT
          'ENTRADA',
          NEW.id_bodega,
          NEW.id_producto,
          NEW.id_lote,
          NEW.cantidad,
          'FACTURA_COMPRA',
          CAST(NEW.id_compra AS CHAR),
          'Ingreso de inventario',
          eb.cantidad_actual
        FROM existencias_bodega eb
        WHERE eb.id_bodega = NEW.id_bodega
          AND eb.id_lote = NEW.id_lote;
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
        DECLARE disponible DECIMAL(14,2) DEFAULT 0;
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

        SELECT COALESCE(MAX(cantidad_actual), 0) INTO disponible
        FROM existencias_bodega
        WHERE id_bodega = NEW.id_bodega
          AND id_lote = NEW.id_lote;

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
          'Salida por venta rapida',
          eb.cantidad_actual
        FROM existencias_bodega eb
        WHERE eb.id_bodega = NEW.id_bodega
          AND eb.id_lote = NEW.id_lote;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ad_ventas_bodega_stock',
      `
      CREATE TRIGGER ad_ventas_bodega_stock
      AFTER DELETE ON ventas
      FOR EACH ROW
      BEGIN
        INSERT INTO existencias_bodega
          (id_bodega, id_lote, cantidad_actual, saldo_historico)
        VALUES
          (OLD.id_bodega, OLD.id_lote, OLD.cantidad_venta, 0)
        ON DUPLICATE KEY UPDATE
          cantidad_actual = cantidad_actual + OLD.cantidad_venta,
          saldo_historico = 0;

        INSERT INTO movimientos_inventario
          (
            tipo,
            id_bodega_destino,
            id_producto,
            id_lote,
            cantidad,
            referencia_tipo,
            referencia_id,
            observacion,
            saldo_resultante
          )
        SELECT
          'ANULACION_VENTA',
          OLD.id_bodega,
          OLD.id_producto,
          OLD.id_lote,
          OLD.cantidad_venta,
          'VENTA',
          CAST(OLD.id_venta AS CHAR),
          'Devolucion de stock por eliminacion de venta',
          eb.cantidad_actual
        FROM existencias_bodega eb
        WHERE eb.id_bodega = OLD.id_bodega
          AND eb.id_lote = OLD.id_lote;
      END
      `
    );

    await recreateTrigger(
      connection,
      'bi_facturasf_bodega_stock',
      `
      CREATE TRIGGER bi_facturasf_bodega_stock
      BEFORE INSERT ON facturas_f
      FOR EACH ROW
      BEGIN
        DECLARE disponible DECIMAL(14,2) DEFAULT 0;

        IF NEW.id_bodega IS NULL OR NEW.id_bodega = 0 THEN
          SET NEW.id_bodega = 1;
        END IF;

        SELECT COALESCE(MAX(cantidad_actual), 0) INTO disponible
        FROM existencias_bodega
        WHERE id_bodega = NEW.id_bodega
          AND id_lote = NEW.id_lote;

        -- STR permite inventario negativo mientras se cargan las entradas historicas.
        -- No se bloquea la venta a credito por saldo insuficiente.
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
        UPDATE existencias_bodega
        SET cantidad_actual = cantidad_actual - NEW.cantidad,
            saldo_historico = 0
        WHERE id_bodega = NEW.id_bodega
          AND id_lote = NEW.id_lote;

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
          'Salida por venta a credito',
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
        DECLARE disponible DECIMAL(14,2) DEFAULT 0;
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

        IF NEW.origen_operacion = 'VENTA_DIRECTA' THEN
          SELECT COALESCE(MAX(cantidad_actual), 0) INTO disponible
          FROM existencias_bodega
          WHERE id_bodega = NEW.id_bodega
            AND id_lote = NEW.id_lote;

          -- STR permite inventario negativo mientras se cargan las entradas historicas.
          -- No se bloquea la venta facturada por saldo insuficiente.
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
          UPDATE existencias_bodega
          SET cantidad_actual = cantidad_actual - NEW.cantidad,
              saldo_historico = 0
          WHERE id_bodega = NEW.id_bodega
            AND id_lote = NEW.id_lote;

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
            'Salida por venta facturada',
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

    console.log('');
    console.log('Verifying consistency...');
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
        COALESCE(SUM(x.stock_bodegas), 0) AS stock_bodegas,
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
    console.table(consistency);

    if (Number(consistency[0]?.diferencias || 0) > 0) {
      throw new Error(
        'The warehouse stock does not match the consolidated lot balance. Review the safety backups before continuing.'
      );
    }

    console.log('');
    console.log('MIGRATION COMPLETED');
    console.log('Backups created:');
    backups.forEach((name) => console.log(`  - ${name}`));
    console.log('');
    console.log('Initial warehouses:');
    console.log('  1 - Bodega principal');
    console.log('  2 - Bodega auxiliar');
    console.log('Their names and details can be edited from the new Bodegas module.');
  } catch (error) {
    console.error('');
    console.error('MIGRATION ERROR');
    console.error(error);
    process.exitCode = 1;
  } finally {
    await connection.end();
  }
}

main();
