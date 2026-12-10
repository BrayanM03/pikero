<?php
require_once __DIR__ . '/../config/conexion.php';
require_once __DIR__ . '/../config/dates.php';
require_once __DIR__ . '/../utils/Tenant.php';

require_once __DIR__ . '/PanelAsignacion.php';

class Panel {
    private const CREDITOS_POR_PAGINA = 10;
    private const CREDITOS = "
        SELECT v.id, v.id_cliente, v.folio, v.total, v.estatus,
               COALESCE((
                   SELECT SUM(a.monto)
                   FROM abonos_venta a
                   WHERE a.id_venta = v.id AND a.id_ferreteria = v.id_ferreteria
                     AND a.id_sucursal = v.id_sucursal
               ), 0) AS total_pagado
        FROM ventas v
        WHERE v.id_ferreteria = ? AND v.id_sucursal = ?
          AND v.tipo_venta = 'credito' AND v.estatus NOT IN (0, 4)
    ";

    private Database $db;
    private ?int $id_ferreteria;
    private ?int $id_sucursal;
    private ?string $panelAsignado = null;

    public function __construct(?int $id_ferreteria = null, ?int $id_sucursal = null) {
        $this->db = new Database();
        $this->id_ferreteria = $id_ferreteria ?? Tenant::idFerreteria();
        $this->id_sucursal = $id_sucursal ?? Tenant::idSucursal();
    }

    public function resumen(array $filtros = []): array {
        $rango = $this->resolverPeriodo($filtros);
        if (!$rango['estatus']) {
            return $rango;
        }

        $tenant = [$this->id_ferreteria, $this->id_sucursal];
        $indicadores = $this->indicadoresPeriodo($rango);

        $productos = $this->db->select(
            'SELECT COUNT(*) AS total FROM productos WHERE id_ferreteria = ? AND estatus = 1',
            [$this->id_ferreteria]
        );

        $clientes = $this->db->select(
            'SELECT COUNT(*) AS total FROM clientes WHERE id_ferreteria = ? AND estatus = 1 AND es_publico = 0',
            [$this->id_ferreteria]
        );

        $cajas = $this->db->select(
            "SELECT id, estado, monto_apertura, total_ventas, total_entradas, total_salidas, fecha_apertura
             FROM cajas WHERE id_ferreteria = ? AND id_sucursal = ? AND estado = 'abierta'
             ORDER BY id DESC LIMIT 1",
            [$this->id_ferreteria, $this->id_sucursal]
        );

        $pagosTurno = empty($cajas) ? [] : $this->db->select(
            "SELECT fp.id, fp.nombre, COALESCE(dp.es_efectivo_historico, fp.es_efectivo) AS es_efectivo, SUM(dp.monto) AS total
             FROM detalle_pagos dp
             JOIN formas_pago fp ON fp.id = dp.id_forma_pago
             LEFT JOIN abonos_venta a ON a.id = dp.id_abono_venta
             JOIN ventas v ON v.id = COALESCE(dp.id_venta, a.id_venta)
             WHERE dp.id_ferreteria = ? AND dp.id_sucursal = ? AND v.estatus <> 0
               AND dp.id_caja = ?
             GROUP BY fp.id, fp.nombre, COALESCE(dp.es_efectivo_historico, fp.es_efectivo)
             ORDER BY total DESC",
            [...$tenant, (int)$cajas[0]['id']]
        );

        $creditos = $this->resumenCreditos();

        return [
            'estatus' => true,
            'data' => [
                'creditos_pendientes' => (float)$creditos['saldo'],
                'creditos_vencidos' => (float)$creditos['vencido'],
                'periodo' => $rango['periodo'],
                'inicio_periodo' => $rango['inicio'],
                'fin_periodo' => $rango['fin'],
                ...$indicadores,
                'productos' => (int)($productos[0]['total'] ?? 0),
                'clientes' => (int)($clientes[0]['total'] ?? 0),
                'caja_abierta' => !empty($cajas),
                'cobrado_hoy' => round((float)array_sum(array_column($pagosTurno, 'total')), 2),
                'cobrado_por_forma_pago' => array_map(
                    fn($r) => ['id' => (int)$r['id'], 'nombre' => $r['nombre'],
                        'es_efectivo' => (bool)$r['es_efectivo'], 'total' => (float)$r['total']],
                    $pagosTurno
                ),
                'caja' => $cajas[0] ?? null
            ] 
        ];
    }

