import{initCustomDataTable}from"../DataTable/datatables-init.js";import Toast from"../utils/toast.js";import{cargarCatalogoSAT,inicializarSelectpicker,opcionesSAT}from"../utils/catalogos-sat.js";let tabla;const escapeHtml=e=>String(e??"").replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[e]));async function modalFerreteria(e={},a=null){let l,r;try{[l,r]=await Promise.all([cargarCatalogoSAT("FiscalRegimens"),cargarCatalogoSAT("CfdiUses")])}catch(e){return void Toast.fire({icon:"error",title:e.message})}Swal.fire({title:a?"Editar negocio":"Agregar negocio",width:"760px",html:`<div class="text-start">\n      <div class="row">\n        <div class="col-md-6 mb-3"><label class="form-label">Nombre comercial *</label><input id="fer_nombre" class="form-control" value="${escapeHtml(e.nombre)}"></div>\n        <div class="col-md-6 mb-3"><label class="form-label">Razón social</label><input id="fer_razon" class="form-control" value="${escapeHtml(e.razon_social)}"></div>\n      </div>\n      <div class="row">\n        <div class="col-md-4 mb-3"><label class="form-label">RFC</label><input id="fer_rfc" class="form-control" value="${escapeHtml(e.rfc)}"></div>\n        <div class="col-md-4 mb-3"><label class="form-label">Teléfono</label><input id="fer_telefono" class="form-control" value="${escapeHtml(e.telefono)}"></div>\n        <div class="col-md-4 mb-3"><label class="form-label">Correo</label><input id="fer_correo" type="email" class="form-control" value="${escapeHtml(e.correo)}"></div>\n      </div>\n      <div class="row">\n        <div class="col-md-6 mb-3"><label class="form-label">Dirección fiscal</label><input id="fer_direccion" class="form-control" value="${escapeHtml(e.direccion)}"></div>\n        <div class="col-md-3 mb-3"><label class="form-label">Código postal fiscal</label><select id="fer_cp" class="selectpicker w-100" data-catalogo-sat="PostalCodes" data-live-search="true">${opcionesSAT([],e.codigo_postal)}</select></div>\n        <div class="col-md-3 mb-3"><label class="form-label">Régimen fiscal</label><select id="fer_regimen" class="selectpicker w-100" data-live-search="true">${opcionesSAT(l,e.regimen_fiscal)}</select></div>\n      </div>\n      <div class="row align-items-end">\n        <div class="col-md-6 mb-3"><label class="form-label">Uso CFDI predeterminado</label><select id="fer_uso" class="selectpicker w-100" data-live-search="true">${opcionesSAT(r,e.uso_cfdi)}</select></div>\n        <div class="col-md-6 mb-3"><label class="form-label">Logo</label><input id="fer_logo" type="file" accept="image/png,image/jpeg,image/webp" class="form-control"><small class="text-muted">PNG, JPG o WEBP; máximo 3 MB.${e.logo?` Logo actual: ${escapeHtml(e.logo)}`:""}</small></div>\n      </div>\n      <div class="row align-items-end">\n        <div class="col-md-6 mb-3"><label class="form-label">Tipo reporte de venta</label>\n        <select id="fer_tipo_reporte" class="selectpicker w-100" data-live-search="true">\n          <option value="1">Ticket</option>\n          <option value="2">Reporte pdf</option>\n        </select></div>\n      </div>\n      <div class="row align-items-end">\n        <div class="col-md-6 mb-3">\n          <label for="fer_manejo" class="form-label">Unidad de manejo preferida</label>\n          <select id="fer_manejo" class="form-select">\n            <option value="">Usar la primera equivalencia del producto</option>\n            ${(e.unidades_manejo||[]).map(a=>`<option value="${Number(a.id)}" ${Number(a.id)===Number(e.id_unidad_manejo_preferida)?"selected":""}>${escapeHtml(a.nombre)}</option>`).join("")}\n          </select>\n        </div>\n        <div class="col-md-6 mb-3 form-check">\n          <input id="fer_manejo_inventario" type="checkbox" class="form-check-input" ${1===Number(e.mostrar_manejo_inventario)?"checked":""}>\n          <label for="fer_manejo_inventario" class="form-check-label">Mostrar equivalencia en inventario</label>\n        </div>\n        <div class="col-md-6 mb-3 form-check">\n          <input id="fer_manejo_ticket" type="checkbox" class="form-check-input" ${1===Number(e.mostrar_manejo_ticket)?"checked":""}>\n          <label for="fer_manejo_ticket" class="form-check-label">Mostrar equivalencia en tickets nuevos</label>\n        </div>\n      </div>\n    </div>`,showCancelButton:!0,didOpen:()=>inicializarSelectpicker(Swal.getPopup()),confirmButtonText:a?"Actualizar":"Guardar",cancelButtonText:"Cancelar",preConfirm:()=>{const e=$("#fer_nombre").val().trim();if(!e)return Swal.showValidationMessage("El nombre comercial es obligatorio"),!1;const l=new FormData;return l.append("id",a||""),l.append("nombre",e),l.append("razon_social",$("#fer_razon").val().trim()),l.append("rfc",$("#fer_rfc").val().trim()),l.append("telefono",$("#fer_telefono").val().trim()),l.append("correo",$("#fer_correo").val().trim()),l.append("direccion",$("#fer_direccion").val().trim()),l.append("codigo_postal",$("#fer_cp").val().trim()),l.append("regimen_fiscal",$("#fer_regimen").val().trim()),l.append("uso_cfdi",$("#fer_uso").val().trim()),l.append("tipo_reporte",$("#fer_tipo_reporte").val().trim()),l.append("id_unidad_manejo_preferida",$("#fer_manejo").val()),l.append("mostrar_manejo_inventario",$("#fer_manejo_inventario").prop("checked")?"1":"0"),l.append("mostrar_manejo_ticket",$("#fer_manejo_ticket").prop("checked")?"1":"0"),$("#fer_logo")[0].files[0]&&l.append("logo",$("#fer_logo")[0].files[0]),l}}).then(e=>{if(!e.isConfirmed)return;const l=a?"actualizar":"registrar";$.ajax({url:`${BASE_URL}api/ferreterias.php?tipo=${l}`,type:"POST",data:e.value,processData:!1,contentType:!1,dataType:"json"}).done(e=>{Toast.fire({icon:e.estatus?"success":"error",title:e.mensaje}),e.estatus&&tabla?.ajax.reload(null,!1)}).fail(e=>Toast.fire({icon:"error",title:e.responseJSON?.mensaje||"No se pudo guardar el negocio"}))})}window.agregarFerreteria=()=>modalFerreteria(),window.editarFerreteria=e=>$.post(`${BASE_URL}api/ferreterias.php?tipo=obtener`,{id:e},a=>{a.estatus?modalFerreteria(a.data,e):Toast.fire({icon:"error",title:a.mensaje})},"json"),window.cancelarFerreteria=e=>Swal.fire({icon:"warning",title:"¿Cancelar este negocio?",text:"Quedará inactiva, sin borrar su información.",showCancelButton:!0,confirmButtonText:"Cancelar negocio",cancelButtonText:"Volver"}).then(a=>{a.isConfirmed&&$.post(`${BASE_URL}api/ferreterias.php?tipo=cancelar`,{id:e},e=>{Toast.fire({icon:e.estatus?"success":"error",title:e.mensaje}),e.estatus&&tabla?.ajax.reload(null,!1)},"json")}),$(document).ready(()=>{tabla=initCustomDataTable("#tabla-ferreterias",`${BASE_URL}api/ferreterias.php?tipo=datatable`,[{data:"id",title:"#"},{data:"nombre",title:"Negocio",render:e=>escapeHtml(e)},{data:"razon_social",title:"Razón social",render:e=>escapeHtml(e||"N/D")},{data:"rfc",title:"RFC",render:e=>escapeHtml(e||"N/D")},{data:"correo",title:"Correo",render:e=>escapeHtml(e||"N/D")},{data:"logo",title:"Logo",orderable:!1,searchable:!1,render:e=>e?`<img src="${SUPABASE_URL}/storage/v1/object/public/pikero_public/${e}" alt="Logo" style="max-width:70px;max-height:38px">`:"N/D"},{data:"estatus",title:"Estatus",render:e=>1===Number(e)?'<span class="badge bg-success">Activa</span>':'<span class="badge bg-secondary">Cancelada</span>'},{data:null,title:"Acciones",orderable:!1,render:e=>[USER_PERMISSIONS.can_edit_ferreterias?`<button class="btn btn-primary btn-sm" onclick="editarFerreteria(${Number(e.id)})" title="Editar"><i class="fa-solid fa-pen-to-square"></i></button>`:"",USER_PERMISSIONS.can_cancel_ferreterias&&1===Number(e.estatus)?`<button class="btn btn-danger btn-sm" onclick="cancelarFerreteria(${Number(e.id)})" title="Cancelar"><i class="fa-solid fa-ban"></i></button>`:""].join(" ")||'<span class="text-muted">-</span>'}])});
async function modalAsignarPanel() {
  const api = BASE_URL + 'api/ferreterias.php?tipo=';
  const consultar = async (accion, opciones) => {
    const respuesta = await fetch(api + accion, opciones);
    const datos = await respuesta.json();
    if (!respuesta.ok || !datos.estatus) {
      throw new Error(datos.mensaje || 'No se pudo actualizar la asignación');
    }
    return datos;
  };

  let opciones;
  try {
    opciones = await consultar('opciones_panel');
  } catch (error) {
    Swal.fire({ icon: 'error', title: 'No se pudo abrir la configuración', text: error.message });
    return;
  }

  const { ferreterias, roles, paneles, asignaciones } = opciones.data;
  const actuales = new Map(asignaciones.map(a => [`${a.id_ferreteria}:${a.id_rol}`, a.panel_clave]));
  const resultado = await Swal.fire({
    title: 'Asignar panel',
    html: `
      <div class="text-start">
        <label class="form-label" for="asignar-negocio">Negocio</label>
        <select class="form-select mb-3" id="asignar-negocio"></select>
        <label class="form-label" for="asignar-rol">Rol</label>
        <select class="form-select mb-3" id="asignar-rol"></select>
        <label class="form-label" for="asignar-variante">Panel</label>
        <select class="form-select" id="asignar-variante"></select>
      </div>`,
    showCancelButton: true,
    confirmButtonText: 'Guardar asignación',
    cancelButtonText: 'Cancelar',
    showLoaderOnConfirm: true,
    allowOutsideClick: () => !Swal.isLoading(),
    didOpen: (popup) => {
      const negocio = popup.querySelector('#asignar-negocio');
      const rol = popup.querySelector('#asignar-rol');
      const variante = popup.querySelector('#asignar-variante');
      negocio.add(new Option('Selecciona un negocio', ''));
      rol.add(new Option('Selecciona un rol', ''));
      for (const item of ferreterias) negocio.add(new Option(item.nombre, item.id));
      for (const item of roles) rol.add(new Option(item.nombre, item.id));

      const actualizar = () => {
        variante.replaceChildren();
        variante.disabled = !negocio.value || !rol.value;
        for (const [clave, info] of Object.entries(paneles)) {
          if (info.id_ferreteria === null || String(info.id_ferreteria) === negocio.value) {
            variante.add(new Option(info.nombre, clave));
          }
        }
        const actual = actuales.get(`${negocio.value}:${rol.value}`);
        variante.value = Array.from(variante.options).some(o => o.value === actual) ? actual : 'estandar';
      };
      negocio.addEventListener('change', actualizar);
      rol.addEventListener('change', actualizar);
      actualizar();
    },
    preConfirm: async () => {
      const popup = Swal.getPopup();
      const idFerreteria = popup.querySelector('#asignar-negocio').value;
      const idRol = popup.querySelector('#asignar-rol').value;
      const clave = popup.querySelector('#asignar-variante').value;
      if (!idFerreteria || !idRol || !clave) {
        Swal.showValidationMessage('Selecciona negocio, rol y panel.');
        return false;
      }

      try {
        return await consultar('asignar_panel', {
          method: 'POST',
          body: new URLSearchParams({
            id_ferreteria: idFerreteria,
            id_rol: idRol,
            panel_clave: clave,
            csrf: opciones.csrf,
          }),
        });
      } catch (error) {
        Swal.showValidationMessage(escapeHtml(error.message));
        return false;
      }
    },
  });

  if (resultado.isConfirmed) {
    Toast.fire({ icon: 'success', title: resultado.value.mensaje });
  }
}

window.asignarPanel = () => modalAsignarPanel();
