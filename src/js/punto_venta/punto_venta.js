import { textoManejo } from '../utils/unidad-manejo.js';
import Toast from '../utils/toast.js';
import { abrirFormularioFactura } from '../utils/facturacion.js';
import { formatearMoneda } from "../utils/ui.js";

let carrito = [];
let clientes = [];
let formasPago = [];
let plazosCredito = [];
let searchTimeout = null;
let pagosCache = {}; // montos y referencias capturados por forma de pago

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const centavos = (n) => Math.round(Number(n) * 100);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Importes comerciales en centavos. PHP recalcula todo contra productos de BD.
function tasaProducto(it) {
  const t = String(it.tipo_iva_venta);
  const objeto = String(it.objeto_impuesto || '');
  if (!['01', '02'].includes(objeto) || (t === 'no_objeto') !== (objeto === '01')) {
    throw new Error(`Revisa objeto de impuesto de ${it.nombre}`);
  }
  if (['exento', 'no_objeto', '0'].includes(t)) return 0;
  if (t === '0.16' || t === '0.08') return Number(t);
  throw new Error(`Configura IVA de ${it.nombre} en el catálogo`);
}

function resumenDescuentos() {
  const bruto = carrito.map(it => {
    const tasa = tasaProducto(it);
    if (![0, 1].includes(Number(it.precio_venta_incluye_iva))) {
      throw new Error(`Falta configuración de precio/IVA para ${it.nombre} en el buscador`);
    }
    const incluye = Number(it.precio_venta_incluye_iva) === 1;
    const base = round2(Number(it.precio) * Number(it.cantidad));
    const monto = incluye ? base : round2(base + round2(base * tasa));
    return centavos(monto);
  });
  const descProducto = carrito.map((it, i) => {
    const valor = centavos(it.descuento || 0);
    if (valor < 0 || valor > bruto[i]) throw new Error(`Descuento inválido en ${it.nombre}`);
    return valor;
  });
  const disponibles = bruto.map((v, i) => v - descProducto[i]);
  const disponibleTotal = disponibles.reduce((a,b)=>a+b,0);
  const general = centavos($('#pos-descuento-general').val() || 0);
  if (general < 0 || general > disponibleTotal) throw new Error('Descuento general inválido');
  const distribucion = disponibles.map(() => 0);
  if (general && disponibleTotal) {
    const prioridades = disponibles.map((valor, i) => {
      const cuota = general * valor / disponibleTotal;
      const piso = Math.floor(cuota);
      distribucion[i] = piso;
      return {i, resto: cuota - piso};
    }).sort((a,b) => b.resto-a.resto || a.i-b.i);
    const pendiente = general - distribucion.reduce((a,b)=>a+b,0);
    for (let j=0; j<pendiente; j++) distribucion[prioridades[j].i]++;
  }
  const lineas = bruto.map((b,i) => ({
    bruto: b/100,
    descuento_producto: descProducto[i]/100,
    descuento_general: distribucion[i]/100,
    total: (disponibles[i]-distribucion[i])/100
  }));
  return {
    lineas,
    subtotal: bruto.reduce((a,b)=>a+b,0)/100,
    descuento_productos: descProducto.reduce((a,b)=>a+b,0)/100,
    descuento_general: general/100,
    total: lineas.reduce((a,l)=>a+centavos(l.total),0)/100
  };
}

// ---------- Plazo de crédito ----------
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function fechaBaseVenta() {
  const m = String(document.getElementById('pos-fecha')?.value || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  const hoy = new Date();
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
}

function formatearFechaCorta(fecha) {
  return `${fecha.getDate()} ${MESES_CORTOS[fecha.getMonth()]} ${fecha.getFullYear()}`;
}

// Devuelve { id, personalizado, valor, unidad, etiqueta } o null si falta elegir/capturar el plazo.
function plazoSeleccionado() {
  const id = Number($('#pos-plazo-credito').val());
  const plazo = plazosCredito.find((p) => Number(p.id) === id);
  if (!plazo) return null;
  const personalizado = Number(plazo.es_personalizado) === 1;
  if (personalizado) {
    const dias = parseInt($('#pos-plazo-dias').val(), 10);
    if (!Number.isInteger(dias) || dias < 1 || dias > 365) return null;
    return { id, personalizado, valor: dias, unidad: 'dia', etiqueta: `${dias} ${dias === 1 ? 'día' : 'días'}` };
  }
  return { id, personalizado, valor: Number(plazo.valor), unidad: plazo.unidad, etiqueta: plazo.nombre };
}

function vencimientoDePlazo(plazo) {
  const base = fechaBaseVenta();
  const d = new Date(base);
  if (plazo.unidad === 'mes') {
    // Mismo día del mes destino; si no existe (31 ene + 1 mes) cae al último día (28 feb).
    const dia = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + plazo.valor);
    d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  } else d.setDate(d.getDate() + plazo.valor * (plazo.unidad === 'semana' ? 7 : 1));
  return d;
}

