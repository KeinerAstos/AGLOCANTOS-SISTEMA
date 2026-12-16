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
  multipleStatements: false,
};

if (String(process.env.DB_SSL || 'false').toLowerCase() === 'true') {
  config.ssl = {
    rejectUnauthorized:
      String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'false').toLowerCase() ===
      'true',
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

async function backupTable(connection, tableName, suffix) {
  if (!(await tableExists(connection, tableName))) return null;
  const backupName = `${tableName}_backup_inversiones_${suffix}`;
  if (!(await tableExists(connection, backupName))) {
    await connection.query(`CREATE TABLE \`${backupName}\` LIKE \`${tableName}\``);
    await connection.query(
      `INSERT INTO \`${backupName}\` SELECT * FROM \`${tableName}\``
    );
  }
  return backupName;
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
  referenceColumn,
  onDelete = 'RESTRICT'
) {
  if (!(await constraintExists(connection, tableName, constraintName))) {
    await connection.query(
      `ALTER TABLE \`${tableName}\`
       ADD CONSTRAINT \`${constraintName}\`
       FOREIGN KEY (\`${columnName}\`)
       REFERENCES \`${referenceTable}\` (\`${referenceColumn}\`)
       ON UPDATE CASCADE
       ON DELETE ${onDelete}`
    );
    console.log(`  + foreign key ${constraintName}`);
  }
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
    console.log('MIGRACION MODULO DE INVERSIONES - ACN STR');
    console.log('============================================================');

    const [databaseRows] = await connection.query(
      `SELECT DATABASE() AS database_name, VERSION() AS version`
    );
    console.table(databaseRows);

    for (const tableName of ['lotes', 'ventas', 'facturas_c', 'facturas_f']) {
      const backup = await backupTable(connection, tableName, suffix);
      if (backup) backups.push(backup);
    }

    console.log('Creating investment tables...');

    await connection.query(`
      CREATE TABLE IF NOT EXISTS propietarios_inventario (
        id_propietario INT NOT NULL AUTO_INCREMENT,
        tipo ENUM('EMPRESA','INVERSIONISTA') NOT NULL,
        codigo VARCHAR(40) NOT NULL,
        nombre VARCHAR(140) NOT NULL,
        documento VARCHAR(50) NULL,
        email VARCHAR(160) NULL,
        telefono VARCHAR(50) NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id_propietario),
        UNIQUE KEY uq_propietario_codigo (codigo),
        KEY idx_propietario_tipo (tipo),
        KEY idx_propietario_activo (activo)
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS inversiones (
        id_inversion BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        codigo VARCHAR(50) NOT NULL,
        id_propietario INT NOT NULL,
        id_producto INT NOT NULL,
        fecha_inicio DATE NOT NULL,
        estado ENUM('BORRADOR','ACTIVA','AGOTADA','EN_LIQUIDACION','LIQUIDADA','CERRADA')
          NOT NULL DEFAULT 'ACTIVA',
        tipo_acuerdo ENUM('PORCENTAJE_UTILIDAD','PORCENTAJE_VENTA','VALOR_FIJO_UNIDAD','SIN_COMISION')
          NOT NULL DEFAULT 'PORCENTAJE_UTILIDAD',
        valor_acuerdo DECIMAL(14,4) NOT NULL DEFAULT 0,
        periodicidad_liquidacion ENUM('SEMANAL','QUINCENAL','MENSUAL','MANUAL')
          NOT NULL DEFAULT 'MENSUAL',
        reconocer_utilidad ENUM('VENTA','COBRO') NOT NULL DEFAULT 'COBRO',
        descripcion VARCHAR(500) NULL,
        id_usuario_crea INT NULL,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id_inversion),
        UNIQUE KEY uq_inversion_codigo (codigo),
        KEY idx_inversion_propietario (id_propietario),
        KEY idx_inversion_producto (id_producto),
        KEY idx_inversion_estado (estado),
        CONSTRAINT fk_inversion_propietario
          FOREIGN KEY (id_propietario) REFERENCES propietarios_inventario (id_propietario)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_inversion_producto
          FOREIGN KEY (id_producto) REFERENCES inventario (id_producto)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS aportes_inversion (
        id_aporte BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        id_inversion BIGINT UNSIGNED NOT NULL,
        fecha_aporte DATE NOT NULL,
        valor_aporte DECIMAL(16,2) NOT NULL,
        referencia VARCHAR(100) NULL,
        observacion VARCHAR(500) NULL,
        id_usuario INT NULL,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id_aporte),
        KEY idx_aporte_inversion (id_inversion),
        KEY idx_aporte_fecha (fecha_aporte),
        CONSTRAINT fk_aporte_inversion
          FOREIGN KEY (id_inversion) REFERENCES inversiones (id_inversion)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS compras_inversion (
        id_compra_inversion BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        id_inversion BIGINT UNSIGNED NOT NULL,
        id_entrada BIGINT UNSIGNED NULL,
        id_lote INT NOT NULL,
        id_bodega INT NOT NULL,
        numero_factura INT NOT NULL,
        fecha_compra DATE NOT NULL,
        cantidad DECIMAL(14,2) NOT NULL,
        costo_unitario DECIMAL(14,2) NOT NULL,
        costo_total DECIMAL(16,2) NOT NULL,
        observacion VARCHAR(500) NULL,
        id_usuario INT NULL,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id_compra_inversion),
        KEY idx_compra_inv (id_inversion),
        KEY idx_compra_lote (id_lote),
        KEY idx_compra_bodega (id_bodega),
        KEY idx_compra_factura (numero_factura),
        CONSTRAINT fk_compra_inversion
          FOREIGN KEY (id_inversion) REFERENCES inversiones (id_inversion)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_compra_lote
          FOREIGN KEY (id_lote) REFERENCES lotes (id_lote)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_compra_bodega
          FOREIGN KEY (id_bodega) REFERENCES bodegas (id_bodega)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS operaciones_inversion (
        id_operacion BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        id_inversion BIGINT UNSIGNED NOT NULL,
        id_propietario INT NOT NULL,
        id_producto INT NOT NULL,
        id_lote INT NOT NULL,
        id_bodega INT NOT NULL,
        id_cliente INT NULL,
        tipo_origen ENUM('VENTA_RAPIDA','VENTA_FACTURADA','VENTA_CREDITO') NOT NULL,
        origen_tabla VARCHAR(30) NOT NULL,
        origen_id BIGINT NOT NULL,
        origen_cobro_id BIGINT NULL,
        id_documento BIGINT NULL,
        fecha_venta DATE NOT NULL,
        fecha_cobro DATE NULL,
        cantidad DECIMAL(14,2) NOT NULL,
        costo_unitario DECIMAL(14,2) NOT NULL,
        precio_unitario DECIMAL(14,2) NOT NULL,
        venta_total DECIMAL(16,2) NOT NULL,
        costo_total DECIMAL(16,2) NOT NULL,
        utilidad_bruta DECIMAL(16,2) NOT NULL,
        participacion_empresa DECIMAL(16,2) NOT NULL,
        utilidad_inversionista DECIMAL(16,2) NOT NULL,
        valor_inversionista DECIMAL(16,2) NOT NULL,
        estado_financiero ENUM('PENDIENTE_COBRO','COBRADO','ANULADO') NOT NULL,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id_operacion),
        UNIQUE KEY uq_operacion_origen (origen_tabla, origen_id),
        KEY idx_operacion_inversion (id_inversion),
        KEY idx_operacion_estado (estado_financiero),
        KEY idx_operacion_fecha_venta (fecha_venta),
        KEY idx_operacion_fecha_cobro (fecha_cobro),
        KEY idx_operacion_documento (id_documento),
        CONSTRAINT fk_operacion_inversion
          FOREIGN KEY (id_inversion) REFERENCES inversiones (id_inversion)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_operacion_propietario
          FOREIGN KEY (id_propietario) REFERENCES propietarios_inventario (id_propietario)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_operacion_producto
          FOREIGN KEY (id_producto) REFERENCES inventario (id_producto)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_operacion_lote
          FOREIGN KEY (id_lote) REFERENCES lotes (id_lote)
          ON UPDATE CASCADE ON DELETE RESTRICT,
        CONSTRAINT fk_operacion_bodega
          FOREIGN KEY (id_bodega) REFERENCES bodegas (id_bodega)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS liquidaciones_inversion (
        id_liquidacion BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        codigo VARCHAR(60) NOT NULL,
        id_inversion BIGINT UNSIGNED NOT NULL,
        fecha_desde DATE NOT NULL,
        fecha_hasta DATE NOT NULL,
        estado ENUM('PENDIENTE','APROBADA','PAGADA','ANULADA') NOT NULL DEFAULT 'PENDIENTE',
        venta_total DECIMAL(16,2) NOT NULL DEFAULT 0,
        costo_total DECIMAL(16,2) NOT NULL DEFAULT 0,
        utilidad_bruta DECIMAL(16,2) NOT NULL DEFAULT 0,
        participacion_empresa DECIMAL(16,2) NOT NULL DEFAULT 0,
        utilidad_inversionista DECIMAL(16,2) NOT NULL DEFAULT 0,
        valor_inversionista DECIMAL(16,2) NOT NULL DEFAULT 0,
        fecha_aprobacion DATETIME NULL,
        fecha_pago DATETIME NULL,
        referencia_pago VARCHAR(120) NULL,
        observacion VARCHAR(500) NULL,
        id_usuario_crea INT NULL,
        id_usuario_aprueba INT NULL,
        id_usuario_paga INT NULL,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id_liquidacion),
        UNIQUE KEY uq_liquidacion_codigo (codigo),
        KEY idx_liquidacion_inversion (id_inversion),
        KEY idx_liquidacion_estado (estado),
        KEY idx_liquidacion_periodo (fecha_desde, fecha_hasta),
        CONSTRAINT fk_liquidacion_inversion
          FOREIGN KEY (id_inversion) REFERENCES inversiones (id_inversion)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS liquidacion_inversion_detalle (
        id_detalle BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        id_liquidacion BIGINT UNSIGNED NOT NULL,
        id_operacion BIGINT UNSIGNED NOT NULL,
        PRIMARY KEY (id_detalle),
        UNIQUE KEY uq_detalle_operacion (id_operacion),
        KEY idx_detalle_liquidacion (id_liquidacion),
        CONSTRAINT fk_detalle_liquidacion
          FOREIGN KEY (id_liquidacion) REFERENCES liquidaciones_inversion (id_liquidacion)
          ON UPDATE CASCADE ON DELETE CASCADE,
        CONSTRAINT fk_detalle_operacion_inversion
          FOREIGN KEY (id_operacion) REFERENCES operaciones_inversion (id_operacion)
          ON UPDATE CASCADE ON DELETE RESTRICT
      ) ENGINE=InnoDB
        DEFAULT CHARSET=utf8mb4
        COLLATE=utf8mb4_general_ci
    `);

    console.log('Seeding company owner...');
    await connection.query(`
      INSERT INTO propietarios_inventario
        (id_propietario, tipo, codigo, nombre, activo)
      VALUES
        (1, 'EMPRESA', 'EMPRESA', 'Inventario de la empresa', 1)
      ON DUPLICATE KEY UPDATE
        tipo = 'EMPRESA',
        nombre = VALUES(nombre),
        activo = 1
    `);

    console.log('Adding ownership columns to lots...');
    await addColumn(
      connection,
      'lotes',
      'id_propietario_inventario',
      'INT NULL AFTER id_producto'
    );
    await addColumn(
      connection,
      'lotes',
      'id_inversion',
      'BIGINT UNSIGNED NULL AFTER id_propietario_inventario'
    );
    await addColumn(
      connection,
      'lotes',
      'codigo_lote_inversion',
      'VARCHAR(70) NULL AFTER id_inversion'
    );

    await addIndex(
      connection,
      'lotes',
      'idx_lotes_propietario',
      '`id_propietario_inventario`'
    );
    await addIndex(connection, 'lotes', 'idx_lotes_inversion', '`id_inversion`');
    await addIndex(
      connection,
      'lotes',
      'idx_lotes_codigo_inversion',
      '`codigo_lote_inversion`'
    );

    await addForeignKey(
      connection,
      'lotes',
      'fk_lotes_propietario',
      'id_propietario_inventario',
      'propietarios_inventario',
      'id_propietario'
    );
    await addForeignKey(
      connection,
      'lotes',
      'fk_lotes_inversion',
      'id_inversion',
      'inversiones',
      'id_inversion',
      'SET NULL'
    );

    await connection.query(`
      UPDATE lotes
      SET id_propietario_inventario = 1
      WHERE id_propietario_inventario IS NULL
         OR id_propietario_inventario = 0
    `);

    console.log('Creating investment tracking triggers...');

    await recreateTrigger(
      connection,
      'bi_lotes_propietario_inversion',
      `
      CREATE TRIGGER bi_lotes_propietario_inversion
      BEFORE INSERT ON lotes
      FOR EACH ROW
      BEGIN
        DECLARE v_propietario INT DEFAULT NULL;

        IF NEW.id_inversion IS NOT NULL THEN
          SELECT id_propietario INTO v_propietario
          FROM inversiones
          WHERE id_inversion = NEW.id_inversion
          LIMIT 1;

          IF v_propietario IS NULL THEN
            SIGNAL SQLSTATE '45000'
              SET MESSAGE_TEXT = 'La inversion indicada para el lote no existe';
          END IF;

          SET NEW.id_propietario_inventario = v_propietario;
        ELSEIF NEW.id_propietario_inventario IS NULL
           OR NEW.id_propietario_inventario = 0 THEN
          SET NEW.id_propietario_inventario = 1;
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'bu_lotes_propietario_inversion',
      `
      CREATE TRIGGER bu_lotes_propietario_inversion
      BEFORE UPDATE ON lotes
      FOR EACH ROW
      BEGIN
        DECLARE v_propietario INT DEFAULT NULL;

        IF NEW.id_inversion IS NOT NULL THEN
          SELECT id_propietario INTO v_propietario
          FROM inversiones
          WHERE id_inversion = NEW.id_inversion
          LIMIT 1;

          IF v_propietario IS NULL THEN
            SIGNAL SQLSTATE '45000'
              SET MESSAGE_TEXT = 'La inversion indicada para el lote no existe';
          END IF;

          SET NEW.id_propietario_inventario = v_propietario;
        ELSEIF NEW.id_propietario_inventario IS NULL
           OR NEW.id_propietario_inventario = 0 THEN
          SET NEW.id_propietario_inventario = 1;
        END IF;
      END
      `
    );

    const calculationBlock = `
      SET v_venta = NEW.cantidad_venta * NEW.precio_venta;
      SET v_costo_total = NEW.cantidad_venta * v_costo;
      SET v_utilidad = v_venta - v_costo_total;
      SET v_empresa = 0;

      IF v_tipo_acuerdo = 'PORCENTAJE_UTILIDAD' THEN
        SET v_empresa = GREATEST(v_utilidad, 0) * v_valor_acuerdo / 100;
      ELSEIF v_tipo_acuerdo = 'PORCENTAJE_VENTA' THEN
        SET v_empresa = v_venta * v_valor_acuerdo / 100;
      ELSEIF v_tipo_acuerdo = 'VALOR_FIJO_UNIDAD' THEN
        SET v_empresa = NEW.cantidad_venta * v_valor_acuerdo;
      END IF;

      SET v_utilidad_inversionista = v_utilidad - v_empresa;
      SET v_valor_inversionista = v_venta - v_empresa;
    `;

    await recreateTrigger(
      connection,
      'ai_ventas_inversion',
      `
      CREATE TRIGGER ai_ventas_inversion
      AFTER INSERT ON ventas
      FOR EACH ROW
      BEGIN
        DECLARE v_inversion BIGINT UNSIGNED DEFAULT NULL;
        DECLARE v_propietario INT DEFAULT NULL;
        DECLARE v_costo DECIMAL(14,2) DEFAULT 0;
        DECLARE v_tipo_acuerdo VARCHAR(40) DEFAULT 'SIN_COMISION';
        DECLARE v_valor_acuerdo DECIMAL(14,4) DEFAULT 0;
        DECLARE v_venta DECIMAL(16,2) DEFAULT 0;
        DECLARE v_costo_total DECIMAL(16,2) DEFAULT 0;
        DECLARE v_utilidad DECIMAL(16,2) DEFAULT 0;
        DECLARE v_empresa DECIMAL(16,2) DEFAULT 0;
        DECLARE v_utilidad_inversionista DECIMAL(16,2) DEFAULT 0;
        DECLARE v_valor_inversionista DECIMAL(16,2) DEFAULT 0;

        SELECT l.id_inversion,
               l.id_propietario_inventario,
               COALESCE(l.precio_compra, 0),
               COALESCE(inv.tipo_acuerdo, 'SIN_COMISION'),
               COALESCE(inv.valor_acuerdo, 0)
        INTO v_inversion, v_propietario, v_costo, v_tipo_acuerdo, v_valor_acuerdo
        FROM lotes l
        LEFT JOIN inversiones inv ON inv.id_inversion = l.id_inversion
        WHERE l.id_lote = NEW.id_lote
        LIMIT 1;

        IF v_inversion IS NOT NULL THEN
          ${calculationBlock}

          INSERT INTO operaciones_inversion
            (
              id_inversion, id_propietario, id_producto, id_lote, id_bodega,
              tipo_origen, origen_tabla, origen_id, id_documento,
              fecha_venta, fecha_cobro, cantidad, costo_unitario, precio_unitario,
              venta_total, costo_total, utilidad_bruta, participacion_empresa,
              utilidad_inversionista, valor_inversionista, estado_financiero
            )
          VALUES
            (
              v_inversion, v_propietario, NEW.id_producto, NEW.id_lote, NEW.id_bodega,
              'VENTA_RAPIDA', 'ventas', NEW.id_venta, NEW.id_venta,
              NEW.fecha_venta, NEW.fecha_venta, NEW.cantidad_venta, v_costo, NEW.precio_venta,
              v_venta, v_costo_total, v_utilidad, v_empresa,
              v_utilidad_inversionista, v_valor_inversionista, 'COBRADO'
            )
          ON DUPLICATE KEY UPDATE
            estado_financiero = 'COBRADO',
            fecha_cobro = VALUES(fecha_cobro);
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ad_ventas_inversion',
      `
      CREATE TRIGGER ad_ventas_inversion
      AFTER DELETE ON ventas
      FOR EACH ROW
      BEGIN
        UPDATE operaciones_inversion
        SET estado_financiero = 'ANULADO'
        WHERE origen_tabla = 'ventas'
          AND origen_id = OLD.id_venta;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ai_facturasf_inversion',
      `
      CREATE TRIGGER ai_facturasf_inversion
      AFTER INSERT ON facturas_f
      FOR EACH ROW
      BEGIN
        DECLARE v_inversion BIGINT UNSIGNED DEFAULT NULL;
        DECLARE v_propietario INT DEFAULT NULL;
        DECLARE v_costo DECIMAL(14,2) DEFAULT 0;
        DECLARE v_tipo_acuerdo VARCHAR(40) DEFAULT 'SIN_COMISION';
        DECLARE v_valor_acuerdo DECIMAL(14,4) DEFAULT 0;
        DECLARE v_venta DECIMAL(16,2) DEFAULT 0;
        DECLARE v_costo_total DECIMAL(16,2) DEFAULT 0;
        DECLARE v_utilidad DECIMAL(16,2) DEFAULT 0;
        DECLARE v_empresa DECIMAL(16,2) DEFAULT 0;
        DECLARE v_utilidad_inversionista DECIMAL(16,2) DEFAULT 0;
        DECLARE v_valor_inversionista DECIMAL(16,2) DEFAULT 0;

        SELECT l.id_inversion,
               l.id_propietario_inventario,
               COALESCE(l.precio_compra, 0),
               COALESCE(inv.tipo_acuerdo, 'SIN_COMISION'),
               COALESCE(inv.valor_acuerdo, 0)
        INTO v_inversion, v_propietario, v_costo, v_tipo_acuerdo, v_valor_acuerdo
        FROM lotes l
        LEFT JOIN inversiones inv ON inv.id_inversion = l.id_inversion
        WHERE l.id_lote = NEW.id_lote
        LIMIT 1;

        IF v_inversion IS NOT NULL THEN
          SET v_venta = NEW.cantidad * NEW.precio_venta;
          SET v_costo_total = NEW.cantidad * v_costo;
          SET v_utilidad = v_venta - v_costo_total;
          SET v_empresa = 0;

          IF v_tipo_acuerdo = 'PORCENTAJE_UTILIDAD' THEN
            SET v_empresa = GREATEST(v_utilidad, 0) * v_valor_acuerdo / 100;
          ELSEIF v_tipo_acuerdo = 'PORCENTAJE_VENTA' THEN
            SET v_empresa = v_venta * v_valor_acuerdo / 100;
          ELSEIF v_tipo_acuerdo = 'VALOR_FIJO_UNIDAD' THEN
            SET v_empresa = NEW.cantidad * v_valor_acuerdo;
          END IF;

          SET v_utilidad_inversionista = v_utilidad - v_empresa;
          SET v_valor_inversionista = v_venta - v_empresa;

          INSERT INTO operaciones_inversion
            (
              id_inversion, id_propietario, id_producto, id_lote, id_bodega,
              id_cliente, tipo_origen, origen_tabla, origen_id, id_documento,
              fecha_venta, cantidad, costo_unitario, precio_unitario,
              venta_total, costo_total, utilidad_bruta, participacion_empresa,
              utilidad_inversionista, valor_inversionista, estado_financiero
            )
          VALUES
            (
              v_inversion, v_propietario, NEW.id_producto, NEW.id_lote, NEW.id_bodega,
              NEW.id_cliente, 'VENTA_CREDITO', 'facturas_f', NEW.id_codigo, NEW.id_factura,
              NEW.fecha_venta, NEW.cantidad, v_costo, NEW.precio_venta,
              v_venta, v_costo_total, v_utilidad, v_empresa,
              v_utilidad_inversionista, v_valor_inversionista, 'PENDIENTE_COBRO'
            )
          ON DUPLICATE KEY UPDATE
            estado_financiero = 'PENDIENTE_COBRO';
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ad_facturasf_inversion',
      `
      CREATE TRIGGER ad_facturasf_inversion
      AFTER DELETE ON facturas_f
      FOR EACH ROW
      BEGIN
        DECLARE v_pagada INT DEFAULT 0;

        SELECT COUNT(*) INTO v_pagada
        FROM facturas_c fc
        WHERE fc.id_factura = OLD.id_factura
          AND fc.id_producto = OLD.id_producto
          AND fc.id_lote = OLD.id_lote
          AND fc.id_cliente = OLD.id_cliente;

        IF v_pagada = 0 THEN
          UPDATE operaciones_inversion
          SET estado_financiero = 'ANULADO'
          WHERE origen_tabla = 'facturas_f'
            AND origen_id = OLD.id_codigo;
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ai_facturasc_inversion',
      `
      CREATE TRIGGER ai_facturasc_inversion
      AFTER INSERT ON facturas_c
      FOR EACH ROW
      BEGIN
        DECLARE v_inversion BIGINT UNSIGNED DEFAULT NULL;
        DECLARE v_propietario INT DEFAULT NULL;
        DECLARE v_costo DECIMAL(14,2) DEFAULT 0;
        DECLARE v_tipo_acuerdo VARCHAR(40) DEFAULT 'SIN_COMISION';
        DECLARE v_valor_acuerdo DECIMAL(14,4) DEFAULT 0;
        DECLARE v_operacion_pendiente BIGINT UNSIGNED DEFAULT NULL;
        DECLARE v_venta DECIMAL(16,2) DEFAULT 0;
        DECLARE v_costo_total DECIMAL(16,2) DEFAULT 0;
        DECLARE v_utilidad DECIMAL(16,2) DEFAULT 0;
        DECLARE v_empresa DECIMAL(16,2) DEFAULT 0;
        DECLARE v_utilidad_inversionista DECIMAL(16,2) DEFAULT 0;
        DECLARE v_valor_inversionista DECIMAL(16,2) DEFAULT 0;

        SELECT l.id_inversion,
               l.id_propietario_inventario,
               COALESCE(l.precio_compra, 0),
               COALESCE(inv.tipo_acuerdo, 'SIN_COMISION'),
               COALESCE(inv.valor_acuerdo, 0)
        INTO v_inversion, v_propietario, v_costo, v_tipo_acuerdo, v_valor_acuerdo
        FROM lotes l
        LEFT JOIN inversiones inv ON inv.id_inversion = l.id_inversion
        WHERE l.id_lote = NEW.id_lote
        LIMIT 1;

        IF v_inversion IS NOT NULL THEN
          SELECT MAX(oi.id_operacion) INTO v_operacion_pendiente
          FROM operaciones_inversion oi
          WHERE oi.id_inversion = v_inversion
            AND oi.id_documento = NEW.id_factura
            AND oi.id_producto = NEW.id_producto
            AND oi.id_lote = NEW.id_lote
            AND oi.estado_financiero = 'PENDIENTE_COBRO';

          IF NEW.origen_operacion = 'PAGO_FIANZA'
             OR v_operacion_pendiente IS NOT NULL THEN
            UPDATE operaciones_inversion
            SET estado_financiero = 'COBRADO',
                fecha_cobro = NEW.fecha_cancelacion,
                origen_cobro_id = NEW.id_codigo
            WHERE id_operacion = v_operacion_pendiente;
          ELSE
            SET v_venta = NEW.cantidad * NEW.precio_venta;
            SET v_costo_total = NEW.cantidad * v_costo;
            SET v_utilidad = v_venta - v_costo_total;
            SET v_empresa = 0;

            IF v_tipo_acuerdo = 'PORCENTAJE_UTILIDAD' THEN
              SET v_empresa = GREATEST(v_utilidad, 0) * v_valor_acuerdo / 100;
            ELSEIF v_tipo_acuerdo = 'PORCENTAJE_VENTA' THEN
              SET v_empresa = v_venta * v_valor_acuerdo / 100;
            ELSEIF v_tipo_acuerdo = 'VALOR_FIJO_UNIDAD' THEN
              SET v_empresa = NEW.cantidad * v_valor_acuerdo;
            END IF;

            SET v_utilidad_inversionista = v_utilidad - v_empresa;
            SET v_valor_inversionista = v_venta - v_empresa;

            INSERT INTO operaciones_inversion
              (
                id_inversion, id_propietario, id_producto, id_lote, id_bodega,
                id_cliente, tipo_origen, origen_tabla, origen_id, id_documento,
                fecha_venta, fecha_cobro, cantidad, costo_unitario, precio_unitario,
                venta_total, costo_total, utilidad_bruta, participacion_empresa,
                utilidad_inversionista, valor_inversionista, estado_financiero
              )
            VALUES
              (
                v_inversion, v_propietario, NEW.id_producto, NEW.id_lote, NEW.id_bodega,
                NEW.id_cliente, 'VENTA_FACTURADA', 'facturas_c', NEW.id_codigo, NEW.id_factura,
                NEW.fecha_venta, NEW.fecha_cancelacion, NEW.cantidad, v_costo, NEW.precio_venta,
                v_venta, v_costo_total, v_utilidad, v_empresa,
                v_utilidad_inversionista, v_valor_inversionista, 'COBRADO'
              )
            ON DUPLICATE KEY UPDATE
              estado_financiero = 'COBRADO',
              fecha_cobro = VALUES(fecha_cobro);
          END IF;
        END IF;
      END
      `
    );

    await recreateTrigger(
      connection,
      'ad_facturasc_inversion',
      `
      CREATE TRIGGER ad_facturasc_inversion
      AFTER DELETE ON facturas_c
      FOR EACH ROW
      BEGIN
        UPDATE operaciones_inversion
        SET estado_financiero = 'ANULADO'
        WHERE origen_tabla = 'facturas_c'
          AND origen_id = OLD.id_codigo;
      END
      `
    );

    console.log('Verifying ownership assignment...');
    const [verification] = await connection.query(`
      SELECT
        COUNT(*) AS lotes,
        SUM(CASE WHEN id_propietario_inventario IS NULL THEN 1 ELSE 0 END) AS sin_propietario,
        SUM(CASE WHEN id_inversion IS NOT NULL THEN 1 ELSE 0 END) AS lotes_inversion
      FROM lotes
    `);
    console.table(verification);

    if (Number(verification[0]?.sin_propietario || 0) > 0) {
      throw new Error('Existen lotes sin propietario luego de la migracion.');
    }

    console.log('');
    console.log('MIGRATION COMPLETED');
    console.log('Existing lots assigned to company owner: EMPRESA');
    console.log('Backups created:');
    backups.forEach((name) => console.log(`  - ${name}`));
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
