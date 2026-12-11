<?php
//require(__DIR__ . '/../config/config.php');
require(__DIR__ . '/../vendor/autoload.php');

//require('fpdf/fpdf.php'); // Ajusta la ruta de tu librería FPDF

class PDF_VentaReporte extends FPDF
{
    protected $venta;
    protected $items;
    protected $abonos;
    protected $ferreteria;
    protected $sucursal;
    private bool $mostrarManejo = false;
    // Producto, cantidad de manejo, unidad de manejo, cantidad vendida, unidad de venta, precio, importe.
    private const ANCHOS_MANEJO = [59, 20, 18, 20, 18, 25, 30];

    function __construct($data)
    {
        parent::__construct('P', 'mm', 'A4');
        $this->venta = $data['venta'];
        $this->items = $data['items'];
        $this->abonos = $data['abonos'];
        $this->ferreteria = $data['venta'];
        $this->sucursal = $data;
        foreach ($this->items as $item) {
            if ($this->tieneManejo($item)) {
                $this->mostrarManejo = true;
                break;
            }
        }

        // Depuración: muestra los datos del negocio
    }

    function Header()
    {
        // Cargar logo desde Supabase (convirtiendo WebP a PNG temporal)
        $logoPath = '';
        if (!empty($this->ferreteria['ferreteria_logo'])) {
            $supabaseUrl = SUPABASE_STORAGE_URL . $this->ferreteria['ferreteria_logo'];
            $imgContent = @file_get_contents($supabaseUrl);
            if ($imgContent) {
                $im = @imagecreatefromstring($imgContent);
                if ($im) {
                    $tmpLogo = tempnam(sys_get_temp_dir(), 'logo_') . '.png';
                    imagepng($im, $tmpLogo);
                    $logoPath = $tmpLogo;
                }
            }
        }

        if ($logoPath && file_exists($logoPath)) {
            $this->Image($logoPath, 10, 10, 25);
        }

        // Datos de la Ferretería
        $this->SetFont('Arial', 'B', 13);
        $this->Cell(30);
        $this->Cell(100, 5, fpdf_utf8($this->ferreteria['ferreteria_nombre']), 0, 1, 'L');

        $this->SetFont('Arial', '', 8);
        $this->Cell(30);
        $this->Cell(100, 4, fpdf_utf8('Razón Social: ' . ($this->ferreteria['ferreteria_razon_social'] ?? 'N/D')), 0, 1, 'L');
        $this->Cell(30);
        $this->Cell(100, 4, fpdf_utf8('RFC: ' . ($this->ferreteria['ferreteria_rfc'] ?? 'N/D')), 0, 1, 'L');
        $this->Cell(30);
        $this->Cell(100, 4, fpdf_utf8('Dir: ' . ($this->ferreteria['ferreteria_direccion'] ?? 'N/D')), 0, 1, 'L');

        // Folio y Datos a la derecha
        $this->SetXY(135, 10);
        $this->SetFont('Arial', 'B', 12);
        $this->Cell(65, 5, fpdf_utf8('NOTA DE VENTA'), 0, 1, 'R');
        $this->SetXY(135, 15);
        $this->SetFont('Arial', 'B', 10);
        $this->Cell(65, 5, fpdf_utf8('Folio: ' . $this->venta['folio']), 0, 1, 'R');
        $this->SetFont('Arial', '', 8);
        $this->SetXY(135, 20);
        $this->Cell(65, 4, fpdf_utf8('Fecha: ' . $this->venta['fecha_registro']), 0, 1, 'R');
        $this->SetXY(135, 24);
        $this->Cell(65, 4, fpdf_utf8('Sucursal: ' . ($this->venta['sucursal_nombre'] ?? 'Principal')), 0, 1, 'R');
        $this->SetXY(135, 28);
        $this->Cell(65, 4, fpdf_utf8('Tipo: ' . ucfirst($this->venta['tipo_venta'])), 0, 1, 'R');

        if ($logoPath && file_exists($logoPath)) {
            @unlink($logoPath);
        }

        $this->Ln(8);

        // Bloque Cliente / Cajero
        $this->SetFillColor(245, 245, 245);
        $this->SetFont('Arial', 'B', 8);
        $this->Cell(190, 5, fpdf_utf8(' DATOS GENERALES'), 1, 1, 'L', true);

        $this->SetFont('Arial', '', 8);
        $this->Cell(95, 5, fpdf_utf8(' Cliente: ' . $this->venta['cliente']), 1, 0, 'L');
        $this->Cell(95, 5, fpdf_utf8(' Cajero: ' . ($this->venta['cajero'] ?? 'N/D')), 1, 1, 'L');
        $this->Cell(95, 5, fpdf_utf8(' Forma de Pago: ' . ($this->venta['forma_pago'] ?? 'N/D')), 1, 0, 'L');
        $estadosVenta = [
            0 => 'Cancelada',
            1 => 'Completada',
            2 => 'Crédito pendiente',
            3 => 'Abonada parcialmente',
            4 => 'Crédito liquidado',
            5 => 'Crédito vencido',
        ];

        $estatusCodigo = (int) ($this->venta['estatus'] ?? -1);
        $estatusTexto  = $estadosVenta[$estatusCodigo] ?? 'Desconocido';

        $this->Cell(95, 5, fpdf_utf8(' Estado: ' . $estatusTexto), 1, 1, 'L');
        $this->Ln(5);

        // Si es crédito, mostrar resumen de saldos y abonos
        if ($this->venta['tipo_venta'] === 'credito') {
            $this->SetFont('Arial', 'B', 8);
            $this->Cell(190, 5, fpdf_utf8(' ESTADO DE CRÉDITO'), 1, 1, 'L', true);
            $this->SetFont('Arial', '', 8);
            $this->Cell(63, 5, fpdf_utf8('Total: $' . number_format($this->venta['total'], 2)), 1, 0, 'C');
            $this->Cell(63, 5, fpdf_utf8('Pagado: $' . number_format($this->venta['total_pagado'], 2)), 1, 0, 'C');
            $this->Cell(64, 5, fpdf_utf8('Saldo: $' . number_format($this->venta['saldo_pendiente'], 2)), 1, 1, 'C');
            if (!empty($this->venta['fecha_vencimiento'])) {
                $this->Cell(95, 5, fpdf_utf8('Plazo: ' . ($this->venta['plazo_etiqueta'] ?? 'N/D')), 1, 0, 'C');
                $this->Cell(95, 5, fpdf_utf8('Vence: ' . date('d/m/Y', strtotime($this->venta['fecha_vencimiento']))), 1, 1, 'C');
            }
            $this->Ln(3);
        }

        // Cabecera de la Tabla de Productos
        $this->SetFont('Arial', 'B', 8);
        $this->SetFillColor(110, 110, 110);
        $this->SetTextColor(255, 255, 255);
        if ($this->mostrarManejo) {
            [$producto, $cantidadManejo, $unidadManejo, $cantidad, $unidad, $precio, $importe] = self::ANCHOS_MANEJO;
            $this->Cell($producto, 5, fpdf_utf8(' Producto / SKU'), 'LTR', 0, 'L', true);
            $this->Cell($cantidadManejo + $unidadManejo, 5, fpdf_utf8('Unidad de manejo'), 1, 0, 'C', true);
            $this->Cell($cantidad + $unidad, 5, 'Venta', 1, 0, 'C', true);
            $this->Cell($precio, 5, 'Precio unit.', 'LTR', 0, 'R', true);
            $this->Cell($importe, 5, 'Importe', 'LTR', 1, 'R', true);

            $this->Cell($producto, 5, '', 'LBR', 0, 'L', true);
            $this->Cell($cantidadManejo, 5, 'Cant.', 1, 0, 'C', true);
            $this->Cell($unidadManejo, 5, 'UM', 1, 0, 'C', true);
            $this->Cell($cantidad, 5, 'Cant.', 1, 0, 'C', true);
            $this->Cell($unidad, 5, 'UM', 1, 0, 'C', true);
            $this->Cell($precio, 5, '', 'LBR', 0, 'R', true);
            $this->Cell($importe, 5, '', 'LBR', 1, 'R', true);
        } else {
            $this->Cell(85, 6, fpdf_utf8(' Producto / SKU'), 1, 0, 'L', true);
            $this->Cell(25, 6, fpdf_utf8(' Cantidad'), 1, 0, 'C', true);
            $this->Cell(25, 6, fpdf_utf8(' Unidad'), 1, 0, 'C', true);
            $this->Cell(25, 6, fpdf_utf8(' Precio unit.'), 1, 0, 'R', true);
            $this->Cell(30, 6, fpdf_utf8(' Importe'), 1, 1, 'R', true);
        }
        $this->SetTextColor(0, 0, 0);
    }