function actualizarVistaPlazo() {
  const id = Number($('#pos-plazo-credito').val());
  const elegido = plazosCredito.find((p) => Number(p.id) === id);
  $('#bloque-plazo-personalizado').toggleClass('d-none', !(elegido && Number(elegido.es_personalizado) === 1));
  const plazo = plazoSeleccionado();
  $('#pos-plazo-vencimiento').text(plazo ? `Vence el ${formatearFechaCorta(vencimientoDePlazo(plazo))}` : '');
}

function obtenerTotalCarrito() {
  return resumenDescuentos().total;
}

// Monto que se cobra ahora: el total en contado, o el abono inicial en crédito
function obtenerMontoACobrar() {
  if ($('#pos-tipo-venta').val() === 'credito') {
    return round2(parseFloat($('#pos-abono-inicial').val()) || 0);
  }
  return obtenerTotalCarrito();
}

function seleccionFormasPago() {
  return $('#pos-forma-pago option:selected').map(function () {
    return { id: Number($(this).val()), nombre: $(this).text().trim() };
  }).get();
}

function cargarCatalogos() {
  $.get(BASE_URL + 'api/punto_venta.php?tipo=catalogos', function (resp) {
    if (!resp.estatus) return;
    clientes = resp.data.clientes || [];
    formasPago = resp.data.formas_pago || [];
    plazosCredito = resp.data.plazos_credito || [];

    const selectPlazo = document.getElementById('pos-plazo-credito');
    selectPlazo.innerHTML = '<option value="">Selecciona un plazo…</option>' +
      plazosCredito.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('');

    const selectCli = document.getElementById('pos-cliente');
    selectCli.innerHTML = '';
    clientes.forEach((c) => {
      selectCli.innerHTML += `<option value="${c.id}" data-publico="${Number(c.es_publico) === 1 ? '1' : '0'}">${c.nombre} ${c.rfc ? '(' + c.rfc + ')' : ''}</option>`;
    });

    const selectFp = document.getElementById('pos-forma-pago');
    selectFp.innerHTML = '';
    formasPago.forEach((f) => {
      selectFp.innerHTML += `<option value="${f.id}">${f.nombre}</option>`;
    });
    if (formasPago.length) {
      $('#pos-forma-pago').val(String(formasPago[0].id));
    }
    $('#pos-forma-pago').selectpicker('refresh');
    setearFormaPago();
  }, 'json');
}

