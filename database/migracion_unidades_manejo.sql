-- MariaDB. Se puede ejecutar sobre la versión inicial o sin ella.
ALTER TABLE ferreterias
    ADD COLUMN IF NOT EXISTS mostrar_manejo_inventario TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS id_unidad_manejo_preferida INT NULL,
    ADD COLUMN IF NOT EXISTS mostrar_manejo_ticket TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE productos
    ADD COLUMN IF NOT EXISTS equivalencias_manejo JSON NULL;

ALTER TABLE detalle_ventas
    ADD COLUMN IF NOT EXISTS cantidad_manejo DECIMAL(26,6) NULL,
    ADD COLUMN IF NOT EXISTS unidad_manejo VARCHAR(100) NULL;

ALTER TABLE detalle_ventas
    MODIFY COLUMN unidad_manejo VARCHAR(100) NULL;
