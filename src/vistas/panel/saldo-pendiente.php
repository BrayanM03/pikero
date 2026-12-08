<?php if ($puede_ver_creditos): ?>
    <button type="button" class="pk-card pk-clickable pk-a-amber" id="abrir-creditos" aria-haspopup="dialog">
<?php else: ?>
    <div class="pk-card pk-a-amber">
<?php endif; ?>
    <div class="d-flex justify-content-between align-items-start gap-2">
        <div>
            <p class="pk-label">Saldo pendiente actual</p>
            <p class="pk-value"><?= $money($cred_total) ?></p>
        </div>
        <span class="pk-icon"><i data-feather="file-text"></i></span>
    </div>
    <div class="pk-foot">
        <span class="pk-badge <?= $cred_vencido > 0 ? 'is-warn' : '' ?>"><?= $cred_vencido > 0 ? $money($cred_vencido) . ' vencido' : 'Sin vencidos' ?></span>
        <?php if ($puede_ver_creditos): ?>
            <span class="pk-more">Ver desglose <i data-feather="chevron-right"></i></span>
        <?php endif; ?>
    </div>
<?php if ($puede_ver_creditos): ?>
    </button>
<?php else: ?>
    </div>
<?php endif; ?>