function renderCarrito() {
  const tbody = document.getElementById('pos-items-body');
  if (carrito.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="text-center py-5 text-muted">
          <i class="fa-solid fa-cart-arrow-down fa-3x mb-3 text-secondary opacity-50"></i>
          <p class="mb-0">El carrito está vacío. Escanea o busca productos para comenzar.</p>
        </td>
      </tr>`;
    actualizarTotales();
    return;
  }

  let html = '';
  let resumen;
  try { resumen = resumenDescuentos(); }
  catch (e) { Toast.fire({icon:'error', title:e.message}); return; }
  carrito.forEach((item, idx) => {
    const importe = resumen.lineas[idx].total;
    html += `
      <tr>
        <td>
          <div class="fw-bold">${esc(item.nombre)}</div>
          <small class="text-muted">SKU: ${esc(item.codigo || 'S/C')} | Stock: ${item.stock || 0} ${esc(item.unidad || 'pza')}</small>
        </td>
        <td class="text-center">
          <div class="input-group input-group-sm">
            <button class="btn btn-outline-secondary" type="button" onclick="modificarCantidad(${idx}, -1)">-</button>
            <input type="number" step="0.001" class="form-control text-center fw-bold px-1" value="${item.cantidad}" onchange="cambiarCantidadDirecta(${idx}, this.value)">
            <button class="btn btn-outline-secondary" type="button" onclick="modificarCantidad(${idx}, 1)">+</button>
          </div>
        </td>
        <td class="text-end">${formatearMoneda(parseFloat(item.precio))}</td>
        <td><input type="number" min="0" step="0.01" class="form-control form-control-sm" value="${formatearMoneda(parseFloat(item.descuento || 0))}" aria-label="Descuento por producto" onchange="cambiarDescuentoProducto(${idx}, this.value)"></td>
        <td class="text-end fw-bold text-dark">${formatearMoneda(parseFloat(importe))}</td>
        <td class="text-center">
          <button class="btn btn-outline-danger btn-sm" onclick="eliminarDelCarrito(${idx})" title="Quitar">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </td>
      </tr>`;
  });

  tbody.innerHTML = html;
  actualizarTotales();
}

function actualizarTotales() {
  let r;
  try { r = resumenDescuentos(); }
  catch (e) { $('#pos-total').text('—'); return; }
  const articulos = carrito.reduce((sum,it) => sum+Number(it.cantidad),0);
  $('#pos-total-articulos').text(articulos.toFixed(articulos % 1 === 0 ? 0 : 2));
  $('#pos-subtotal').text(formatearMoneda(parseFloat(r.subtotal)));
  $('#pos-descuentos-resumen').text(formatearMoneda(parseFloat(-(r.descuento_productos+r.descuento_general))));
  $('#pos-total').text(formatearMoneda(parseFloat(r.total)));
  const abono = document.getElementById('pos-abono-inicial');
  if ($('#pos-tipo-venta').val() === 'credito' && Number(abono.value)>r.total) abono.value=r.total.toFixed(2);
  calcularCambio();
  actualizarRestantePagos();
}

function calcularCambio() {
  let total;
  try { total = obtenerTotalCarrito(); } catch (_) { return; }

  const pagoConInput = document.getElementById('pos-pago-con');
  const pagoCon = parseFloat(pagoConInput.value) || 0;
  const cambio = pagoCon - total;

  const cambioSpan = document.getElementById('pos-cambio');
  if (pagoCon > 0) {
    if (cambio >= 0) {
      cambioSpan.className = 'h4 mb-0 fw-bold text-success';
      cambioSpan.innerText = `${formatearMoneda(cambio)}`;
    } else {
      cambioSpan.className = 'h4 mb-0 fw-bold text-danger';
      cambioSpan.innerText = `Faltan ${formatearMoneda(Math.abs(cambio))}`;
    }
  } else {
    cambioSpan.className = 'h4 mb-0 fw-bold text-primary';
    cambioSpan.innerText = '$0.00';
  }
}

function agregarProductoAlCarrito(producto, cantidad = 1) {
  try {
    tasaProducto(producto);
    if (![0, 1].includes(Number(producto.precio_venta_incluye_iva))) {
      throw new Error('Falta indicar si el precio incluye IVA');
    }
  } catch (e) {
    Toast.fire({ icon: 'warning', title: e.message });
    return;
  }
  const stockDisponible = parseFloat(producto.stock || 0);
  const cantidadSolicitada = parseFloat(cantidad || 1);

  if (stockDisponible <= 0) {
    Toast.fire({
      icon: 'warning',
      title: 'Sin stock disponible',
      text: `${producto.nombre} no tiene existencias en este momento.`
    });
    return;
  }

  if (cantidadSolicitada > stockDisponible) {
    Toast.fire({
      icon: 'warning',
      title: 'Stock insuficiente',
      text: `Solo hay ${stockDisponible} ${producto.unidad || 'pza'} disponibles de ${producto.nombre}.`
    });
    return;
  }

  const index = carrito.findIndex((it) => it.id === producto.id);
  if (index >= 0) {
    const nuevaCantidad = carrito[index].cantidad + cantidadSolicitada;
    if (nuevaCantidad > stockDisponible) {
      Toast.fire({
        icon: 'warning',
        title: 'Stock insuficiente',
        text: `No puedes agregar más de ${stockDisponible} ${producto.unidad || 'pza'} de ${producto.nombre}.`
      });
      return;
    }
    carrito[index].cantidad = nuevaCantidad;
  } else {
    carrito.push({
      id: producto.id,
      codigo: producto.codigo,
      nombre: producto.nombre,
      precio: parseFloat(producto.precio_venta || 0),
      unidad: producto.unidad,
      stock: stockDisponible,
      cantidad: cantidadSolicitada,
      descuento: 0,
      tipo_iva_venta: producto.tipo_iva_venta,
      precio_venta_incluye_iva: producto.precio_venta_incluye_iva,
      objeto_impuesto: producto.objeto_impuesto
    });
  }

  // Limpiar buscador y resultados
  const buscador = document.getElementById('pos-buscador');
  buscador.value = '';
  document.getElementById('pos-resultados').style.display = 'none';
  buscador.focus();

  renderCarrito();
}

function guardarPagosCache() {
  $('.input-forma-pago').each(function () {
    const id = $(this).data('id');
    pagosCache[id] = pagosCache[id] || {};
    pagosCache[id].monto = $(this).val();
  });
  $('.input-referencia-pago').each(function () {
    const id = $(this).data('id');
    pagosCache[id] = pagosCache[id] || {};
    pagosCache[id].referencia = $(this).val();
  });
}

function limpiarPagosCapturados() {
  pagosCache = {};
  $('.input-forma-pago, .input-referencia-pago').val('');
  actualizarRestantePagos();
}

// El bloque de efectivo (paga con / cambio) solo aplica en contado con una sola forma de pago
function actualizarVisibilidadEfectivo(cantidadFormas = seleccionFormasPago().length) {
  const esCredito = $('#pos-tipo-venta').val() === 'credito';
  document.getElementById('bloque-efectivo').classList.toggle('d-none', esCredito || cantidadFormas > 1);
}

function actualizarRestantePagos() {
  const el = $('#pagos-restante');
  if (!el.length) return;

  let suma = 0;
  $('.input-forma-pago').each(function () { suma += parseFloat($(this).val()) || 0; });
  const restante = round2(obtenerMontoACobrar() - suma);

  if (restante === 0) {
    el.attr('class', 'mt-2 fw-bold text-success').text('Pagos completos');
  } else if (restante > 0) {
    el.attr('class', 'mt-2 fw-bold text-danger').text(`Faltan ${formatearMoneda(restante)}`);
  } else {
    el.attr('class', 'mt-2 fw-bold text-danger').text(`Sobran ${formatearMoneda(Math.abs(restante))}`);
  }
}

function setearFormaPago() {
  const seleccion = seleccionFormasPago();
  const colFormasPago = $('#col-formas-pago');
  const area = $('#area-formas-pago');

  guardarPagosCache(); // conservar lo capturado antes de redibujar
  area.empty();
  actualizarVisibilidadEfectivo(seleccion.length);

  // Con una sola forma de pago el monto es todo lo que se cobra: no hay nada que capturar
  if (seleccion.length < 2) {
    colFormasPago.addClass('d-none');
    return;
  }

  colFormasPago.removeClass('d-none');

  let html = '<label class="mb-2"><b>Montos por forma de pago</b></label><div class="row g-2">';
  seleccion.forEach((fp) => {
    const c = pagosCache[fp.id] || {};
    html += `
      <div class="col-12 col-md-6">
        <label class="small fw-bold">${esc(fp.nombre)}</label>
        <div class="input-group input-group-sm mb-1">
          <span class="input-group-text">$</span>
          <input type="number" min="0" step="0.01" class="form-control input-forma-pago" data-id="${fp.id}" value="${esc(c.monto ?? '')}" placeholder="0.00">
          <button type="button" class="btn btn-outline-secondary btn-completar-pago" data-id="${fp.id}" title="Completar con el restante">Resto</button>
        </div>
        <input type="text" maxlength="100" class="form-control form-control-sm input-referencia-pago" data-id="${fp.id}" value="${esc(c.referencia ?? '')}" placeholder="Referencia / autorización (opcional)">
      </div>`;
  });
  html += '</div><div id="pagos-restante" class="mt-2 fw-bold"></div>';

  area.html(html);
  actualizarRestantePagos();
}

// Devuelve { pagos } o { error }. montoACobrar = total (contado) o abono inicial (crédito)
function obtenerPagos(montoACobrar) {
  const seleccion = seleccionFormasPago();
  if (seleccion.length === 0) {
    return { error: 'Selecciona al menos una forma de pago' };
  }

  if (seleccion.length === 1) {
    return {
      pagos: [{ id_forma_pago: seleccion[0].id, nombre: seleccion[0].nombre, monto: montoACobrar, referencia: null }]
    };
  }

  const pagos = [];
  let suma = 0;
  seleccion.forEach((fp) => {
    const monto = round2(parseFloat($(`.input-forma-pago[data-id="${fp.id}"]`).val()) || 0);
    if (monto <= 0) return;
    const referencia = ($(`.input-referencia-pago[data-id="${fp.id}"]`).val() || '').trim();
    pagos.push({ id_forma_pago: fp.id, nombre: fp.nombre, monto, referencia: referencia || null });
    suma += monto;
  });

  if (pagos.length === 0) {
    return { error: 'Captura el monto de cada forma de pago' };
  }
  if (centavos(suma) !== centavos(montoACobrar)) {
    return { error: `La suma de los pagos (${formatearMoneda(round2(suma))}) debe ser igual a ${formatearMoneda(montoACobrar)}` };
  }
  return { pagos };
}

function estilizarBordes(id, mensaje, estatus){
  if(!estatus){
    $(`#${id}`).css('border', '1px solid red')                 
    let hermano= $(`#${id}`).next()
    if (!hermano.is("small")) {
        hermano.removeClass('border-success').addClass('border-red')
      }
  }else{
    $(`#${id}`).css('border', '1px solid #59de64') 
    let hermano= $(`#${id}`).next()
    if (!hermano.is("small")) {
      hermano.removeClass('border-red').addClass('border-success')
    }
  }
  $(`#small_${id}`).text(mensaje)
  $(`#${id}`).selectpicker('refresh')
}