    // Personalizaciones en el panel
    public function variante(): string {
        return $this->panelAsignado ??= (new PanelAsignacion($this->db))->variante(
            $this->id_ferreteria,
            (int)($_SESSION['id_rol'] ?? 0)
        );
    }

    public function indicadoresHistoricos(): array {
        return $this->indicadoresPeriodo($this->resolverPeriodo(['periodo' => 'all']));
    }

    private function indicadoresPeriodo(array $rango): array {
        $params = [$this->id_ferreteria, $this->id_sucursal];
        $limiteVentas = '';
        $limiteGastos = '';
        $limiteCompras = '';
        if ($rango['inicio'] !== null) {
            $params[] = $rango['inicio']->format('Y-m-d H:i:s');
            $params[] = $rango['fin']->format('Y-m-d H:i:s');
            $limiteVentas = ' AND v.fecha_registro >= ? AND v.fecha_registro < ?';
            $limiteGastos = ' AND fecha >= DATE(?) AND fecha < DATE(?)';
            $limiteCompras = ' AND fecha_compra >= DATE(?) AND fecha_compra < DATE(?)';
        }

        $ventasValidas = " WHERE v.id_ferreteria = ? AND v.id_sucursal = ? AND v.estatus <> 0" . $limiteVentas;
        $ventas = $this->db->select(
            'SELECT COUNT(*) AS cantidad, COUNT(v.costo) AS con_costo,
                    COUNT(v.utilidad) AS con_utilidad, SUM(v.costo) AS costo,
                    SUM(v.utilidad) AS utilidad, COALESCE(SUM(v.total), 0) AS total
             FROM ventas v' . $ventasValidas,
            $params
        )[0];

        $gastos = $this->db->select(
            'SELECT COALESCE(SUM(monto), 0) AS total
             FROM gastos WHERE id_ferreteria = ? AND id_sucursal = ? AND estatus = 1' . $limiteGastos,
            $params
        )[0];

        $indicadores = [
            'ventas_hoy' => (float)$ventas['total'],
            'gastos_hoy' => (float)$gastos['total'],
            'costo_ventas' => $ventas['costo'] === null ? null : (float)$ventas['costo'],
            'utilidad' => (float)($ventas['utilidad'] ?? 0),
            'cantidad_ventas_hoy' => (int)$ventas['cantidad'],
            'tickets_con_costo' => (int)$ventas['con_costo'],
            'tickets_con_utilidad' => (int)$ventas['con_utilidad'],
        ];

        if ($this->variante() === 'trigos_maices') {
            $compras = $this->db->select(
                'SELECT COALESCE(SUM(total), 0) AS total
                 FROM compras WHERE id_ferreteria = ? AND id_sucursal = ? AND estatus = 1' . $limiteCompras,
                $params
            )[0];

            // Identificadores del catálogo de Trigos y maíces.
            $desglose = $this->db->select(
                "SELECT CASE
                            WHEN d.id_producto = 12 THEN 'Harina MINSA'
                            WHEN d.id_producto = 14 THEN 'Maíz'
                            ELSE 'Otros productos'
                        END AS producto,
                        SUM(d.importe) AS ventas,
                        SUM(CASE WHEN v.utilidad IS NOT NULL THEN d.utilidad END) AS utilidad
                 FROM ventas v
                 JOIN detalle_ventas d ON d.id_venta = v.id" . $ventasValidas . ' GROUP BY producto',
                $params
            );

            $indicadores['compras_periodo'] = (float)$compras['total'];
            $indicadores['desglose_productos'] = array_column($desglose, null, 'producto');
        }

        return $indicadores;
    }

