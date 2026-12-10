<?php
require_once __DIR__ . '/../config/conexion.php';

class FormaPago
{
    public const FILTRO_DISPONIBLES = "
        estatus = 1 AND LOWER(TRIM(nombre)) NOT IN ('crédito', 'credito')
        AND EXISTS (
            SELECT 1 FROM tenant_formas_pago t
            WHERE t.id_forma_pago = formas_pago.id AND t.id_ferreteria = :id_ferreteria AND t.habilitada = 1
        )";

    public function __construct(private Database $db, private ?int $empresa)
    {
    }

    public function opciones(bool $historico = false): array
    {
        if ($historico) {
            return $this->db->select(
                'SELECT fp.id, fp.nombre, fp.es_efectivo
                 FROM formas_pago fp JOIN tenant_formas_pago t ON t.id_forma_pago = fp.id
                 WHERE t.id_ferreteria = ? ORDER BY fp.nombre, fp.id',
                [$this->empresa]
            );
        }
        return $this->db->select(
            'SELECT id, nombre, es_efectivo FROM formas_pago WHERE ' . self::FILTRO_DISPONIBLES . ' ORDER BY nombre, id',
            [':id_ferreteria' => $this->empresa]
        );
    }

    public function permite(array $ids): bool
    {
        return !array_diff($ids, array_column($this->opciones(), 'id'));
    }

    public function configuracion(): array
    {
        return $this->db->select(
            "SELECT fp.id, fp.nombre, COALESCE(t.habilitada, 0) AS habilitada
             FROM formas_pago fp LEFT JOIN tenant_formas_pago t
                 ON t.id_forma_pago = fp.id AND t.id_ferreteria = ?
             WHERE fp.estatus = 1 AND LOWER(TRIM(fp.nombre)) NOT IN ('crédito', 'credito')
             ORDER BY fp.nombre, fp.id",
            [$this->empresa]
        );
    }

    public function guardar(array $seleccion): bool
    {
        $this->db->beginTransaction();
        try {
            $empresa = $this->db->select(
                'SELECT id FROM ferreterias WHERE id = ? AND estatus = 1 FOR UPDATE', [$this->empresa]
            );
            $metodos = $this->configuracion();
            if (!$empresa || array_diff($seleccion, array_column($metodos, 'id'))) {
                $this->db->rollBack();
                return false;
            }

            foreach ($metodos as $metodo) {
                $id = (int)$metodo['id'];
                $habilitada = in_array($id, $seleccion, true);
                if ($habilitada === (bool)$metodo['habilitada']) continue;

                $this->db->query(
                    'INSERT INTO tenant_formas_pago (id_ferreteria, id_forma_pago, habilitada)
                     VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE habilitada = VALUES(habilitada)',
                    [$this->empresa, $id, (int)$habilitada]
                );
            }
            $this->db->commit();
            return true;
        } catch (Throwable $error) {
            $this->db->rollBack();
            throw $error;
        }
    }
}