window.setearFormaPago = setearFormaPago;

window.modificarCantidad = (index, delta) => {
  if (!carrito[index]) return;
  const stockDisponible = parseFloat(carrito[index].stock || 0);
  const nuevaCantidad = carrito[index].cantidad + delta;

  if (nuevaCantidad <= 0) {
    carrito.splice(index, 1);
  } else if (nuevaCantidad > stockDisponible) {
    Toast.fire({
      icon: 'warning',
      title: 'Stock insuficiente',
      text: `Solo puedes vender ${stockDisponible} ${carrito[index].unidad || 'pza'} como máximo.`
    });
    carrito[index].cantidad = stockDisponible;
  } else {
    carrito[index].cantidad = nuevaCantidad;
  }
  renderCarrito();
};

window.cambiarCantidadDirecta = (index, valor) => {
  const v = parseFloat(valor);
  const stockDisponible = parseFloat(carrito[index].stock || 0);

  if (isNaN(v) || v <= 0) {
    carrito.splice(index, 1);
  } else if (v > stockDisponible) {
    Toast.fire({
      icon: 'warning',
      title: 'Stock insuficiente',
      text: `Solo hay ${stockDisponible} ${carrito[index].unidad || 'pza'} disponibles.`
    });
    carrito[index].cantidad = stockDisponible;
  } else {
    carrito[index].cantidad = v;
  }
  renderCarrito();
};

window.eliminarDelCarrito = (index) => {
  carrito.splice(index, 1);
  renderCarrito();
};

