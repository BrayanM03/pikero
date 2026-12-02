<?php
require_once __DIR__ . '/../models/Panel.php';

header('Content-Type: application/json; charset=utf-8');
if (empty($_SESSION['id'])) {
    http_response_code(401);
    echo json_encode(['estatus' => false, 'mensaje' => 'Debes iniciar sesión']);
    exit;
}

$panel = new Panel();
$tipo = $_GET['tipo'] ?? '';
if ($tipo === 'resumen') {
    echo json_encode($panel->resumen(), JSON_UNESCAPED_UNICODE);
    exit;
}
if ($tipo === 'grafica') {
    echo json_encode($panel->grafica($_GET), JSON_UNESCAPED_UNICODE);
    exit;
}

if (in_array($tipo, ['creditos_pendientes', 'creditos_excel'], true)) {
    require_once __DIR__ . '/../models/Permiso.php';
    require_once __DIR__ . '/../config/permisos-enum.php';
    $permiso = (new Permiso())->verificarPermiso(
        $_SESSION['id_rol'] ?? 0, $_SESSION['id'], CPERMISO::VER_VENTAS->value
    );
    if (empty($permiso['estatus'])) {
        http_response_code(403);
        echo json_encode(['estatus' => false, 'mensaje' => 'No tienes permiso para consultar ventas']);
        exit;
    }

    header('Cache-Control: private, no-store');
    if ($tipo === 'creditos_excel') {
        require_once __DIR__ . '/../utils/ExcelReport.php';
        ExcelReport::download('creditos_pendientes', [
            'columns' => [
                'folio' => 'Folio',
                'cliente' => 'Cliente',
                'total' => 'Total',
                'total_pagado' => 'Pagado',
                'saldo_pendiente' => 'Saldo pendiente'
            ],
            'rows' => $panel->creditosPendientes()['items']
        ], 'creditos_pendientes_' . date('Y-m-d') . '.xlsx');
        exit;
    }

    $pagina = filter_var($_GET['pagina'] ?? 1, FILTER_VALIDATE_INT) ?: 1;
    echo json_encode(['estatus' => true, 'data' => $panel->creditosPendientes($pagina)], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(400);
echo json_encode(['estatus' => false, 'mensaje' => 'Consulta no válida']);