    public function partida(array $item): void
    {
        $nombre = fpdf_utf8($item['producto'] . ' (SKU: ' . ($item['codigo'] ?? 'S/C') . ')');
        $venta = [
            number_format((float)$item['cantidad'], 3),
            fpdf_utf8($item['unidad'] ?? 'pza'),
            '$' . number_format((float)$item['precio'], 2),
            '$' . number_format((float)$item['importe'], 2),
        ];
        $anchos = [85, 25, 25, 25, 30];
        $celdas = [$nombre, ...$venta];
        $alineaciones = ['L', 'C', 'C', 'R', 'R'];

        if ($this->mostrarManejo) {
            $anchos = self::ANCHOS_MANEJO;
            $manejo = ['', ''];
            if ($this->tieneManejo($item)) {
                $manejo = [
                    rtrim(rtrim(number_format((float)$item['cantidad_manejo'], 6, '.', ','), '0'), '.'),
                    fpdf_utf8($item['unidad_manejo']),
                ];
            }
            $celdas = [$nombre, ...$manejo, ...$venta];
            $alineaciones = ['L', 'C', 'C', 'C', 'C', 'R', 'R'];
        }

        $this->SetFont('Arial', '', 8);
        $ultima = count($celdas) - 1;
        foreach ($celdas as $i => $texto) {
            $ancho = $anchos[$i];
            $anchoTexto = $this->GetStringWidth($texto);
            if ($anchoTexto > $ancho - 2) {
                $this->SetFontSize(8 * ($ancho - 2) / $anchoTexto);
            }
            $this->Cell($ancho, 6, $texto, 1, $i === $ultima ? 1 : 0, $alineaciones[$i]);
            $this->SetFontSize(8);
        }
    }

    private function tieneManejo(array $item): bool
    {
        return isset($item['cantidad_manejo']) && trim((string)($item['unidad_manejo'] ?? '')) !== '';
    }

    function Footer()
    {
        $this->SetY(-12);
        $this->SetFont('Arial', 'I', 8);
        $this->Cell(0, 6, fpdf_utf8('Página ' . $this->PageNo() . '/{nb} - Pikero Sistema Ferretero'), 0, 0, 'C');
    }
}
function fpdf_utf8($text)
{
    return mb_convert_encoding($text ?? '', 'ISO-8859-1', 'UTF-8');
}