window.cambiarDescuentoProducto = (index, valor) => {
  const item = carrito[index];
  if (!item) return;
  const anterior = item.descuento;
  item.descuento = Number(valor);
  try { resumenDescuentos(); }
  catch (e) { item.descuento = anterior; Toast.fire({icon:'warning', title:e.message}); }
  renderCarrito();
};

function buscarProductos(termino) {
  if (!termino || termino.trim().length === 0) {
    document.getElementById('pos-resultados').style.display = 'none';
    return;
  }

  $.get(BASE_URL + 'api/punto_venta.php?tipo=buscar&q=' + encodeURIComponent(termino), function (resp) {
    const contenedor = document.getElementById('pos-resultados');
    if (!resp.estatus || !resp.data || resp.data.length === 0) {
      contenedor.innerHTML = '<div class="list-group-item text-muted">No se encontraron productos coincidentes</div>';
      contenedor.style.display = 'block';
      return;
    }

    let html = '';
    resp.data.forEach((p) => {
      const sinStock = parseFloat(p.stock || 0) <= 0;
      let precioMostrado = Number(p.precio_venta) || 0;
      try {
        if (Number(p.precio_venta_incluye_iva) === 0) {
          precioMostrado = round2(precioMostrado * (1 + tasaProducto(p)));
        }
      } catch (_) { /* Si faltan datos fiscales, no permitir agregar al carrito. */ }
      html += `
        <a href="#" class="list-group-item list-group-item-action py-2 item-resultado-pos ${sinStock ? 'border-danger text-muted' : ''}" data-prod='${esc(JSON.stringify(p))}' ${sinStock ? 'aria-disabled="true"' : ''}>
          <div class="d-flex justify-content-between align-items-center">
            <div>
              <strong>${esc(p.nombre)}</strong>
              <div class="small ${sinStock ? 'text-danger' : 'text-muted'}">SKU: ${esc(p.codigo || 'S/C')} | Stock: ${p.stock || 0} ${esc(p.unidad || 'pza')}</div>
            </div>
            <div class="text-end">
              <span class="badge ${sinStock ? 'bg-danger' : 'bg-success'} fs-6">${formatearMoneda(precioMostrado)}</span>
              ${sinStock ? '<div class="small text-danger mt-1">Sin stock</div>' : ''}
            </div>
          </div>
        </a>`;
    });

    contenedor.innerHTML = html;
    contenedor.style.display = 'block';

    $('.item-resultado-pos').on('click', function (e) {
      e.preventDefault();
      const p = $(this).data('prod');
      if ((parseFloat(p.stock || 0) <= 0)) {
        Toast.fire({ icon: 'warning', title: 'Sin stock', text: `${p.nombre} no tiene existencias disponibles.` });
        return;
      }
      agregarProductoAlCarrito(p);
    });
  }, 'json');
}

