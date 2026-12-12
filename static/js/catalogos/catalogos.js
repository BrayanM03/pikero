import { initCustomDataTable } from '../DataTable/datatables-init.js';
import Toast from '../utils/toast.js';

const CATALOGO = window.CATALOGO_TIPO;
const LABELS = window.CATALOGO_LABELS || { singular: 'registro', plural: 'registros' };
let tabla;

function camposForm(values = {}) {
  if (CATALOGO === 'unidades') {
    return `
      <div class="mb-3 text-start">
        <label class="form-label">Nombre</label>
        <input id="cat_nombre" class="form-control" value="${values.nombre || ''}">
      </div>
      <div class="mb-3 text-start">
        <label class="form-label">Abreviatura</label>
        <input id="cat_abreviatura" class="form-control" value="${values.abreviatura || ''}">
      </div>
      <div class="mb-3 text-start">
        <label class="form-label">Descripción</label>
        <input id="cat_descripcion" class="form-control" value="${values.descripcion || ''}">
      </div>`;
  }
  return `
    <div class="mb-3 text-start">
      <label class="form-label">Nombre</label>
      <input id="cat_nombre" class="form-control" value="${values.nombre || ''}">
    </div>
    <div class="mb-3 text-start">
      <label class="form-label">Descripción</label>
      <input id="cat_descripcion" class="form-control" value="${values.descripcion || ''}">
    </div>`;
}

function payloadDesdeForm() {
  const data = {
    catalogo: CATALOGO,
    nombre: document.getElementById('cat_nombre').value,
    descripcion: document.getElementById('cat_descripcion')?.value || ''
  };
  if (CATALOGO === 'unidades') {
    data.abreviatura = document.getElementById('cat_abreviatura').value;
  }
  return data;
}

function modalRegistro(values = {}, id = null) {
  Swal.fire({
    title: id ? 'Editar ' + LABELS.singular : 'Agregar ' + LABELS.singular,
    html: camposForm(values),
    showCancelButton: true,
    confirmButtonText: id ? 'Actualizar' : 'Guardar',
    preConfirm: () => {
      const data = payloadDesdeForm();
      if (!data.nombre) {
        Swal.showValidationMessage('El nombre es obligatorio');
        return false;
      }
      if (id) data.id = id;
      return data;
    }
  }).then((r) => {
    if (!r.isConfirmed) return;
    const tipo = id ? 'actualizar' : 'registrar';
    $.post(BASE_URL + 'api/catalogos.php?tipo=' + tipo + '&catalogo=' + CATALOGO, r.value, function (resp) {
      Toast.fire({ icon: resp.estatus ? 'success' : 'error', title: resp.mensaje });
      tabla.ajax.reload(false);
    }, 'json');
  });
}

window.agregarCatalogo = () => modalRegistro();
window.editarCatalogo = (id) => {
  $.post(BASE_URL + 'api/catalogos.php?tipo=obtener&catalogo=' + CATALOGO, { id, catalogo: CATALOGO }, function (resp) {
    if (!resp.estatus) {
      Toast.fire({ icon: 'error', title: resp.mensaje });
      return;
    }
    modalRegistro(resp.data, id);
  }, 'json');
};
window.cancelarCatalogo = (id) => {
  Swal.fire({
    icon: 'question',
    title: '¿Desactivar este registro?',
    showCancelButton: true,
    confirmButtonText: 'Sí'
  }).then((r) => {
    if (!r.isConfirmed) return;
    $.post(BASE_URL + 'api/catalogos.php?tipo=cancelar&catalogo=' + CATALOGO, { id, catalogo: CATALOGO }, function (resp) {
      Toast.fire({ icon: resp.estatus ? 'success' : 'error', title: resp.mensaje });
      tabla.ajax.reload(false);
    }, 'json');
  });
};

async function configurarFormasPago() {
  const endpoint = BASE_URL + 'api/catalogos.php?catalogo=formas_pago&tipo=';
  const consultar = async (accion, opciones) => {
    const respuesta = await fetch(endpoint + accion, opciones);
    const resultado = await respuesta.json();
    if (!respuesta.ok || !resultado.estatus) throw new Error(resultado.mensaje || 'No se pudo completar la operación');
    return resultado;
  };

  let config;
  try {
    config = await consultar('configurar');
  } catch (error) {
    Swal.fire({ icon: 'error', title: 'No se pudo abrir la configuración', text: error.message });
    return;
  }

  const lista = document.createElement('div');
  lista.className = 'text-start';
  for (const metodo of config.data) {
    const fila = document.createElement('label');
    fila.className = 'd-flex align-items-center gap-2 py-2 border-bottom';
    const casilla = document.createElement('input');
    casilla.type = 'checkbox';
    casilla.className = 'form-check-input mt-0';
    casilla.value = metodo.id;
    casilla.checked = Number(metodo.habilitada) === 1;
    fila.append(casilla, document.createTextNode(metodo.nombre));
    lista.append(fila);
  }

  const resultado = await Swal.fire({
    title: 'Formas de pago del negocio',
    html: lista,
    showCancelButton: true,
    confirmButtonText: 'Guardar',
    cancelButtonText: 'Cancelar',
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    preConfirm: async () => {
      const seleccion = Array.from(lista.querySelectorAll('input:checked'), item => Number(item.value));
      try {
        return await consultar('guardar_configuracion', {
          method: 'POST',
          body: new URLSearchParams({ csrf: config.csrf, seleccion: JSON.stringify(seleccion) }),
        });
      } catch (error) {
        // SweetAlert2 interpreta HTML en el mensaje de validación.
        const texto = document.createElement('span');
        texto.textContent = error.message;
        Swal.showValidationMessage(texto.innerHTML);
        return false;
      }
    },
  });
  if (resultado.isConfirmed) {
    Toast.fire({ icon: 'success', title: resultado.value.mensaje });
    tabla.ajax.reload(null, false);
  }
}

$(document).ready(function () {
  document.getElementById('configurar-formas-pago')?.addEventListener('click', configurarFormasPago);
  const columns = [
    { data: 'id', title: '#' },
    { data: 'nombre', title: 'Nombre' }
  ];
  if (CATALOGO === 'unidades') {
    columns.push({ data: 'abreviatura', title: 'Abrev.' });
  }
  columns.push({ data: 'descripcion', title: 'Descripción' });
  columns.push({
    data: null, title: 'Estatus', render: (data) => data.estatus == 1
      ? '<span class="badge bg-success">Activo</span>'
      : '<span class="badge bg-secondary">Inactivo</span>'
  });
  if (CATALOGO !== 'formas_pago') columns.push({
    data: null, title: 'Opciones', render: function (data, type, row) {
      return `
        <div class="btn btn-primary btn-sm" onclick="editarCatalogo(${row.id})"><i class="fa-solid fa-pen-to-square"></i></div>
        <div class="btn btn-danger btn-sm" onclick="cancelarCatalogo(${row.id})"><i class="fa-solid fa-trash"></i></div>`;
    }
  });

  const catParam = encodeURIComponent(CATALOGO || 'categorias');
  tabla = initCustomDataTable('#tabla-catalogo', BASE_URL + 'api/catalogos.php?tipo=datatable&catalogo=' + catParam, columns);
});
