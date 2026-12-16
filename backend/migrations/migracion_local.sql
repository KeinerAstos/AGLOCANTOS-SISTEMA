-- Migración mínima para hacer compatible la base local con el backend ACN-str.
-- Base revisada: insumosjyk (MariaDB 10.4.x)

USE `insumosjyk`;

-- El backend de routes/auth.js consulta e inserta en esta tabla.
CREATE TABLE IF NOT EXISTS `usuarios` (
  `id_usuario` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `email` varchar(191) NOT NULL,
  `password` varchar(255) NOT NULL,
  `rol` varchar(30) NOT NULL DEFAULT 'usuario',
  `estado` tinyint(1) NOT NULL DEFAULT 1,
  `fecha_creacion` timestamp NOT NULL DEFAULT current_timestamp(),
  `fecha_actualizacion` timestamp NOT NULL DEFAULT current_timestamp()
    ON UPDATE current_timestamp(),
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `uq_usuarios_email` (`email`),
  KEY `idx_usuarios_estado` (`estado`),
  KEY `idx_usuarios_rol` (`rol`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_general_ci;

-- El endpoint POST /inventario/crear inserta inventario(nombre, precio_compra).
-- La estructura local solo tenía id_producto y nombre.
ALTER TABLE `inventario`
  ADD COLUMN IF NOT EXISTS `precio_compra` decimal(10,2)
  NOT NULL DEFAULT 0.00 AFTER `nombre`;

-- Completar el precio del producto con el precio de su lote más reciente.
UPDATE `inventario` AS i
LEFT JOIN (
  SELECT l.id_producto, l.precio_compra
  FROM lotes AS l
  INNER JOIN (
    SELECT id_producto, MAX(id_lote) AS id_lote
    FROM lotes
    GROUP BY id_producto
  ) AS ultimo
    ON ultimo.id_lote = l.id_lote
) AS precio_actual
  ON precio_actual.id_producto = i.id_producto
SET i.precio_compra = COALESCE(precio_actual.precio_compra, i.precio_compra, 0.00)
WHERE i.precio_compra = 0.00;

-- Verificación rápida.
SELECT
  (SELECT COUNT(*) FROM information_schema.tables
   WHERE table_schema = DATABASE() AND table_name = 'usuarios') AS tabla_usuarios,
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 'inventario'
     AND column_name = 'precio_compra') AS columna_precio_compra;
