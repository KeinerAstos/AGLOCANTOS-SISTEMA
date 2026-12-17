-- Tablas del módulo Producción/Despieces para la base LOCAL (deducidas de routes/produccion_despieces.js).
CREATE TABLE IF NOT EXISTS produccion_despieces (
  id_despiece INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(40) NOT NULL,
  nombre VARCHAR(180) NOT NULL,
  cliente VARCHAR(180) NULL,
  material VARCHAR(120) NULL,
  espesor_mm DECIMAL(10,2) NOT NULL DEFAULT 15,
  lamina_largo_mm DECIMAL(10,2) NOT NULL DEFAULT 2440,
  lamina_ancho_mm DECIMAL(10,2) NOT NULL DEFAULT 1830,
  kerf_mm DECIMAL(10,2) NOT NULL DEFAULT 3.2,
  margen_mm DECIMAL(10,2) NOT NULL DEFAULT 10,
  retal_min_largo_mm DECIMAL(10,2) NOT NULL DEFAULT 300,
  retal_min_ancho_mm DECIMAL(10,2) NOT NULL DEFAULT 200,
  notas VARCHAR(1200) NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'BORRADOR',
  creado_por INT NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS produccion_despiece_piezas (
  id_pieza INT AUTO_INCREMENT PRIMARY KEY,
  id_despiece INT NOT NULL,
  codigo_pieza VARCHAR(60) NOT NULL,
  descripcion VARCHAR(180) NULL,
  largo_mm DECIMAL(10,2) NOT NULL,
  ancho_mm DECIMAL(10,2) NOT NULL,
  cantidad INT NOT NULL DEFAULT 1,
  rotar TINYINT(1) NOT NULL DEFAULT 0,
  veta VARCHAR(20) NOT NULL DEFAULT 'LIBRE',
  canto VARCHAR(255) NULL,
  canto_largo_1 VARCHAR(20) NULL,
  canto_largo_2 VARCHAR(20) NULL,
  canto_ancho_1 VARCHAR(20) NULL,
  canto_ancho_2 VARCHAR(20) NULL,
  orden INT NOT NULL DEFAULT 0,
  KEY idx_despiece (id_despiece)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS produccion_despiece_resultados (
  id_resultado INT AUTO_INCREMENT PRIMARY KEY,
  id_despiece INT NOT NULL,
  estrategia VARCHAR(60) NULL,
  estrategia_nombre VARCHAR(120) NULL,
  laminas INT NOT NULL DEFAULT 0,
  piezas_colocadas INT NOT NULL DEFAULT 0,
  piezas_rechazadas INT NOT NULL DEFAULT 0,
  aprovechamiento_pct DECIMAL(6,2) NULL,
  desperdicio_pct DECIMAL(6,2) NULL,
  longitud_corte_mm_estimada DECIMAL(14,2) NULL,
  resultado_json LONGTEXT NULL,
  aprobado TINYINT(1) NOT NULL DEFAULT 0,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_despiece (id_despiece)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