function procesarCobro() {
  if (carrito.length === 0) {
    Toast.fire({ icon: 'warning', title: 'Agrega al menos un producto al carrito' });
    return;
  }

  let resumen;
  try { resumen = resumenDescuentos(); }
  catch (e) { Toast.fire({icon:'warning', title:e.message}); return; }
  const total = resumen.total;

  const id_cliente = document.getElementById('pos-cliente').value;
  const tipo_venta = document.getElementById('pos-tipo-venta').value;
  const abono_inicial = tipo_venta === 'credito' ? round2(parseFloat(document.getElementById('pos-abono-inicial').value) || 0) : total;
  const clienteNombre = document.getElementById('pos-cliente').selectedOptions[0]?.text || 'Público en general';
  const fecha_venta = document.getElementById('pos-fecha').value;

  if (tipo_venta === 'credito' && (!id_cliente || $('#pos-cliente option:selected').data('publico') === 1)) {
    Toast.fire({ icon: 'warning', title: 'Selecciona un cliente registrado para vender a crédito' });
    return;
  }
  const plazo = tipo_venta === 'credito' ? plazoSeleccionado() : null;
  if (tipo_venta === 'credito' && !plazo) {
    Toast.fire({ icon: 'warning', title: 'Selecciona el plazo de pago (si es personalizado, captura de 1 a 365 días)' });
    return;
  }
  const fechaVencimiento = plazo ? vencimientoDePlazo(plazo) : null;
  if (abono_inicial < 0 || abono_inicial > total) {
    Toast.fire({ icon: 'warning', title: 'El abono inicial debe estar entre cero y el total de la venta' });
    return;
  }

  // Pagos: una o varias formas de pago (contado o abono inicial de crédito)
  let pagos = [];
  if (abono_inicial > 0) {
    const resPagos = obtenerPagos(abono_inicial);
    if (resPagos.error) {
      Toast.fire({ icon: 'warning', title: resPagos.error });
      return;
    }
    pagos = resPagos.pagos;
  }
  const mixto = pagos.length > 1;

  // El cambio solo aplica con una forma de pago; con pagos mixtos los montos deben ser exactos
  const pagoCon = tipo_venta === 'credito'
    ? abono_inicial
    : (mixto ? total : (parseFloat(document.getElementById('pos-pago-con').value) || total));

  if (tipo_venta === 'contado' && centavos(pagoCon) < centavos(total)) {
    Swal.fire({
      icon: 'warning',
      title: 'Monto insuficiente',
      text: `El monto recibido (${formatearMoneda(pagoCon)}) es menor que el total de la venta (${formatearMoneda(total)})`
    });
    return;
  }

  const cambio = tipo_venta === 'contado' ? round2(pagoCon - total) : 0;

  const esCredito = tipo_venta === 'credito';
  let ivaCentavos = 0;
  const filas = carrito.map((item, i) => {
    const linea = resumen.lineas[i];
    const descuento = round2(linea.descuento_producto + linea.descuento_general);
    const tasa = tasaProducto(item);
    ivaCentavos += centavos(linea.total) - centavos(round2(linea.total / (1 + tasa)));
    return `
      <tr>
        <td>
          <strong>${esc(item.nombre)}</strong>
          ${item.codigo ? `<small class="d-block text-muted">SKU: ${esc(item.codigo)}</small>` : ''}
        </td>
        <td class="text-end text-nowrap">${esc(item.cantidad)} ${esc(item.unidad || 'pza')}</td>
        <td class="text-end text-nowrap">
          ${formatearMoneda(item.precio)}
          ${tasa > 0 ? `<small class="d-block text-muted">${Number(item.precio_venta_incluye_iva) === 1 ? 'IVA incluido' : 'Antes de IVA'}</small>` : ''}
        </td>
        <td class="text-end text-nowrap">${formatearMoneda(linea.bruto)}</td>
        <td class="text-end text-nowrap">${descuento ? formatearMoneda(-descuento) : '—'}</td>
        <td class="text-end text-nowrap fw-bold">${formatearMoneda(linea.total)}</td>
      </tr>`;
  }).join('');
  const desgloseConfirm = pagos.length ? pagos.map(p => `
    <li class="d-flex justify-content-between gap-3 py-1">
      <span>${esc(p.nombre)}${p.referencia ? `<small class="d-block text-muted">Ref. ${esc(p.referencia)}</small>` : ''}</span>
      <strong class="text-nowrap">${formatearMoneda(p.monto)}</strong>
    </li>`).join('') : '<li class="text-muted">Sin pago inicial</li>';
  const desgloseTicket = pagos.length
    ? pagos.map((p) => `<div class="d-flex justify-content-between"><span>${esc(p.nombre)}</span><span>${formatearMoneda(p.monto)}</span></div>`).join('')
    : '<div>Pendiente de abono</div>';

  const payload = {
    id_cliente,
    tipo_venta,
    abono_inicial,
    fecha_venta,
    id_plazo_credito: plazo ? plazo.id : null,
    plazo_dias_personalizado: plazo && plazo.personalizado ? plazo.valor : null,
    items: carrito.map(it => ({ id: it.id, cantidad: it.cantidad, descuento: it.descuento || 0 })),
    descuento_general: resumen.descuento_general,
    pagos: pagos.map(({ id_forma_pago, monto, referencia }) => ({ id_forma_pago, monto, referencia }))
  };

  Swal.fire({
    title: 'Revisar venta',
    width: 'min(960px, calc(100vw - 1.5rem))',
    html: `
      <div class="text-start">
        <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 border-bottom pb-3 mb-3">
          <div><small class="d-block text-muted">Cliente</small><strong>${esc(clienteNombre)}</strong></div>
          <div><small class="d-block text-muted">Fecha de venta</small><strong>${esc(fecha_venta || 'Al registrar la venta')}</strong></div>
          <span class="badge ${esCredito ? 'bg-warning text-dark' : 'bg-success'}">${esCredito ? 'Crédito' : 'Contado'}</span>
        </div>
        ${esCredito && plazo ? `<div class="mb-3"><small class="d-block text-muted">Plazo de pago</small><strong>${esc(plazo.etiqueta)}</strong> · vence el <strong>${esc(formatearFechaCorta(fechaVencimiento))}</strong></div>` : ''}

        <h3 class="h6 mb-2">Productos</h3>
        <div class="table-responsive mb-3" style="max-height: 38vh; overflow: auto" tabindex="0" role="region" aria-label="Productos de la venta">
          <table class="table table-sm align-middle mb-0">
            <thead class="table-light">
              <tr>
                <th scope="col">Producto</th>
                <th scope="col" class="text-end">Cantidad</th>
                <th scope="col" class="text-end text-nowrap">Precio unitario</th>
                <th scope="col" class="text-end text-nowrap">Importe bruto</th>
                <th scope="col" class="text-end">Descuento</th>
                <th scope="col" class="text-end">Importe final</th>
              </tr>
            </thead>
            <tbody>${filas}</tbody>
          </table>
        </div>

        <div class="row g-3">
          <div class="col-md-6">
            <div class="border rounded p-3 h-100">
              <h3 class="h6">Formas de pago</h3>
              <ul class="list-unstyled mb-2">${desgloseConfirm}</ul>
              <div class="d-flex justify-content-between gap-2 border-top pt-2">
                <span>${esCredito ? 'Abono inicial' : 'Monto recibido'}</span>
                <strong>${formatearMoneda(pagoCon)}</strong>
              </div>
              <div class="d-flex justify-content-between gap-2">
                <span>${esCredito ? 'Saldo pendiente' : 'Cambio'}</span>
                <strong>${formatearMoneda(esCredito ? round2(total - pagoCon) : cambio)}</strong>
              </div>
            </div>
          </div>
          <div class="col-md-6">
            <div class="border rounded p-3 h-100">
              <h3 class="h6">Importes</h3>
              <div class="d-flex justify-content-between gap-2"><span>Subtotal antes de descuentos</span><span>${formatearMoneda(resumen.subtotal)}</span></div>
              <div class="d-flex justify-content-between gap-2"><span>Descuentos por producto</span><span>${formatearMoneda(-resumen.descuento_productos || 0)}</span></div>
              <div class="d-flex justify-content-between gap-2"><span>Descuento general</span><span>${formatearMoneda(-resumen.descuento_general || 0)}</span></div>
              ${ivaCentavos > 0 ? `<div class="d-flex justify-content-between gap-2"><span>IVA incluido en el total</span><span>${formatearMoneda(ivaCentavos / 100)}</span></div>` : ''}
              <div class="d-flex justify-content-between gap-2 border-top mt-2 pt-2 fw-bold text-success"><span>Total de la venta</span><span>${formatearMoneda(total)}</span></div>
            </div>
          </div>
        </div>
      </div>`,
    showCancelButton: true,
    confirmButtonText: 'Registrar venta',
    cancelButtonText: 'Volver a editar',
    focusCancel: true
  }).then((r) => {
    if (!r.isConfirmed) return;

    $.ajax({
      url: BASE_URL + 'api/punto_venta.php?tipo=cobrar',
      type: 'POST',
      contentType: 'application/json',
      data: JSON.stringify(payload),
      dataType: 'json',
      success: function (resp) {
        if (!resp.estatus) {
          Swal.fire({ icon: 'error', title: 'Error al cobrar', text: resp.mensaje });
          return;
        }

        let itemsTicket = '';
        (resp.items || carrito).forEach((it) => {
          const manejo = textoManejo(it);
          itemsTicket += `
            <tr>
              <td>${it.cantidad} ${esc(it.unidad || '')} x ${esc(it.nombre)}${manejo ? `<br><small>${manejo}</small>` : ''}</td>
              <td class="text-end">${formatearMoneda(it.importe ?? it.precio*it.cantidad)}</td>
            </tr>`;
        });

        Swal.fire({
          icon: 'success',
          title: '¡Venta Realizada con Éxito!',
          html: `
            <div class="border p-3 rounded text-start" id="ticket-impresion" style="font-family: monospace; font-size: 13px;">
              <div class="text-center fw-bold">FERRETERÍA PIKERO</div>
              <div class="text-center text-muted">Ticket de Venta</div>
              <hr class="my-1">
              <div>Folio: <strong>${resp.folio}</strong></div>
              <div>Cliente: ${clienteNombre}</div>
              <div>Tipo de venta: ${tipo_venta === 'credito' ? 'Crédito' : 'Contado'}</div>
              ${tipo_venta === 'credito' && resp.fecha_vencimiento ? `<div>Plazo: ${esc(resp.plazo_etiqueta || '')}</div><div>Vence: <strong>${esc(formatearFechaCorta(new Date(resp.fecha_vencimiento + 'T00:00:00')))}</strong></div>` : ''}
              <div>Forma de pago:</div>
              ${desgloseTicket}
              <hr class="my-1">
              <table class="w-100">
                ${itemsTicket}
              </table>
              <hr class="my-1">
              <div class="d-flex justify-content-between fw-bold fs-6">
                <span>TOTAL:</span>
                <span>${formatearMoneda(parseFloat(resp.total))}</span>
              </div>
              <div class="d-flex justify-content-between text-muted"><span>${tipo_venta === 'credito' ? 'Abono inicial:' : 'Recibido:'}</span><span>${formatearMoneda(pagoCon)}</span></div>
              ${tipo_venta === 'credito' ? `<div class="d-flex justify-content-between fw-bold"><span>Saldo pendiente:</span><span>${formatearMoneda(total - pagoCon)}</span></div>` : `<div class="d-flex justify-content-between text-muted"><span>Cambio:</span><span>${formatearMoneda(cambio)}</span></div>`}
              <div class="text-center mt-3 text-muted">¡Gracias por su compra!</div>
            </div>`,
          confirmButtonText: '<i class="fa-solid fa-print me-1"></i> Imprimir y Continuar',
          showDenyButton: true,
          denyButtonText: '<i class="fa-solid fa-file-invoice me-1"></i> Facturar recibo',
          showCancelButton: true,
          cancelButtonText: 'Continuar sin imprimir'
        }).then((result) => {
          if (result.isDenied) {
            abrirFormularioFactura(resp.id_venta);
          } else if (result.isConfirmed) {

            if(resp.tipo_reporte === 1) {
            const printContent = document.getElementById('ticket-impresion').innerHTML;
            const printWindow = window.open('', '', 'width=400,height=600');
            printWindow.document.write(`<html><head><title>Ticket ${resp.folio}</title><style>body{font-family:monospace;padding:10px;}</style></head><body>${printContent}</body></html>`);
            printWindow.document.close();
            setTimeout(() => {
            printWindow.focus(); 
            printWindow.print();
            printWindow.close();
          }, 250);
            }else if(resp.tipo_reporte === 2) {
                window.open(BASE_URL + 'api/ventas.php?tipo=pdf&id=' + resp.id_venta, '_blank');
            }
          }

          // Reset carrito
          carrito = [];
          $('#pos-descuento-general').val('0');
          document.getElementById('pos-pago-con').value = '';
          limpiarPagosCapturados();
          $('#pos-plazo-credito').val('');
          $('#pos-plazo-dias').val('');
          actualizarVistaPlazo();
          renderCarrito();
        });
      },
      error: function () {
        Swal.fire({ icon: 'error', title: 'Error de conexión con el servidor' });
      }
    });
  });
}

