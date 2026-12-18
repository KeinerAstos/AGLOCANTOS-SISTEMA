-- Datos de la empresa para facturas y comprobantes (Configuración → Datos de la empresa).
-- El backend también crea la tabla solo si no existe (services/empresaConfig.js); este archivo es para dejarlo explícito.
CREATE TABLE IF NOT EXISTS empresa_configuracion (
  clave VARCHAR(60) NOT NULL PRIMARY KEY,
  valor TEXT NULL,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
