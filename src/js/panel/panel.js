let graficaVentas = null;

function mostrarFiltroPeriodo() {
  const periodo = document.getElementById('panel-periodo').value;
  const grupos = {
    day: 'filtro-dia',
    week: 'filtro-dia',
    range: 'filtro-rango',
    month: 'filtro-mes',
    year: 'filtro-anio'
  };
  for (const id of new Set(Object.values(grupos))) {
    const grupo = document.getElementById(id);
    const activo = id === grupos[periodo];
    grupo.classList.toggle('d-none', !activo);
    for (const campo of grupo.querySelectorAll('input')) {
      campo.disabled = !activo;
      campo.required = activo;
    }
  }
}

function renderGrafica(datos) {
  const contexto = document.getElementById('grafica-ventas-panel').getContext('2d');
  if (graficaVentas) graficaVentas.destroy();
  graficaVentas = new Chart(contexto, {
    type: 'bar',
    data: {
      labels: datos.labels,
      datasets: [
        {
          label: 'Ventas ($)',
          data: datos.ventas,
          backgroundColor: 'rgba(28, 187, 140, 0.62)',
          borderColor: '#159b72',
          borderWidth: 1,
          yAxisID: 'importe'
        },
        {
          type: 'line',
          label: 'Tickets',
          data: datos.cantidad,
          borderColor: '#3b7ddd',
          backgroundColor: 'rgba(59, 125, 221, 0.12)',
          pointBackgroundColor: '#3b7ddd',
          pointRadius: 3,
          fill: false,
          yAxisID: 'tickets'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      tooltips: {
        mode: 'index',
        intersect: false,
        callbacks: {
          label: (tooltipItem, data) => {
            const dataset = data.datasets[tooltipItem.datasetIndex];
            const value = parseFloat(tooltipItem.yLabel || 0);
            return dataset.label === 'Ventas ($)' ? `${dataset.label}: $${value.toFixed(2)}` : `${dataset.label}: ${value}`;
          }
        }
      },
      scales: {
        xAxes: [{ gridLines: { display: false } }],
        yAxes: [
          {
            id: 'importe',
            position: 'left',
            ticks: { beginAtZero: true, callback: (value) => `$${value}` },
            scaleLabel: { display: true, labelString: 'Importe vendido' }
          },
          {
            id: 'tickets',
            position: 'right',
            ticks: { beginAtZero: true, precision: 0 },
            gridLines: { drawOnChartArea: false },
            scaleLabel: { display: true, labelString: 'Tickets' }
          }
        ]
      }
    }
  });
}

function cargarGrafica() {
  const consulta = document.getElementById('grafica-ventas-panel').dataset.consulta;
  fetch(`${BASE_URL}api/panel.php?${consulta}`)
    .then((response) => response.json())
    .then((respuesta) => {
      if (!respuesta.estatus) throw new Error(respuesta.mensaje || 'No se pudo cargar la gráfica');
      renderGrafica(respuesta.data);
    })
    .catch((error) => {
      console.error('Error:', error);
      Swal.fire({ icon: 'error', title: 'No se pudo cargar la gráfica', text: error.message });
    });
}

function iniciarCreditosPendientes() {
  const boton = document.getElementById('abrir-creditos');
  const plantilla = document.getElementById('creditos-contenido');
  if (!boton || !plantilla) return;

  boton.addEventListener('click', () => abrirCreditosPendientes(plantilla));
}

function abrirCreditosPendientes(plantilla) {
  const contenido = plantilla.content.firstElementChild.cloneNode(true);
  const filas = contenido.querySelector('#creditos-filas');
  const estado = contenido.querySelector('#creditos-estado');
  const anterior = contenido.querySelector('#creditos-anterior');
  const siguiente = contenido.querySelector('#creditos-siguiente');
  const excel = contenido.querySelector('#creditos-excel');
  const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
  let pagina = 1;
  let paginas = 1;
  let solicitud;

  async function cargar(paginaSolicitada) {
    solicitud?.abort();
    solicitud = new AbortController();
    const { signal } = solicitud;
    anterior.disabled = true;
    siguiente.disabled = true;
    excel.hidden = true;
    filas.replaceChildren();
    estado.textContent = 'Cargando créditos pendientes…';

    try {
      const respuesta = await fetch(`${BASE_URL}api/panel.php?tipo=creditos_pendientes&pagina=${paginaSolicitada}`, { signal });
      const resultado = await respuesta.json();
      if (!respuesta.ok || !resultado.estatus) {
        throw new Error(resultado.mensaje || 'No se pudieron cargar los créditos.');
      }
      if (signal.aborted) return;

      const { items, pagina: paginaActual, paginas: paginasTotales } = resultado.data;
      pagina = paginaActual;
      paginas = paginasTotales;
      for (const credito of items) {
        const fila = filas.insertRow();
        fila.insertCell().textContent = credito.folio;
        fila.insertCell().textContent = credito.cliente;
        for (const campo of ['total', 'total_pagado', 'saldo_pendiente']) {
          const celda = fila.insertCell();
          celda.classList.add('text-end', 'text-nowrap');
          celda.textContent = moneda.format(credito[campo]);
        }
        const enlace = document.createElement('a');
        enlace.href = `${BASE_URL}api/ventas.php?tipo=pdf&id=${encodeURIComponent(credito.id)}`;
        enlace.target = '_blank';
        enlace.rel = 'noopener';
        enlace.className = 'btn btn-outline-primary btn-sm text-nowrap';
        enlace.textContent = 'Ver ticket';
        enlace.setAttribute('aria-label', `Ver ticket ${credito.folio} (abre en otra pestaña)`);
        fila.insertCell().append(enlace);
      }
      estado.textContent = items.length ? `Página ${pagina} de ${paginas}` : 'No hay créditos pendientes.';
      anterior.disabled = pagina <= 1;
      siguiente.disabled = pagina >= paginas;
      excel.hidden = items.length === 0;
    } catch (error) {
      if (!signal.aborted) estado.textContent = error.message;
    }
  }

  anterior.addEventListener('click', () => cargar(pagina - 1));
  siguiente.addEventListener('click', () => cargar(pagina + 1));

  Swal.fire({
    title: 'Créditos pendientes',
    html: contenido,
    width: 'min(920px, calc(100vw - 2rem))',
    heightAuto: false,
    showCloseButton: true,
    closeButtonAriaLabel: 'Cerrar créditos pendientes',
    showConfirmButton: false,
    didOpen: () => cargar(1),
    willClose: () => solicitud?.abort(),
    didDestroy: () => solicitud?.abort()
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const periodo = document.getElementById('panel-periodo');
  periodo.addEventListener('change', mostrarFiltroPeriodo);
  mostrarFiltroPeriodo();
  cargarGrafica();
  iniciarCreditosPendientes();
});