$(document).ready(function () {
  // Se inserta sin necesitar el archivo de la vista HTML.
  $('#pos-items-body').closest('table').find('thead tr th').eq(3).before('<th>Desc. $</th>');
  $('#pos-total').closest('div').before(`
    <div class="mb-2"><label for="pos-descuento-general" class="form-label">Descuento general ($)</label>
    <input id="pos-descuento-general" type="number" min="0" step="0.01" value="0" class="form-control form-control-sm">
    <div class="d-flex justify-content-between small mt-1"><span>Descuentos aplicados</span><strong id="pos-descuentos-resumen">-$0.00</strong></div>
    </div>`);
  $('#pos-descuento-general').on('input', () => { renderCarrito(); });
  cargarCatalogos();

  $('#pos-forma-pago').on('change', setearFormaPago);
  $(document).on('input', '.input-forma-pago', actualizarRestantePagos);
  $(document).on('click', '.btn-completar-pago', function () {
    const id = $(this).data('id');
    let otros = 0;
    $('.input-forma-pago').each(function () {
      if ($(this).data('id') !== id) otros += parseFloat($(this).val()) || 0;
    });
    const resto = Math.max(0, round2(obtenerMontoACobrar() - otros));
    $(`.input-forma-pago[data-id="${id}"]`).val(resto.toFixed(2));
    actualizarRestantePagos();
  });

  const buscador = document.getElementById('pos-buscador');

  buscador.addEventListener('input', function () {
    clearTimeout(searchTimeout);
    const val = this.value;
    searchTimeout = setTimeout(() => buscarProductos(val), 200);
  });

  buscador.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = this.value.trim();
      if (!val) return;

      // Buscar coincidencia exacta por código o primer resultado
      $.get(BASE_URL + 'api/punto_venta.php?tipo=buscar&q=' + encodeURIComponent(val), function (resp) {
        if (resp.estatus && resp.data && resp.data.length > 0) {
          agregarProductoAlCarrito(resp.data[0]);
        } else {
          Toast.fire({ icon: 'warning', title: 'Producto no encontrado' });
        }
      }, 'json');
    }
  });

  document.getElementById('btn-buscar-pos').addEventListener('click', function () {
    buscarProductos(buscador.value);
  });

  document.getElementById('pos-pago-con').addEventListener('input', calcularCambio);
  document.getElementById('pos-tipo-venta').addEventListener('change', function() {
    const esCredito = this.value === 'credito';
    document.getElementById('bloque-abono-inicial').classList.toggle('d-none', !esCredito);
    document.getElementById('bloque-plazo-credito').classList.toggle('d-none', !esCredito);
    actualizarVistaPlazo();
    actualizarVisibilidadEfectivo();
    if (esCredito && $('#pos-cliente option:selected').data('publico') === 1) {
      $('#pos-cliente').val(clientes.find((cliente) => Number(cliente.es_publico) !== 1)?.id || '');
    }
    actualizarTotales();
  });
  document.getElementById('pos-abono-inicial').addEventListener('input', actualizarTotales);
  document.getElementById('pos-plazo-credito').addEventListener('change', actualizarVistaPlazo);
  document.getElementById('pos-plazo-dias').addEventListener('input', actualizarVistaPlazo);
  document.getElementById('pos-fecha').addEventListener('change', actualizarVistaPlazo);
  document.getElementById('btn-cobrar-pos').addEventListener('click', procesarCobro);
  document.getElementById('btn-vaciar-carrito').addEventListener('click', function () {
    if (carrito.length === 0) return;
    Swal.fire({
      icon: 'question',
      title: '¿Vaciar carrito?',
      showCancelButton: true,
      confirmButtonText: 'Sí, vaciar',
      cancelButtonText: 'Cancelar'
    }).then((r) => {
      if (r.isConfirmed) {
        carrito = [];
        $('#pos-descuento-general').val('0');
        renderCarrito();
      }
    });
  });

  // Atajo F2 para cobrar
  document.addEventListener('keydown', function (e) {
    if (e.key === 'F2') {
      e.preventDefault();
      procesarCobro();
    }
  });

  // Ocultar resultados si se hace click fuera
  document.addEventListener('click', function (e) {
    if (!e.target.closest('#pos-buscador') && !e.target.closest('#pos-resultados')) {
      document.getElementById('pos-resultados').style.display = 'none';
    }
  });
});