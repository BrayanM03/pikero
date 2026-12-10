<?php
require_once __DIR__ . '/../controllers/CatalogoController.php';

$catalogo = !empty($_GET['catalogo']) ? $_GET['catalogo'] : (!empty($_POST['catalogo']) ? $_POST['catalogo'] : 'categorias');
if (is_array($catalogo) || !is_string($catalogo)) {
    $catalogo = 'categorias';
}
$catalogo = trim($catalogo);
$permitidos = ['categorias', 'marcas', 'unidades', 'formas_pago'];
if (!in_array($catalogo, $permitidos, true)) {
    $catalogo = 'categorias';
}

$tipo = $_GET['tipo'] ?? ($_POST['tipo'] ?? '');
if ($catalogo === 'formas_pago') {
    header('Content-Type: application/json; charset=utf-8');
    $empresa = (int)Tenant::idFerreteria();
    if (empty($_SESSION['id']) || !$empresa) {
        http_response_code(401);
        echo json_encode(['estatus' => false, 'mensaje' => 'Inicia sesión y selecciona un negocio']);
        exit;
    }

    $formaPago = new FormaPago(new Database(), $empresa);
    if ($tipo === 'combo' && ($_GET['historico'] ?? '') === '1') {
        echo json_encode(['estatus' => true, 'data' => $formaPago->opciones(true)]);
        exit;
    }

    if (in_array($tipo, ['configurar', 'guardar_configuracion'], true)) {
        require_once __DIR__ . '/../models/Permiso.php';
        require_once __DIR__ . '/../config/permisos-enum.php';
        $permiso = (new Permiso())->verificarPermiso($_SESSION['id_rol'] ?? 0, $_SESSION['id'], CPERMISO::EDITAR_CATALOGOS->value);
        if (empty($permiso['estatus'])) {
            http_response_code(403);
            echo json_encode(['estatus' => false, 'mensaje' => 'No tienes permiso para configurar formas de pago']);
            exit;
        }

        header('Cache-Control: no-store');
        if ($tipo === 'configurar') {
            $_SESSION['csrf_formas_pago'][$empresa] ??= bin2hex(random_bytes(32));
            echo json_encode(['estatus' => true, 'data' => $formaPago->configuracion(), 'csrf' => $_SESSION['csrf_formas_pago'][$empresa]]);
            exit;
        }

        if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
            http_response_code(405);
            header('Allow: POST');
            echo json_encode(['estatus' => false, 'mensaje' => 'Método no permitido']);
            exit;
        }
        $csrf = $_POST['csrf'] ?? null;
        if (!is_string($csrf) || !isset($_SESSION['csrf_formas_pago'][$empresa]) || !hash_equals($_SESSION['csrf_formas_pago'][$empresa], $csrf)) {
            http_response_code(403);
            echo json_encode(['estatus' => false, 'mensaje' => 'Vuelve a abrir el modal de configuración']);
            exit;
        }

        $entrada = $_POST['seleccion'] ?? null;
        $seleccion = is_string($entrada) ? json_decode($entrada, true) : null;
        if (!is_array($seleccion) || !array_is_list($seleccion) || count($seleccion) > 100
            || count(array_filter($seleccion, static fn($id) => is_int($id) && $id > 0)) !== count($seleccion)) {
            http_response_code(422);
            echo json_encode(['estatus' => false, 'mensaje' => 'La selección de formas de pago no es válida']);
            exit;
        }

        try {
            $guardado = $formaPago->guardar($seleccion);
            if (!$guardado) http_response_code(422);
            echo json_encode(['estatus' => $guardado, 'mensaje' => $guardado ? 'Formas de pago guardadas' : 'La selección ya no está disponible']);
        } catch (Throwable $error) {
            error_log($error->getMessage());
            http_response_code(500);
            echo json_encode(['estatus' => false, 'mensaje' => 'No se pudieron guardar las formas de pago']);
        }
        exit;
    }

    if (in_array($tipo, ['registrar', 'actualizar', 'obtener', 'cancelar'], true)) {
        http_response_code(405);
        echo json_encode(['estatus' => false, 'mensaje' => 'Usa Configurar formas de pago']);
        exit;
    }
}

$controller = new CatalogoController($catalogo);

if ($tipo == 'datatable') {
    $controller->datatable();
    exit;
}

if ($tipo == 'registrar') {
    $controller->registrar(1, $_POST);
    exit;
}

if ($tipo == 'actualizar') {
    $controller->actualizar(1, $_POST);
    exit;
}

if ($tipo == 'obtener') {
    $controller->obtener(1, $_POST['id'] ?? 0);
    exit;
}

if ($tipo == 'cancelar') {
    $controller->cancelar(1, $_POST['id'] ?? 0);
    exit;
}

if ($tipo == 'combo') {
    $controller->combo(1);
    exit;
}
