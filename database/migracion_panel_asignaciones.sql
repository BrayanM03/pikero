CREATE TABLE IF NOT EXISTS panel_asignaciones (
    id_ferreteria INT NOT NULL,
    id_rol INT NOT NULL,
    panel_clave VARCHAR(40) NOT NULL,
    PRIMARY KEY (id_ferreteria, id_rol),
    FOREIGN KEY (id_ferreteria) REFERENCES ferreterias (id) ON DELETE CASCADE,
    FOREIGN KEY (id_rol) REFERENCES roles (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Conserva la asignación que existía en Panel.php.
-- Si se vuelve a ejecutar, respeta las decisiones guardadas desde el modal.
INSERT INTO panel_asignaciones (id_ferreteria, id_rol, panel_clave)
SELECT f.id, r.id, 'trigos_maices'
FROM ferreterias f
JOIN roles r ON r.id = 5
WHERE f.id = 3
ON DUPLICATE KEY UPDATE panel_clave = panel_asignaciones.panel_clave;