    private function resumenCreditos(): array {
        return $this->db->select(
            "SELECT COUNT(*) AS cantidad,
                    COALESCE(SUM(total - total_pagado), 0) AS saldo,
                    COALESCE(SUM(CASE WHEN estatus = 5 THEN total - total_pagado ELSE 0 END), 0) AS vencido
             FROM (" . self::CREDITOS . ") credito
             WHERE total > total_pagado",
            [$this->id_ferreteria, $this->id_sucursal]
        )[0];
    }

    public function creditosPendientes(?int $pagina = null): array {
        $limite = '';
        $paginas = 1;
        if ($pagina !== null) {
            $cantidad = (int)$this->resumenCreditos()['cantidad'];
            $paginas = max(1, (int)ceil($cantidad / self::CREDITOS_POR_PAGINA));
            $pagina = max(1, min($pagina, $paginas));
            $desplazamiento = ($pagina - 1) * self::CREDITOS_POR_PAGINA;
            $limite = ' LIMIT ' . self::CREDITOS_POR_PAGINA . ' OFFSET ' . $desplazamiento;
        }

        $items = $this->db->select(
            "SELECT credito.id, credito.folio, COALESCE(c.nombre, 'Público en general') AS cliente,
                    credito.total, credito.total_pagado, credito.total - credito.total_pagado AS saldo_pendiente
             FROM (" . self::CREDITOS . ") credito
             LEFT JOIN clientes c ON c.id = credito.id_cliente AND c.id_ferreteria = ?
             WHERE credito.total > credito.total_pagado
             ORDER BY credito.id DESC" . $limite,
            [$this->id_ferreteria, $this->id_sucursal, $this->id_ferreteria]
        );

        return ['items' => $items, 'pagina' => $pagina, 'paginas' => $paginas];
    }

    public function grafica(array $filtros): array {
        $rango = $this->resolverPeriodo($filtros);
        if (!$rango['estatus']) {
            return $rango;
        }
        ['inicio' => $inicio, 'fin' => $fin, 'modo' => $modo] = $rango;
        $params = [$this->id_ferreteria, $this->id_sucursal];
        $limite = '';
        if ($inicio !== null) {
            $limite = ' AND fecha_registro >= ? AND fecha_registro < ?';
            $params[] = $inicio->format('Y-m-d H:i:s');
            $params[] = $fin->format('Y-m-d H:i:s');
        }

        $group = match ($modo) {
            'hour' => 'HOUR(fecha_registro)',
            'month' => "DATE_FORMAT(fecha_registro, '%Y-%m')",
            default => 'DATE(fecha_registro)'
        };
        $series = $this->db->select(
            "SELECT {$group} AS bucket, COUNT(*) AS cantidad, COALESCE(SUM(total), 0) AS total
             FROM ventas WHERE id_ferreteria = ? AND id_sucursal = ? AND estatus <> 0
             {$limite} GROUP BY bucket ORDER BY bucket ASC",
            $params
        );
        $resultados = [];
        foreach ($series as $fila) {
            $resultados[(string)$fila['bucket']] = ['total' => (float)$fila['total'], 'cantidad' => (int)$fila['cantidad']];
        }

        $labels = [];
        $totales = [];
        $cantidades = [];
        if ($inicio === null && $series) {
            $inicio = $this->fechaValida($series[0]['bucket'] . '-01');
            $ultimoMes = $series[array_key_last($series)]['bucket'];
            $fin = $this->fechaValida($ultimoMes . '-01')?->modify('+1 month');
        }
        if ($modo === 'hour') {
            for ($hora = 0; $hora < 24; $hora++) {
                $key = (string)$hora;
                $labels[] = sprintf('%02d:00', $hora);
                $totales[] = $resultados[$key]['total'] ?? 0;
                $cantidades[] = $resultados[$key]['cantidad'] ?? 0;
            }
        } elseif ($inicio !== null && $fin !== null) {
            $paso = $modo === 'month' ? 'P1M' : 'P1D';
            for (
                $cursor = $inicio;
                $cursor < $fin;
                $cursor = $cursor->add(new DateInterval($paso))
            ) {
                $key = $modo === 'month'
                    ? $cursor->format('Y-m')
                    : $cursor->format('Y-m-d');

                $labels[] = $modo === 'month'
                    ? $cursor->format('m/Y')
                    : $cursor->format('d/m');

                $totales[] = $resultados[$key]['total'] ?? 0;
                $cantidades[] = $resultados[$key]['cantidad'] ?? 0;
            }
        }

        return ['estatus' => true, 'data' => ['labels' => $labels, 'ventas' => $totales, 'cantidad' => $cantidades]];
    }

