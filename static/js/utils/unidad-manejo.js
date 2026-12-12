const formatoCantidad = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 6 });
const escapar = (valor) => String(valor ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

export function textoManejo({ cantidad_manejo, unidad_manejo }) {
  if (cantidad_manejo == null || !unidad_manejo) return '';
  const cantidad = Number(cantidad_manejo);
  if (!Number.isFinite(cantidad)) return '';
  const unidad = unidad_manejo === 'costal' && cantidad !== 1 ? 'costales' : unidad_manejo;
  return `${formatoCantidad.format(cantidad)} ${escapar(unidad)}`;
}

export function camposManejo(prefijo, producto, unidades) {
  const filas = JSON.parse(producto.equivalencias_manejo || '[]');
  const fila = ({ id_unidad, factor } = {}) => `
    <div class="row g-2 align-items-center mb-2" data-equivalencia>
      <div class="col">
        <select class="form-select" aria-label="Unidad de manejo" data-unidad>
          <option value="">Selecciona una unidad</option>
          ${unidades.map(u => `<option value="${Number(u.id)}" ${Number(u.id) === Number(id_unidad) ? 'selected' : ''}>${escapar(u.nombre)}</option>`).join('')}
        </select>
      </div>
      <div class="col">
        <input class="form-control" aria-label="Equivalencia de una unidad de inventario"
               type="number" min="0.000001" step="0.000001" placeholder="Factor" value="${escapar(factor)}" data-factor>
      </div>
      <div class="col-auto"><button type="button" class="btn btn-outline-danger btn-sm" data-quitar>Quitar</button></div>
    </div>`;
  return `
    <fieldset id="${prefijo}_manejo" class="mt-3">
      <legend class="fs-6">Unidades de manejo</legend>
      <p class="small text-muted mb-2">Indica a cuánto equivale una unidad de inventario. La primera equivalencia se usa por defecto.</p>
      <div data-lista>${filas.map(fila).join('')}</div>
      <template>${fila()}</template>
      <button type="button" class="btn btn-outline-primary btn-sm" data-agregar>Agregar equivalencia</button>
    </fieldset>`;
}

export function iniciarManejo(prefijo) {
  const grupo = document.getElementById(`${prefijo}_manejo`);
  grupo.addEventListener('click', (event) => {
    if (event.target.matches('[data-agregar]')) {
      grupo.querySelector('[data-lista]').append(grupo.querySelector('template').content.cloneNode(true));
    } else if (event.target.matches('[data-quitar]')) {
      event.target.closest('[data-equivalencia]').remove();
    }
  });
}

export function datosManejo(prefijo) {
  const grupo = document.getElementById(`${prefijo}_manejo`);
  const filas = Array.from(grupo.querySelectorAll('[data-lista] [data-equivalencia]'), (fila) => ({
    id_unidad: fila.querySelector('[data-unidad]').value,
    factor: fila.querySelector('[data-factor]').value
  }));
  return { equivalencias_manejo: JSON.stringify(filas) };
}
