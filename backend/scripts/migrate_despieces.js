const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const db = require('../config/db');
const pool = db.promise();

const statements = [
  `CREATE TABLE IF NOT EXISTS despieces (
    id_despiece BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    documento_tipo VARCHAR(30) NOT NULL,
    documento_id BIGINT NOT NULL,
    archivo_original VARCHAR(255) NOT NULL,
    archivo_guardado VARCHAR(255) NOT NULL,
    material VARCHAR(150) NULL,
    espesor VARCHAR(80) NULL,
    tablero_largo DECIMAL(12,2) NULL,
    tablero_ancho DECIMAL(12,2) NULL,
    cantidad_tableros INT NULL,
    cantidad_piezas DECIMAL(12,2) NULL,
    total_paginas INT NOT NULL DEFAULT 0,
    total_laminas INT NOT NULL DEFAULT 0,
    descripcion_general VARCHAR(500) NULL,
    analisis_json LONGTEXT NULL,
    creado_por INT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id_despiece),
    UNIQUE KEY uk_despiece_documento (documento_tipo, documento_id),
    KEY idx_despiece_documento (documento_id),
    KEY idx_despiece_creado (creado_en)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS despiece_piezas (
    id_pieza BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_despiece BIGINT UNSIGNED NOT NULL,
    numero_pieza INT NOT NULL,
    largo DECIMAL(12,2) NOT NULL,
    ancho DECIMAL(12,2) NOT NULL,
    cantidad DECIMAL(12,2) NOT NULL,
    rotacion VARCHAR(10) NOT NULL DEFAULT 'NO',
    nombre VARCHAR(255) NULL,
    PRIMARY KEY (id_pieza),
    UNIQUE KEY uk_despiece_numero_pieza (id_despiece, numero_pieza),
    CONSTRAINT fk_despiece_piezas
      FOREIGN KEY (id_despiece)
      REFERENCES despieces (id_despiece)
      ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS despiece_laminas (
    id_lamina BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_despiece BIGINT UNSIGNED NOT NULL,
    numero_lamina INT NOT NULL,
    pagina_pdf INT NOT NULL,
    titulo VARCHAR(255) NULL,
    descripcion VARCHAR(500) NULL,
    observaciones VARCHAR(1000) NULL,
    PRIMARY KEY (id_lamina),
    UNIQUE KEY uk_despiece_numero_lamina (id_despiece, numero_lamina),
    CONSTRAINT fk_despiece_laminas
      FOREIGN KEY (id_despiece)
      REFERENCES despieces (id_despiece)
      ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

async function main() {
  try {
    console.log('Instalando estructura del módulo de despieces...');
    for (const statement of statements) {
      await pool.query(statement);
    }

    const [tables] = await pool.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = DATABASE()
         AND table_name IN ('despieces', 'despiece_piezas', 'despiece_laminas')
       ORDER BY table_name`
    );

    console.log('Tablas disponibles:');
    for (const row of tables) console.log(`  - ${row.TABLE_NAME || row.table_name}`);
    console.log('Migración de despieces finalizada correctamente.');
  } catch (error) {
    console.error('No se pudo instalar el módulo de despieces:', error.sqlMessage || error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
