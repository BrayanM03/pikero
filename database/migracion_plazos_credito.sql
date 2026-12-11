-- Catálogo de plazos de crédito + vencimiento en ventas a crédito.
-- Ejecutar primero sobre respaldo. El catálogo es idempotente; los ALTER de `ventas` fallan si ya existen las columnas (correrlos una sola vez).

CREATE TABLE IF NOT EXISTS `plazos_credito` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(60) NOT NULL,
  `valor` INT(11) DEFAULT NULL,                       -- NULL en el plazo personalizado
  `unidad` ENUM('dia','semana','mes') DEFAULT NULL,   -- NULL en el plazo personalizado
  `es_personalizado` TINYINT(1) NOT NULL DEFAULT 0,
  `orden` INT(11) NOT NULL DEFAULT 0,
  `estatus` TINYINT(1) NOT NULL DEFAULT 1,
  `fecha_registro` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_plazo_nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci;

INSERT IGNORE INTO `plazos_credito` (`nombre`, `valor`, `unidad`, `es_personalizado`, `orden`) VALUES
('1 día',        1,  'dia',    0, 1),
('7 días',       7,  'dia',    0, 2),
('1 semana',     1,  'semana', 0, 3),
('15 días',      15, 'dia',    0, 4),
('1 mes',        1,  'mes',    0, 5),
('45 días',      45, 'dia',    0, 6),
('Personalizado', NULL, NULL,  1, 7);

-- La venta guarda una "foto" del plazo (valor + unidad) para que cambios futuros
-- al catálogo no alteren ventas ya registradas.
ALTER TABLE `ventas`
  ADD COLUMN `id_plazo_credito` INT(11) DEFAULT NULL AFTER `tipo_venta`,
  ADD COLUMN `plazo_valor` INT(11) DEFAULT NULL AFTER `id_plazo_credito`,
  ADD COLUMN `plazo_unidad` ENUM('dia','semana','mes') DEFAULT NULL AFTER `plazo_valor`,
  ADD COLUMN `fecha_vencimiento` DATE DEFAULT NULL AFTER `plazo_unidad`,
  ADD INDEX `idx_ventas_vencimiento` (`tipo_venta`, `fecha_vencimiento`);
