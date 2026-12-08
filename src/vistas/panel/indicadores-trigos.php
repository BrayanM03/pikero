<?php
$totalTickets = $indicadores['cantidad_ventas_hoy'];
$desglose = $indicadores['desglose_productos'];
$productosDestacados = ['Harina MINSA', 'Maíz'];
if (isset($desglose['Otros productos'])) {
    $productosDestacados[] = 'Otros productos';
}

$tarjetas = [
    ['Ventas', $indicadores['ventas_hoy'], 'green', 'shopping-bag', 'ventas', null],
    ['Costo de lo vendido', $indicadores['costo_ventas'], 'blue', 'layers', null, $indicadores['tickets_con_costo']],
    ['Compras', $indicadores['compras_periodo'], 'amber', 'truck', null, null],
    ['Gastos', $indicadores['gastos_hoy'], 'coral', 'trending-down', null, null],
    ['Utilidad bruta', $indicadores['tickets_con_utilidad'] > 0 ? $indicadores['utilidad'] : null,
        'violet', 'bar-chart-2', 'utilidad', $indicadores['tickets_con_utilidad']],
];
?>
<div class="pk-kpis">
    <?php foreach ($tarjetas as [$titulo, $importe, $color, $icono, $campo, $ticketsConDatos]): ?>
        <div class="pk-card pk-a-<?= $color ?>">
            <div class="d-flex justify-content-between align-items-start gap-2">
                <div>
                    <p class="pk-label"><?= $titulo ?></p>
                    <p class="pk-value"><?= $importe === null && $totalTickets > 0 ? 'Sin datos' : $money($importe) ?></p>
                </div>
                <span class="pk-icon"><i data-feather="<?= $icono ?>"></i></span>
            </div>
            <?php if ($ticketsConDatos !== null && $ticketsConDatos < $totalTickets): ?>
                <p class="pk-foot mb-0">
                    <span class="pk-badge is-warn">Parcial · <?= $ticketsConDatos ?> de <?= $totalTickets ?> tickets</span>
                </p>
            <?php endif; ?>
            <?php if ($campo !== null): ?>
                <dl class="pk-productos">
                    <?php foreach ($productosDestacados as $producto): ?>
                        <?php $monto = $desglose[$producto][$campo] ?? null; ?>
                        <div>
                            <dt><?= $producto ?></dt>
                            <dd><?= $campo === 'utilidad' && isset($desglose[$producto]) && $monto === null ? 'Sin datos' : $money($monto) ?></dd>
                        </div>
                    <?php endforeach; ?>
                </dl>
            <?php endif; ?>
        </div>
    <?php endforeach; ?>
</div>