    private function resolverPeriodo(array $filtros): array {
        $periodo = $filtros['periodo'] ?? 'day';
        $fecha = $this->fechaValida($filtros['fecha'] ?? date('Y-m-d'));
        $inicio = null;
        $fin = null;
        $modo = 'date';

        if ($periodo === 'day') {
            if (!$fecha) return $this->errorPeriodo('La fecha seleccionada no es válida');
            $inicio = $fecha;
            $fin = $inicio->modify('+1 day');
            $modo = 'hour';
        } elseif ($periodo === 'week') {
            if (!$fecha) return $this->errorPeriodo('La fecha seleccionada no es válida');
            $inicio = $fecha->modify('monday this week');
            $fin = (clone $inicio)->modify('+7 days');
        } elseif ($periodo === 'range') {
            $inicio = $this->fechaValida($filtros['inicio'] ?? '');
            $ultima = $this->fechaValida($filtros['fin'] ?? '');
            if (!$inicio || !$ultima || $ultima < $inicio) {
                return $this->errorPeriodo('Selecciona un rango de fechas válido');
            }
            if ($inicio->diff($ultima)->days > 365) {
                return $this->errorPeriodo('El rango máximo permitido es de 366 días');
            }
            $fin = (clone $ultima)->modify('+1 day');
        } elseif ($periodo === 'month') {
            $mes = $filtros['mes'] ?? date('Y-m');
            if (!is_string($mes) || !preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $mes)) {
                return $this->errorPeriodo('El mes seleccionado no es válido');
            }
            $inicio = DateTimeImmutable::createFromFormat('!Y-m-d', $mes . '-01');
            $fin = (clone $inicio)->modify('+1 month');
        } elseif ($periodo === 'year') {
            $anio = filter_var($filtros['anio'] ?? date('Y'), FILTER_VALIDATE_INT);
            if ($anio < 2000 || $anio > (int)date('Y') + 1) {
                return $this->errorPeriodo('El año seleccionado no es válido');
            }
            $inicio = DateTimeImmutable::createFromFormat('!Y-m-d', $anio . '-01-01');
            $fin = (clone $inicio)->modify('+1 year');
            $modo = 'month';
        } elseif ($periodo === 'all') {
            $modo = 'month';
        } else {
            return $this->errorPeriodo('El periodo seleccionado no es válido');
        }

        return ['estatus' => true, 'periodo' => $periodo, 'inicio' => $inicio, 'fin' => $fin, 'modo' => $modo];
    }

    private function fechaValida(mixed $valor): ?DateTimeImmutable {
        if (!is_string($valor)) {
            return null;
        }
        $fecha = DateTimeImmutable::createFromFormat('!Y-m-d', $valor);
        return $fecha && $fecha->format('Y-m-d') === $valor ? $fecha : null;
    }

    private function errorPeriodo(string $mensaje): array {
        return ['estatus' => false, 'mensaje' => $mensaje, 'data' => []];
    }
}
