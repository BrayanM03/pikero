<?php

class PlazoCredito
{
    private const UNIDADES = ['dia', 'semana', 'mes'];
    public const MAX_DIAS_PERSONALIZADO = 365;

    private Database $db;

    public function __construct(Database $db)
    {
        $this->db = $db;
    }

    /** Plazos activos para el combo del POS. */
    public function combo(): array
    {
        return $this->db->select(
            'SELECT id, nombre, valor, unidad, es_personalizado
             FROM plazos_credito WHERE estatus = 1 ORDER BY orden ASC, id ASC'
        );
    }

    /**
     * Resuelve el plazo elegido en el POS y calcula su vencimiento.
     * Devuelve ['estatus'=>true, 'id_plazo','valor','unidad','fecha_vencimiento','etiqueta'].
     */
    public function resolver(int $idPlazo, $diasPersonalizados, string $fechaBase): array
    {
        $rows = $this->db->select(
            'SELECT id, valor, unidad, es_personalizado FROM plazos_credito WHERE id = ? AND estatus = 1',
            [$idPlazo]
        );
        if (empty($rows)) {
            return ['estatus' => false, 'mensaje' => 'Selecciona un plazo de crédito válido'];
        }
        $plazo = $rows[0];

        if ((int)$plazo['es_personalizado'] === 1) {
            $dias = filter_var($diasPersonalizados, FILTER_VALIDATE_INT);
            if ($dias === false || $dias < 1 || $dias > self::MAX_DIAS_PERSONALIZADO) {
                return ['estatus' => false, 'mensaje' => 'El plazo personalizado debe ser de 1 a ' . self::MAX_DIAS_PERSONALIZADO . ' días'];
            }
            $valor = $dias;
            $unidad = 'dia';
        } else {
            $valor = (int)$plazo['valor'];
            $unidad = (string)$plazo['unidad'];
        }

        $vencimiento = self::calcularVencimiento($fechaBase, $valor, $unidad);
        if ($vencimiento === null) {
            return ['estatus' => false, 'mensaje' => 'No se pudo calcular la fecha de vencimiento'];
        }

        return [
            'estatus' => true,
            'id_plazo' => (int)$plazo['id'],
            'valor' => $valor,
            'unidad' => $unidad,
            'fecha_vencimiento' => $vencimiento,
            'etiqueta' => self::etiqueta($valor, $unidad),
        ];
    }

    /** Fecha (Y-m-d) de vencimiento: día de la venta + plazo. Null si los datos no son válidos. */
    public static function calcularVencimiento(string $fechaBase, int $valor, string $unidad): ?string
    {
        if ($valor < 1 || !in_array($unidad, self::UNIDADES, true)) {
            return null;
        }
        try {
            $base = (new DateTimeImmutable($fechaBase))->setTime(0, 0, 0);
        } catch (Throwable $e) {
            return null;
        }
        if ($unidad === 'mes') {
            // Mismo día del mes destino; si no existe (31 ene + 1 mes) cae al último día (28 feb).
            $dia = (int)$base->format('j');
            $destino = $base->modify('first day of this month')->modify("+{$valor} month");
            $dia = min($dia, (int)$destino->format('t'));
            return $destino->setDate((int)$destino->format('Y'), (int)$destino->format('n'), $dia)->format('Y-m-d');
        }
        $dias = $unidad === 'semana' ? $valor * 7 : $valor;
        return $base->modify("+{$dias} day")->format('Y-m-d');
    }

    public static function etiqueta(?int $valor, ?string $unidad): ?string
    {
        if (!$valor || !in_array($unidad, self::UNIDADES, true)) {
            return null;
        }
        $nombres = [
            'dia' => ['día', 'días'],
            'semana' => ['semana', 'semanas'],
            'mes' => ['mes', 'meses'],
        ][$unidad];
        return $valor . ' ' . ($valor === 1 ? $nombres[0] : $nombres[1]);
    }

    /** Días que faltan para vencer (negativo = ya venció). Usa la zona horaria de la app. */
    public static function diasParaVencer(?string $fechaVencimiento): ?int
    {
        if (empty($fechaVencimiento)) {
            return null;
        }
        try {
            $hoy = new DateTimeImmutable('today');
            $vence = (new DateTimeImmutable($fechaVencimiento))->setTime(0, 0, 0);
        } catch (Throwable $e) {
            return null;
        }
        return (int)$hoy->diff($vence)->format('%r%a');
    }

    /** Agrega plazo_etiqueta y dias_para_vencer a una fila de venta. */
    public static function decorarVenta(array $venta): array
    {
        $venta['plazo_etiqueta'] = self::etiqueta(
            isset($venta['plazo_valor']) ? (int)$venta['plazo_valor'] : null,
            $venta['plazo_unidad'] ?? null
        );
        $venta['dias_para_vencer'] = ($venta['tipo_venta'] ?? '') === 'credito'
            ? self::diasParaVencer($venta['fecha_vencimiento'] ?? null)
            : null;
        return $venta;
    }
}
