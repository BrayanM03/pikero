<?php
require_once __DIR__ . '/../config/conexion.php';

class PanelAsignacion
{
    private const ESTANDAR = 'estandar';
    private const VARIANTES = [
        self::ESTANDAR => ['nombre' => 'Estándar', 'id_ferreteria' => null],
        'trigos_maices' => ['nombre' => 'Trigos y maíces', 'id_ferreteria' => 3],
    ];

    public function __construct(private Database $db)
    {
    }

    public function variante(?int $idFerreteria, int $idRol): string
    {
        $fila = $this->db->select(
            'SELECT panel_clave FROM panel_asignaciones WHERE id_ferreteria = ? AND id_rol = ?',
            [$idFerreteria, $idRol]
        )[0] ?? [];
        $clave = $fila['panel_clave'] ?? self::ESTANDAR;
        return $this->disponible($clave, $idFerreteria) ? $clave : self::ESTANDAR;
    }

    public function opciones(): array
    {
        return [
            'ferreterias' => $this->db->select('SELECT id, nombre FROM ferreterias WHERE estatus = 1 ORDER BY nombre'),
            'roles' => $this->db->select('SELECT id, nombre FROM roles WHERE estatus = 1 ORDER BY nombre'),
            'paneles' => self::VARIANTES,
            'asignaciones' => $this->db->select('SELECT id_ferreteria, id_rol, panel_clave FROM panel_asignaciones'),
        ];
    }

    public function guardar(int $idFerreteria, int $idRol, string $clave): bool
    {
        if (!$this->disponible($clave, $idFerreteria)) {
            return false;
        }

        $this->db->query(
            'INSERT INTO panel_asignaciones (id_ferreteria, id_rol, panel_clave)
             SELECT f.id, r.id, ?
             FROM ferreterias f JOIN roles r ON r.id = ? AND r.estatus = 1
             WHERE f.id = ? AND f.estatus = 1
             ON DUPLICATE KEY UPDATE panel_clave = VALUES(panel_clave)',
            [$clave, $idRol, $idFerreteria]
        );

        return (bool)$this->db->select(
            'SELECT 1 FROM ferreterias f JOIN roles r ON r.id = ? AND r.estatus = 1
             WHERE f.id = ? AND f.estatus = 1',
            [$idRol, $idFerreteria]
        );
    }

    private function disponible(string $clave, ?int $idFerreteria): bool
    {
        return isset(self::VARIANTES[$clave]) && (
            self::VARIANTES[$clave]['id_ferreteria'] === null ||
            self::VARIANTES[$clave]['id_ferreteria'] === $idFerreteria
        );
    }
}
