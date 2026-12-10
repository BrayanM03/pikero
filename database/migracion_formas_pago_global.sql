-- MariaDB. Ejecutar primero en una copia, con las escrituras de Pikero detenidas.
-- Probar también la aplicación actualizada antes de ejecutar en producción.
DELIMITER //
CREATE OR REPLACE PROCEDURE migrar_formas_pago_global()
migracion: BEGIN
    DECLARE puente TINYINT DEFAULT 0;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'formas_pago' AND column_name = 'id_ferreteria') THEN
        ALTER TABLE ventas DROP COLUMN IF EXISTS id_forma_pago;
        LEAVE migracion;
    END IF;

    IF EXISTS (
        SELECT 1 FROM ventas v
        WHERE v.id_forma_pago IS NOT NULL AND (
            (v.tipo_venta = 'contado' AND NOT EXISTS
                (SELECT 1 FROM detalle_pagos d WHERE d.id_venta = v.id))
            OR (v.tipo_venta = 'credito' AND NOT EXISTS
                (SELECT 1 FROM abonos_venta a WHERE a.id_venta = v.id))
        )
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Hay ventas con una forma de pago solo en cabecera. Conciliar antes de migrar.';
    END IF;

    SET puente = EXISTS (SELECT 1 FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'ferreteria_formas_pago');

    CREATE TABLE IF NOT EXISTS tenant_formas_pago (
        id_ferreteria INT NOT NULL,
        id_forma_pago INT NOT NULL,
        habilitada TINYINT(1) NOT NULL DEFAULT 1,
        PRIMARY KEY (id_ferreteria, id_forma_pago),
        FOREIGN KEY (id_ferreteria) REFERENCES ferreterias(id),
        FOREIGN KEY (id_forma_pago) REFERENCES formas_pago(id)
    ) ENGINE=InnoDB;

    ALTER TABLE detalle_pagos ADD COLUMN IF NOT EXISTS es_efectivo_historico TINYINT(1) NULL;

    DROP TEMPORARY TABLE IF EXISTS mapa_formas_pago;
    CREATE TEMPORARY TABLE mapa_formas_pago (
        id_anterior INT NOT NULL PRIMARY KEY,
        id_global INT NOT NULL
    ) ENGINE=InnoDB;
    INSERT INTO mapa_formas_pago
    SELECT fp.id, canon.id_global
    FROM formas_pago fp
    JOIN (
        SELECT LOWER(TRIM(nombre)) AS nombre_normalizado, MIN(id) AS id_global
        FROM formas_pago GROUP BY LOWER(TRIM(nombre))
    ) canon ON canon.nombre_normalizado = LOWER(TRIM(fp.nombre));

    START TRANSACTION;

    INSERT INTO tenant_formas_pago (id_ferreteria, id_forma_pago, habilitada)
    SELECT fp.id_ferreteria, m.id_global,
           MAX(CASE WHEN LOWER(TRIM(fp.nombre)) IN ('crédito', 'credito') THEN 0 ELSE fp.estatus END)
    FROM formas_pago fp
    JOIN mapa_formas_pago m ON m.id_anterior = fp.id
    GROUP BY fp.id_ferreteria, m.id_global
    ON DUPLICATE KEY UPDATE habilitada = tenant_formas_pago.habilitada;

    IF puente THEN
        INSERT INTO tenant_formas_pago (id_ferreteria, id_forma_pago, habilitada)
        SELECT a.id_ferreteria, m.id_global, MAX(a.habilitada)
        FROM ferreteria_formas_pago a JOIN mapa_formas_pago m ON m.id_anterior = a.id_forma_pago
        GROUP BY a.id_ferreteria, m.id_global
        ON DUPLICATE KEY UPDATE habilitada = VALUES(habilitada);
        DELETE FROM ferreteria_formas_pago;
    END IF;

    UPDATE detalle_pagos d
    JOIN formas_pago fp ON fp.id = d.id_forma_pago
    JOIN mapa_formas_pago m ON m.id_anterior = d.id_forma_pago
    SET d.es_efectivo_historico = COALESCE(d.es_efectivo_historico, fp.es_efectivo),
        d.id_forma_pago = m.id_global;
    UPDATE abonos_venta a JOIN mapa_formas_pago m ON m.id_anterior = a.id_forma_pago
        SET a.id_forma_pago = m.id_global WHERE m.id_anterior <> m.id_global;
    UPDATE compras c JOIN mapa_formas_pago m ON m.id_anterior = c.id_forma_pago
        SET c.id_forma_pago = m.id_global WHERE m.id_anterior <> m.id_global;
    UPDATE gastos g JOIN mapa_formas_pago m ON m.id_anterior = g.id_forma_pago
        SET g.id_forma_pago = m.id_global WHERE m.id_anterior <> m.id_global;
    UPDATE ventas v JOIN mapa_formas_pago m ON m.id_anterior = v.id_forma_pago
        SET v.id_forma_pago = m.id_global WHERE m.id_anterior <> m.id_global;

    DELETE fp FROM formas_pago fp JOIN mapa_formas_pago m ON m.id_anterior = fp.id
    WHERE m.id_anterior <> m.id_global;

    UPDATE formas_pago
    SET es_efectivo = 1 WHERE LOWER(TRIM(nombre)) = 'efectivo';
    UPDATE formas_pago
    SET estatus = 0 WHERE LOWER(TRIM(nombre)) IN ('crédito', 'credito');
    UPDATE formas_pago fp
    JOIN tenant_formas_pago t ON t.id_forma_pago = fp.id AND t.habilitada = 1
    SET fp.estatus = 1
    WHERE LOWER(TRIM(fp.nombre)) NOT IN ('crédito', 'credito');

    COMMIT;

    DROP TABLE IF EXISTS ferreteria_formas_pago;
    DROP TABLE IF EXISTS catalogo_formas_pago;
    ALTER TABLE formas_pago DROP FOREIGN KEY IF EXISTS fk_formas_pago_ferreteria,
        DROP COLUMN id_ferreteria, DROP COLUMN IF EXISTS id_catalogo_forma_pago;
    ALTER TABLE ventas DROP COLUMN id_forma_pago;
    DROP TEMPORARY TABLE mapa_formas_pago;
END//
DELIMITER ;

CALL migrar_formas_pago_global();

-- Conserva las opciones generales de la primera entrega aun si no se habían activado.
INSERT INTO formas_pago (nombre, estatus, es_efectivo)
SELECT opciones.nombre, 1, 0
FROM (
    SELECT 'Cheque' AS nombre
    UNION ALL SELECT 'Tarjeta de débito'
    UNION ALL SELECT 'Tarjeta de crédito'
) opciones
WHERE NOT EXISTS (
    SELECT 1 FROM formas_pago fp
    WHERE LOWER(TRIM(fp.nombre)) = LOWER(opciones.nombre)
);

-- Las formas de venta se derivan de cobros directos o abonos de esa venta.
-- Los abonos antiguos sin detalle aportan su forma, sin inventar un cobro en caja.
CREATE OR REPLACE VIEW vista_ventas_formas_pago AS
SELECT d.id_venta, d.id_ferreteria, d.id_sucursal, d.id_forma_pago
FROM detalle_pagos d WHERE d.id_venta IS NOT NULL
UNION
SELECT a.id_venta, a.id_ferreteria, a.id_sucursal, d.id_forma_pago
FROM abonos_venta a JOIN detalle_pagos d ON d.id_abono_venta = a.id
    AND d.id_ferreteria = a.id_ferreteria AND d.id_sucursal = a.id_sucursal
UNION
SELECT a.id_venta, a.id_ferreteria, a.id_sucursal, a.id_forma_pago
FROM abonos_venta a
WHERE a.id_forma_pago IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM detalle_pagos d WHERE d.id_abono_venta = a.id);

CREATE OR REPLACE VIEW vista_ventas_resumen_pago AS
SELECT p.id_venta, p.id_ferreteria, p.id_sucursal,
       GROUP_CONCAT(DISTINCT fp.nombre ORDER BY fp.nombre SEPARATOR ', ') AS nombre
FROM vista_ventas_formas_pago p JOIN formas_pago fp ON fp.id = p.id_forma_pago
GROUP BY p.id_venta, p.id_ferreteria, p.id_sucursal;

DROP PROCEDURE migrar_formas_pago_global;
