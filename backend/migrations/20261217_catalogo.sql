-- Catálogo público de muebles (17-dic-2026).
-- 1) Tablas del catálogo para una base LOCAL: ningún script del repo las creaba. Su estructura se dedujo de
--    routes/catalogo_admin.js y routes/catalogo_publico.js; compárala con la base de Azure antes de usarla allí.
-- 2) Columna nueva modelo_3d (JSON con las piezas del mueble para el visor 3D de la tienda). En una base que ya
--    tenga las tablas, basta con la sentencia ALTER del final.

CREATE TABLE IF NOT EXISTS catalogo_categorias (
  id_categoria INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  slug VARCHAR(160) NOT NULL,
  descripcion VARCHAR(500) NULL,
  activa TINYINT(1) NOT NULL DEFAULT 1,
  orden INT NOT NULL DEFAULT 100,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_catalogo_categorias_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS catalogo_productos (
  id_producto_catalogo INT AUTO_INCREMENT PRIMARY KEY,
  id_categoria INT NULL,
  nombre VARCHAR(180) NOT NULL,
  slug VARCHAR(180) NOT NULL,
  descripcion_corta VARCHAR(500) NULL,
  descripcion TEXT NULL,
  precio_actual DECIMAL(14,2) NULL,
  precio_promocional DECIMAL(14,2) NULL,
  tipo_venta VARCHAR(20) NOT NULL DEFAULT 'SOBRE_PEDIDO',
  tiempo_entrega_dias INT NULL,
  ancho_cm DECIMAL(8,2) NULL,
  alto_cm DECIMAL(8,2) NULL,
  profundidad_cm DECIMAL(8,2) NULL,
  material VARCHAR(220) NULL,
  color VARCHAR(220) NULL,
  publicado TINYINT(1) NOT NULL DEFAULT 0,
  destacado TINYINT(1) NOT NULL DEFAULT 0,
  nuevo TINYINT(1) NOT NULL DEFAULT 0,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_catalogo_productos_slug (slug),
  KEY idx_catalogo_productos_categoria (id_categoria)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS catalogo_producto_imagenes (
  id_imagen INT AUTO_INCREMENT PRIMARY KEY,
  id_producto_catalogo INT NOT NULL,
  url_imagen VARCHAR(1000) NOT NULL,
  texto_alt VARCHAR(180) NULL,
  orden INT NOT NULL DEFAULT 0,
  principal TINYINT(1) NOT NULL DEFAULT 0,
  KEY idx_catalogo_imagenes_producto (id_producto_catalogo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS catalogo_configuracion (
  clave VARCHAR(80) PRIMARY KEY,
  valor TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Visor 3D: piezas del mueble (ver backend/scripts/sembrar_catalogo_canva.js y frontend/src/components/Visor3D.jsx)
ALTER TABLE catalogo_productos ADD COLUMN IF NOT EXISTS modelo_3d LONGTEXT NULL;
