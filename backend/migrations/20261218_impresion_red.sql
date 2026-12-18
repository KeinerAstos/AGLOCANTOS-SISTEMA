-- Impresión en red (routes/impresion.js). El backend también crea estas tablas solo si no existen.
CREATE TABLE IF NOT EXISTS impresion_estaciones (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  impresora VARCHAR(120) NULL,
  id_usuario INT NULL,
  ultima_senal TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  creada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS impresion_trabajos (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  estacion_id VARCHAR(40) NOT NULL,
  titulo VARCHAR(160) NOT NULL,
  tipo VARCHAR(40) NULL,
  ruta VARCHAR(255) NOT NULL,
  copias TINYINT NOT NULL DEFAULT 1,
  estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',   -- pendiente | imprimiendo | impreso | error | cancelado
  mensaje VARCHAR(255) NULL,
  creado_por INT NULL,
  creado_por_nombre VARCHAR(120) NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_estacion_estado (estacion_id, estado, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Configuración (tabla empresa_configuracion): impresion_habilitada = '1' | '0', impresion_estacion_defecto = id de la estación.
