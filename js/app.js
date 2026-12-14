/* Cerebro Grupo VIME · Interfaz */
(() => {
  let DB = null;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const estado = { ejercicio: +hoyISO().slice(0, 4), calMes: hoyISO().slice(0, 7), pestanaServicio: 'etapas', mesPagos: hoyISO().slice(0, 7), filtroClientes: '' };

  /* ======================= Utilidades de datos ======================= */
  const porId = (col, id) => (DB[col] || []).find(x => x.id === id);
  const cliente = id => porId('clientes', id) || {};
  const inmueble = id => porId('inmuebles', id) || {};
  const servicio = id => porId('servicios', id);
  const nombreCli = c => c.nombreComercial || c.razonSocial || '(sin nombre)';
  const cadena = s => { const i = inmueble(s.inmuebleId); const c = cliente(i.clienteId); return { i, c }; };
  /** Razón social y RFC que aplican a un servicio: los del establecimiento si tiene propios; si no, los del cliente. */
  const empresaDe = s => { const { i, c } = cadena(s || {}); return { razonSocial: i.razonSocial || c.razonSocial || '', rfc: String(i.rfc || (i.razonSocial ? '' : c.rfc) || '').toUpperCase() }; };
  const quienEvento = ev => { const s = servicio(ev.servicioId) || {}; const { i, c } = cadena(s); return nombreCli(c) + ' · ' + (i.nombreComercial || ''); };
  const avance = s => avanceServicio(s, DB.eventos);
  const tituloEvento = ev => ev.clase === 'simulacro' ? 'Simulacro' + (ev.hipotesis ? ': ' + ev.hipotesis : '') + (TIPOS_SIMULACRO.indexOf(ev.tipoSimulacro) >= 0 ? ' (' + ev.tipoSimulacro.toLowerCase() + ')' : '') : (ev.curso || 'Capacitación');

  function firmaWhatsApp() { return Object.assign({}, FIRMA_WHATSAPP, (DB.ajustes || []).find(x => x.id === 'firmaWhatsApp') || {}); }
  function etiquetaTipo(tipo) { const t = TIPOS[tipo]; return '<span class="etiqueta" style="background:' + t.color + '">' + esc(t.corto) + '</span>'; }
  function barra(p) { return '<div class="barra-avance' + (p >= 100 ? ' listo' : '') + '"><i style="width:' + p + '%"></i></div>'; }
  function promedio(arr) { return arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0; }
  function nombreServicio(s) {
    let n = s.tipo === 'OTRO' && s.datos && s.datos.nombreOtro ? s.datos.nombreOtro : TIPOS[s.tipo].nombre;
    if (s.tipo === 'DICTAMEN' && s.datos && s.datos.tipoDictamen) n += ' · ' + s.datos.tipoDictamen;
    if (s.tipo === 'PIPC') n += ' · riesgo ' + (s.modalidad || inmueble(s.inmuebleId).riesgo || 'por definir');
    if (s.tipo === 'STPS' && s.datos && s.datos.servicioStps) n += ' · ' + s.datos.servicioStps;
    return n;
  }

  function toast(msg, error) {
    const t = $('#aviso'); t.textContent = msg; t.className = 'toast' + (error ? ' error' : ''); t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, error ? 5000 : 2600);
  }
  function sinc(msg) { $('#estadoSinc').textContent = msg || ''; }

  async function guardar(col, obj, msg) {
    try {
      sinc('Guardando…');
      const g = await Datos.guardar(col, obj);
      refrescarDB(); sinc(Datos.MODO_PRUEBA ? '' : 'Guardado');
      if (msg) toast(msg);
      return g;
    } catch (e) { sinc(''); toast(e.message, true); throw e; }
  }
  async function borrar(col, id, msg) {
    try { await Datos.borrar(col, id); refrescarDB(); if (msg) toast(msg); }
    catch (e) { toast(e.message, true); throw e; }
  }
  function refrescarDB() {
    // Datos mantiene la copia local; tomamos de nuevo la vista según el usuario
    DB = Datos.vista(); pintar();
  }

  /* ======================= Modal y formularios ======================= */
  function abrirModal(titulo, html) { if (estado.alCerrarModal) { const f = estado.alCerrarModal; estado.alCerrarModal = null; f(); } estado.antesDeCerrar = null; document.querySelector(".modal").classList.remove("ancha", "editor"); $('#modalTitulo').textContent = titulo; $('#modalCuerpo').innerHTML = html; $('#capaModal').hidden = false; const f = $('#modalCuerpo input,#modalCuerpo select,#modalCuerpo textarea'); if (f) setTimeout(() => f.focus(), 30); }
  function cerrarModal() {
    if (estado.antesDeCerrar && !estado.antesDeCerrar()) return;
    estado.antesDeCerrar = null;
    if (estado.alCerrarModal) { const f = estado.alCerrarModal; estado.alCerrarModal = null; f(); }
    $('#capaModal').hidden = true; $('#modalCuerpo').innerHTML = ''; document.querySelector('.modal').classList.remove('ancha', 'editor');
  }

  /**
   * campos: [{k, t, tipo, opciones, req, ancho, ayuda, lista}]
   * tipo: text | number | date | time | select | textarea | check | moneda
   */
  function htmlCampos(campos, val) {
    return campos.map(c => {
      const v = val[c.k] == null ? (c.def == null ? '' : c.def) : val[c.k];
      const id = 'f_' + c.k;
      let inp;
      if (c.tipo === 'select') { const opt = o => { const ov = typeof o === 'object' ? o.v : o, ot = typeof o === 'object' ? o.t : o; return '<option value="' + esc(ov) + '"' + (String(ov) === String(v) ? ' selected' : '') + '>' + esc(ot) + '</option>'; }; inp = '<select id="' + id + '" name="' + c.k + '">' + c.opciones.map(o => o && o.grupo ? '<optgroup label="' + esc(o.grupo) + '">' + o.opciones.map(opt).join('') + '</optgroup>' : opt(o)).join('') + '</select>'; }
      else if (c.tipo === 'textarea') inp = '<textarea id="' + id + '" name="' + c.k + '" rows="' + (c.filas || 3) + '">' + esc(v) + '</textarea>';
      else if (c.tipo === 'check') return '<div class="campo check' + (c.ancho ? ' ancho' : '') + '"><input type="checkbox" id="' + id + '" name="' + c.k + '"' + (v ? ' checked' : '') + '><label for="' + id + '">' + esc(c.t) + '</label></div>';
      else {
        const tipo = c.tipo === 'moneda' ? 'number' : (c.tipo || 'text');
        inp = '<input id="' + id + '" name="' + c.k + '" type="' + tipo + '" value="' + esc(v) + '"' + (c.tipo === 'moneda' ? ' step="0.01" min="0"' : '') + (c.min != null ? ' min="' + c.min + '"' : '') + (c.max != null ? ' max="' + c.max + '"' : '') + (c.paso ? ' step="' + c.paso + '"' : '') + (c.lista ? ' list="l_' + c.k + '"' : '') + '>' +
          (c.lista ? '<datalist id="l_' + c.k + '">' + c.lista.map(o => '<option value="' + esc(o) + '">').join('') + '</datalist>' : '');
      }
      return '<div class="campo' + (c.ancho ? ' ancho' : '') + '"><label for="' + id + '">' + esc(c.t) + (c.req ? ' *' : '') + '</label>' + inp + (c.ayuda ? '<span class="ayuda">' + esc(c.ayuda) + '</span>' : '') + '</div>';
    }).join('');
  }
  function leerCampos(campos) {
    const o = {};
    campos.forEach(c => {
      const el = document.getElementById('f_' + c.k); if (!el) return;
      if (c.tipo === 'check') o[c.k] = el.checked;
      else if (c.tipo === 'number' || c.tipo === 'moneda') o[c.k] = el.value === '' ? '' : +el.value;
      else o[c.k] = el.value.trim();
    });
    return o;
  }
  function formulario(titulo, campos, val, alGuardar, opciones) {
    opciones = opciones || {};
    abrirModal(titulo, '<form class="form" id="formModal" novalidate>' + htmlCampos(campos, val || {}) +
      (opciones.extraHtml || '') + '<div class="error-form" id="errForm" hidden></div>' +
      '<div class="form-pie">' + (opciones.borrar ? '<button type="button" class="btn peligro izq" id="btnBorrar">Eliminar</button>' : '') +
      (opciones.extraPie || '') +
      '<button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn" type="submit">Guardar</button></div></form>');
    if (opciones.alAbrir) opciones.alAbrir();
    let enviando = false;
    $('#formModal').addEventListener('submit', async e => {
      e.preventDefault();
      if (enviando) return; // evita registros repetidos por doble clic mientras responde el servidor
      const datos = leerCampos(campos);
      const falta = campos.filter(c => c.req && (datos[c.k] === '' || datos[c.k] == null)).map(c => c.t);
      const err = $('#errForm');
      if (falta.length) { err.textContent = 'Falta: ' + falta.join(', ') + '.'; err.hidden = false; return; }
      const btn = e.submitter || $('#formModal button[type=submit]'); const texto = btn ? btn.textContent : '';
      enviando = true; if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
      try {
        const r = await alGuardar(datos);
        if (r && r.error) { err.textContent = r.error; err.hidden = false; return; }
        cerrarModal();
      } catch (ex) { err.textContent = ex.message; err.hidden = false; }
      finally { enviando = false; if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = texto; } }
    });
    if (opciones.borrar) $('#btnBorrar').addEventListener('click', async () => {
      if (!confirm(opciones.borrarPregunta || '¿Eliminar este registro? No se puede deshacer.')) return;
      await opciones.borrar(); cerrarModal();
    });
  }

  /* ======================= Formularios de registro ======================= */
  const CAMPOS_CLIENTE = [
    { k: 'razonSocial', t: 'Razón social', req: true, ancho: true },
    { k: 'nombreComercial', t: 'Nombre comercial', req: true },
    { k: 'rfc', t: 'RFC' },
    { k: 'notas', t: 'Notas', tipo: 'textarea', ancho: true }
  ];
  /** Clave para reconocer el mismo cliente aunque se escriba distinto («Hotelera X, S.A. de C.V.» = «HOTELERA X SA DE CV»). */
  function claveRazon(t) {
    const quitar = new Set(['s', 'a', 'de', 'c', 'v', 'sa', 'cv', 'r', 'l', 'rl', 'srl', 'ac', 'sc', 'sapi', 'sab', 'spr', 'sas', 'y']);
    return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter(w => w && !quitar.has(w)).join('');
  }
  /** Otros clientes que parecen ser el mismo (mismo RFC o misma razón social). */
  function duplicadosDe(c, lista) {
    const rfc = String(c.rfc || '').toUpperCase().trim(), cr = claveRazon(c.razonSocial);
    return (lista || DB.clientes).filter(o => o.id !== c.id && ((rfc && String(o.rfc || '').toUpperCase().trim() === rfc) || (cr && claveRazon(o.razonSocial) === cr)));
  }
  /** Grupos de clientes repetidos (cada grupo con 2 o más registros). */
  function gruposRepetidos() {
    const vistos = new Set(), grupos = [];
    DB.clientes.forEach(c => { if (vistos.has(c.id)) return; const d = duplicadosDe(c); if (d.length) { const g = [c].concat(d); g.forEach(x => vistos.add(x.id)); grupos.push(g); } });
    return grupos;
  }
  async function unirClientes(destinoId, origenId) {
    const dest = porId('clientes', destinoId), org = porId('clientes', origenId); if (!dest || !org) return;
    const inms = DB.inmuebles.filter(i => i.clienteId === origenId);
    if (!confirm('¿Unir «' + nombreCli(org) + '» dentro de «' + nombreCli(dest) + '»?\n\nSus ' + inms.length + ' establecimiento(s), con sus servicios, documentos y pagos, pasarán a «' + nombreCli(dest) + '» y el registro repetido se eliminará.')) return;
    try {
      sinc('Uniendo…');
      for (const i of inms) await Datos.guardar('inmuebles', Object.assign({}, i, { clienteId: destinoId }));
      const completar = {};
      ['razonSocial', 'nombreComercial', 'rfc', 'notas'].forEach(k => { if (!dest[k] && org[k]) completar[k] = org[k]; });
      if (Object.keys(completar).length) await Datos.guardar('clientes', Object.assign({}, dest, completar));
      await Datos.borrar('clientes', origenId);
      sinc(''); refrescarDB(); toast('Clientes unidos: ' + inms.length + ' establecimiento(s) movido(s)');
    } catch (e) { sinc(''); toast(e.message, true); refrescarDB(); }
  }
  /* ---------- Importar la lista de inmuebles (Excel) ---------- */
  function importarClientes() {
    if (!Datos.esDirectora()) return;
    abrirModal('Importar clientes y establecimientos', '<div class="form"><div class="campo ancho"><label>Lista de inmuebles en Excel (.xlsx)</label><input type="file" id="impCliArch" accept=".xlsx"><span class="ayuda">Columnas: NRPC, RAZON SOCIAL, RFC, NOMBRE COMERCIAL, DIRECCION y TIPO DE RIESGO. Primero se muestra lo que se va a guardar; nada se guarda hasta que usted lo confirme.</span></div><div class="campo ancho" id="impCliVista"></div><div class="error-form" id="impCliErr" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button type="button" class="btn" id="impCliOk" disabled>Guardar</button></div></div>');
    document.querySelector('.modal').classList.add('ancha');
    const K = claveRazon, caja = $('#impCliVista'), ok = $('#impCliOk'), err = $('#impCliErr'); let lista = [], ocupado = false;
    const mostrarErr = t => { err.textContent = t; err.hidden = !t; };
    const destinoDe = n => { const e = caja.querySelector('[data-dest="' + n + '"]'); return e && e.value ? porId('clientes', e.value) : null; };
    const inmsDe = c => c ? DB.inmuebles.filter(i => i.clienteId === c.id) : [];
    function pintarInms(n) {
      const c = lista[n], d = destinoDe(n), reg = inmsDe(d);
      caja.querySelector('[data-inms="' + n + '"]').innerHTML = c.inmuebles.map(i => {
        const previo = ImportarClientes.inmuebleExistente(i, c.inmuebles, reg, K);
        const falta = [!i.direccion && 'dirección', !i.riesgo && 'tipo de riesgo', !i.rfc && 'RFC'].filter(Boolean);
        return '<div style="padding:4px 0;border-top:1px solid #EEF1F5"><b>' + esc(i.nombreComercial) + '</b> <span class="etiqueta borde" style="color:' + (previo ? 'var(--ambar)' : 'var(--verde)') + '">' + (previo ? 'Ya existe: solo se llena lo vacío' : 'Nuevo') + '</span><div class="sub">' + esc(i.direccion || 'Sin dirección') + ' · Riesgo ' + esc(i.riesgo || 'por definir') + (i.nrpc ? ' · NRPC ' + esc(i.nrpc) : '') + (c.grupo ? '<br>' + esc(i.razonSocial) + (i.rfc ? ' · ' + esc(i.rfc) : '') : '') + (falta.length ? '<br><span style="color:var(--ambar)">En la lista falta: ' + falta.join(', ') + '</span>' : '') + '</div></div>';
      }).join('');
    }
    function contar() { const el = lista.filter((c, n) => caja.querySelector('[data-si="' + n + '"]').checked); ok.disabled = ocupado || !el.length; ok.textContent = 'Guardar ' + el.length + ' cliente(s) con ' + el.reduce((a, c) => a + c.inmuebles.length, 0) + ' establecimiento(s)'; }
    $('#impCliArch').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return; mostrarErr(''); ok.disabled = true; caja.innerHTML = '<p class="sub">Leyendo…</p>';
      try {
        await scriptUnaVez('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        lista = ImportarClientes.deFilas(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, blankrows: true }), K);
        if (!lista.length) throw new Error('La lista no tiene establecimientos.');
        const orden = DB.clientes.slice().sort((a, b) => nombreCli(a).localeCompare(nombreCli(b)));
        caja.innerHTML = lista.map((c, n) => {
          const ex = ImportarClientes.clienteExistente(c, DB.clientes, K);
          return '<div class="tarjeta" style="margin:8px 0;padding:10px 12px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="checkbox" data-si="' + n + '" checked><input data-nom="' + n + '" value="' + esc(c.nombreComercial) + '" style="flex:1;min-width:200px;font-weight:700" title="Nombre del cliente en la app"><select data-dest="' + n + '" style="max-width:280px"><option value="">Crear cliente nuevo</option>' + orden.map(o => '<option value="' + esc(o.id) + '"' + (ex && ex.id === o.id ? ' selected' : '') + '>Agregar a: ' + esc(nombreCli(o)) + '</option>').join('') + '</select></div><div class="sub">' + esc(c.razonSocial) + (c.rfc ? ' · ' + esc(c.rfc) : '') + ' · ' + c.inmuebles.length + ' establecimiento(s)</div><div data-inms="' + n + '"></div></div>';
        }).join('');
        lista.forEach((c, n) => { pintarInms(n); caja.querySelector('[data-dest="' + n + '"]').addEventListener('change', () => pintarInms(n)); caja.querySelector('[data-si="' + n + '"]').addEventListener('change', contar); });
        contar();
      } catch (ex) { lista = []; caja.innerHTML = ''; mostrarErr(ex.message); }
    });
    ok.addEventListener('click', async () => {
      if (ocupado) return; ocupado = true; ok.disabled = true; mostrarErr('');
      const tareas = lista.map((c, n) => ({ c, si: caja.querySelector('[data-si="' + n + '"]').checked, nom: caja.querySelector('[data-nom="' + n + '"]').value.trim() || c.nombreComercial, destino: destinoDe(n) })).filter(t => t.si);
      caja.querySelectorAll('input,select').forEach(x => { x.disabled = true; }); $('#impCliArch').disabled = true;
      const total = tareas.reduce((a, t) => a + t.c.inmuebles.length, 0); let hechos = 0, nuevosC = 0, nuevosI = 0, completados = 0, iguales = 0;
      try {
        for (const t of tareas) {
          // si se reintenta después de una falla, el cliente recién creado ya existe y no se repite
          let cli = t.destino || DB.clientes.find(x => x.id === t.c.idGuardado);
          if (!cli) { cli = await Datos.guardar('clientes', { razonSocial: t.c.razonSocial, nombreComercial: t.nom, rfc: t.c.rfc, notas: '' }); t.c.idGuardado = cli.id; nuevosC++; DB = Datos.vista(); }
          for (const i of t.c.inmuebles) {
            ok.textContent = 'Guardando ' + (++hechos) + ' de ' + total + '… no cierre';
            const previo = ImportarClientes.inmuebleExistente(i, t.c.inmuebles, inmsDe(cli), K), reg = ImportarClientes.registro(i, previo, cli, K);
            if (!reg) { iguales++; continue; }
            await Datos.guardar('inmuebles', reg); DB = Datos.vista(); if (previo) completados++; else nuevosI++;
          }
        }
        refrescarDB(); cerrarModal(); location.hash = '#/clientes';
        toast(nuevosC + ' cliente(s) y ' + nuevosI + ' establecimiento(s) nuevos' + (completados ? ', ' + completados + ' completados' : '') + (iguales ? ', ' + iguales + ' sin cambios' : ''));
      } catch (ex) { ocupado = false; refrescarDB(); mostrarErr('Se detuvo: ' + ex.message + ' Lo guardado hasta aquí se conserva; presione de nuevo para continuar sin repetir.'); ok.disabled = false; ok.textContent = 'Continuar'; }
    });
  }
  function formCliente(c) {
    formulario(c ? 'Editar cliente' : 'Nuevo cliente', CAMPOS_CLIENTE, c, async d => {
      d.rfc = (d.rfc || '').toUpperCase().replace(/[\s-]/g, '');
      const dup = duplicadosDe(Object.assign({}, c || {}, d));
      if (dup.length) return { error: 'Ya existe el cliente «' + nombreCli(dup[0]) + '»' + (dup[0].rfc ? ' (RFC ' + dup[0].rfc + ')' : '') + '. No se puede registrar dos veces: ábralo en Clientes y agréguele ahí sus establecimientos.' };
      const g = await guardar('clientes', Object.assign({}, c || {}, d), 'Cliente guardado');
      if (!c) { location.hash = '#/cliente/' + g.id; setTimeout(() => formInmueble(null, g.id), 350); }
    }, c ? {
      borrar: async () => {
        if (DB.inmuebles.some(i => i.clienteId === c.id)) { toast('Primero elimine los inmuebles de este cliente.', true); return; }
        await borrar('clientes', c.id, 'Cliente eliminado'); location.hash = '#/clientes';
      }
    } : null);
  }

  const CAMPOS_INMUEBLE = [
    { k: 'nombreComercial', t: 'Nombre comercial del inmueble', req: true, ancho: true },
    { k: 'razonSocial', t: 'Razón social del establecimiento', ayuda: 'Solo si es distinta a la del cliente' },
    { k: 'rfc', t: 'RFC del establecimiento', ayuda: 'Solo si es distinto al del cliente' },
    { k: 'direccion', t: 'Dirección', ancho: true },
    { k: 'nrpc', t: 'NRPC (si aplica)', ayuda: 'Número de Registro de Protección Civil' },
    { k: 'riesgo', t: 'Tipo de riesgo', tipo: 'select', opciones: [{ v: 'ordinario', t: 'Ordinario' }, { v: 'alto', t: 'Alto' }], req: true },
    { k: 'm2Superficie', t: 'm² de superficie', tipo: 'number', min: 0 },
    { k: 'm2Construccion', t: 'm² de construcción', tipo: 'number', min: 0 },
    { k: 'aforo', t: 'Aforo (personas)', tipo: 'number', min: 0 },
    { k: 'contactoNombre', t: 'Persona de contacto' },
    { k: 'contactoTel', t: 'Teléfono / WhatsApp del contacto', ayuda: '10 dígitos' }
  ];
  function formInmueble(inm, clienteId) {
    const sel = { izq: inm && inm.logoIzq !== undefined ? inm.logoIzq : 'gv', der: inm && inm.logoDer !== undefined ? inm.logoDer : '' };
    formulario(inm ? 'Editar establecimiento' : 'Nuevo establecimiento · ' + nombreCli(cliente(clienteId)), CAMPOS_INMUEBLE, inm || { riesgo: 'ordinario' }, async d => {
      const iniciales = inm ? null : leerServiciosIniciales();
      if (iniciales && iniciales.error) return { error: iniciales.error };
      const g = await guardar('inmuebles', Object.assign({ clienteId }, inm || {}, d, { logoIzq: sel.izq, logoDer: sel.der }), 'Establecimiento guardado');
      if (iniciales && iniciales.tipos.length) {
        for (const t of iniciales.tipos) await Datos.guardar('servicios', servicioNuevo(g.id, t, iniciales, d.riesgo));
        refrescarDB(); toast('Establecimiento guardado con ' + iniciales.tipos.length + ' servicio(s) contratado(s)');
      }
      if (!inm) { estado.ejercicio = iniciales ? iniciales.ejercicio : estado.ejercicio; location.hash = '#/inmueble/' + g.id; }
    }, Object.assign({
      extraHtml: (inm ? '' : htmlServiciosIniciales()) + '<div class="campo ancho" id="cajaLogos"></div>',
      alAbrir: () => pintarLogos(sel)
    }, inm ? {
      borrar: async () => {
        if (DB.servicios.some(s => s.inmuebleId === inm.id)) { toast('Primero elimine los servicios de este inmueble.', true); return; }
        await borrar('inmuebles', inm.id, 'Inmueble eliminado'); location.hash = '#/cliente/' + inm.clienteId;
      }
    } : {}));
  }

  /* ---------- Servicios contratados al registrar el establecimiento ---------- */
  /** Servicios que el equipo ya escribió en «Otro» (para sugerirlos). */
  function otrosServicios() { return Array.from(new Set(DB.servicios.filter(s => s.tipo === 'OTRO').map(s => ((s.datos || {}).nombreOtro || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b)); }
  function htmlServiciosIniciales() {
    const anio = estado.ejercicio || +hoyISO().slice(0, 4);
    return '<div class="campo ancho" style="border:1px solid var(--gris-claro);border-radius:10px;padding:10px 12px;background:#FAFBFC"><label>Servicios contratados</label>' +
      '<span class="ayuda">Márquelos ahora o agréguelos después desde el establecimiento con «+ Contratar servicio».</span>' +
      '<div style="display:flex;align-items:center;gap:8px;margin:8px 0"><span class="sub">Ejercicio</span><input type="number" id="svcAnio" value="' + anio + '" min="2020" max="2100" style="width:90px;font:inherit;border:1px solid #CDD5DF;border-radius:6px;padding:4px 6px"></div>' +
      ORDEN_TIPOS.map(k => '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:4px 0"><input type="checkbox" id="svc_' + k + '" data-svc="' + k + '"><label for="svc_' + k + '" style="font-weight:500;color:var(--grafito)">' + esc(TIPOS[k].nombre) + '</label>' +
        (k === 'SIMULACROS' ? '<select id="svcNumSim" style="font:inherit;font-size:12px">' + [1, 2, 3, 4, 5, 6].map(n => '<option>' + n + '</option>').join('') + '</select><span class="sub">simulacros al año</span>' : '') +
        (k === 'CAPACITACIONES' ? '<input type="number" id="svcNumCur" min="0" value="0" style="width:60px;font:inherit;font-size:12px;border:1px solid #CDD5DF;border-radius:6px;padding:2px 4px"><span class="sub">cursos (0 = por definir)</span>' : '') +
        (k === 'STPS' ? '<select id="svcStps" style="font:inherit;font-size:12px;max-width:220px">' + SERVICIOS_STPS.map(o => '<option>' + esc(o) + '</option>').join('') + '</select>' : '') +
        (k === 'DICTAMEN' ? '<input id="svcDictamen" placeholder="Tipo de dictamen (opcional)" style="font:inherit;font-size:12px;flex:1;min-width:170px;border:1px solid #CDD5DF;border-radius:6px;padding:3px 6px">' : '') +
        (k === 'OTRO' ? '<input id="svcOtro" list="l_svcOtro" placeholder="Escriba el servicio" style="font:inherit;font-size:12px;flex:1;min-width:170px;border:1px solid #CDD5DF;border-radius:6px;padding:3px 6px"><datalist id="l_svcOtro">' + otrosServicios().map(o => '<option value="' + esc(o) + '">').join('') + '</datalist>' : '') + '</div>').join('') +
      '<span class="ayuda">El PIPC toma la modalidad (riesgo alto u ordinario) del establecimiento.</span></div>';
  }
  function leerServiciosIniciales() {
    const caja = $('#svcAnio'); if (!caja) return null;
    const ejercicio = +caja.value || +hoyISO().slice(0, 4);
    if (ejercicio < 2020 || ejercicio > 2100) return { error: 'Revise el ejercicio de los servicios.' };
    const nombreOtro = (($('#svcOtro') || {}).value || '').trim();
    if ($('#svc_OTRO') && $('#svc_OTRO').checked && !nombreOtro) return { error: 'Marcó «Otro»: escriba el nombre del servicio.' };
    if (nombreOtro && $('#svc_OTRO') && !$('#svc_OTRO').checked) return { error: 'Escribió un servicio en «Otro»: márquelo o borre el texto.' };
    return {
      ejercicio, tipos: ORDEN_TIPOS.filter(k => $('#svc_' + k) && $('#svc_' + k).checked),
      numSimulacros: +($('#svcNumSim') || {}).value || 1, numCursos: +($('#svcNumCur') || {}).value || 0, servicioStps: ($('#svcStps') || {}).value || 'Otro',
      tipoDictamen: (($('#svcDictamen') || {}).value || '').trim(), nombreOtro
    };
  }
  function servicioNuevo(inmuebleId, tipo, o, riesgo) {
    const datos = {};
    if (tipo === 'SIMULACROS') datos.numSimulacros = o.numSimulacros;
    if (tipo === 'CAPACITACIONES') datos.numCursos = o.numCursos;
    if (tipo === 'STPS') { datos.servicioStps = o.servicioStps; datos.avance = 0; }
    if (tipo === 'DICTAMEN') datos.tipoDictamen = o.tipoDictamen || '';
    if (tipo === 'OTRO') { datos.nombreOtro = o.nombreOtro; datos.avance = 0; }
    return { inmuebleId, tipo, ejercicio: o.ejercicio, modalidad: tipo === 'PIPC' ? (riesgo || 'ordinario') : '', etapas: {}, datos };
  }

  /* ---------- Logotipos de los documentos (galería compartida) ---------- */
  function htmlSelLogo(id, valor) { return '<select id="' + id + '">' + Docs.opciones(DB).map(([v, n]) => '<option value="' + esc(v) + '"' + (v === valor ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>'; }
  async function ponerLogo(el, v) {
    if (!el) return;
    if (!v) { el.innerHTML = '<span class="sub">Sin logotipo</span>'; return; }
    const src = await Docs.logoSrc(DB, v);
    el.innerHTML = src ? '<img src="' + esc(src) + '" alt="' + esc(Docs.nombreLogo(DB, v)) + '" style="max-height:56px;max-width:100%">' : '<span class="sub">No disponible</span>';
  }
  /** Pinta (o repinta) el apartado de logotipos dentro de #cajaLogos. «sel» guarda la elección {izq, der}. */
  function pintarLogos(sel) {
    const caja = $('#cajaLogos'); if (!caja) return;
    const gal = Docs.galeria(DB);
    caja.innerHTML = '<label>Logotipos de los documentos para el cliente</label>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:72px;padding:10px 14px;border:1.5px dashed #CDD5DF;border-bottom:3px solid var(--dorado);border-radius:10px;background:#fff">' +
      '<div style="flex:1;min-width:0" id="vistaIzq"></div><div style="flex:1;min-width:0;text-align:right" id="vistaDer"></div></div>' +
      '<div class="form" style="margin-top:8px"><div class="campo"><label for="logoIzq">Izquierda (asesor)</label>' + htmlSelLogo('logoIzq', sel.izq) + '</div>' +
      '<div class="campo"><label for="logoDer">Derecha (cliente)</label>' + htmlSelLogo('logoDer', sel.der) + '</div></div>' +
      '<span class="ayuda">Se usan en el guion y cronología y en el reporte de avance de este inmueble.</span>' +
      '<details style="margin-top:6px"' + (gal.length ? '' : ' open') + '><summary style="cursor:pointer;font-weight:600;color:var(--marino);font-size:12px">Galería de logotipos (' + gal.length + ')</summary>' +
      '<div style="display:grid;gap:8px;margin-top:8px">' + gal.map(l => '<div style="display:flex;align-items:center;gap:8px;border:1px solid var(--gris-claro);border-radius:8px;padding:6px 8px;background:#fff"><span data-logo-vista="' + esc(l.id) + '" style="width:110px;height:40px;display:flex;align-items:center"></span>' +
        '<input type="text" data-logo-nombre="' + esc(l.id) + '" value="' + esc(l.nombre) + '" style="flex:1;min-width:100px;font:inherit;border:1px solid #CDD5DF;border-radius:6px;padding:5px 8px" aria-label="Nombre del logotipo">' +
        '<button type="button" class="btn peligro chico" data-logo-quitar="' + esc(l.id) + '">Quitar</button></div>').join('') +
      '<div><label class="btn sec chico" for="logoArchivo" style="display:inline-flex">⬆ Subir logotipo(s)</label><input type="file" id="logoArchivo" accept="image/png,image/jpeg,image/webp" multiple hidden> <span class="sub" id="logoProg"></span></div></div></details>';
    ponerLogo($('#vistaIzq'), sel.izq); ponerLogo($('#vistaDer'), sel.der);
    caja.querySelectorAll('[data-logo-vista]').forEach(el => ponerLogo(el, el.dataset.logoVista));
    $('#logoIzq').onchange = e => { sel.izq = e.target.value; ponerLogo($('#vistaIzq'), sel.izq); };
    $('#logoDer').onchange = e => { sel.der = e.target.value; ponerLogo($('#vistaDer'), sel.der); };
    const guardarGaleria = lista => guardar('ajustes', Object.assign({}, (DB.ajustes || []).find(x => x.id === 'logos') || { id: 'logos' }, { lista }));
    $('#logoArchivo').onchange = async e => {
      const fs = Array.from(e.target.files || []); if (!fs.length) return;
      const lista = Docs.galeria(DB).slice(); let ultimo = '';
      try {
        for (const f of fs) {
          $('#logoProg').textContent = 'Subiendo ' + f.name + '…';
          const r = await Datos.subirArchivo(f, ['Logotipos']);
          ultimo = Datos.nuevoId('logo');
          lista.push({ id: ultimo, nombre: f.name.replace(/\.[^.]+$/, ''), url: r.url, driveId: r.driveId || '' });
        }
        await guardarGaleria(lista);
        if (!sel.der) sel.der = ultimo;
        toast(fs.length > 1 ? fs.length + ' logotipos agregados a la galería' : 'Logotipo agregado. Elíjalo a la izquierda o a la derecha.');
      } catch (ex) { toast(ex.message, true); }
      pintarLogos(sel);
    };
    caja.querySelectorAll('[data-logo-nombre]').forEach(inp => inp.onchange = async () => {
      await guardarGaleria(Docs.galeria(DB).map(l => l.id === inp.dataset.logoNombre ? Object.assign({}, l, { nombre: inp.value.trim() }) : l)); pintarLogos(sel);
    });
    caja.querySelectorAll('[data-logo-quitar]').forEach(b => b.onclick = async () => {
      const id = b.dataset.logoQuitar; const l = Docs.galeria(DB).find(x => x.id === id);
      if (!confirm('¿Quitar «' + (l ? l.nombre : 'logotipo') + '» de la galería? Los documentos ya descargados no cambian.')) return;
      await guardarGaleria(Docs.galeria(DB).filter(x => x.id !== id));
      for (const i of DB.inmuebles.filter(x => x.logoIzq === id || x.logoDer === id)) await Datos.guardar('inmuebles', Object.assign({}, i, i.logoIzq === id ? { logoIzq: 'gv' } : {}, i.logoDer === id ? { logoDer: '' } : {}));
      if (sel.izq === id) sel.izq = 'gv'; if (sel.der === id) sel.der = '';
      refrescarDB(); pintarLogos(sel);
    });
  }

  function formServicio(inmuebleId, s) {
    const inm = inmueble(inmuebleId);
    const campos = [
      { k: 'tipo', t: 'Servicio', tipo: 'select', opciones: ORDEN_TIPOS.map(k => ({ v: k, t: k === 'OTRO' ? 'Otro (escribir)' : TIPOS[k].nombre })), req: true, ancho: true },
      { k: 'nombreOtro', t: '¿Qué servicio es? *', ancho: true, lista: otrosServicios() },
      { k: 'tipoDictamen', t: 'Tipo de dictamen', ancho: true, ayuda: 'Opcional. Por ejemplo: estructural, eléctrico, gas.' },
      { k: 'ejercicio', t: 'Ejercicio (año)', tipo: 'number', req: true, min: 2020, max: 2100 },
      { k: 'modalidad', t: 'Modalidad del PIPC', tipo: 'select', opciones: [{ v: 'ordinario', t: 'Riesgo ordinario' }, { v: 'alto', t: 'Riesgo alto' }] },
      { k: 'numSimulacros', t: 'Simulacros contratados al año', tipo: 'select', opciones: [1, 2, 3, 4, 5, 6] },
      { k: 'numCursos', t: 'Capacitaciones contratadas al año', tipo: 'number', min: 0, ayuda: 'Déjelo en 0 si aún no se define.' },
      { k: 'servicioStps', t: 'Servicio STPS', tipo: 'select', opciones: SERVICIOS_STPS },
      { k: 'descripcion', t: 'Descripción', tipo: 'textarea', ancho: true }
    ];
    if (Datos.esDirectora() && DB.cobros) campos.push({ k: 'precio', t: 'Precio total del servicio', tipo: 'moneda', ayuda: 'Privado: solo lo ve la Directora.' }, { k: 'requiereFactura', t: 'El cliente requiere factura', tipo: 'check' });
    const d = s ? (s.datos || {}) : {};
    const cobro = s && DB.cobros ? (DB.cobros.find(c => c.id === s.id) || {}) : {};
    const val = s ? Object.assign({ tipo: s.tipo, ejercicio: s.ejercicio, modalidad: s.modalidad }, d, { precio: cobro.precio, requiereFactura: cobro.requiereFactura }) : { tipo: 'PIPC', ejercicio: estado.ejercicio, modalidad: inm.riesgo || 'ordinario', numSimulacros: 1, numCursos: 0 };
    formulario(s ? 'Editar servicio' : 'Contratar servicio · ' + (inm.nombreComercial || ''), campos, val, async v => {
      const datos = Object.assign({}, d);
      if (v.tipo === 'SIMULACROS') datos.numSimulacros = +v.numSimulacros || 1;
      if (v.tipo === 'CAPACITACIONES') datos.numCursos = +v.numCursos || 0;
      if (v.tipo === 'STPS') { datos.servicioStps = v.servicioStps; datos.avance = datos.avance || 0; }
      if (v.tipo === 'DICTAMEN') datos.tipoDictamen = (v.tipoDictamen || '').trim();
      if (v.tipo === 'OTRO') { datos.nombreOtro = (v.nombreOtro || '').trim(); datos.avance = datos.avance || 0; if (!datos.nombreOtro) return { error: 'Escriba qué servicio es.' }; }
      datos.descripcion = v.descripcion;
      if (!s && DB.servicios.some(x => x.inmuebleId === inmuebleId && x.tipo === v.tipo && +x.ejercicio === +v.ejercicio && TIPOS_MULTIPLES.indexOf(v.tipo) < 0)) {
        return { error: 'Este inmueble ya tiene ' + TIPOS[v.tipo].nombre + ' en el ejercicio ' + v.ejercicio + '.' };
      }
      const obj = Object.assign({ inmuebleId, etapas: {} }, s || {}, { tipo: v.tipo, ejercicio: +v.ejercicio, modalidad: v.tipo === 'PIPC' ? v.modalidad : '', datos });
      const g = await guardar('servicios', obj, 'Servicio guardado');
      if (Datos.esDirectora() && DB.cobros && (v.precio !== '' || v.requiereFactura || cobro.id)) { // sin los pagos cargados no se toca el precio
        await guardar('cobros', Object.assign({ movimientos: [] }, cobro, { id: g.id, precio: +v.precio || 0, requiereFactura: !!v.requiereFactura }));
      }
      if (!s) location.hash = '#/servicio/' + g.id;
    }, {
      alAbrir: () => {
        const ajustar = () => {
          const t = $('#f_tipo').value;
          const ver = (k, si) => { const el = $('#f_' + k); if (el) el.closest('.campo').hidden = !si; };
          ver('modalidad', t === 'PIPC'); ver('numSimulacros', t === 'SIMULACROS'); ver('numCursos', t === 'CAPACITACIONES'); ver('servicioStps', t === 'STPS'); ver('nombreOtro', t === 'OTRO'); ver('tipoDictamen', t === 'DICTAMEN');
          if (s) $('#f_tipo').disabled = true;
        };
        $('#f_tipo').addEventListener('change', ajustar); ajustar();
      },
      borrar: s ? async () => {
        for (const col of ['eventos', 'pendientes', 'documentos', 'notas']) for (const x of DB[col].filter(x => x.servicioId === s.id)) await Datos.borrar(col, x.id);
        if (DB.cobros && DB.cobros.some(c => c.id === s.id)) await Datos.borrar('cobros', s.id);
        await borrar('servicios', s.id, 'Servicio eliminado'); location.hash = '#/inmueble/' + s.inmuebleId;
      } : null,
      borrarPregunta: '¿Eliminar este servicio con todos sus simulacros/capacitaciones, documentos y notas? No se puede deshacer.'
    });
  }

  function listaResponsables() {
    return USUARIOS.map(u => u.nombre).concat((DB.responsables || []).map(r => r.nombre), ['El cliente']);
  }
  function formEvento(servicioId, ev, fechaSugerida) {
    const s = servicio(servicioId);
    const clase = ev ? ev.clase : (s.tipo === 'SIMULACROS' ? 'simulacro' : 'capacitacion');
    const campos = clase === 'simulacro' ? [
      { k: 'fecha', t: 'Fecha', tipo: 'date', req: true },
      { k: 'hora', t: 'Hora', tipo: 'time', req: true },
      { k: 'tipoSimulacro', t: 'Tipo de simulacro', tipo: 'select', opciones: TIPOS_SIMULACRO, req: true },
      { k: 'hipotesis', t: 'Hipótesis', req: true, lista: HIPOTESIS, ayuda: 'Aparece en el aviso de WhatsApp, por ejemplo: Incendio.' },
      { k: 'responsable', t: 'Quién lo atiende', req: true, lista: listaResponsables(), ayuda: 'Alguien del equipo, un tercero o el propio cliente.' },
      { k: 'escenario', t: 'Descripción del escenario (uso interno)', tipo: 'textarea', ancho: true },
      { k: 'cancelado', t: 'Cancelado (no cuenta en el calendario)', tipo: 'check', ancho: true }
    ] : [
      { k: 'curso', t: 'Nombre del curso', req: true, lista: CURSOS, ancho: true },
      { k: 'temario', t: 'Temario', tipo: 'textarea', ancho: true },
      { k: 'fecha', t: 'Fecha', tipo: 'date', req: true },
      { k: 'hora', t: 'Hora de inicio', tipo: 'time', req: true },
      { k: 'cargaHoraria', t: 'Carga horaria (horas)', tipo: 'number', req: true, min: 0.5, paso: 0.5 },
      { k: 'modalidad', t: 'Modalidad', tipo: 'select', opciones: MODALIDADES },
      { k: 'responsable', t: 'Quién la imparte', req: true, lista: listaResponsables(), ayuda: 'Alguien del equipo, un tercero o el propio cliente.', ancho: true },
      { k: 'cancelado', t: 'Cancelada (no cuenta en el calendario)', tipo: 'check', ancho: true }
    ];
    const val = ev || { fecha: fechaSugerida || '', hora: '10:00', cargaHoraria: 2, modalidad: 'Presencial', tipoSimulacro: 'De campo', hipotesis: '' };
    formulario((ev ? 'Editar ' : 'Programar ') + (clase === 'simulacro' ? 'simulacro' : 'capacitación') + ' · ' + quienEvento({ servicioId }), campos, val, async d => {
      const obj = Object.assign({ servicioId, clase, etapas: {} }, ev || {}, d);
      if (ev && (ev.fecha !== obj.fecha || ev.hora !== obj.hora)) obj.avisoEnviado = '';
      const problema = validarEvento(obj, DB.eventos, quienEvento);
      if (problema) return { error: problema };
      const contratados = clase === 'simulacro' ? (+(s.datos || {}).numSimulacros || 1) : (+(s.datos || {}).numCursos || 0);
      const yaHay = DB.eventos.filter(e => e.servicioId === servicioId && !e.cancelado && e.id !== obj.id).length;
      if (!obj.cancelado && contratados && yaHay >= contratados && !confirm('Este servicio tiene ' + contratados + ' contratado(s) y ya hay ' + yaHay + ' programado(s). ¿Programar uno adicional?')) return { error: 'No se guardó: excede lo contratado.' };
      await guardar('eventos', obj, clase === 'simulacro' ? 'Simulacro guardado' : 'Capacitación guardada');
    }, ev ? { borrar: async () => { await borrar('eventos', ev.id, 'Eliminado'); } } : null);
  }

  /* ---------- Eventos propios del calendario (reuniones, visitas, trámites…) ---------- */
  const TIPOS_AGENDA = ['Reunión', 'Visita a cliente', 'Junta interna', 'Trámite o gestión', 'Entrega', 'Personal', 'Otro'];
  const agendaLista = () => DB.agenda || [];
  const horaAgenda = a => a.todoDia ? 'Todo el día' : (a.hora || '') + (a.horaFin ? '–' + a.horaFin : '') + ' h';
  function formAgenda(a, fechaSugerida) {
    const clientes = (DB.clientes || []).slice().sort((x, y) => nombreCli(x).localeCompare(nombreCli(y)));
    const campos = [
      { k: 'titulo', t: 'Evento', req: true, ancho: true, ayuda: 'Por ejemplo: Reunión con el administrador, entrega de PIPC, junta de equipo.' },
      { k: 'tipo', t: 'Tipo', tipo: 'select', opciones: TIPOS_AGENDA },
      { k: 'fecha', t: 'Fecha', tipo: 'date', req: true },
      { k: 'todoDia', t: 'Todo el día (sin hora)', tipo: 'check', ancho: true },
      { k: 'hora', t: 'Hora de inicio', tipo: 'time' },
      { k: 'horaFin', t: 'Hora de término', tipo: 'time' },
      { k: 'lugar', t: 'Lugar', ancho: true },
      { k: 'responsable', t: 'Quién asiste', lista: listaResponsables() },
      { k: 'clienteId', t: 'Cliente (opcional)', tipo: 'select', opciones: [{ v: '', t: '— Ninguno —' }].concat(clientes.map(c => ({ v: c.id, t: nombreCli(c) }))) },
      { k: 'notas', t: 'Notas', tipo: 'textarea', ancho: true }
    ];
    const val = a || { fecha: fechaSugerida || hoyISO(), hora: '10:00', horaFin: '11:00', tipo: 'Reunión', responsable: (Datos.usuario() || {}).nombre || '' };
    formulario((a ? 'Editar evento' : 'Nuevo evento') + ' del calendario', campos, val, async d => {
      if (!d.todoDia && !d.hora) return { error: 'Indique la hora de inicio o marque «Todo el día».' };
      if (!d.todoDia && d.horaFin && d.horaFin <= d.hora) return { error: 'La hora de término debe ser después de la de inicio.' };
      if (d.todoDia) { d.hora = ''; d.horaFin = ''; }
      await guardar('agenda', Object.assign({}, a || {}, d), a ? 'Evento actualizado' : 'Evento agregado al calendario');
    }, Object.assign({
      alAbrir: () => {
        const ajustar = () => { const t = $('#f_todoDia').checked; ['hora', 'horaFin'].forEach(k => { $('#f_' + k).closest('.campo').hidden = t; }); };
        $('#f_todoDia').addEventListener('change', ajustar); ajustar();
      }
    }, a ? { borrar: async () => { await borrar('agenda', a.id, 'Evento eliminado'); }, borrarPregunta: '¿Eliminar el evento «' + a.titulo + '» del calendario?' } : {}));
  }
  function htmlAgendaFila(a) {
    const cl = a.clienteId ? porId('clientes', a.clienteId) : null;
    return '<div class="fila clic" data-acc="agenda" data-id="' + a.id + '"><div style="width:6px;align-self:stretch;border-radius:3px;background:var(--morado)"></div>' +
      '<div class="crece"><b>' + esc(a.titulo) + '</b> <span class="etiqueta" style="background:var(--morado)">' + esc(a.tipo || 'Evento') + '</span>' +
      '<div class="sub">' + esc(fechaLarga(a.fecha)) + ', ' + esc(horaAgenda(a)) + (a.lugar ? ' · ' + esc(a.lugar) : '') + (cl ? ' · ' + esc(nombreCli(cl)) : '') + (a.responsable ? ' · Asiste: ' + esc(a.responsable) : '') + '</div>' +
      (a.notas ? '<div class="sub" style="white-space:pre-line;margin-top:3px">' + esc(a.notas.length > 200 ? a.notas.slice(0, 200) + '…' : a.notas) + '</div>' : '') + '</div></div>';
  }

  /* ======================= Vistas ======================= */
  const RUTAS = {
    panel: vistaPanel, clientes: vistaClientes, cliente: vistaCliente, inmueble: vistaInmueble, servicio: vistaServicio,
    calendario: vistaCalendario, avisos: vistaAvisos, pagos: vistaPagos, ajustes: vistaAjustes, tareas: vistaTareas, actividades: vistaActividades, actividad: vistaActividad,
    capacitaciones: vistaCapacitaciones, curso: vistaCurso, presupuestos: vistaPresupuestos, presupuesto: vistaPresupuesto, formatos: vistaFormatos
  };
  function ruta() { const p = (location.hash || '#/panel').slice(2).split('/'); return { nombre: RUTAS[p[0]] ? p[0] : 'panel', id: p[1] }; }

  function pintar() {
    if (!DB) return;
    const r = ruta();
    document.querySelectorAll('#menu a').forEach(a => a.classList.toggle('activo', a.dataset.ruta === r.nombre || (r.nombre === 'cliente' || r.nombre === 'inmueble' || r.nombre === 'servicio') && a.dataset.ruta === 'clientes' || r.nombre === 'curso' && a.dataset.ruta === 'capacitaciones' || r.nombre === 'presupuesto' && a.dataset.ruta === 'presupuestos' || r.nombre === 'actividad' && a.dataset.ruta === 'actividades'));
    $('#menuPagos').hidden = !Datos.esDirectora();
    $('#menuTareas').hidden = !Datos.esDirectora();
    const nTar = tareasPorHacer().length, bt = $('#burbujaTareas'); bt.textContent = nTar; bt.hidden = !nTar;
    const avisos = calcularAvisos(DB, hoyISO(), Datos.esDirectora());
    const nUrg = avisos.filter(a => a.nivel !== 'azul').length + avisosWhatsApp(DB).length;
    const b = $('#burbujaAvisos'); b.textContent = nUrg; b.hidden = !nUrg;
    const scroll = window.scrollY;
    if (r.nombre !== 'actividades' && r.nombre !== 'actividad') estado.enAct = false;
    const html = RUTAS[r.nombre](r.id);
    const nAct = novedadesAct().length, ba = $('#burbujaAct'); ba.textContent = nAct; ba.hidden = !nAct;
    ponerHtml($('#principal'), html);
    if (pintar._ultima === location.hash) window.scrollTo(0, scroll); else window.scrollTo(0, 0);
    pintar._ultima = location.hash;
  }
  /**
   * Cambia el contenido sin quitar de la página el campo que tiene el cursor
   * (si se quitara, en el celular se cierra el teclado y se pierde lo que se escribe).
   */
  function ponerHtml(caja, html) {
    const act = document.activeElement;
    if (!act || !act.id || act === document.body || !caja.contains(act) || !/^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName)) { caja.innerHTML = html; return; }
    const nueva = document.createElement('div'); nueva.innerHTML = html;
    const gemelo = nueva.querySelector('#' + CSS.escape(act.id));
    const cadena = []; for (let x = act; x && x !== caja; x = x.parentNode) cadena.unshift(x);
    const cadenaN = []; for (let x = gemelo; x && x !== nueva; x = x.parentNode) cadenaN.unshift(x);
    if (!gemelo || cadena.length !== cadenaN.length || cadena.some((x, k) => x.tagName !== cadenaN[k].tagName)) { caja.innerHTML = html; return; }
    let viejo = caja, nuevo = nueva;
    cadena.forEach((vivo, k) => {
      const par = cadenaN[k];
      // quita lo viejo alrededor del camino y pone lo nuevo en el mismo orden
      Array.from(viejo.childNodes).forEach(n => { if (n !== vivo) viejo.removeChild(n); });
      let antes = true;
      Array.from(nuevo.childNodes).forEach(n => {
        if (n === par) { antes = false; return; }
        if (antes) viejo.insertBefore(n, vivo); else viejo.appendChild(n);
      });
      if (vivo !== act) { Array.from(vivo.attributes).forEach(a => { if (!par.hasAttribute(a.name)) vivo.removeAttribute(a.name); }); Array.from(par.attributes).forEach(a => { if (vivo.getAttribute(a.name) !== a.value) vivo.setAttribute(a.name, a.value); }); }
      viejo = vivo; nuevo = par;
    });
  }
  function titulo(t) { $('#titulo').textContent = t; document.title = t + ' · Cerebro Grupo VIME'; }

  function htmlAviso(a) {
    return '<div class="aviso-it ' + a.nivel + '" data-acc="ir" data-h="#/servicio/' + a.servicioId + '"><div><b>' + esc(a.titulo) + (a.para === 'directora' ? '<span class="privado">PRIVADO</span>' : '') + '</b><span>' + esc(a.detalle) + '</span></div></div>';
  }
  function htmlWhatsApp(lista) {
    if (!lista.length) return '<div class="vacio">No hay avisos de simulacro para enviar hoy.</div>';
    return lista.map(ev => {
      const s = servicio(ev.servicioId) || {}; const { i } = cadena(s);
      return '<div class="fila"><div class="crece"><b>' + esc(quienEvento(ev)) + '</b><div class="sub">' + esc(tituloEvento(ev)) + ' · ' + esc(fechaLarga(ev.fecha)) + ', ' + esc(ev.hora) + ' h · ' + esc(i.contactoNombre || 'sin contacto') + '</div></div>' +
        (i.contactoTel ? '<button class="btn wa chico" data-acc="whatsapp" data-id="' + ev.id + '">WhatsApp</button>' : '<span class="sub">Falta teléfono</span>') +
        '<button class="btn sec chico" data-acc="avisoHecho" data-id="' + ev.id + '" title="Marcar como enviado">✓</button></div>';
    }).join('');
  }
  /** Enlace que abre el documento en el visor de la app (no lo descarga). */
  function enlaceDoc(d, etiqueta) {
    return '<a href="#" data-acc="verDoc" data-id="' + d.id + '" class="etiqueta borde" style="color:var(--azul)" title="Ver ' + esc(d.nombre) + '">' + (etiqueta || ((/\.pdf$/i.test(d.nombre) ? '📄 ' : /\.(jpe?g|png|webp|heic)$/i.test(d.nombre) ? '🖼 ' : /\.docx?$/i.test(d.nombre) ? '📝 ' : '🔗 ') + esc(d.nombre))) + '</a>';
  }
  function htmlEventoFila(ev, conQuien, sinDocs) {
    const hecho = (ev.etapas || {})[ev.clase === 'simulacro' ? 'ejecucion' : 'impartida'];
    const guiones = sinDocs ? [] : DB.documentos.filter(d => d.eventoId === ev.id && d.categoria === 'guion');
    return '<div class="fila clic" data-acc="evento" data-id="' + ev.id + '"><div style="width:6px;align-self:stretch;border-radius:3px;background:' + (ev.clase === 'simulacro' ? 'var(--naranja)' : 'var(--azul)') + '"></div>' +
      '<div class="crece"><b>' + esc(tituloEvento(ev)) + '</b>' + (ev.cancelado ? ' <span class="etiqueta" style="background:#999">Cancelado</span>' : hecho ? ' <span class="etiqueta" style="background:var(--verde)">Realizado</span>' : '') +
      '<div class="sub">' + (conQuien ? esc(quienEvento(ev)) + ' · ' : '') + esc(fechaLarga(ev.fecha)) + ', ' + esc(ev.hora) + ' h' + (ev.cargaHoraria ? ' · ' + ev.cargaHoraria + ' h' : '') + ' · Atiende: ' + esc(ev.responsable || '—') + '</div>' +
      (ev.temario ? '<div class="sub" style="white-space:pre-line;margin-top:3px"><b>Temario:</b> ' + esc(ev.temario.length > 220 ? ev.temario.slice(0, 220) + '…' : ev.temario) + '</div>' : '') +
      (ev.clase === 'simulacro' && !sinDocs && (tieneGuion(ev) || guiones.length) ? '<div style="margin-top:4px">' + (tieneGuion(ev) ? '<a href="#" data-acc="verGuion" data-id="' + ev.id + '" class="etiqueta borde" style="color:var(--azul)">📄 Guion y cronología</a> ' : '') + guiones.map(d => enlaceDoc(d)).join(' ') + '</div>' : '') + '</div></div>';
  }

  function vistaPanel() {
    titulo('Panel');
    const hoy = hoyISO(), anio = estado.ejercicio;
    const serv = DB.servicios.filter(s => +s.ejercicio === anio && !s.archivado);
    const avisos = calcularAvisos(DB, hoy, Datos.esDirectora());
    const wa = avisosWhatsApp(DB, hoy);
    const prox = DB.eventos.filter(e => !e.cancelado && e.fecha >= hoy && e.fecha <= sumarDias(hoy, 14)).map(e => ({ k: e.fecha + e.hora, h: htmlEventoFila(e, true) }))
      .concat(agendaLista().filter(x => x.fecha >= hoy && x.fecha <= sumarDias(hoy, 14)).map(x => ({ k: x.fecha + (x.hora || '00:00'), h: htmlAgendaFila(x) })))
      .sort((a, b) => a.k.localeCompare(b.k));
    const u = Datos.usuario();
    return '<h2 style="margin-bottom:14px">Buen día, ' + esc(u.nombre) + '</h2>' +
      '<div class="kpis">' +
      '<div class="kpi"><b>' + DB.clientes.length + '</b><span>Clientes</span></div>' +
      '<div class="kpi"><b>' + DB.inmuebles.length + '</b><span>Inmuebles</span></div>' +
      '<div class="kpi"><b>' + serv.length + '</b><span>Servicios ' + anio + '</span></div>' +
      '<div class="kpi"><b>' + promedio(serv.map(avance)) + '%</b><span>Avance promedio ' + anio + '</span></div></div>' +
      '<div class="rejilla dos"><div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Avisos de simulacro para enviar por WhatsApp</h3><span class="sub">2 días hábiles antes</span></div>' + htmlWhatsApp(wa) + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Atención requerida</h3><a href="#/avisos">Ver todos</a></div>' +
      (avisos.length ? avisos.slice(0, 8).map(htmlAviso).join('') : '<div class="vacio">Sin pendientes urgentes.</div>') + '</div></div>' +
      '<div>' + htmlTareasPanel() + htmlActPanel() + '<div class="tarjeta"><div class="tarjeta-cab"><h3>Próximos 14 días</h3><a href="#/calendario">Calendario</a></div>' +
      (prox.length ? '<div class="lista">' + prox.map(x => x.h).join('') + '</div>' : '<div class="vacio">No hay eventos programados.</div>') + '</div></div></div>';
  }

  function htmlTareasPanel() {
    if (!Datos.esDirectora() || !DB.tareas) return '';
    const hoy = hoyISO(), deHoy = DB.tareas.filter(t => t.fecha === hoy), porHacer = ordenarTareas(tareasPorHacer());
    const hechas = deHoy.filter(t => t.hecha).length;
    return '<div class="tarjeta" style="border-top:3px solid var(--dorado)"><div class="tarjeta-cab"><h3>Mis tareas de hoy <span class="privado">PRIVADO</span></h3><a href="#/tareas">Abrir tareas</a></div>' +
      (deHoy.length ? '<div class="sub" style="margin-bottom:4px">' + hechas + ' de ' + deHoy.length + ' realizada' + (deHoy.length === 1 ? '' : 's') + '</div>' : '') +
      (porHacer.length ? porHacer.slice(0, 8).map(t => htmlTarea(t, { compacto: true })).join('') + (porHacer.length > 8 ? '<div class="sub" style="margin-top:6px">y ' + (porHacer.length - 8) + ' más…</div>' : '')
        : '<div class="vacio">' + (deHoy.length ? '✓ Todas las tareas de hoy están realizadas.' : 'Sin tareas para hoy. <a href="#/tareas">Agregar</a>') + '</div>') + '</div>';
  }

  function vistaAvisos() {
    titulo('Avisos');
    const avisos = calcularAvisos(DB, hoyISO(), Datos.esDirectora());
    const pend = DB.pendientes.filter(p => !p.entregado);
    const actVenc = actLista().filter(a => !a.realizada && a.fechaLimite && a.fechaLimite <= sumarDias(hoyISO(), 3)).sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite));
    return (actVenc.length ? '<div class="tarjeta" style="border-top:3px solid var(--rojo)"><div class="tarjeta-cab"><h3>Actividades del equipo vencidas o por vencer</h3><a href="#/actividades">Ver todas</a></div>' + actVenc.map(htmlActFila).join('') + '</div>' : '') +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>WhatsApp a clientes: avisos de simulacro</h3></div>' + htmlWhatsApp(avisosWhatsApp(DB)) + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Plazos, pendientes y seguimiento</h3><span class="sub">' + avisos.length + ' avisos</span></div>' +
      (avisos.length ? avisos.map(htmlAviso).join('') : '<div class="vacio">Todo al día.</div>') + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Documentos pendientes de entrega por los clientes</h3></div>' +
      (pend.length ? '<div class="envoltura-tabla"><table class="tabla"><thead><tr><th>Documento</th><th>Cliente · inmueble</th><th>Servicio</th><th>Fecha límite</th></tr></thead><tbody>' +
        pend.sort((a, b) => String(a.fechaLimite || '9').localeCompare(String(b.fechaLimite || '9'))).map(p => { const s = servicio(p.servicioId) || {}; const { i, c } = cadena(s); return '<tr class="clic" data-acc="ir" data-h="#/servicio/' + s.id + '"><td>' + esc(p.descripcion) + '</td><td>' + esc(nombreCli(c) + ' · ' + (i.nombreComercial || '')) + '</td><td>' + (s.tipo ? etiquetaTipo(s.tipo) : '') + '</td><td>' + esc(fechaCorta(p.fechaLimite) || '—') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<div class="vacio">Ningún documento pendiente.</div>') + '</div>';
  }

  function vistaClientes() {
    titulo('Clientes');
    const f = estado.filtroClientes.toLowerCase();
    const lista = DB.clientes.filter(c => !f || [c.razonSocial, c.nombreComercial, c.rfc].concat(DB.inmuebles.filter(i => i.clienteId === c.id).map(i => i.nombreComercial + ' ' + (i.razonSocial || '') + ' ' + (i.rfc || ''))).join(' ').toLowerCase().includes(f))
      .sort((a, b) => nombreCli(a).localeCompare(nombreCli(b)));
    const rep = gruposRepetidos();
    return (rep.length ? '<div class="tarjeta" style="border-left:4px solid var(--ambar)"><h3>Clientes registrados más de una vez (' + rep.length + ')</h3><p class="sub">Tienen el mismo RFC o la misma razón social. Abra uno y use «Unir aquí» para dejar un solo registro con todos sus establecimientos.</p>' +
      rep.map(g => '<div class="fila clic" data-acc="ir" data-h="#/cliente/' + g[0].id + '"><div class="crece"><b>' + esc(nombreCli(g[0])) + '</b><div class="sub">' + g.length + ' registros · ' + g.map(c => DB.inmuebles.filter(i => i.clienteId === c.id).length + ' establecimiento(s)').join(' + ') + '</div></div><span class="btn sec chico">Revisar</span></div>').join('') + '</div>' : '') +
      '<div class="tarjeta"><div class="tarjeta-cab"><input class="buscador" id="buscarCliente" placeholder="Buscar cliente, RFC o inmueble…" value="' + esc(estado.filtroClientes) + '"><div style="display:flex;gap:8px;flex-wrap:wrap">' + (Datos.esDirectora() ? '<button class="btn sec" data-acc="importarClientes">⬆ Importar lista de Excel</button>' : '') + '<button class="btn" data-acc="nuevoCliente">+ Nuevo cliente</button></div></div>' +
      '<div class="lista">' + (lista.length ? lista.map(c => {
        const inms = DB.inmuebles.filter(i => i.clienteId === c.id);
        const serv = DB.servicios.filter(s => inms.some(i => i.id === s.inmuebleId) && +s.ejercicio === estado.ejercicio);
        const tipos = Array.from(new Set(serv.map(s => s.tipo)));
        const av = promedio(serv.map(avance));
        return '<div class="fila clic" data-acc="ir" data-h="#/cliente/' + c.id + '"><div class="crece"><b>' + esc(nombreCli(c)) + '</b>' + (duplicadosDe(c).length ? ' <span class="etiqueta" style="background:var(--ambar)">Repetido</span>' : '') + '<div class="sub">' + esc(c.razonSocial) + (c.rfc ? ' · ' + esc(c.rfc) : '') + '</div>' +
          '<div class="sub" style="margin-top:3px">🏢 ' + (inms.length ? inms.map(i => esc(i.nombreComercial)).join(' · ') : '<i>Sin establecimientos</i>') + '</div><div class="chips" style="margin-top:5px">' + tipos.map(etiquetaTipo).join('') + '</div></div>' +
          '<div style="width:130px">' + barra(av) + '</div><div class="avance-num">' + av + '%</div></div>';
      }).join('') : '<div class="vacio">No hay clientes' + (f ? ' que coincidan' : '') + '.</div>') + '</div></div>';
  }

  function vistaCliente(id) {
    const c = porId('clientes', id); if (!c) return '<div class="vacio">Cliente no encontrado.</div>';
    titulo(nombreCli(c));
    const inms = DB.inmuebles.filter(i => i.clienteId === id).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial));
    const dups = duplicadosDe(c);
    return '<div class="migas"><a href="#/clientes">Clientes</a> › ' + esc(nombreCli(c)) + '</div>' +
      (dups.length ? '<div class="tarjeta" style="border-left:4px solid var(--ambar)"><h3>Este cliente está registrado más de una vez</h3><p class="sub">Una los registros para tener una sola vista con todos sus establecimientos.</p>' +
        dups.map(o => '<div class="fila"><div class="crece"><b>' + esc(nombreCli(o)) + '</b><div class="sub">' + esc(o.razonSocial || '') + (o.rfc ? ' · ' + esc(o.rfc) : '') + ' · ' + DB.inmuebles.filter(i => i.clienteId === o.id).map(i => esc(i.nombreComercial)).join(', ') + '</div></div><button class="btn acento chico" data-acc="unirCliente" data-id="' + c.id + '" data-o="' + o.id + '">Unir aquí</button></div>').join('') + '</div>' : '') +
      '<div class="tarjeta"><div class="tarjeta-cab"><h2>' + esc(nombreCli(c)) + '</h2><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn acento chico" data-acc="reporteAvance" data-id="' + id + '">📄 Reporte de avance</button><button class="btn sec chico" data-acc="editarCliente" data-id="' + id + '">Editar</button></div></div>' +
      '<div class="datos"><div class="dato"><small>Razón social</small><div>' + esc(c.razonSocial) + '</div></div><div class="dato"><small>RFC</small><div>' + esc(c.rfc || '—') + '</div></div>' +
      (c.notas ? '<div class="dato" style="grid-column:1/-1"><small>Notas</small><div>' + esc(c.notas) + '</div></div>' : '') + '</div></div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Inmuebles y establecimientos (' + inms.length + ')</h3><button class="btn" data-acc="nuevoInmueble" data-id="' + id + '">+ Agregar establecimiento</button></div><div class="lista">' +
      (inms.length ? inms.map(i => {
        const serv = DB.servicios.filter(s => s.inmuebleId === i.id && +s.ejercicio === estado.ejercicio);
        const av = promedio(serv.map(avance));
        return '<div class="fila clic" data-acc="ir" data-h="#/inmueble/' + i.id + '"><div class="crece"><b>' + esc(i.nombreComercial) + '</b> <span class="etiqueta borde" style="color:' + (i.riesgo === 'alto' ? 'var(--rojo)' : i.riesgo ? 'var(--verde)' : 'var(--ambar)') + '">Riesgo ' + esc(i.riesgo || 'por definir') + '</span><div class="sub">' + esc(i.direccion || '') + '</div><div class="chips" style="margin-top:5px">' + serv.map(s => etiquetaTipo(s.tipo)).join('') + '</div></div><div style="width:120px">' + barra(av) + '</div><div class="avance-num">' + av + '%</div></div>';
      }).join('') : '<div class="vacio">Agregue el primer establecimiento de este cliente.</div>') + '</div></div>' + htmlFormatosCliente(c);
  }

  function selectorEjercicio() {
    const anios = Array.from(new Set(DB.servicios.map(s => +s.ejercicio).concat([+hoyISO().slice(0, 4), +hoyISO().slice(0, 4) + 1]))).sort();
    return '<select id="selEjercicio" class="buscador" style="min-width:0">' + anios.map(a => '<option' + (a === estado.ejercicio ? ' selected' : '') + '>' + a + '</option>').join('') + '</select>';
  }

  function vistaInmueble(id) {
    const i = porId('inmuebles', id); if (!i) return '<div class="vacio">Inmueble no encontrado.</div>';
    const c = cliente(i.clienteId);
    titulo(i.nombreComercial);
    const serv = DB.servicios.filter(s => s.inmuebleId === id && +s.ejercicio === estado.ejercicio).sort((a, b) => ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo));
    const num = n => (n === '' || n == null) ? '—' : (+n).toLocaleString('es-MX');
    return '<div class="migas"><a href="#/clientes">Clientes</a> › <a href="#/cliente/' + c.id + '">' + esc(nombreCli(c)) + '</a> › ' + esc(i.nombreComercial) + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h2>' + esc(i.nombreComercial) + '</h2><button class="btn sec chico" data-acc="editarInmueble" data-id="' + id + '">Editar</button></div><div class="datos">' +
      (i.razonSocial ? [['Razón social', i.razonSocial]] : []).concat(i.rfc ? [['RFC', i.rfc]] : [], [['Dirección', i.direccion], ['NRPC', i.nrpc || 'No aplica'], ['Tipo de riesgo', i.riesgo === 'alto' ? 'Alto' : i.riesgo ? 'Ordinario' : 'Por definir'], ['m² de superficie', num(i.m2Superficie)], ['m² de construcción', num(i.m2Construccion)], ['Aforo', num(i.aforo)], ['Contacto', i.contactoNombre], ['Teléfono', i.contactoTel]])
        .map(x => '<div class="dato"><small>' + x[0] + '</small><div>' + esc(x[1] || '—') + '</div></div>').join('') + '</div></div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Servicios contratados · ejercicio ' + selectorEjercicio() + '</h3><div style="display:flex;gap:8px;flex-wrap:wrap">' +
      (serv.length ? '<button class="btn sec chico" data-acc="copiarEjercicio" data-id="' + id + '">Copiar al ejercicio ' + (estado.ejercicio + 1) + '</button>' : '') +
      '<button class="btn" data-acc="nuevoServicio" data-id="' + id + '">+ Contratar servicio</button></div></div><div class="lista">' +
      (serv.length ? serv.map(s => { const av = avance(s); return '<div class="fila clic" data-acc="ir" data-h="#/servicio/' + s.id + '">' + etiquetaTipo(s.tipo) + '<div class="crece"><b>' + esc(nombreServicio(s)) + '</b><div class="sub">' + esc(estadoServicio(s, DB.eventos)) + resumenServicio(s) + '</div></div><div style="width:120px">' + barra(av) + '</div><div class="avance-num">' + av + '%</div></div>'; }).join('')
        : '<div class="vacio">Sin servicios en el ejercicio ' + estado.ejercicio + '.</div>') + '</div></div>';
  }
  function resumenServicio(s) {
    const d = s.datos || {};
    if (s.tipo === 'PIPC') { const r = resolucionesPIPC(s); return r.length ? ' · ' + r.map(x => RESULTADOS_PIPC[x.tipo]).join(' → ') : ''; }
    if (s.tipo === 'SIMULACROS' || s.tipo === 'CAPACITACIONES') { const n = DB.eventos.filter(e => e.servicioId === s.id && !e.cancelado).length; return ' · ' + n + ' programado' + (n === 1 ? '' : 's') + (s.tipo === 'SIMULACROS' ? ' de ' + (d.numSimulacros || 1) : (d.numCursos ? ' de ' + d.numCursos : '')); }
    return '';
  }

  function vistaServicio(id) {
    const s = servicio(id); if (!s) return '<div class="vacio">Servicio no encontrado.</div>';
    const { i, c } = cadena(s);
    titulo(cortoServicio(s) + ' · ' + i.nombreComercial);
    const av = avance(s);
    const pest = [['etapas', 'Avance'], ['documentos', 'Documentos'], ['pendientes', 'Pendientes del cliente'], ['notas', 'Bitácora de notas']];
    if (Datos.esDirectora()) pest.push(['pagos', 'Pagos 🔒']);
    if (!pest.some(p => p[0] === estado.pestanaServicio)) estado.pestanaServicio = 'etapas';
    const cuerpo = { etapas: tabEtapas, documentos: tabDocumentos, pendientes: tabPendientes, notas: tabNotas, pagos: tabPagos }[estado.pestanaServicio](s);
    return '<div class="migas"><a href="#/clientes">Clientes</a> › <a href="#/cliente/' + c.id + '">' + esc(nombreCli(c)) + '</a> › <a href="#/inmueble/' + i.id + '">' + esc(i.nombreComercial) + '</a> › ' + esc(cortoServicio(s)) + ' ' + s.ejercicio + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><div>' + etiquetaTipo(s.tipo) + ' <span class="etiqueta borde" style="color:var(--marino)">Ejercicio ' + s.ejercicio + '</span><h2 style="margin-top:8px">' + esc(nombreServicio(s)) + '</h2><div class="sub">' + esc(nombreCli(c)) + ' · ' + esc(i.nombreComercial) + '</div></div>' +
      '<button class="btn sec chico" data-acc="editarServicio" data-id="' + id + '">Editar</button></div>' +
      '<div style="display:flex;align-items:center;gap:12px"><div style="flex:1">' + barra(av) + '</div><div class="avance-num" style="font-size:18px">' + av + '%</div></div>' +
      ((s.datos || {}).descripcion ? '<p class="sub" style="margin:10px 0 0">' + esc(s.datos.descripcion) + '</p>' : '') + '</div>' +
      '<div class="pestanas">' + pest.map(p => '<button data-acc="pestana" data-p="' + p[0] + '" class="' + (p[0] === estado.pestanaServicio ? 'activa' : '') + '">' + p[1] + '</button>').join('') + '</div>' + cuerpo;
  }

  function htmlEtapas(obj, etapas, col) {
    return etapas.map(e => {
      const hecha = !e.na && etapaHecha(obj, e);
      const f = (obj.etapas || {})[e.k] || '';
      const bloqueada = e.auto || e.espera || e.na;
      return '<div class="etapa' + (hecha ? ' hecha' : '') + (e.espera || e.na ? ' espera' : '') + '"><input type="checkbox" data-cambio="etapa" data-col="' + col + '" data-id="' + obj.id + '" data-k="' + e.k + '"' + (hecha ? ' checked' : '') + (bloqueada ? ' disabled' : '') + '>' +
        '<span class="txt">' + esc(e.t) + (e.espera ? ' <span class="sub">(cuando la autoridad emita APROBADO)</span>' : '') + (e.auto ? ' <span class="sub">(se marca en el historial de resoluciones)</span>' : '') + '</span>' +
        (e.opcional ? '<select data-cambio="etapaAplica" data-id="' + obj.id + '" data-k="' + e.k + '" title="Indique si esta etapa aplica" style="font:inherit;font-size:13px;border:1px solid #CDD5DF;border-radius:6px;padding:3px 6px"><option value="si">Aplica</option><option value="no"' + (e.na ? ' selected' : '') + '>No aplica</option></select>' : '') +
        (!e.auto && hecha ? '<input type="date" value="' + f + '" data-cambio="etapaFecha" data-col="' + col + '" data-id="' + obj.id + '" data-k="' + e.k + '" title="Fecha en que se cumplió">' : '') + '</div>';
    }).join('');
  }

  function tabEtapas(s) {
    let h = '';
    const et = etapasServicio(s);
    if (TIPOS_AVANCE_LIBRE.indexOf(s.tipo) >= 0) {
      const d = s.datos || {};
      h += '<div class="tarjeta"><h3>Avance de atención y cumplimiento</h3><div class="datos" style="margin-bottom:12px"><div class="dato"><small>Servicio</small><div>' + esc((s.tipo === 'OTRO' ? d.nombreOtro : d.servicioStps) || '—') + '</div></div></div>' +
        '<div style="display:flex;align-items:center;gap:14px"><input type="range" min="0" max="100" step="5" value="' + (+d.avance || 0) + '" data-cambio="avanceStps" data-id="' + s.id + '" style="flex:1;accent-color:var(--marino)"><b class="avance-num" id="numStps" style="font-size:18px">' + (+d.avance || 0) + '%</b></div>' +
        '<p class="sub">Mueva la barra para registrar el avance y deje el detalle en la bitácora de notas.</p></div>';
      return h;
    }
    h += '<div class="tarjeta"><h3>Etapas</h3>' + htmlEtapas(s, et, 'servicios') + '</div>';
    if (s.tipo === 'PIPC') h += tarjetaResolucionPIPC(s);
    if (s.tipo === 'SIMULACROS' || s.tipo === 'CAPACITACIONES') {
      const evs = DB.eventos.filter(e => e.servicioId === s.id).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
      const esSim = s.tipo === 'SIMULACROS';
      const n = esSim ? (+(s.datos || {}).numSimulacros || 1) : (+(s.datos || {}).numCursos || 0);
      h += '<div class="tarjeta"><div class="tarjeta-cab"><h3>' + (esSim ? 'Simulacros' : 'Capacitaciones') + ' (' + evs.filter(e => !e.cancelado).length + (n ? ' de ' + n : '') + ')</h3><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" data-acc="importarPrograma" data-id="' + s.id + '">📄 Importar programa (PDF o Word)</button><button class="btn acento" data-acc="nuevoEvento" data-id="' + s.id + '">+ Programar ' + (esSim ? 'simulacro' : 'capacitación') + '</button></div></div>' +
        (evs.length ? evs.map(ev => '<div style="border:1px solid var(--gris-claro);border-radius:8px;padding:4px 12px;margin-bottom:10px">' + htmlEventoFila(ev, false, true) + (ev.cancelado ? '' : htmlEtapas(ev, etapasEvento(ev), 'eventos')) +
          (ev.clase !== 'simulacro' && !ev.cancelado ? (() => { const cu = (DB.cursos || []).find(x => x.eventoId === ev.id); const n = cu ? (cu.participantes || []).length : 0, f = cu ? (cu.participantes || []).filter(p => p.folio).length : 0;
            return '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0 2px"><span class="sub" style="font-weight:600">Participantes y constancias:</span>' + (cu ? '<span class="etiqueta" style="background:' + (n && f === n ? 'var(--verde)' : 'var(--azul)') + '">' + n + ' participante' + (n === 1 ? '' : 's') + ' · ' + f + ' constancia' + (f === 1 ? '' : 's') + '</span>' : '<span class="sub">sin lista</span>') +
              '<button class="btn sec chico" data-acc="constanciasEvento" data-id="' + ev.id + '">🎓 ' + (cu ? 'Abrir' : 'Crear lista') + '</button></div>'; })() : '') +
          (ev.clase === 'simulacro' && !ev.cancelado ? '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0 2px"><span class="sub" style="font-weight:600">Guion y cronología:</span>' +
            (tieneGuion(ev) ? '<span class="etiqueta" style="background:var(--verde)">' + (ev.guion.cronologia || []).filter(c => !c.fase).length + ' actividades</span>' : '<span class="sub">sin capturar</span>') +
            '<button class="btn sec chico" data-acc="verGuion" data-id="' + ev.id + '">👁 Ver</button><button class="btn sec chico" data-acc="editarGuion" data-id="' + ev.id + '">✎ Editar</button></div>' +
            htmlDocsMini(s, { eventoId: ev.id, categoria: 'guion' }, 'Archivos del guion') : '') +
          (ev.clase === 'simulacro' && !ev.cancelado && ev.fecha >= hoyISO() ? '<div class="etapa"><span class="txt sub">Aviso al cliente: ' + (ev.avisoEnviado ? 'enviado el ' + esc(fechaCorta(ev.avisoEnviado)) : 'se envía el ' + esc(fechaCorta(fechaAviso(ev)))) + '</span><button class="btn wa chico" data-acc="whatsapp" data-id="' + ev.id + '">WhatsApp</button></div>' : '') + '</div>').join('')
          : '<div class="vacio">Aún no hay fechas programadas.</div>') + '</div>';
    }
    return h;
  }

  const COLOR_RES = { no_aprobado: 'var(--rojo)', condicionado: 'var(--ambar)', aprobado: 'var(--verde)' };
  function docsDe(s, filtro) { return DB.documentos.filter(d => d.servicioId === s.id && Object.keys(filtro).every(k => (d[k] || '') === filtro[k])); }
  function htmlDocsMini(s, filtro, etiqueta) {
    const docs = docsDe(s, filtro);
    const attrs = ' data-id="' + s.id + '" data-ev="' + esc(filtro.eventoId || '') + '" data-res="' + esc(filtro.resolucionId || '') + '" data-cat="' + esc(filtro.categoria || '') + '" data-esc="' + esc(filtro.escritoMes || '') + '" data-tit="' + esc(etiqueta) + '"';
    return '<div style="margin:6px 0 4px"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="sub" style="font-weight:600">' + esc(etiqueta) + ':</span>' +
      (docs.length ? docs.map(d => enlaceDoc(d)).join('') : '<span class="sub">sin archivos</span>') +
      '<button class="btn sec chico" data-acc="docRes" data-modo="archivo"' + attrs + '>⬆ Subir</button><button class="btn sec chico" data-acc="docRes" data-modo="enlace"' + attrs + '>🔗 Enlace</button></div></div>';
  }

  function tarjetaResolucionPIPC(s) {
    const et = s.etapas || {};
    if (!et.entregaAcuse && !et.ingreso) return '<div class="tarjeta"><h3>Resoluciones de la autoridad</h3><div class="vacio">Se registran después de ingresar el PIPC.</div></div>';
    const resols = resolucionesPIPC(s);
    const hayAprobado = resols.some(r => r.tipo === 'aprobado');
    let h = '<div class="tarjeta"><div class="tarjeta-cab"><h3>Resoluciones de la autoridad (historial)</h3>' +
      (hayAprobado ? '' : '<button class="btn acento" data-acc="nuevaResolucion" data-id="' + s.id + '">+ Registrar resolución</button>') + '</div>' +
      (resols.length ? '' : '<div class="vacio">Aún no hay resolución. Cuando la autoridad notifique NO APROBADO, CONDICIONADO o APROBADO, regístrela aquí con su oficio.</div>');
    resols.forEach((r, n) => {
      const ultima = n === resols.length - 1;
      h += '<div style="border:1px solid var(--gris-claro);border-left:5px solid ' + COLOR_RES[r.tipo] + ';border-radius:8px;padding:10px 14px;margin-bottom:12px">' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="sub">' + (n + 1) + '.</span><span class="etiqueta" style="background:' + COLOR_RES[r.tipo] + '">' + RESULTADOS_PIPC[r.tipo] + '</span>' +
        '<b>Notificada el ' + esc(fechaCorta(r.fecha) || '—') + '</b>' + (r.oficio ? '<span class="sub">Oficio ' + esc(r.oficio) + '</span>' : '') + (ultima ? '<span class="etiqueta borde" style="color:var(--marino)">Vigente</span>' : '') +
        '<span style="margin-left:auto"><button class="btn-icono" data-acc="editarResolucion" data-id="' + s.id + '" data-r="' + r.id + '" title="Editar">✎</button></span></div>' +
        (r.nota ? '<div class="sub" style="margin:6px 0">' + esc(r.nota) + '</div>' : '') +
        htmlDocsMini(s, { resolucionId: r.id, categoria: 'oficio' }, 'Oficio de resolución');
      if (r.tipo === 'no_aprobado') {
        const lim = plazoSubsanar(r), dias = lim ? difDias(hoyISO(), lim) : 0;
        h += '<div style="background:var(--fondo);border-radius:8px;padding:8px 12px;margin-top:8px"><b style="color:var(--marino)">Cumplimiento de observaciones</b>' +
          (lim ? '<div class="sub">Plazo de 20 días hábiles: vence el <b>' + esc(fechaLarga(lim)) + '</b>' + (r.subsanado ? '' : dias < 0 ? ' · <b style="color:var(--rojo)">VENCIDO</b>' : ' · faltan ' + dias + ' días naturales') + '</div>' : '') +
          '<div class="etapa' + (r.subsanado ? ' hecha' : '') + '" style="border:0"><input type="checkbox" data-cambio="resCampo" data-campo="subsanado" data-id="' + s.id + '" data-r="' + r.id + '"' + (r.subsanado ? ' checked' : '') + '><span class="txt">Observaciones subsanadas y presentadas a la autoridad</span>' +
          (r.subsanado ? '<input type="date" value="' + esc(r.subsanado) + '" data-cambio="resFecha" data-campo="subsanado" data-id="' + s.id + '" data-r="' + r.id + '">' : '') + '</div>' +
          htmlDocsMini(s, { resolucionId: r.id, categoria: 'cumplimiento' }, 'Evidencia del cumplimiento') + '</div>';
      }
      if (r.tipo === 'condicionado') {
        const escs = (r.escritos || []).slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
        h += '<div style="background:var(--fondo);border-radius:8px;padding:8px 12px;margin-top:8px"><div class="tarjeta-cab" style="margin-bottom:4px"><b style="color:var(--marino)">Escritos mensuales de avance (días 1 a 5 de cada mes)</b>' +
          (r.cumplido ? '' : '<button class="btn chico" data-acc="nuevoEscrito" data-id="' + s.id + '" data-r="' + r.id + '">+ Registrar escrito</button>') + '</div>' +
          (escs.length ? escs.map(x => {
            const mes = x.fecha.slice(0, 7);
            return '<div style="border-bottom:1px dashed var(--gris-claro);padding:4px 0"><div style="display:flex;align-items:center;gap:8px"><b style="text-transform:capitalize">' + esc(MESES[+mes.slice(5) - 1]) + ' ' + mes.slice(0, 4) + '</b><span class="sub">presentado el ' + esc(fechaCorta(x.fecha)) + (x.nota ? ' · ' + esc(x.nota) : '') + '</span><button class="btn-icono" style="margin-left:auto" data-acc="borrarEscrito" data-id="' + s.id + '" data-r="' + r.id + '" data-f="' + x.fecha + '" title="Quitar">✕</button></div>' +
              htmlDocsMini(s, { resolucionId: r.id, categoria: 'escrito', escritoMes: mes }, 'Acuse del escrito') + '</div>';
          }).join('') : '<div class="sub">Aún no se registran escritos.</div>') +
          '<div class="etapa' + (r.cumplido ? ' hecha' : '') + '" style="border:0;margin-top:6px"><input type="checkbox" data-cambio="resCampo" data-campo="cumplido" data-id="' + s.id + '" data-r="' + r.id + '"' + (r.cumplido ? ' checked' : '') + '><span class="txt">Condicionantes cumplidas en su totalidad</span>' +
          (r.cumplido ? '<input type="date" value="' + esc(r.cumplido) + '" data-cambio="resFecha" data-campo="cumplido" data-id="' + s.id + '" data-r="' + r.id + '">' : '') + '</div>' +
          htmlDocsMini(s, { resolucionId: r.id, categoria: 'cumplimiento' }, 'Evidencia del cumplimiento') + '</div>';
      }
      if (r.tipo === 'aprobado') h += '<div class="sub" style="margin-top:6px">' + (et.entregaAprobado ? 'Entregado al cliente el ' + esc(fechaCorta(et.entregaAprobado)) + '.' : 'Pendiente: entregar el APROBADO al cliente (márquelo en Etapas).') + '</div>';
      h += '</div>';
    });
    const u = resols[resols.length - 1];
    if (u && !hayAprobado) h += '<p class="sub">' + (u.tipo === 'no_aprobado' ? 'Cuando la autoridad responda a las observaciones, registre la nueva resolución (CONDICIONADO o APROBADO). El NO APROBADO queda en el historial.' : 'Cuando la autoridad emita el APROBADO, regístrelo como nueva resolución. El CONDICIONADO queda en el historial.') + '</p>';
    return h + '</div>';
  }

  function guardarResoluciones(s, lista, msg) {
    const d = Object.assign({}, s.datos, { resoluciones: lista });
    delete d.resultado; delete d.fechaNotificacion; delete d.escritos;
    return guardar('servicios', Object.assign({}, s, { datos: d }), msg);
  }
  function formResolucion(s, r) {
    const lista = resolucionesPIPC(s);
    const ult = lista[lista.length - 1];
    formulario(r ? 'Editar resolución' : 'Registrar resolución de la autoridad', [
      { k: 'tipo', t: 'Resolución', tipo: 'select', req: true, opciones: [{ v: 'no_aprobado', t: 'NO APROBADO' }, { v: 'condicionado', t: 'CONDICIONADO' }, { v: 'aprobado', t: 'APROBADO' }] },
      { k: 'fecha', t: 'Fecha de notificación', tipo: 'date', req: true, ayuda: 'En un NO APROBADO, desde esta fecha corren los 20 días hábiles.' },
      { k: 'oficio', t: 'Número de oficio o folio' },
      { k: 'nota', t: 'Observaciones o condicionantes', tipo: 'textarea', ancho: true }
    ], r || { tipo: ult ? (ult.tipo === 'no_aprobado' ? 'condicionado' : 'aprobado') : 'no_aprobado', fecha: hoyISO() }, async v => {
      if (!r && ult && ult.fecha > v.fecha) return { error: 'La fecha es anterior a la última resolución registrada (' + fechaCorta(ult.fecha) + ').' };
      const nueva = Object.assign({ id: Datos.nuevoId('rsl'), escritos: [] }, r || {}, v);
      await guardarResoluciones(s, r ? lista.map(x => x.id === r.id ? nueva : x) : lista.concat([nueva]), 'Resolución ' + RESULTADOS_PIPC[v.tipo] + ' registrada');
    }, r ? {
      borrar: async () => {
        if (docsDe(s, { resolucionId: r.id }).length) { toast('Primero quite los documentos de esta resolución (pestaña Documentos).', true); return; }
        await guardarResoluciones(servicio(s.id), lista.filter(x => x.id !== r.id), 'Resolución eliminada');
      },
      borrarPregunta: '¿Eliminar esta resolución del historial? No se puede deshacer.'
    } : null);
  }
  function cambiarResolucion(sid, rid, cambios, msg) {
    const s = servicio(sid);
    return guardarResoluciones(s, resolucionesPIPC(s).map(x => x.id === rid ? Object.assign({}, x, cambios) : x), msg);
  }

  function etiquetaDocRes(s, d) {
    if (d.categoria === 'programa') return ' · <span class="etiqueta" style="background:var(--dorado)">Programa anual</span>';
    if (!d.resolucionId) return '';
    const r = resolucionesPIPC(s).find(x => x.id === d.resolucionId);
    const cat = { oficio: 'Oficio de resolución', cumplimiento: 'Evidencia del cumplimiento', escrito: 'Acuse del escrito ' + (d.escritoMes ? MESES[+d.escritoMes.slice(5) - 1] : '') }[d.categoria] || '';
    return r ? ' · <span class="etiqueta" style="background:' + COLOR_RES[r.tipo] + '">' + RESULTADOS_PIPC[r.tipo] + '</span> ' + esc(cat) : '';
  }
  function tabDocumentos(s) {
    const docs = DB.documentos.filter(d => d.servicioId === s.id).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const evs = DB.eventos.filter(e => e.servicioId === s.id);
    return '<div class="tarjeta"><div class="tarjeta-cab"><h3>Evidencias y documentos</h3><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-acc="subirDoc" data-id="' + s.id + '">⬆ Subir PDF o foto</button><button class="btn sec" data-acc="enlaceDoc" data-id="' + s.id + '">🔗 Agregar enlace de Drive</button></div></div>' +
      (Datos.MODO_PRUEBA ? '<p class="sub">Versión de prueba: los archivos de más de 1.5 MB solo se ven mientras esta pestaña esté abierta. En la versión real todo se guarda en Google Drive.</p>' : '') +
      '<p class="sub">Toque un documento para verlo. Solo se descarga si usted pulsa «Descargar».</p>' +
      (docs.length ? '<div class="lista">' + docs.map(d => { const ev = evs.find(e => e.id === d.eventoId); return '<div class="fila clic" data-acc="verDoc" data-id="' + d.id + '"><span style="font-size:20px">' + (/\.(jpe?g|png|webp|heic)$/i.test(d.nombre) ? '🖼' : /\.pdf$/i.test(d.nombre) ? '📄' : /\.docx?$/i.test(d.nombre) ? '📝' : '🔗') + '</span><div class="crece"><b style="color:var(--azul)">' + esc(d.nombre) + '</b><div class="sub">' + esc(fechaCorta(d.fecha)) + ' · ' + esc(d.autor || '') + (ev ? ' · ' + esc(tituloEvento(ev)) + ' ' + esc(fechaCorta(ev.fecha)) : '') + etiquetaDocRes(s, d) + '</div></div><button class="btn-icono" data-acc="borrarDoc" data-id="' + d.id + '" title="Quitar">✕</button></div>'; }).join('') + '</div>' : '<div class="vacio">Sin documentos todavía.</div>') + '</div>';
  }
  function tabPendientes(s) {
    const ps = DB.pendientes.filter(p => p.servicioId === s.id).sort((a, b) => (a.entregado ? 1 : 0) - (b.entregado ? 1 : 0) || String(a.fechaLimite || '9').localeCompare(String(b.fechaLimite || '9')));
    return '<div class="tarjeta"><div class="tarjeta-cab"><h3>Documentos que debe entregar el cliente</h3><button class="btn" data-acc="nuevoPendiente" data-id="' + s.id + '">+ Agregar</button></div>' +
      (ps.length ? ps.map(p => '<div class="etapa' + (p.entregado ? ' hecha' : '') + '"><input type="checkbox" data-cambio="pendiente" data-id="' + p.id + '"' + (p.entregado ? ' checked' : '') + '><span class="txt clic" data-acc="editarPendiente" data-id="' + p.id + '">' + esc(p.descripcion) + '<br><span class="sub">' + (p.entregado ? 'Entregado el ' + esc(fechaCorta(p.entregado)) : p.fechaLimite ? 'Fecha límite: ' + esc(fechaCorta(p.fechaLimite)) : 'Sin fecha límite') + '</span></span></div>').join('') : '<div class="vacio">Sin documentos pendientes.</div>') + '</div>';
  }
  function tabNotas(s) {
    const ns = DB.notas.filter(n => n.servicioId === s.id).sort((a, b) => String(b.creado || b.fecha).localeCompare(String(a.creado || a.fecha)));
    return '<div class="tarjeta"><h3>Bitácora de notas</h3><div class="campo"><textarea id="txtNota" rows="3" placeholder="Escriba una nota de seguimiento…"></textarea></div><div style="text-align:right;margin:8px 0 14px"><button class="btn" data-acc="agregarNota" data-id="' + s.id + '">Agregar nota</button></div>' +
      (ns.length ? ns.map(n => '<div class="nota"><small>' + esc(fechaCorta(n.fecha)) + ' · ' + esc(n.autor) + '</small><div>' + esc(n.texto).replace(/\n/g, '<br>') + '</div></div>').join('') : '<div class="vacio">Sin notas.</div>') + '</div>';
  }
  function tabPagos(s) {
    if (!DB.cobros) return '<div class="vacio">Cargando los pagos… (espere a que diga «Actualizado» arriba)</div>';
    const c = (DB.cobros || []).find(x => x.id === s.id) || { id: s.id, precio: 0, requiereFactura: false, movimientos: [] };
    const r = resumenCobro(c);
    const movs = (c.movimientos || []).slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    return '<div class="tarjeta"><div class="tarjeta-cab"><h3>Control de pagos <span class="privado">SOLO DIRECTORA</span></h3><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec chico" data-acc="editarServicio" data-id="' + s.id + '">Precio y factura</button><button class="btn chico" data-acc="nuevoMov" data-id="' + s.id + '" data-t="pago">+ Pago / anticipo</button>' + (r.requiereFactura ? '<button class="btn sec chico" data-acc="nuevoMov" data-id="' + s.id + '" data-t="factura">+ Factura emitida</button>' : '') + '</div></div>' +
      '<div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))"><div class="kpi"><b>' + dinero(r.precio) + '</b><span>Precio total</span></div><div class="kpi"><b>' + dinero(r.pagado) + '</b><span>Pagado</span></div><div class="kpi"><b>' + dinero(r.saldo) + '</b><span>Saldo</span></div>' +
      '<div class="kpi"><b>' + (r.requiereFactura ? dinero(r.facturado) : 'No') + '</b><span>' + (r.requiereFactura ? 'Facturado' + (r.porFacturar ? ' · por facturar ' + dinero(r.porFacturar) : '') : 'Requiere factura') + '</span></div></div>' +
      (movs.length ? '<div class="envoltura-tabla"><table class="tabla"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Folio / nota</th><th class="num">Monto</th><th></th></tr></thead><tbody>' + movs.map(m => '<tr><td>' + esc(fechaCorta(m.fecha)) + '</td><td>' + (m.tipo === 'pago' ? 'Pago / anticipo' : 'Factura emitida') + '</td><td>' + esc([m.folio, m.nota].filter(Boolean).join(' · ')) + '</td><td class="num">' + dinero(m.monto) + '</td><td><button class="btn-icono" data-acc="borrarMov" data-id="' + s.id + '" data-m="' + m.id + '">✕</button></td></tr>').join('') + '</tbody></table></div>' : '<div class="vacio">Sin movimientos.</div>') + '</div>';
  }

  /* ---------- Calendario ---------- */
  function vistaCalendario() {
    titulo('Calendario');
    const [a, m] = estado.calMes.split('-').map(Number);
    const primero = new Date(a, m - 1, 1, 12);
    const inicio = sumarDias(aISO(primero), -((primero.getDay() + 6) % 7)); // lunes
    const hoy = hoyISO();
    let celdas = '';
    for (let k = 0; k < 42; k++) {
      const f = sumarDias(inicio, k);
      if (k === 35 && f.slice(0, 7) !== estado.calMes) break;
      const evs = DB.eventos.filter(e => e.fecha === f && !e.cancelado).sort((x, y) => x.hora.localeCompare(y.hora));
      const ags = agendaLista().filter(x => x.fecha === f).sort((x, y) => String(x.hora || '').localeCompare(String(y.hora || '')));
      celdas += '<div class="dia' + (f.slice(0, 7) !== estado.calMes ? ' fuera' : '') + (!esHabil(f) ? ' inhabil' : '') + (f === hoy ? ' hoy' : '') + '" data-acc="dia" data-f="' + f + '"><div class="num">' + (+f.slice(8)) + '</div>' +
        evs.map(e => '<div class="ev ' + e.clase + ((e.etapas || {})[e.clase === 'simulacro' ? 'ejecucion' : 'impartida'] ? ' hecho' : '') + '" title="' + esc(e.hora + ' ' + tituloEvento(e) + ' · ' + quienEvento(e)) + '">' + esc(e.hora + ' ' + (cadena(servicio(e.servicioId) || {}).c.nombreComercial || '')) + '</div>').join('') +
        ags.map(x => '<div class="ev agenda" title="' + esc(horaAgenda(x) + ' ' + x.titulo) + '">' + esc((x.todoDia ? '' : x.hora + ' ') + x.titulo) + '</div>').join('') + '</div>';
    }
    return '<div class="tarjeta"><div class="tarjeta-cab"><div class="cal-cab"><button class="btn sec chico" data-acc="mes" data-d="-1">‹</button><h2>' + MESES[m - 1] + ' ' + a + '</h2><button class="btn sec chico" data-acc="mes" data-d="1">›</button><button class="btn sec chico" data-acc="mes" data-d="0">Hoy</button><button class="btn acento chico" data-acc="nuevoAgenda" title="Reunión, visita, trámite u otro evento">+ Evento</button></div>' +
      '<div class="leyenda"><span><i style="background:var(--naranja)"></i>Simulacro</span><span><i style="background:var(--azul)"></i>Capacitación</span><span><i style="background:var(--morado)"></i>Otro evento</span><span><i style="background:#FBF7EF;border:1px solid #E5D9BF"></i>Inhábil</span></div></div>' +
      '<div class="cal">' + ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => '<div class="dsem">' + d + '</div>').join('') + celdas + '</div>' +
      '<p class="sub" style="margin-top:10px">Reglas del equipo: máximo ' + LIMITES.simulacrosPorDia + ' simulacros por día sin empalmarse (cada uno ocupa ' + LIMITES.duracionSimulacroMin + ' min) y máximo ' + LIMITES.capacitacionesPorDia + ' capacitaciones por día sin empalmar horarios. Toque un día para ver el detalle, programar o agregar otro evento (reunión, visita, trámite…); estos no cuentan para esos límites.' + (Datos.MODO_PRUEBA ? '' : ' Todo se copia al calendario compartido de Google «Cerebro Grupo VIME».') + '</p></div>';
  }
  function abrirDia(f) {
    const evs = DB.eventos.filter(e => e.fecha === f).sort((x, y) => x.hora.localeCompare(y.hora));
    const prog = DB.servicios.filter(s => (s.tipo === 'SIMULACROS' || s.tipo === 'CAPACITACIONES') && +s.ejercicio === +f.slice(0, 4))
      .map(s => ({ s, n: (s.tipo === 'SIMULACROS' ? 'Simulacro · ' : 'Capacitación · ') + quienEvento({ servicioId: s.id }) })).sort((a, b) => a.n.localeCompare(b.n));
    const ags = agendaLista().filter(x => x.fecha === f).sort((x, y) => String(x.hora || '').localeCompare(String(y.hora || '')));
    abrirModal(fechaLarga(f), (!esHabil(f) ? '<p class="sub">Día inhábil (fin de semana o festivo oficial).</p>' : '') +
      (evs.length || ags.length ? '<div class="lista">' + evs.map(e => htmlEventoFila(e, true)).join('') + ags.map(htmlAgendaFila).join('') + '</div>' : '<div class="vacio">Sin eventos este día.</div>') +
      '<div style="margin-top:12px"><button class="btn sec" data-acc="nuevoAgenda" data-f="' + f + '">+ Otro evento en este día</button> <span class="sub">Reunión, visita, trámite…</span></div>' +
      (prog.length ? '<div class="campo" style="margin-top:14px"><label>Programar en este día</label><div style="display:flex;gap:8px"><select id="selProg" style="flex:1">' + prog.map(p => '<option value="' + p.s.id + '">' + esc(p.n) + '</option>').join('') + '</select><button class="btn acento" data-acc="programarDia" data-f="' + f + '">Programar</button></div><span class="ayuda">Solo aparecen los inmuebles con programa de simulacros o capacitaciones del ejercicio ' + f.slice(0, 4) + '.</span></div>' : ''));
  }

  /* ---------- Formatos llenados por cliente (Word y PDF) ---------- */
  const formatosLlenados = () => (DB.documentos || []).filter(d => d.categoria === 'formatoCliente');
  const formatosBase = () => (DB.documentos || []).filter(d => d.categoria === 'formatoGV' && /\.(pdf|docx)$/i.test(d.nombre)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  function htmlFormatosCliente(c) {
    const l = formatosLlenados().filter(d => d.clienteId === c.id).sort((a, b) => String(b.actualizado || '').localeCompare(String(a.actualizado || '')));
    return '<div class="tarjeta"><div class="tarjeta-cab"><h3>Formatos llenados (' + l.length + ')</h3><button class="btn sec" data-acc="llenarFormato" data-c="' + c.id + '">✎ Llenar un formato</button></div>' +
      (l.length ? '<div class="lista">' + l.map(d => {
        const i = d.inmuebleId ? porId('inmuebles', d.inmuebleId) : null;
        return '<div class="fila" style="flex-wrap:wrap"><span style="font-size:20px">' + (d.tipo === 'pdf' ? '📄' : '📝') + '</span><div class="crece clic" data-acc="editarFormatoCli" data-id="' + d.id + '" style="min-width:180px"><b style="color:var(--azul)">' + esc(d.nombre) + '</b>' +
          '<div class="sub">' + (i ? esc(i.nombreComercial) + ' · ' : '') + 'Guardado el ' + esc(fechaCorta(String(d.actualizado || d.fecha || '').slice(0, 10))) + (d.actualizadoPor ? ' por ' + esc(d.actualizadoPor) : '') + '</div></div>' +
          '<span style="display:flex;gap:4px"><button class="btn sec chico" data-acc="editarFormatoCli" data-id="' + d.id + '">✎ Editar</button><button class="btn chico" data-acc="pdfFormatoCli" data-id="' + d.id + '">⬇ PDF</button><button class="btn-icono" data-acc="borrarFormatoCli" data-id="' + d.id + '" title="Eliminar">✕</button></span></div>';
      }).join('') + '</div>' : '<div class="vacio">Ningún formato llenado. Use «✎ Llenar un formato».</div>') + '</div>';
  }
  /** Elegir formato, cliente y establecimiento; crea la copia del cliente y abre el editor. */
  function dialogoLlenar(baseId, clienteId) {
    const bases = formatosBase();
    if (!bases.length) { toast('Aún no hay formatos en PDF o Word. Súbalos en «Formatos Grupo VIME».', true); return; }
    const clientes = (DB.clientes || []).slice().sort((x, y) => nombreCli(x).localeCompare(nombreCli(y)));
    const opt = (v, t, sel) => '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(t) + '</option>';
    abrirModal('Llenar formato para un cliente', '<form class="form" id="formLlenar">' +
      '<div class="campo ancho"><label for="llBase">Formato *</label><select id="llBase">' + bases.map(b => opt(b.id, b.nombre.replace(/\.(pdf|docx)$/i, '') + ' (' + (/\.pdf$/i.test(b.nombre) ? 'PDF' : 'Word') + ')', b.id === baseId)).join('') + '</select></div>' +
      '<div class="campo ancho"><label for="llCli">Cliente *</label><select id="llCli">' + opt('', '— Elija el cliente —') + clientes.map(c => opt(c.id, nombreCli(c), c.id === clienteId)).join('') + '</select></div>' +
      '<div class="campo ancho"><label for="llInm">Establecimiento (opcional)</label><select id="llInm"></select></div>' +
      '<div class="campo ancho"><label for="llNom">Nombre del documento</label><input id="llNom" maxlength="150"><span class="ayuda">Así aparecerá en el expediente del cliente y en el PDF descargado.</span></div>' +
      '<div class="error-form" id="errLl" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn acento" type="submit">✎ Empezar a llenar</button></div></form>');
    let nomTocado = false;
    const poner = () => {
      const cid = $('#llCli').value, inms = (DB.inmuebles || []).filter(i => i.clienteId === cid);
      $('#llInm').innerHTML = opt('', inms.length ? '— Ninguno en particular —' : '— El cliente no tiene establecimientos —') + inms.map(i => opt(i.id, i.nombreComercial, inms.length === 1)).join('');
      if (!nomTocado) { const b = porId('documentos', $('#llBase').value) || {}; const c = porId('clientes', cid); const i = porId('inmuebles', $('#llInm').value); $('#llNom').value = String(b.nombre || '').replace(/\.(pdf|docx)$/i, '') + (c ? ' - ' + (i ? i.nombreComercial : nombreCli(c)) : ''); }
    };
    $('#llNom').addEventListener('input', () => { nomTocado = true; });
    ['#llBase', '#llCli', '#llInm'].forEach(k => $(k).addEventListener('change', e => { if (e.target.id === 'llCli') { const v = $('#llInm').value; poner(); $('#llInm').value = v && porId('inmuebles', v) && porId('inmuebles', v).clienteId === $('#llCli').value ? v : $('#llInm').value; } else if (!nomTocado) poner(); }));
    poner();
    $('#formLlenar').addEventListener('submit', async e => {
      e.preventDefault();
      const err = $('#errLl'), b = porId('documentos', $('#llBase').value), cid = $('#llCli').value, nombre = $('#llNom').value.trim();
      if (!cid) { err.textContent = 'Elija el cliente.'; err.hidden = false; return; }
      if (!nombre) { err.textContent = 'Escriba el nombre del documento.'; err.hidden = false; return; }
      const btn = e.submitter || $('#formLlenar button[type=submit]'); btn.disabled = true; btn.textContent = 'Creando…';
      try {
        const g = await Datos.guardar('documentos', { categoria: 'formatoCliente', clienteId: cid, inmuebleId: $('#llInm').value, baseId: b.id, baseNombre: b.nombre, tipo: /\.pdf$/i.test(b.nombre) ? 'pdf' : 'docx', nombre, autor: Datos.usuario().nombre, fecha: hoyISO() });
        DB = Datos.vista(); pintar();
        editorFormato(g.id, true);
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; btn.textContent = '✎ Empezar a llenar'; }
    });
  }
  /** Datos del cliente que se pueden insertar en el formato con un toque. */
  function datosParaFormato(d) {
    const c = porId('clientes', d.clienteId) || {}, i = d.inmuebleId ? (porId('inmuebles', d.inmuebleId) || {}) : {};
    return [
      ['Razón social', i.razonSocial || c.razonSocial], ['Nombre comercial', i.nombreComercial || c.nombreComercial], ['RFC', i.rfc || c.rfc],
      ['Establecimiento', i.nombreComercial], ['Dirección', i.direccion], ['NRPC', i.nrpc], ['Contacto', i.contactoNombre], ['Teléfono', i.contactoTel],
      ['Aforo', i.aforo ? String(i.aforo) : ''], ['m² de superficie', i.m2Superficie ? String(i.m2Superficie) : ''], ['m² de construcción', i.m2Construccion ? String(i.m2Construccion) : ''],
      ['Fecha de hoy', fechaLarga(hoyISO()).replace(/^\S+ /, '')], ['Ciudad y fecha', 'Cuernavaca, Morelos, a ' + fechaLarga(hoyISO()).replace(/^\S+ /, '')]
    ].filter(x => x[1]);
  }
  async function editorFormato(id, nuevo) {
    let d = porId('documentos', id); if (!d) return;
    const base = porId('documentos', d.baseId);
    const pdf = d.tipo === 'pdf', datosCli = datosParaFormato(d);
    abrirModal(d.nombre, '<div class="ef-barra">' +
      '<select id="efDato" title="Insertar un dato del cliente donde está el cursor"><option value="">＋ Insertar dato del cliente…</option>' + datosCli.map((x, k) => '<option value="' + k + '">' + esc(x[0]) + ': ' + esc(String(x[1]).slice(0, 40)) + '</option>').join('') + '</select>' +
      (pdf ? '<button type="button" class="btn sec chico" id="efTexto" title="Toque después el lugar de la hoja donde va el texto">＋ Texto</button><button type="button" class="btn sec chico" id="efMenos" title="Letra más chica (cuadro de texto seleccionado)">A−</button><button type="button" class="btn sec chico" id="efMas" title="Letra más grande (cuadro de texto seleccionado)">A+</button>' : '') +
      '<span class="crece"></span><span class="sub" id="efEstado"></span><button type="button" class="btn sec chico" id="efPdf" disabled>⬇ Descargar PDF</button><button type="button" class="btn chico" id="efGuardar" disabled>💾 Guardar</button></div>' +
      '<p class="ef-ayuda">' + (pdf ? 'Escriba en los campos amarillos (si el PDF los tiene) o use «＋ Texto» y toque el lugar de la hoja. Arrastre ✥ para mover un texto.' : 'Toque cualquier texto de la hoja para cambiarlo, como en Word. «Insertar dato del cliente» lo escribe donde está el cursor.') + '</p>' +
      '<div class="ef-principal' + (pdf ? '' : ' word') + '" id="efCaja"><div class="vacio" style="margin:auto">Abriendo el formato…</div></div>');
    const modal = document.querySelector('.modal'); modal.classList.add('ancha', 'editor');
    const caja = $('#efCaja'), est = $('#efEstado');
    let ed = null, sucio = false, ocupado = false;
    const marcar = () => { sucio = true; est.textContent = 'Cambios sin guardar'; };
    estado.antesDeCerrar = () => !sucio || confirm('Hay cambios sin guardar en «' + d.nombre + '». ¿Cerrar sin guardar?');
    estado.alCerrarModal = () => { if (ed) ed.cerrar(); };
    try {
      if (!base) throw new Error('El formato original ya no está en «Formatos Grupo VIME».');
      if (pdf) {
        const b = await Datos.obtenerArchivo(base); if (!b) throw new Error('No se pudo obtener el PDF original.');
        ed = await EditorFormatos.abrir(caja, { tipo: 'pdf', base: await b.arrayBuffer(), datos: d.llenado ? JSON.parse(d.llenado) : null, alCambiar: marcar });
        if (!ed.hayCampos && !(d.llenado && JSON.parse(d.llenado).textos.length)) est.textContent = 'Este PDF no tiene campos: use «＋ Texto»';
      } else {
        let html = null;
        if (d.driveId || d.url) { const b = await Datos.obtenerArchivo(d); if (b) html = await b.text(); }
        const b = html ? null : await Datos.obtenerArchivo(base);
        if (!html && !b) throw new Error('No se pudo obtener el Word original.');
        ed = await EditorFormatos.abrir(caja, { tipo: 'docx', base: b, html, alCambiar: marcar });
      }
    } catch (ex) { if (caja.isConnected) caja.innerHTML = '<div class="error-form" style="margin:12px">No se pudo abrir el formato: ' + esc(ex.message) + '</div>'; return; }
    if (!caja.isConnected) return;
    $('#efGuardar').disabled = false; $('#efPdf').disabled = false;
    $('#efDato').addEventListener('change', e => {
      const x = datosCli[+e.target.value]; e.target.value = ''; if (!x) return;
      if (!ed.insertar(x[1])) toast(pdf ? 'Primero toque el campo o cuadro de texto donde va el dato.' : 'Primero toque en la hoja el lugar donde va el dato.', true);
    });
    if (pdf) {
      $('#efTexto').addEventListener('click', () => { ed.colocarTexto(true); toast('Toque el lugar de la hoja donde va el texto'); });
      $('#efMenos').addEventListener('click', () => { if (!ed.tamano(-1)) toast('Primero toque un cuadro de texto.', true); });
      $('#efMas').addEventListener('click', () => { if (!ed.tamano(1)) toast('Primero toque un cuadro de texto.', true); });
    }
    async function guardarFormato() {
      if (ocupado) return false; ocupado = true;
      const btn = $('#efGuardar'); btn.disabled = true; btn.textContent = 'Guardando…';
      try {
        let cambios;
        if (pdf) cambios = { llenado: JSON.stringify(ed.datos()) };
        else {
          const nombreArch = d.nombre.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 120) + '.html';
          const cli = porId('clientes', d.clienteId) || {};
          const up = await Datos.subirArchivo(new File([ed.html()], nombreArch, { type: 'text/html' }), [nombreCli(cli), 'Formatos llenados'], d.driveId || '');
          cambios = { url: up.url, driveId: up.driveId || '' };
        }
        d = await guardar('documentos', Object.assign({}, porId('documentos', d.id) || d, cambios));
        sucio = false; est.textContent = 'Guardado ✓'; toast('Formato guardado en el expediente del cliente');
        return true;
      } catch (ex) { est.textContent = 'No se guardó'; return false; }
      finally { ocupado = false; if (btn.isConnected) { btn.disabled = false; btn.textContent = '💾 Guardar'; } }
    }
    $('#efGuardar').addEventListener('click', guardarFormato);
    $('#efPdf').addEventListener('click', async () => {
      const btn = $('#efPdf'); btn.disabled = true; btn.textContent = 'Generando PDF…';
      try {
        if (sucio && confirm('¿Guardar también los cambios en el expediente del cliente?')) await guardarFormato();
        descargar(await ed.pdf(), nombreArchivoPdf(d.nombre));
      } catch (ex) { toast('No se pudo generar el PDF: ' + ex.message, true); }
      finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = '⬇ Descargar PDF'; } }
    });
    if (nuevo && !est.textContent) est.textContent = 'Nuevo: llénelo y guarde';
  }
  const nombreArchivoPdf = n => String(n || 'formato').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 140) + '.pdf';
  async function pdfFormatoCli(id) {
    const d = porId('documentos', id); if (!d) return;
    const base = porId('documentos', d.baseId);
    try {
      sinc('Generando PDF…');
      if (!base) throw new Error('El formato original ya no está en «Formatos Grupo VIME».');
      let o;
      if (d.tipo === 'pdf') { const b = await Datos.obtenerArchivo(base); if (!b) throw new Error('No se pudo obtener el PDF original.'); o = { tipo: 'pdf', base: await b.arrayBuffer(), datos: d.llenado ? JSON.parse(d.llenado) : null }; }
      else {
        let html = null; if (d.driveId || d.url) { const b = await Datos.obtenerArchivo(d); if (b) html = await b.text(); }
        o = { tipo: 'docx', html, base: html ? null : await Datos.obtenerArchivo(base) };
        if (!o.html && !o.base) throw new Error('No se pudo obtener el Word original.');
      }
      descargar(await EditorFormatos.pdfDirecto(o), nombreArchivoPdf(d.nombre)); sinc('');
    } catch (ex) { sinc(''); toast('No se pudo generar el PDF: ' + ex.message, true); }
  }

  /* ---------- Actividades del equipo (todos las ven; avisos a todo el equipo) ---------- */
  const actLista = () => DB.actividades || [];
  const nombreAsignado = id => id === 'equipo' ? 'Todo el equipo' : ((USUARIOS.find(u => u.id === id) || {}).nombre || 'Sin asignar');
  const QUE_HIZO = { creada: 'creó la actividad', seguimiento: 'agregó un seguimiento', realizada: 'la marcó como realizada', reabierta: 'la marcó como NO realizada', editada: 'editó la actividad', evidencia: 'subió evidencia', asignada: 'la reasignó' };
  function eventoAct(tipo, texto) { const u = Datos.usuario() || {}; return { id: Datos.nuevoId('h'), f: new Date().toISOString(), quien: u.nombre || '', quienId: u.id || '', tipo, texto: texto || '' }; }
  const llaveVistoAct = () => 'cerebro_vime_visto_act_' + ((Datos.usuario() || {}).id || '');
  function vistoAct() {
    let v = ''; try { v = localStorage.getItem(llaveVistoAct()) || ''; } catch (e) { }
    if (!v) { v = new Date(Date.now() - 7 * 864e5).toISOString(); try { localStorage.setItem(llaveVistoAct(), v); } catch (e) { } } // la primera vez: lo de la última semana
    return v;
  }
  /** Lo que otras personas hicieron en las actividades y que yo aún no veo. */
  function novedadesAct() {
    const yo = (Datos.usuario() || {}).id, v = vistoAct();
    return actLista().flatMap(a => (a.historial || []).map(h => ({ a, h }))).filter(x => x.h.quienId !== yo && String(x.h.f) > v).sort((x, y) => String(y.h.f).localeCompare(String(x.h.f)));
  }
  function entrarAct() {
    if (!estado.enAct) { estado.actVistoAntes = vistoAct(); estado.enAct = true; }
    try { localStorage.setItem(llaveVistoAct(), new Date().toISOString()); } catch (e) { }
  }
  const fechaHoraCorta = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  function htmlActFila(a) {
    const hoy = hoyISO(), venc = !a.realizada && a.fechaLimite && a.fechaLimite < hoy, cl = a.clienteId ? porId('clientes', a.clienteId) : null;
    const nEv = (DB.documentos || []).filter(d => d.actividadId === a.id).length, nSeg = (a.historial || []).filter(h => h.tipo === 'seguimiento').length;
    return '<div class="etapa tarea' + (a.realizada ? ' hecha' : '') + '"><input type="checkbox" data-cambio="actHecha" data-id="' + a.id + '"' + (a.realizada ? ' checked' : '') + ' title="Realizada" aria-label="Realizada">' +
      '<span class="txt clic" data-acc="ir" data-h="#/actividad/' + a.id + '"><span class="tarea-txt">' + esc(a.titulo) + '</span>' +
      (venc ? ' <span class="etiqueta" style="background:var(--rojo)">Vencida</span>' : !a.realizada && a.fechaLimite === hoy ? ' <span class="etiqueta" style="background:var(--ambar)">Vence hoy</span>' : '') +
      '<br><span class="sub">👤 ' + esc(nombreAsignado(a.asignadoA)) + (a.fechaLimite ? ' · Límite: ' + esc(fechaCorta(a.fechaLimite)) : '') + (cl ? ' · ' + esc(nombreCli(cl)) : '') +
      (nEv ? ' · 📎 ' + nEv : '') + (nSeg ? ' · 💬 ' + nSeg : '') + (a.realizada ? ' · ✓ Realizada el ' + esc(fechaCorta(a.realizada)) + (a.realizadaPor ? ' por ' + esc(a.realizadaPor) : '') : '') + '</span></span></div>';
  }
  function htmlNovedad(x, antes) {
    const nuevo = x.h.quienId !== (Datos.usuario() || {}).id && String(x.h.f) > antes;
    return '<div class="fila clic" data-acc="ir" data-h="#/actividad/' + x.a.id + '"><div class="crece"><b>' + esc(x.h.quien) + '</b> ' + (QUE_HIZO[x.h.tipo] || 'actualizó') + ' <b>«' + esc(x.a.titulo) + '»</b>' +
      (x.h.texto ? '<div class="sub" style="white-space:pre-line">' + esc(x.h.texto.length > 160 ? x.h.texto.slice(0, 160) + '…' : x.h.texto) + '</div>' : '') + '<div class="sub">' + esc(fechaHoraCorta(x.h.f)) + '</div></div>' +
      (nuevo ? '<span class="etiqueta" style="background:var(--naranja)">NUEVO</span>' : '') + '</div>';
  }
  function vistaActividades() {
    titulo('Actividades del equipo'); entrarAct();
    const yo = (Datos.usuario() || {}).id, f = estado.filtroAct || 'pendientes';
    const todas = actLista(), pend = todas.filter(a => !a.realizada), hechas = todas.filter(a => a.realizada);
    let l = f === 'todas' ? todas : f === 'realizadas' ? hechas : pend;
    if (estado.actMias) l = l.filter(a => a.asignadoA === yo || a.asignadoA === 'equipo');
    l = l.slice().sort((a, b) => (a.realizada ? 1 : 0) - (b.realizada ? 1 : 0) || (a.realizada ? String(b.realizada).localeCompare(String(a.realizada)) : String(a.fechaLimite || '9').localeCompare(String(b.fechaLimite || '9'))));
    const feed = todas.flatMap(a => (a.historial || []).map(h => ({ a, h }))).sort((x, y) => String(y.h.f).localeCompare(String(x.h.f))).slice(0, 15);
    const pest = [['pendientes', 'Pendientes (' + pend.length + ')'], ['realizadas', 'Realizadas (' + hechas.length + ')'], ['todas', 'Todas']];
    return '<div class="rejilla dos"><div><div class="tarjeta"><div class="tarjeta-cab"><h2>Actividades del equipo</h2><button class="btn" data-acc="nuevaAct">+ Nueva actividad</button></div>' +
      '<div class="pestanas" style="margin-bottom:6px">' + pest.map(p => '<button data-acc="filtroAct" data-f="' + p[0] + '" class="' + (p[0] === f ? 'activa' : '') + '">' + p[1] + '</button>').join('') + '</div>' +
      '<label class="sub" style="display:flex;gap:6px;align-items:center;margin:4px 0 8px"><input type="checkbox" data-cambio="actMias"' + (estado.actMias ? ' checked' : '') + '> Solo las asignadas a mí</label>' +
      (l.length ? l.map(htmlActFila).join('') : '<div class="vacio">' + (f === 'realizadas' ? 'Aún no hay actividades realizadas.' : 'No hay actividades pendientes.') + '</div>') + '</div></div>' +
      '<div><div class="tarjeta"><div class="tarjeta-cab"><h3>Novedades del equipo</h3></div><p class="sub" style="margin-top:0">Cada actividad nueva, seguimiento y realización se avisa a todo el equipo aquí y por correo.</p>' +
      (feed.length ? '<div class="lista">' + feed.map(x => htmlNovedad(x, estado.actVistoAntes)).join('') + '</div>' : '<div class="vacio">Sin movimientos todavía.</div>') + '</div></div></div>';
  }
  function vistaActividad(id) {
    titulo('Actividad del equipo'); entrarAct();
    const a = porId('actividades', id);
    if (!a) return '<div class="vacio">Esta actividad ya no existe. <a href="#/actividades">Volver a Actividades</a></div>';
    const hoy = hoyISO(), venc = !a.realizada && a.fechaLimite && a.fechaLimite < hoy, cl = a.clienteId ? porId('clientes', a.clienteId) : null;
    const docs = (DB.documentos || []).filter(d => d.actividadId === a.id);
    const dato = (t, v) => v ? '<div class="dato"><small>' + t + '</small><div>' + v + '</div></div>' : '';
    return '<p style="margin:0 0 10px"><a href="#/actividades">← Actividades del equipo</a></p>' +
      '<div class="tarjeta" style="border-top:3px solid ' + (a.realizada ? 'var(--verde)' : venc ? 'var(--rojo)' : 'var(--ambar)') + '"><div class="tarjeta-cab"><h2>' + esc(a.titulo) + ' <span class="etiqueta" style="background:' + (a.realizada ? 'var(--verde)' : venc ? 'var(--rojo)' : 'var(--ambar)') + '">' + (a.realizada ? 'Realizada' : venc ? 'Vencida' : 'Pendiente') + '</span></h2>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec chico" data-acc="editarAct" data-id="' + a.id + '">Editar</button>' +
      (a.realizada ? '<button class="btn sec chico" data-acc="reabrirAct" data-id="' + a.id + '">Marcar como NO realizada</button>' : '<button class="btn chico" data-acc="realizarAct" data-id="' + a.id + '">✓ Marcar como realizada</button>') + '</div></div>' +
      '<div class="datos">' + dato('Asignada a', esc(nombreAsignado(a.asignadoA))) + dato('Fecha límite', a.fechaLimite ? esc(fechaLarga(a.fechaLimite)) : 'Sin fecha') +
      dato('Cliente', cl ? '<a href="#/cliente/' + cl.id + '">' + esc(nombreCli(cl)) + '</a>' : '') + dato('Creada por', esc((a.creadoPor || '') + (a.creado ? ' · ' + fechaHoraCorta(a.creado) : ''))) +
      dato('Realizada', a.realizada ? esc(fechaLarga(a.realizada) + (a.realizadaPor ? ' · ' + a.realizadaPor : '')) : '') + '</div>' +
      (a.descripcion ? '<p style="white-space:pre-line;margin:12px 0 0">' + esc(a.descripcion) + '</p>' : '') +
      (a.observaciones ? '<div style="margin-top:12px;background:var(--fondo);border-radius:8px;padding:10px 12px"><b>Observaciones</b><div style="white-space:pre-line">' + esc(a.observaciones) + '</div></div>' : '') + '</div>' +
      '<div class="rejilla dos"><div class="tarjeta"><div class="tarjeta-cab"><h3>Seguimiento</h3></div>' +
      '<div class="campo"><textarea id="txtSegAct" rows="3" placeholder="Escriba un avance, comentario o pendiente…"></textarea></div><div style="text-align:right;margin:8px 0 12px"><button class="btn" data-acc="segAct" data-id="' + a.id + '">Agregar seguimiento</button></div>' +
      ((a.historial || []).length ? '<div class="lista">' + a.historial.slice().reverse().map(h => '<div class="fila"><div class="crece"><b>' + esc(h.quien) + '</b> ' + (QUE_HIZO[h.tipo] || 'actualizó') + (h.texto ? '<div style="white-space:pre-line;margin-top:2px">' + esc(h.texto) + '</div>' : '') + '<div class="sub">' + esc(fechaHoraCorta(h.f)) + '</div></div></div>').join('') + '</div>' : '') + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Evidencias (' + docs.length + ')</h3><button class="btn sec chico" data-acc="evidAct" data-id="' + a.id + '">⬆ Subir evidencia</button></div>' +
      (docs.length ? '<div class="lista">' + docs.map(d => '<div class="fila"><div class="crece">' + enlaceDoc(d) + '<div class="sub">' + esc(fechaCorta(d.fecha)) + ' · ' + esc(d.autor || '') + '</div></div><button class="btn-icono" data-acc="borrarDoc" data-id="' + d.id + '" title="Quitar">✕</button></div>').join('') + '</div>' : '<div class="vacio">Sin evidencias. Suba fotos, PDF, Word o Excel.</div>') + '</div></div>';
  }
  function htmlActPanel() {
    const yo = (Datos.usuario() || {}).id, hoy = hoyISO();
    const mias = actLista().filter(a => !a.realizada && (a.asignadoA === yo || a.asignadoA === 'equipo')).sort((a, b) => String(a.fechaLimite || '9').localeCompare(String(b.fechaLimite || '9')));
    const nov = novedadesAct().length;
    return '<div class="tarjeta"><div class="tarjeta-cab"><h3>Mis actividades del equipo</h3><a href="#/actividades">' + (nov ? nov + ' novedad' + (nov === 1 ? '' : 'es') : 'Ver todas') + '</a></div>' +
      (mias.length ? mias.slice(0, 6).map(htmlActFila).join('') + (mias.length > 6 ? '<div class="sub" style="margin-top:6px">y ' + (mias.length - 6) + ' más…</div>' : '') : '<div class="vacio">No tiene actividades pendientes.' + (mias.length ? '' : '') + '</div>') + '</div>';
  }
  function formActividad(a) {
    const clientes = (DB.clientes || []).slice().sort((x, y) => nombreCli(x).localeCompare(nombreCli(y)));
    const campos = [
      { k: 'titulo', t: 'Actividad', req: true, ancho: true, ayuda: 'Por ejemplo: Entregar PIPC a Hotel Jardín, actualizar directorio de brigadas.' },
      { k: 'asignadoA', t: 'Persona asignada', tipo: 'select', req: true, opciones: USUARIOS.map(u => ({ v: u.id, t: u.nombre + ' (' + u.rol + ')' })).concat({ v: 'equipo', t: 'Todo el equipo' }) },
      { k: 'fechaLimite', t: 'Fecha límite', tipo: 'date' },
      { k: 'clienteId', t: 'Cliente (opcional)', tipo: 'select', opciones: [{ v: '', t: '— Ninguno —' }].concat(clientes.map(c => ({ v: c.id, t: nombreCli(c) }))), ancho: true },
      { k: 'descripcion', t: 'Descripción e instrucciones', tipo: 'textarea', ancho: true }
    ];
    const val = a || { asignadoA: (Datos.usuario() || {}).id, fechaLimite: '' };
    formulario(a ? 'Editar actividad' : 'Nueva actividad del equipo', campos, val, async d => {
      let ev;
      if (!a) ev = eventoAct('creada', 'Asignada a ' + nombreAsignado(d.asignadoA) + (d.fechaLimite ? ' · límite ' + fechaCorta(d.fechaLimite) : ''));
      else if (d.asignadoA !== a.asignadoA) ev = eventoAct('asignada', 'Ahora la tiene: ' + nombreAsignado(d.asignadoA));
      else {
        const cambios = [['titulo', 'actividad'], ['fechaLimite', 'fecha límite'], ['descripcion', 'descripción'], ['clienteId', 'cliente']].filter(x => String(d[x[0]] || '') !== String(a[x[0]] || '')).map(x => x[1]);
        if (!cambios.length) return;
        ev = eventoAct('editada', 'Cambió: ' + cambios.join(', ') + (d.fechaLimite !== a.fechaLimite && d.fechaLimite ? ' (nueva fecha límite ' + fechaCorta(d.fechaLimite) + ')' : ''));
      }
      const g = await guardar('actividades', Object.assign({ realizada: '', observaciones: '' }, a || {}, d, { historial: ((a && a.historial) || []).concat(ev) }), a ? 'Actividad actualizada · se avisó al equipo' : 'Actividad creada · se avisó al equipo');
      if (!a && g) location.hash = '#/actividad/' + g.id;
    }, a ? { borrar: async () => {
      for (const d of (DB.documentos || []).filter(x => x.actividadId === a.id)) await Datos.borrar('documentos', d.id);
      await borrar('actividades', a.id, 'Actividad eliminada'); location.hash = '#/actividades';
    }, borrarPregunta: '¿Eliminar la actividad «' + a.titulo + '» con su seguimiento? No se puede deshacer.' } : {});
  }
  /** Sube archivos como evidencia de la actividad. Devuelve cuántos se subieron. */
  async function subirEvidencias(a, archivos, avance) {
    let n = 0;
    for (const f of archivos) {
      if (avance) avance(++n, archivos.length);
      const up = await Datos.subirArchivo(f, ['Actividades del equipo', String(a.titulo).slice(0, 60)]);
      await Datos.guardar('documentos', { categoria: 'evidenciaActividad', actividadId: a.id, nombre: up.nombre, url: up.url, driveId: up.driveId || '', autor: Datos.usuario().nombre, fecha: hoyISO() });
    }
    DB = Datos.vista();
    return n;
  }
  function dialogoRealizada(a) {
    abrirModal('Marcar como realizada', '<form class="form" id="formReal"><div class="campo ancho"><label>Actividad</label><b>' + esc(a.titulo) + '</b></div>' +
      '<div class="campo ancho"><label for="realObs">Observaciones (opcional)</label><textarea id="realObs" rows="3" placeholder="Cómo se realizó, pendientes, comentarios…">' + esc(a.observaciones || '') + '</textarea></div>' +
      '<div class="campo ancho"><label for="realArch">Evidencia de su realización (opcional)</label><input type="file" id="realArch" multiple accept=".pdf,.docx,.xlsx,image/*"><span class="ayuda">Fotos, PDF, Word o Excel. Puede elegir varios.</span></div>' +
      '<div class="error-form" id="errReal" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn" type="submit">✓ Marcar como realizada</button></div></form>');
    let ocupado = false;
    $('#formReal').addEventListener('submit', async e => {
      e.preventDefault(); if (ocupado) return; ocupado = true;
      const btn = e.submitter || $('#formReal button[type=submit]'), obs = $('#realObs').value.trim(), archivos = Array.from($('#realArch').files);
      btn.disabled = true;
      try {
        const n = await subirEvidencias(a, archivos, (k, t) => { btn.textContent = 'Subiendo evidencia ' + k + ' de ' + t + '…'; });
        btn.textContent = 'Guardando…';
        const act = porId('actividades', a.id) || a;
        await guardar('actividades', Object.assign({}, act, { realizada: hoyISO(), realizadaPor: Datos.usuario().nombre, observaciones: obs, historial: (act.historial || []).concat(eventoAct('realizada', [obs, n ? n + ' evidencia(s) adjunta(s)' : ''].filter(Boolean).join('\n'))) }), 'Actividad realizada · se avisó al equipo');
        estado.antesDeCerrar = null; cerrarModal();
      } catch (ex) { const err = $('#errReal'); if (err) { err.textContent = ex.message; err.hidden = false; } btn.disabled = false; btn.textContent = '✓ Marcar como realizada'; refrescarDB(); }
      finally { ocupado = false; }
    });
  }
  async function reabrirAct(a) {
    const motivo = prompt('¿Por qué se marca como NO realizada? (opcional)', '');
    if (motivo === null) return;
    await guardar('actividades', Object.assign({}, a, { realizada: '', realizadaPor: '', historial: (a.historial || []).concat(eventoAct('reabierta', motivo.trim())) }), 'Actividad marcada como no realizada · se avisó al equipo').catch(() => { });
  }
  function dialogoEvidencia(a) {
    abrirModal('Subir evidencia', '<form class="form" id="formEvid"><div class="campo ancho"><label>Actividad</label><b>' + esc(a.titulo) + '</b></div>' +
      '<div class="campo ancho"><label for="evidArch">Archivos *</label><input type="file" id="evidArch" multiple accept=".pdf,.docx,.xlsx,image/*" required><span class="ayuda">Fotos, PDF, Word o Excel.</span></div>' +
      '<div class="campo ancho"><label for="evidNota">Nota (opcional)</label><input id="evidNota" maxlength="200"></div>' +
      '<div class="error-form" id="errEvid" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn" type="submit">⬆ Subir</button></div></form>');
    let ocupado = false;
    $('#formEvid').addEventListener('submit', async e => {
      e.preventDefault(); if (ocupado) return;
      const archivos = Array.from($('#evidArch').files); if (!archivos.length) return;
      ocupado = true; const btn = e.submitter || $('#formEvid button[type=submit]'); btn.disabled = true;
      try {
        await subirEvidencias(a, archivos, (k, t) => { btn.textContent = 'Subiendo ' + k + ' de ' + t + '…'; });
        const act = porId('actividades', a.id) || a, nota = $('#evidNota').value.trim();
        await guardar('actividades', Object.assign({}, act, { historial: (act.historial || []).concat(eventoAct('evidencia', archivos.map(f => f.name).join(', ') + (nota ? '\n' + nota : ''))) }), 'Evidencia subida · se avisó al equipo');
        cerrarModal();
      } catch (ex) { const err = $('#errEvid'); if (err) { err.textContent = ex.message; err.hidden = false; } btn.disabled = false; btn.textContent = '⬆ Subir'; refrescarDB(); }
      finally { ocupado = false; }
    });
  }

  /* ---------- Tareas (solo Directora) ---------- */
  /** Tareas sin realizar de hoy y de días anteriores. */
  function tareasPorHacer() { const hoy = hoyISO(); return Datos.esDirectora() && DB.tareas ? DB.tareas.filter(t => !t.hecha && t.fecha <= hoy) : []; }
  function ordenarTareas(l) { return l.slice().sort((a, b) => (a.hecha ? 1 : 0) - (b.hecha ? 1 : 0) || String(a.pendienteDesde || '9').localeCompare(String(b.pendienteDesde || '9')) || String(a.creado || '').localeCompare(String(b.creado || ''))); }
  function htmlTarea(t, opc) {
    opc = opc || {};
    const pend = t.pendienteDesde && !t.hecha ? ' <span class="etiqueta" style="background:var(--ambar)">Pendiente desde el ' + esc(fechaCorta(t.pendienteDesde)) + '</span>' : '';
    const atrasada = !t.hecha && t.fecha < hoyISO() ? ' <span class="etiqueta" style="background:var(--rojo)">Sin realizar · ' + esc(fechaCorta(t.fecha)) + '</span>' : '';
    return '<div class="etapa tarea' + (t.hecha ? ' hecha' : '') + '"><input type="checkbox" data-cambio="tarea" data-id="' + t.id + '"' + (t.hecha ? ' checked' : '') + ' title="Marcar como realizada" aria-label="Realizada">' +
      '<span class="txt"><span class="tarea-txt">' + esc(t.texto) + '</span>' + pend + atrasada +
      (t.hecha ? '<br><span class="sub">✓ Realizada' + (t.hecha !== t.fecha ? ' el ' + esc(fechaCorta(t.hecha)) : '') + '</span>' : '') +
      (t.notas ? '<br><span class="sub" style="white-space:pre-line">' + esc(t.notas) + '</span>' : '') + '</span>' +
      (opc.compacto ? '' : '<span class="tarea-botones">' +
        (t.hecha ? '' : opc.aHoy ? '<button class="btn sec chico" data-acc="tareaMover" data-id="' + t.id + '" data-a="hoy" title="Pasar a las tareas de hoy como pendiente">→ Hoy</button>'
          : '<button class="btn sec chico" data-acc="tareaMover" data-id="' + t.id + '" data-a="sig" title="Pasar al día siguiente como pendiente">→ Día siguiente</button>') +
        '<button class="btn-icono" data-acc="tareaEditar" data-id="' + t.id + '" title="Editar">✎</button><button class="btn-icono" data-acc="tareaBorrar" data-id="' + t.id + '" title="Eliminar">✕</button></span>') + '</div>';
  }
  const mayus = x => x.charAt(0).toUpperCase() + x.slice(1);
  function vistaTareas() {
    titulo('Tareas');
    if (!Datos.esDirectora()) return '<div class="vacio">Sección privada.</div>';
    if (!DB.tareas) return '<div class="vacio">Cargando sus tareas… (espere a que diga «Actualizado» arriba)</div>';
    const hoy = hoyISO(), dia = estado.diaTareas || hoy;
    const delDia = ordenarTareas(DB.tareas.filter(t => t.fecha === dia));
    const hechas = delDia.filter(t => t.hecha).length, sinHacer = delDia.length - hechas;
    const atrasadas = dia === hoy ? ordenarTareas(DB.tareas.filter(t => t.fecha < hoy && !t.hecha)).sort((a, b) => a.fecha.localeCompare(b.fecha)) : [];
    return (atrasadas.length ? '<div class="tarjeta" style="border-top:3px solid var(--rojo)"><div class="tarjeta-cab"><h3>Sin realizar de días anteriores (' + atrasadas.length + ')</h3><button class="btn acento chico" data-acc="tareasAHoy">→ Pasar todas a hoy</button></div>' +
        '<p class="sub" style="margin:0 0 6px">Márquelas si ya las hizo, páselas a hoy como pendientes o elimínelas.</p>' + atrasadas.map(t => htmlTarea(t, { aHoy: true })).join('') + '</div>' : '') +
      '<div class="tarjeta" style="border-top:3px solid var(--dorado)"><div class="tarjeta-cab"><div class="cal-cab"><button class="btn sec chico" data-acc="diaTareas" data-d="-1" title="Día anterior">‹</button><h2 style="text-transform:none">' + (dia === hoy ? 'Hoy' : esc(mayus(fechaLarga(dia).split(' de ' + dia.slice(0, 4))[0]))) + '</h2><button class="btn sec chico" data-acc="diaTareas" data-d="1" title="Día siguiente">›</button>' + (dia !== hoy ? '<button class="btn sec chico" data-acc="diaTareas" data-d="0">Hoy</button>' : '') + '</div><span class="privado">SOLO DIRECTORA</span></div>' +
      (dia === hoy ? '<p class="sub" style="margin:-4px 0 8px">' + esc(mayus(fechaLarga(dia))) + '</p>' : '') +
      '<form class="tarea-nueva" data-form="tarea"><input id="nuevaTarea" placeholder="Nueva tarea…" maxlength="300" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit">+ Agregar</button></form>' +
      (delDia.length ? '<div style="display:flex;align-items:center;gap:10px;margin:4px 0 6px"><div style="flex:1">' + barra(Math.round(hechas * 100 / delDia.length)) + '</div><span class="sub">' + hechas + ' de ' + delDia.length + ' realizada' + (delDia.length === 1 ? '' : 's') + '</span></div>' +
        delDia.map(t => htmlTarea(t)).join('') : '<div class="vacio">Sin tareas para este día. Escriba una arriba.</div>') +
      (sinHacer > 1 ? '<div style="margin-top:12px;text-align:right"><button class="btn sec chico" data-acc="tareasSiguiente">→ Pasar las ' + sinHacer + ' no realizadas al día siguiente</button></div>' : '') + '</div>';
  }
  async function agregarTarea() {
    const inp = $('#nuevaTarea'); if (!inp) return;
    const texto = inp.value.trim(); if (!texto) { inp.focus(); return; }
    if (!DB.tareas) { toast('Espere a que carguen sus tareas.', true); return; }
    inp.value = ''; // se puede escribir la siguiente mientras se guarda
    try { await guardar('tareas', { texto, fecha: estado.diaTareas || hoyISO(), hecha: '', notas: '' }); }
    catch (e) { const i = $('#nuevaTarea'); if (i && !i.value) i.value = texto; }
  }
  function tareaMovida(t, fecha) { return Object.assign({}, t, { fecha, pendienteDesde: t.pendienteDesde || t.fecha }); }
  async function guardarTareas(lista, msg) {
    try {
      sinc('Guardando…');
      for (const t of lista) await Datos.guardar('tareas', t);
      refrescarDB(); sinc(Datos.MODO_PRUEBA ? '' : 'Guardado'); toast(msg);
    } catch (e) { sinc(''); refrescarDB(); toast(e.message, true); }
  }
  function formTarea(t) {
    const campos = [
      { k: 'texto', t: 'Tarea', req: true, ancho: true },
      { k: 'fecha', t: 'Día', tipo: 'date', req: true },
      { k: 'notas', t: 'Notas (opcional)', tipo: 'textarea', ancho: true }
    ];
    formulario('Editar tarea', campos, t, async d => {
      if (!d.texto) return { error: 'Escriba la tarea.' };
      if (!d.fecha) return { error: 'Indique el día.' };
      await guardar('tareas', Object.assign({}, t, d), 'Tarea actualizada');
    }, { borrar: async () => { await borrar('tareas', t.id, 'Tarea eliminada'); }, borrarPregunta: '¿Eliminar la tarea «' + t.texto + '»?' });
  }

  /* ---------- Pagos ---------- */
  function vistaPagos() {
    titulo('Pagos');
    if (!Datos.esDirectora()) return '<div class="vacio">Sección privada.</div>';
    if (!DB.cobros) return '<div class="vacio">Cargando los pagos…</div>';
    const mes = estado.mesPagos;
    const filas = DB.cobros.map(c => { const s = servicio(c.id); if (!s) return null; const { i, c: cl } = cadena(s); return { c, s, i, cl, r: resumenCobro(c), av: avance(s) }; }).filter(Boolean);
    const movMes = []; filas.forEach(f => (f.c.movimientos || []).forEach(m => { if (String(m.fecha).slice(0, 7) === mes) movMes.push({ m, f }); }));
    const ingresos = movMes.filter(x => x.m.tipo === 'pago').reduce((a, x) => a + (+x.m.monto || 0), 0);
    const facturadoMes = movMes.filter(x => x.m.tipo === 'factura').reduce((a, x) => a + (+x.m.monto || 0), 0);
    const tot = k => filas.reduce((a, f) => a + f.r[k], 0);
    const porCliente = {};
    filas.forEach(f => { const k = f.cl.id; porCliente[k] = porCliente[k] || { cl: f.cl, precio: 0, pagado: 0, saldo: 0, porFacturar: 0 }; ['precio', 'pagado', 'saldo', 'porFacturar'].forEach(x => { porCliente[k][x] += f.r[x]; }); });
    const sinCobrar = filas.filter(f => f.av >= 100 && f.r.saldo > 0.009);
    const porFact = filas.filter(f => f.r.porFacturar > 0.009);
    const [a, m] = mes.split('-').map(Number);
    const tabla = (cab, cuerpo, pie) => '<div class="envoltura-tabla"><table class="tabla"><thead><tr>' + cab + '</tr></thead><tbody>' + cuerpo + '</tbody>' + (pie ? '<tfoot><tr>' + pie + '</tr></tfoot>' : '') + '</table></div>';
    const linkS = f => '<a href="#/servicio/' + f.s.id + '" data-acc="irPagos">' + esc(nombreCli(f.cl) + ' · ' + f.i.nombreComercial) + '</a>';
    return '<div class="tarjeta" style="border-top:3px solid var(--dorado)"><div class="tarjeta-cab"><h2>Control de pagos <span class="privado">PRIVADO</span></h2><div class="cal-cab"><button class="btn sec chico" data-acc="mesPagos" data-d="-1">‹</button><b style="min-width:130px;text-align:center;text-transform:capitalize">' + MESES[m - 1] + ' ' + a + '</b><button class="btn sec chico" data-acc="mesPagos" data-d="1">›</button></div></div>' +
      '<div class="kpis"><div class="kpi"><b>' + dinero(ingresos) + '</b><span>Ingresos del mes</span></div><div class="kpi"><b>' + dinero(facturadoMes) + '</b><span>Facturado en el mes</span></div><div class="kpi"><b>' + dinero(tot('saldo')) + '</b><span>Saldo total por cobrar</span></div><div class="kpi"><b>' + dinero(tot('porFacturar')) + '</b><span>Pagado sin facturar</span></div></div>' +
      (movMes.length ? tabla('<th>Fecha</th><th>Cliente · inmueble</th><th>Servicio</th><th>Movimiento</th><th class="num">Monto</th>', movMes.sort((x, y) => String(x.m.fecha).localeCompare(String(y.m.fecha))).map(x => '<tr><td>' + esc(fechaCorta(x.m.fecha)) + '</td><td>' + linkS(x.f) + '</td><td>' + etiquetaTipo(x.f.s.tipo) + '</td><td>' + (x.m.tipo === 'pago' ? 'Pago' : 'Factura ' + esc(x.m.folio || '')) + '</td><td class="num">' + dinero(x.m.monto) + '</td></tr>').join('')) : '<div class="vacio">Sin movimientos en este mes.</div>') + '</div>' +
      '<div class="rejilla dos"><div class="tarjeta"><h3>Servicios concluidos sin cobrar</h3>' + (sinCobrar.length ? tabla('<th>Cliente · inmueble</th><th>Servicio</th><th class="num">Saldo</th>', sinCobrar.map(f => '<tr><td>' + linkS(f) + '</td><td>' + etiquetaTipo(f.s.tipo) + '</td><td class="num">' + dinero(f.r.saldo) + '</td></tr>').join('')) : '<div class="vacio">Ninguno.</div>') + '</div>' +
      '<div class="tarjeta"><h3>Facturas pendientes de emitir</h3>' + (porFact.length ? tabla('<th>Cliente · inmueble</th><th>Servicio</th><th class="num">Por facturar</th>', porFact.map(f => '<tr><td>' + linkS(f) + '</td><td>' + etiquetaTipo(f.s.tipo) + '</td><td class="num">' + dinero(f.r.porFacturar) + '</td></tr>').join('')) : '<div class="vacio">Ninguna.</div>') + '</div></div>' +
      '<div class="tarjeta"><h3>Saldos por cliente</h3>' + tabla('<th>Cliente</th><th class="num">Contratado</th><th class="num">Pagado</th><th class="num">Saldo</th><th class="num">Por facturar</th>',
        Object.values(porCliente).sort((x, y) => y.saldo - x.saldo).map(x => '<tr class="clic" data-acc="ir" data-h="#/cliente/' + x.cl.id + '"><td>' + esc(nombreCli(x.cl)) + '</td><td class="num">' + dinero(x.precio) + '</td><td class="num">' + dinero(x.pagado) + '</td><td class="num">' + dinero(x.saldo) + '</td><td class="num">' + dinero(x.porFacturar) + '</td></tr>').join(''),
        '<td>Total</td><td class="num">' + dinero(tot('precio')) + '</td><td class="num">' + dinero(tot('pagado')) + '</td><td class="num">' + dinero(tot('saldo')) + '</td><td class="num">' + dinero(tot('porFacturar')) + '</td>') +
      '<p class="sub">Los servicios sin precio capturado no aparecen aquí. Capture el precio en cada servicio (botón Editar o pestaña «Pagos»).</p></div>';
  }

  /* ---------- Ajustes ---------- */
  function vistaAjustes() {
    titulo('Ajustes');
    return '<div class="tarjeta"><h3>Equipo</h3><div class="lista">' + USUARIOS.map(u => '<div class="fila"><div class="avatar">' + esc(u.nombre[0]) + '</div><div class="crece"><b>' + esc(u.nombre) + '</b><div class="sub">' + esc(u.rol) + ' · ' + esc(u.correo) + '</div></div>' + (u.pagos ? '<span class="privado">VE PAGOS</span>' : '') + '</div>').join('') + '</div></div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Responsables externos</h3><button class="btn chico" data-acc="nuevoResp">+ Agregar</button></div><p class="sub">Terceros que pueden atender simulacros o impartir capacitaciones (aparecen como sugerencia al programar).</p>' +
      ((DB.responsables || []).length ? DB.responsables.map(r => '<div class="fila"><div class="crece">' + esc(r.nombre) + '</div><button class="btn-icono" data-acc="borrarResp" data-id="' + r.id + '">✕</button></div>').join('') : '<div class="vacio">Ninguno.</div>') + '</div>' +
      tarjetaFirma() +
      '<div class="tarjeta"><h3>Días inhábiles considerados (' + estado.ejercicio + ')</h3><p class="sub">Sábados, domingos y días de descanso obligatorio de la Ley Federal del Trabajo:</p><div class="chips">' + festivos(estado.ejercicio).map(f => '<span class="etiqueta borde" style="color:var(--marino)">' + esc(fechaCorta(f)) + '</span>').join('') + '</div></div>' +
      '<div class="tarjeta"><h3>Acerca de</h3><p>Cerebro Grupo VIME · versión ' + esc(CONFIG.VERSION) + '</p>' +
      (Datos.MODO_PRUEBA ? '<p class="sub">Está usando la <b>versión de prueba</b>: los datos son ficticios y se guardan solo en este navegador.</p><button class="btn peligro" data-acc="reiniciar">Reiniciar datos de prueba</button>' : '<button class="btn sec" data-acc="salir">Cerrar sesión</button>') + '</div>';
  }

  /* ---------- Importar programa anual (PDF o Word) ---------- */
  function dialogoImportar(servicioId) {
    const s = servicio(servicioId);
    const esSim = s.tipo === 'SIMULACROS';
    abrirModal('Importar programa de ' + (esSim ? 'simulacros' : 'capacitaciones') + ' · ' + quienEvento({ servicioId }),
      '<form class="form" id="formImp"><div class="campo ancho"><label>Programa anual en PDF o Word (.docx)</label><input type="file" id="impArchivo" accept=".pdf,.docx,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required>' +
      '<span class="ayuda">La app lee fechas, horas, ' + (esSim ? 'tipo (de campo o de gabinete) e hipótesis' : 'nombre del curso, carga horaria y modalidad') + '. Antes de guardar podrá revisar y corregir cada renglón. Funciona mejor si el programa está en una tabla.</span></div>' +
      '<div class="campo check ancho"><input type="checkbox" id="impGuardar" checked><label for="impGuardar">Guardar el archivo en Documentos como evidencia del programa</label></div>' +
      '<div class="error-form" id="errImp" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn acento" type="submit">Leer programa</button></div></form>');
    $('#formImp').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.submitter, err = $('#errImp'), f = $('#impArchivo').files[0];
      if (!f) return;
      btn.disabled = true; btn.textContent = 'Leyendo…'; err.hidden = true;
      try {
        const leido = await Importador.leerArchivo(f);
        const props = Importador.extraerEventos(leido.filas, esSim ? 'simulacro' : 'capacitacion', +s.ejercicio);
        if (!props.length) throw new Error('No se encontraron fechas en el archivo. Revise que el programa indique día y mes de cada ' + (esSim ? 'simulacro' : 'curso') + '.');
        if (esSim) {
          const g = Importador.extraerGuiones(leido.bloques, props, +s.ejercicio);
          Object.keys(g).forEach(k => {
            const p = props[k];
            const gd = Importador.guionDesdeLineas(g[k].lineas);
            p.guionDatos = gd.guion; p.alcance = gd.alcance; p.programacion = gd.programacion;
            p.tieneGuion = g[k].guion; p.tieneCronologia = g[k].cronologia && gd.guion.cronologia.length > 0;
            // La hipótesis detallada del guion (p. ej. «Incendio con un lesionado») queda como escenario
            if (g[k].hipotesis && g[k].hipotesis.toLowerCase() !== String(p.hipotesis || '').toLowerCase()) p.escenario = g[k].hipotesis;
          });
        }
        revisarImportacion(s, props, $('#impGuardar').checked ? f : null);
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Leer programa'; }
    });
  }

  function revisarImportacion(s, props, archivo) {
    const esSim = s.tipo === 'SIMULACROS';
    const resp = listaResponsables();
    const yo = Datos.usuario().nombre;
    props.forEach(p => { if (!p.responsable) p.responsable = yo; });
    const celda = (k, i, tipo, extra) => '<input data-imp="' + k + '" data-i="' + i + '" type="' + tipo + '" value="' + esc(props[i][k] == null ? '' : props[i][k]) + '"' + (extra || '') + ' style="width:100%;font:inherit;font-size:12px;border:1px solid #CDD5DF;border-radius:6px;padding:4px 6px">';
    const cab = esSim ? '<th></th><th>Fecha</th><th>Hora</th><th>Tipo</th><th>Hipótesis</th><th>Guion / cronología</th><th>Atiende</th><th>Estado</th>'
      : '<th></th><th>Fecha</th><th>Hora</th><th>Curso</th><th>Temario</th><th>Horas</th><th>Modalidad</th><th>Imparte</th><th>Estado</th>';
    const filas = props.map((p, i) => '<tr title="' + esc(p.texto) + '"><td><input type="checkbox" data-imp="incluir" data-i="' + i + '"' + (p.incluir ? ' checked' : '') + '></td>' +
      '<td style="min-width:130px">' + celda('fecha', i, 'date') + (p.nota && !p.fecha ? '<div class="sub" style="color:var(--ambar)">' + esc(MESES[(p.mes || 1) - 1]) + ': elija el día</div>' : '') + '</td>' +
      '<td style="min-width:95px">' + celda('hora', i, 'time') + '</td>' +
      (esSim ? '<td><select data-imp="tipoSimulacro" data-i="' + i + '" style="font:inherit;font-size:12px">' + TIPOS_SIMULACRO.map(t => '<option' + (t === p.tipoSimulacro ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></td>' +
        '<td style="min-width:140px">' + celda('hipotesis', i, 'text', ' list="l_imp_hip"') + '</td>' +
        '<td class="sub" style="min-width:120px">' + (p.tieneGuion ? '<span style="color:var(--verde)">✓ Guion</span>' : '— sin guion') + '<br>' + (p.tieneCronologia ? '<span style="color:var(--verde)">✓ Cronología</span>' : '— sin cronología') + '</td>'
        : '<td style="min-width:170px">' + celda('curso', i, 'text', ' list="l_imp_cur"') + '</td>' +
        '<td style="min-width:220px"><textarea data-imp="temario" data-i="' + i + '" rows="3" style="width:100%;font:inherit;font-size:12px;border:1px solid #CDD5DF;border-radius:6px;padding:4px 6px">' + esc(p.temario || '') + '</textarea></td><td style="width:70px">' + celda('cargaHoraria', i, 'number', ' min="0.5" step="0.5"') + '</td>' +
        '<td><select data-imp="modalidad" data-i="' + i + '" style="font:inherit;font-size:12px">' + MODALIDADES.map(t => '<option' + (t === p.modalidad ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></td>') +
      '<td style="min-width:120px">' + celda('responsable', i, 'text', ' list="l_imp_resp"') + '</td><td class="sub" data-estado="' + i + '" style="min-width:150px"></td></tr>').join('');
    abrirModal('Revisar fechas encontradas (' + props.length + ')',
      '<p class="sub">Revise y corrija cada renglón. Solo se crean los marcados que estén en verde; se aplican las reglas del calendario (máximo ' + LIMITES.simulacrosPorDia + ' simulacros y ' + LIMITES.capacitacionesPorDia + ' capacitaciones por día, sin empalmes). Pase el cursor sobre un renglón para ver el texto original.</p>' +
      '<datalist id="l_imp_hip">' + HIPOTESIS.map(h => '<option value="' + esc(h) + '">').join('') + '</datalist><datalist id="l_imp_cur">' + CURSOS.map(h => '<option value="' + esc(h) + '">').join('') + '</datalist><datalist id="l_imp_resp">' + resp.map(h => '<option value="' + esc(h) + '">').join('') + '</datalist>' +
      '<div class="envoltura-tabla"><table class="tabla" id="tablaImp"><thead><tr>' + cab + '</tr></thead><tbody>' + filas + '</tbody></table></div>' +
      '<div class="error-form" id="errImp2" hidden style="margin-top:10px"></div><div class="form-pie" style="margin-top:12px"><span class="sub izq" id="resumenImp"></span><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button type="button" class="btn acento" id="btnCrearImp">Crear</button></div>');
    document.querySelector('.modal').classList.add('ancha');

    const nombreDe = o => o._nuevo ? 'otro renglón de este programa' : quienEvento(o);
    function evaluar() {
      const aceptados = [];
      let n = 0;
      props.forEach((p, i) => {
        const el = document.querySelector('[data-estado="' + i + '"]');
        if (!p.incluir) { el.innerHTML = '<span style="color:#9AA1AA">No se importa</span>'; p.ok = false; return; }
        const ev = { id: 'imp' + i, _nuevo: true, servicioId: s.id, clase: esSim ? 'simulacro' : 'capacitacion', fecha: p.fecha, hora: p.hora, cargaHoraria: +p.cargaHoraria || 0 };
        let problema = !p.fecha ? 'Falta el día.' : !p.hora ? 'Falta la hora.' : esSim && !p.hipotesis ? 'Falta la hipótesis.' : !esSim && !p.curso ? 'Falta el curso.' : !esSim && !(+p.cargaHoraria > 0) ? 'Falta la carga horaria.' : !p.responsable ? 'Falta quién atiende.' : null;
        if (!problema && String(p.fecha).slice(0, 4) !== String(s.ejercicio)) problema = 'La fecha no es del ejercicio ' + s.ejercicio + '.';
        if (!problema) problema = validarEvento(ev, DB.eventos.concat(aceptados), nombreDe);
        p.ok = !problema;
        el.innerHTML = problema ? '<span style="color:var(--rojo)">' + esc(problema) + '</span>' : '<span style="color:var(--verde);font-weight:600">✓ Listo</span>';
        if (!problema) { aceptados.push(ev); n++; }
      });
      $('#resumenImp').textContent = n + ' de ' + props.length + ' listos para crear';
      $('#btnCrearImp').textContent = 'Crear ' + n + ' ' + (esSim ? 'simulacro' : 'capacitación') + (n === 1 ? '' : (esSim ? 's' : 'es'));
      $('#btnCrearImp').disabled = !n;
    }
    $('#tablaImp').addEventListener('input', e => {
      const t = e.target, i = +t.dataset.i, k = t.dataset.imp; if (!k) return;
      props[i][k] = t.type === 'checkbox' ? t.checked : t.value; evaluar();
    });
    $('#tablaImp').addEventListener('change', e => { const t = e.target; if (t.dataset.imp) { props[+t.dataset.i][t.dataset.imp] = t.type === 'checkbox' ? t.checked : t.value; evaluar(); } });
    evaluar();

    $('#btnCrearImp').addEventListener('click', async () => {
      const btn = $('#btnCrearImp'), err = $('#errImp2');
      const listos = props.filter(p => p.incluir && p.ok);
      const contratados = esSim ? (+(s.datos || {}).numSimulacros || 1) : (+(s.datos || {}).numCursos || 0);
      const yaHay = DB.eventos.filter(e => e.servicioId === s.id && !e.cancelado).length;
      if (contratados && yaHay + listos.length > contratados && !confirm('El servicio tiene ' + contratados + ' contratado(s), ya hay ' + yaHay + ' y se agregarían ' + listos.length + '. ¿Continuar?')) return;
      btn.disabled = true;
      try {
        let k = 0;
        for (const p of listos) {
          btn.textContent = 'Creando ' + (++k) + ' de ' + listos.length + '…';
          const ev = esSim ? { tipoSimulacro: p.tipoSimulacro, hipotesis: p.hipotesis, escenario: p.escenario || '', alcance: p.alcance || '', programacion: p.programacion || 'Con previo aviso',
            guion: Object.assign({ tipoFenomeno: claseFenomeno((p.escenario || '') + ' ' + p.hipotesis) }, p.guionDatos || {}) } : { curso: p.curso, temario: p.temario || '', cargaHoraria: +p.cargaHoraria, modalidad: p.modalidad };
          const g = await Datos.guardar('eventos', Object.assign({ servicioId: s.id, clase: esSim ? 'simulacro' : 'capacitacion', fecha: p.fecha, hora: p.hora, responsable: p.responsable, etapas: {}, importado: true }, ev));
        }
        if (archivo) {
          btn.textContent = 'Guardando el programa…';
          const { i, c } = cadena(s);
          const r = await Datos.subirArchivo(archivo, [nombreCli(c), i.nombreComercial, String(s.ejercicio), cortoServicio(s)]);
          await Datos.guardar('documentos', { servicioId: s.id, categoria: 'programa', nombre: r.nombre, url: r.url, driveId: r.driveId || '', autor: Datos.usuario().nombre, fecha: hoyISO() });
        }
        cerrarModal(); refrescarDB(); toast(listos.length + ' fecha(s) agregadas al calendario');
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; refrescarDB(); }
    });
  }

  /* ---------- Visor de documentos: se ven en pantalla; solo se descargan si se pide ---------- */
  function idDrive(url) { const m = String(url || '').match(/\/d\/([\w-]{20,})|[?&]id=([\w-]{20,})/); return m ? (m[1] || m[2]) : ''; }
  async function verDocumento(id) {
    const d = porId('documentos', id); if (!d) return;
    verArchivo({ nombre: d.nombre || 'documento', sub: fechaCorta(d.fecha) + (d.autor ? ' · ' + d.autor : ''), url: d.url, obtener: () => Datos.obtenerArchivo(d) });
  }
  /** Muestra un archivo en pantalla; solo se descarga con el botón «Descargar». */
  async function verArchivo(o) {
    const nombre = o.nombre;
    abrirModal(nombre, '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-bottom:10px"><span class="sub" style="margin-right:auto;align-self:center">' + esc(o.sub || '') + '</span>' +
      (o.extraBotones || '') + '<button class="btn sec chico" id="visorDescargar" disabled>⬇ Descargar</button></div>' +
      '<div id="visorCuerpo" style="background:#E9ECF1;border-radius:8px;padding:12px;min-height:200px;max-height:72vh;overflow:auto"><div class="vacio">' + esc(o.cargando || 'Abriendo documento…') + '</div></div>');
    document.querySelector('.modal').classList.add('ancha');
    const cuerpo = $('#visorCuerpo'), btn = $('#visorDescargar');
    const marco = (html) => {
      const f = document.createElement('iframe');
      f.setAttribute('sandbox', '');
      f.style.cssText = 'width:100%;height:68vh;border:0;background:#fff;border-radius:6px';
      f.srcdoc = '<!doctype html><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;font-size:14px;line-height:1.45;padding:18px 24px;color:#222}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:4px 6px;vertical-align:top}h1,h2{color:#0C3B6F}img{max-width:100%}</style>' + html;
      cuerpo.innerHTML = ''; cuerpo.style.padding = '0'; cuerpo.appendChild(f);
    };
    try {
      const blob = await o.obtener();
      if (!blob) {
        const idd = idDrive(o.url);
        if (idd) { cuerpo.innerHTML = '<iframe src="https://drive.google.com/file/d/' + idd + '/preview" style="width:100%;height:68vh;border:0;border-radius:6px;background:#fff" allow="autoplay"></iframe>'; cuerpo.style.padding = '0'; }
        else cuerpo.innerHTML = '<div class="vacio">Este enlace no se puede mostrar dentro de la app.</div>';
        btn.disabled = false; btn.textContent = '↗ Abrir en otra pestaña';
        btn.onclick = () => window.open(o.url, '_blank', 'noopener');
        return;
      }
      const url = URL.createObjectURL(blob);
      btn.disabled = false;
      btn.onclick = () => { const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); };
      const tipo = blob.type || '';
      if (/pdf/.test(tipo) || /\.pdf$/i.test(nombre)) await Importador.pdfEnPantalla(await blob.arrayBuffer(), cuerpo);
      else if (/^image\//.test(tipo) || /\.(jpe?g|png|webp|gif)$/i.test(nombre)) cuerpo.innerHTML = '<img src="' + url + '" alt="" style="max-width:100%;display:block;margin:0 auto;border-radius:6px">';
      else if (/\.docx$/i.test(nombre) || /wordprocessingml/.test(tipo)) { cuerpo.style.padding = '0'; await Docs.verDocx(blob, cuerpo); }
      else if (/\.xlsx$/i.test(nombre)) marco(await excelAHtml(await blob.arrayBuffer()));
      else if (/\.doc$/i.test(nombre) || /msword|html/.test(tipo)) {
        const texto = await blob.text();
        if (/<html|<body|<table|<p/i.test(texto)) marco(texto.replace(/^\ufeff/, ''));
        else cuerpo.innerHTML = '<div class="vacio">Este documento de Word antiguo no se puede mostrar en pantalla. Use «Descargar».</div>';
      } else cuerpo.innerHTML = '<div class="vacio">Este tipo de archivo no se puede mostrar en pantalla. Use «Descargar».</div>';
    } catch (ex) {
      cuerpo.innerHTML = '<div class="error-form">No se pudo abrir el documento: ' + esc(ex.message) + '</div>';
    }
  }

  /* ---------- Formatos Grupo VIME (privados: viven en Drive y el servidor solo los entrega con clave) ---------- */
  const NOMBRE_TIPO = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel' };
  const GRUPO_FORMATO = { AC: 'Actas', CT: 'Cartas y escritos', FO: 'Formatos', PL: 'Plantillas', LV: 'Listas de verificación', LM: 'Listas maestras' };
  const tipoFormato = n => String(n).split('.').pop().toLowerCase();
  const scriptsFormato = {};
  function scriptUnaVez(url) {
    return scriptsFormato[url] || (scriptsFormato[url] = new Promise((ok, mal) => {
      const e = document.createElement('script'); e.src = url; e.onload = ok;
      e.onerror = () => { delete scriptsFormato[url]; e.remove(); mal(new Error('No se pudo cargar el visor. Revise su conexión a internet e intente de nuevo.')); };
      document.head.appendChild(e);
    }));
  }
  /** Formatos agrupados: mismo nombre en PDF y Word = un solo renglón. */
  function listaFormatos() {
    const g = {};
    DB.documentos.filter(d => d.categoria === 'formatoGV').forEach(d => {
      const base = d.nombre.replace(/\.[^.]+$/, ''), m = base.match(/^(GV-[A-Z]{2}-([A-Z]{2})-\d{3})\s+(.+)$/);
      const x = g[base] || (g[base] = { codigo: m ? m[1] : '', nombre: m ? m[3] : base, grupo: m && GRUPO_FORMATO[m[2]] || 'Otros', archivos: [] });
      x.archivos.push(d);
    });
    const orden = Object.values(GRUPO_FORMATO).concat('Otros'), tipos = ['pdf', 'docx', 'xlsx'];
    return Object.values(g).map(x => { x.archivos.sort((a, b) => tipos.indexOf(tipoFormato(a.nombre)) - tipos.indexOf(tipoFormato(b.nombre))); return x; })
      .sort((a, b) => orden.indexOf(a.grupo) - orden.indexOf(b.grupo) || (a.codigo + a.nombre).localeCompare(b.codigo + b.nombre));
  }
  async function bajarFormato(id) {
    const d = porId('documentos', id); if (!d) return;
    try { sinc('Descargando…'); const b = await Datos.obtenerArchivo(d); sinc(''); if (!b) throw new Error('No se pudo obtener el archivo.'); descargar(b, d.nombre); }
    catch (e) { sinc(''); toast(e.message, true); }
  }
  function subirFormatos() {
    abrirModal('Subir formatos', '<form class="form" id="formFor"><div class="campo ancho"><label>Archivos PDF, Word (.docx) o Excel (.xlsx)</label><input type="file" id="forArch" accept=".pdf,.docx,.xlsx" multiple required><span class="ayuda">Puede elegir varios. Si ya existe uno con el mismo nombre, se reemplaza.</span></div><div class="error-form" id="errFor" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn" type="submit">Subir</button></div></form>');
    let ocupado = false;
    $('#formFor').addEventListener('submit', async e => {
      e.preventDefault(); if (ocupado) return;
      const fs = Array.from($('#forArch').files); if (!fs.length) return;
      ocupado = true; const b = $('#formFor button[type=submit]'); b.disabled = true; const fallas = [];
      for (let n = 0; n < fs.length; n++) {
        b.textContent = 'Subiendo ' + (n + 1) + ' de ' + fs.length + '…';
        try {
          if (!/\.(pdf|docx|xlsx)$/i.test(fs[n].name)) throw new Error('solo PDF, .docx o .xlsx');
          const r = await Datos.subirArchivo(fs[n], ['Formatos Grupo VIME']);
          const previo = DB.documentos.find(d => d.categoria === 'formatoGV' && d.nombre === r.nombre);
          await Datos.guardar('documentos', Object.assign({}, previo || {}, { categoria: 'formatoGV', nombre: r.nombre, url: r.url, driveId: r.driveId || '', autor: Datos.usuario().nombre, fecha: hoyISO() }));
          DB = Datos.vista();
        } catch (ex) { fallas.push(fs[n].name + ': ' + (/.xlsx$/i.test(fs[n].name) && /Solo se aceptan PDF, fotos y documentos/.test(ex.message) ? 'el servidor de Google todavía tiene la versión anterior del archivo Código (falta publicar la «Nueva versión»)' : ex.message)); }
      }
      ocupado = false; refrescarDB();
      if (!fallas.length) { cerrarModal(); toast(fs.length + ' formato(s) guardados'); return; }
      const err = $('#errFor'); if (err) { err.textContent = 'No se subieron: ' + fallas.join(' · '); err.hidden = false; b.disabled = false; b.textContent = 'Subir'; } else toast('No se subieron ' + fallas.length + ' formato(s)', true);
    });
  }
  /** Vista de un Excel: cada hoja con sus renglones llenos (los vacíos se omiten). */
  async function excelAHtml(buffer) {
    if (!window.XLSX) await scriptUnaVez('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
    const wb = XLSX.read(buffer, { type: 'array' });
    return wb.SheetNames.map(n => '<h2>' + esc(n) + '</h2><table>' + XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '', blankrows: false })
      .filter(f => f.some(c => String(c).trim())).map(f => '<tr>' + f.map(c => '<td>' + esc(c).replace(/\n/g, '<br>') + '</td>').join('') + '</tr>').join('') + '</table>').join('');
  }
  function vistaFormatos() {
    titulo('Formatos Grupo VIME');
    const f = (estado.filtroFormatos || '').toLowerCase(), dir = Datos.esDirectora();
    let grupo = '', h = '';
    listaFormatos().forEach(d => {
      if (f && !(d.codigo + ' ' + d.nombre + ' ' + d.grupo).toLowerCase().includes(f)) return;
      if (d.grupo !== grupo) { grupo = d.grupo; h += '<h3 style="margin:18px 0 4px;border-bottom:2px solid var(--dorado);padding-bottom:4px">' + esc(grupo) + '</h3>'; }
      h += '<div class="fila" style="flex-wrap:wrap"><div class="crece" style="min-width:220px"><b>' + esc(d.nombre) + '</b><div class="sub">' + esc(d.codigo) + '</div></div>' +
        d.archivos.map(a => { const t = esc(NOMBRE_TIPO[tipoFormato(a.nombre)] || 'archivo'); return '<span style="display:flex;gap:4px"><button class="btn sec chico" data-acc="verDoc" data-id="' + esc(a.id) + '">👁 Ver ' + t + '</button><button class="btn chico" data-acc="bajarFormato" data-id="' + esc(a.id) + '" title="Descargar ' + esc(a.nombre) + '">⬇ ' + t + '</button>' + (/^(pdf|docx)$/.test(tipoFormato(a.nombre)) ? '<button class="btn acento chico" data-acc="llenarFormato" data-id="' + esc(a.id) + '" title="Llenar este formato para un cliente y descargarlo en PDF">✎ Llenar</button>' : '') + (dir ? '<button class="btn-icono" data-acc="quitarFormato" data-id="' + esc(a.id) + '" title="Quitar ' + esc(a.nombre) + '">✕</button>' : '') + '</span>'; }).join('') + '</div>';
    });
    return '<div class="tarjeta"><div class="tarjeta-cab"><h2>Formatos Grupo VIME</h2><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="buscador" id="buscarFormato" placeholder="Buscar formato o clave…" value="' + esc(estado.filtroFormatos || '') + '">' + (dir ? '<button class="btn" data-acc="subirFormatos">⬆ Subir formatos</button>' : '') + '</div></div>' +
      '<p class="sub">🔒 Solo se abren con clave. «Ver» los muestra en pantalla; solo se descargan con «⬇». Con «✎ Llenar» se llena el formato para un cliente, se guarda en su expediente y se descarga en PDF.</p>' + (h || '<div class="vacio">' + (f ? 'Ningún formato coincide.' : 'Aún no hay formatos.' + (dir ? ' Use «⬆ Subir formatos».' : '')) + '</div>') + '</div>';
  }

  /* ---------- Guion y cronología (formato oficial) ---------- */
  function tieneGuion(ev) { const g = ev.guion || {}; return !!((g.cronologia && g.cronologia.length) || g.objetivos || g.tipoFenomeno || Object.keys(g.estructura || {}).length); }
  function logosDe(inm) { return { izq: inm && inm.logoIzq !== undefined ? inm.logoIzq : 'gv', der: (inm && inm.logoDer) || '' }; }
  function nombreArchivo(t) { return t.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function verGuion(evId) {
    const ev = porId('eventos', evId); const s = servicio(ev.servicioId) || {}; const { i } = cadena(s);
    const n = numeroSimulacro(ev, DB.eventos);
    verArchivo({
      nombre: nombreArchivo('Guion y cronologia - ' + (i.nombreComercial || '') + ' - Simulacro ' + n + ' - ' + ev.fecha + '.docx'),
      sub: tituloEvento(ev) + ' · ' + fechaLarga(ev.fecha), cargando: 'Generando el guion con el formato de Grupo VIME…',
      extraBotones: '<button class="btn sec chico" data-acc="editarGuion" data-id="' + ev.id + '">✎ Editar</button>',
      obtener: () => Docs.guion({ ev, inmueble: i, numero: n, logos: logosDe(i), db: DB })
    });
  }
  function textoCronologia(lista) { return (lista || []).map(c => c.fase ? c.fase : ((c.hora ? c.hora + ' ' : '') + c.texto)).join('\n'); }
  function cronologiaDeTexto(t) {
    return String(t || '').split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => {
      if (/^fase\b/i.test(l)) return { fase: l };
      const m = l.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:hrs?\.?)?\s*[-–:]?\s*(.*)$/i);
      return m ? { hora: m[1], texto: m[2] } : { hora: '', texto: l };
    });
  }
  function formGuion(evId) {
    const ev = porId('eventos', evId); const g = ev.guion || {}; const est = g.estructura || {}; const sci = g.sci || {};
    const campos = [
      { k: 'alcance', t: 'Alcance', tipo: 'select', opciones: ['', 'Parcial', 'Total'] },
      { k: 'programacion', t: 'Programación', tipo: 'select', opciones: ['Con previo aviso', 'Sin previo aviso'] },
      { k: 'objetivos', t: '1. Objetivo(s) del simulacro', tipo: 'textarea', ancho: true, ayuda: 'Claros, medibles y alineados a la hipótesis. Un objetivo por renglón.' },
      { k: 'tipoFenomeno', t: '2. Tipo de fenómeno', lista: Docs.FENOMENOS },
      { k: 'magnitud', t: 'Magnitud / Intensidad' },
      { k: 'areaAfectada', t: 'Área afectada' },
      { k: 'secundarios', t: 'Fenómenos secundarios' },
      { k: 'danos', t: '3. Daños simulados' },
      { k: 'lesiones', t: 'Lesiones simuladas' },
      { k: 'obstaculos', t: 'Obstáculos en rutas' },
      { k: 'condiciones', t: 'Condiciones ambientales simuladas' }
    ];
    Docs.ESTRUCTURA.forEach(([a], j) => campos.push({ k: 'est' + j, t: (j === 0 ? '4. ' : '') + 'Responsable · ' + a }));
    Docs.INSTALACIONES.forEach(([c, n], j) => { campos.push({ k: 'sciU_' + c, t: (j === 0 ? '5. ' : '') + n + ' · ubicación' }, { k: 'sciR_' + c, t: n + ' · responsable' }); });
    campos.push({ k: 'cronologia', t: '6. Cronología', tipo: 'textarea', filas: 14, ancho: true, ayuda: 'Una actividad por renglón, empezando con la hora (p. ej. «11:00:05 Se inicia la evacuación…»). Los renglones que empiezan con «FASE» se muestran como subtítulo.' });
    const val = Object.assign({}, g, { alcance: ev.alcance || '', programacion: ev.programacion || 'Con previo aviso', cronologia: textoCronologia(g.cronologia) });
    Docs.ESTRUCTURA.forEach(([a], j) => { val['est' + j] = est[a] || ''; });
    Docs.INSTALACIONES.forEach(([c]) => { val['sciU_' + c] = (sci[c] || {}).ubicacion || ''; val['sciR_' + c] = (sci[c] || {}).responsable || ''; });
    formulario('Guion y cronología · ' + tituloEvento(ev) + ' · ' + fechaCorta(ev.fecha), campos, val, async v => {
      const nuevo = Object.assign({}, g, { objetivos: v.objetivos, tipoFenomeno: v.tipoFenomeno, magnitud: v.magnitud, areaAfectada: v.areaAfectada, secundarios: v.secundarios, danos: v.danos, lesiones: v.lesiones, obstaculos: v.obstaculos, condiciones: v.condiciones, estructura: {}, sci: {}, cronologia: cronologiaDeTexto(v.cronologia) });
      Docs.ESTRUCTURA.forEach(([a], j) => { if (v['est' + j]) nuevo.estructura[a] = v['est' + j]; });
      Docs.INSTALACIONES.forEach(([c]) => { if (v['sciU_' + c] || v['sciR_' + c]) nuevo.sci[c] = { ubicacion: v['sciU_' + c], responsable: v['sciR_' + c] }; });
      await guardar('eventos', Object.assign({}, porId('eventos', evId), { alcance: v.alcance, programacion: v.programacion, guion: nuevo }), 'Guion guardado');
    });
    document.querySelector('.modal').classList.add('ancha');
  }

  /* ---------- Reporte de avance de cumplimiento (sin pagos) ---------- */
  function datosReporte(c, inmIds, ejercicio) {
    const estadoEv = e => e.cancelado ? 'Cancelado' : (e.etapas || {})[e.clase === 'simulacro' ? 'ejecucion' : 'impartida'] ? ((e.etapas || {}).evidencia ? 'Realizado con evidencia' : 'Realizado') : (e.fecha < hoyISO() ? 'Sin registrar' : 'Programado');
    return DB.inmuebles.filter(i => inmIds.indexOf(i.id) >= 0).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial)).map(i => ({
      inm: i,
      servicios: DB.servicios.filter(s => s.inmuebleId === i.id && +s.ejercicio === +ejercicio).sort((a, b) => ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo)).map(s => {
        const d = s.datos || {};
        const r = {
          nombre: nombreServicio(s), estado: estadoServicio(s, DB.eventos), avance: avance(s),
          etapas: etapasServicio(s).map(e => ({ t: e.t, na: !!e.na, hecha: !e.na && etapaHecha(s, e), espera: !!e.espera && !etapaHecha(s, e), fecha: e.na ? '' : fechaCorta((s.etapas || {})[e.k]) })),
          pendientes: DB.pendientes.filter(p => p.servicioId === s.id).map(p => ({ descripcion: p.descripcion, fechaLimite: fechaCorta(p.fechaLimite), entregado: fechaCorta(p.entregado) })),
          nota: s.tipo === 'STPS' ? (d.servicioStps ? 'Servicio: ' + d.servicioStps + '. ' : '') + (d.descripcion || '') : s.tipo === 'OTRO' ? (d.descripcion || '') : ''
        };
        if (s.tipo === 'PIPC') r.resoluciones = resolucionesPIPC(s).map(x => ({
          tipo: RESULTADOS_PIPC[x.tipo], fecha: fechaCorta(x.fecha), oficio: x.oficio,
          seguimiento: x.tipo === 'no_aprobado' ? (x.subsanado ? 'Observaciones subsanadas el ' + fechaCorta(x.subsanado) : 'Plazo para subsanar: ' + fechaCorta(plazoSubsanar(x))) :
            x.tipo === 'condicionado' ? ((x.escritos || []).length + ' escrito(s) mensual(es) presentados' + (x.cumplido ? '; condicionantes cumplidas el ' + fechaCorta(x.cumplido) : '')) : 'Aprobado'
        }));
        if (s.tipo === 'SIMULACROS' || s.tipo === 'CAPACITACIONES') r.eventos = DB.eventos.filter(e => e.servicioId === s.id).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))
          .map(e => Object.assign({}, e, { fechaTxt: fechaCorta(e.fecha), estado: estadoEv(e) }));
        return r;
      })
    }));
  }
  function dialogoReporte(clienteId) {
    const c = cliente(clienteId);
    const inms = DB.inmuebles.filter(i => i.clienteId === clienteId).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial));
    if (!inms.length) { toast('Este cliente aún no tiene inmuebles.', true); return; }
    const primero = inms.find(i => i.logoDer) || inms[0];
    const sel = logosDe(primero);
    abrirModal('Reporte de avance · ' + nombreCli(c), '<form class="form" id="formRep">' +
      '<div class="campo ancho"><label for="repAlcance">¿Qué incluye?</label><select id="repAlcance"><option value="">General: todos los inmuebles (' + inms.length + ')</option>' + inms.map(i => '<option value="' + i.id + '">Solo ' + esc(i.nombreComercial) + '</option>').join('') + '</select></div>' +
      '<div class="campo"><label for="repEjercicio">Ejercicio</label>' + selectorEjercicio().replace('id="selEjercicio"', 'id="repEjercicio"') + '</div>' +
      '<div class="campo"><label>Contenido</label><span class="sub">Avance de cada servicio, etapas, resoluciones de la autoridad, simulacros, capacitaciones y documentos pendientes del cliente. <b>No incluye pagos.</b></span></div>' +
      '<div class="campo ancho" id="cajaLogos"></div>' +
      '<div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn acento" type="submit">👁 Ver reporte</button></div></form>');
    pintarLogos(sel);
    $('#repAlcance').onchange = e => { const i = inms.find(x => x.id === e.target.value); if (i) { const l = logosDe(i); sel.izq = l.izq; sel.der = l.der; pintarLogos(sel); } };
    $('#formRep').addEventListener('submit', e => {
      e.preventDefault();
      const unico = $('#repAlcance').value, ejercicio = +$('#repEjercicio').value;
      const ids = unico ? [unico] : inms.map(i => i.id);
      const titulo = unico ? inmueble(unico).nombreComercial : 'General';
      const logos = { izq: sel.izq, der: sel.der };
      verArchivo({
        nombre: nombreArchivo('Reporte de avance - ' + nombreCli(c) + ' - ' + titulo + ' - ' + ejercicio + '.docx'),
        sub: (unico ? 'Inmueble: ' + titulo : 'Todos los inmuebles') + ' · ejercicio ' + ejercicio, cargando: 'Generando el reporte…',
        obtener: () => Docs.reporte({ db: DB, logos, cliente: c, ejercicio, fechaCorte: fechaLarga(hoyISO()), alcance: unico ? 'Inmueble: ' + titulo : 'General (' + ids.length + ' inmueble' + (ids.length === 1 ? '' : 's') + ')', inmuebles: datosReporte(c, ids, ejercicio) })
      });
    });
  }


  /* ======================= Presupuestos (apartado propio, todo el equipo) ======================= */
  // Nota: el presupuesto NUNCA toma los precios de los servicios ya contratados (esos son privados de la Directora).
  const ESTADOS_PRESU = ['Borrador', 'Enviado', 'Aceptado', 'No aceptado'];
  const COLOR_PRESU = { 'Borrador': '#636363', 'Enviado': 'var(--azul)', 'Aceptado': 'var(--verde)', 'No aceptado': 'var(--rojo)' };
  const copia = o => JSON.parse(JSON.stringify(o));
  function siguienteFolio(anio) {
    const n = (DB.presupuestos || []).filter(p => String(p.folio || '').indexOf('P' + anio + '-') === 0).map(p => parseInt(String(p.folio).split('-')[1], 10) || 0);
    return 'P' + anio + '-' + String((n.length ? Math.max.apply(null, n) : 0) + 1).padStart(3, '0');
  }
  function fechaPresu(iso) { if (!iso) return ''; const d = deISO(iso); return d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear(); }
  function opcionesEstablecimiento(sel) {
    const inms = DB.inmuebles.slice().sort((a, b) => (nombreCli(cliente(a.clienteId)) + a.nombreComercial).localeCompare(nombreCli(cliente(b.clienteId)) + b.nombreComercial));
    return '<option value="">Prospecto o establecimiento no registrado</option>' + inms.map(i => '<option value="' + i.id + '"' + (i.id === sel ? ' selected' : '') + '>' + esc(nombreCli(cliente(i.clienteId)) + ' · ' + i.nombreComercial) + '</option>').join('');
  }

  function vistaPresupuestos() {
    titulo('Presupuestos');
    const f = (estado.filtroPresu || '').toLowerCase();
    const lista = (DB.presupuestos || []).filter(p => !f || [p.folio, p.establecimiento, p.tipoServicio, p.estado].join(' ').toLowerCase().includes(f))
      .sort((a, b) => String(b.folio).localeCompare(String(a.folio)));
    return '<div class="tarjeta"><div class="tarjeta-cab"><input class="buscador" id="buscarPresu" placeholder="Buscar folio, establecimiento o servicio…" value="' + esc(estado.filtroPresu || '') + '"><button class="btn" data-acc="presuNuevo">+ Nuevo presupuesto</button></div>' +
      '<p class="sub">Arme el presupuesto, revíselo en PDF con el formato de Grupo VIME y guárdelo para editarlo después. Los precios del catálogo son sugeridos; ajústelos en cada presupuesto.</p>' +
      (lista.length ? '<div class="envoltura-tabla"><table class="tabla"><thead><tr><th>Folio</th><th>Fecha</th><th>Establecimiento</th><th>Servicio</th><th class="num">Total</th><th>Estado</th></tr></thead><tbody>' +
        lista.map(p => '<tr class="clic" data-acc="ir" data-h="#/presupuesto/' + p.id + '"><td><b>' + esc(p.folio) + '</b></td><td>' + esc(fechaCorta(p.fecha)) + '</td><td>' + esc(p.establecimiento || '—') + '</td><td>' + esc(p.tipoServicio || '') + '</td><td class="num">' + Presupuestos.pesos(Presupuestos.calcular(p).total) + '</td><td><span class="etiqueta" style="background:' + (COLOR_PRESU[p.estado] || '#636363') + '">' + esc(p.estado || 'Borrador') + '</span></td></tr>').join('') +
        '</tbody></table></div>' : '<div class="vacio">' + (f ? 'Sin resultados.' : 'Aún no hay presupuestos.') + '</div>') + '</div>';
  }

  /** Tipos de servicio para presupuestos: los fijos y los que el equipo ya escribió en «Otro». */
  function tiposPresu() { const fijos = Presupuestos.TIPOS_SERVICIO, vistos = new Set(fijos.map(t => t.toLowerCase())); return fijos.concat(otrosServicios().concat((DB.presupuestos || []).map(p => (p.tipoServicio || '').trim())).filter(t => t && !vistos.has(t.toLowerCase()) && vistos.add(t.toLowerCase()))); }
  function formNuevoPresupuesto() {
    const anio = +hoyISO().slice(0, 4);
    abrirModal('Nuevo presupuesto', '<form class="form" id="formPresu">' +
      '<div class="campo ancho"><label for="npTipo">Tipo de servicio *</label><select id="npTipo">' + tiposPresu().map(t => '<option>' + esc(t) + '</option>').join('') + '<option value="__otro">Otro (escribir)</option></select><span class="ayuda">Aparece en el encabezado como «Servicio: …».</span></div><div class="campo ancho" id="cajaNpOtro" hidden><label for="npOtro">¿Qué servicio es? *</label><input id="npOtro" placeholder="Escriba el servicio"></div>' +
      '<div class="campo ancho"><label for="npInm">Establecimiento</label><select id="npInm">' + opcionesEstablecimiento('') + '</select></div>' +
      '<div class="campo ancho"><label for="npEst">Nombre del establecimiento en el presupuesto *</label><input id="npEst" placeholder="Ej. Hotel Huayacan"></div>' +
      '<div class="campo"><label for="npAnio">Ejercicio</label><input id="npAnio" type="number" value="' + (anio + (+hoyISO().slice(5, 7) >= 10 ? 1 : 0)) + '"></div>' +
      '<div class="campo check"><input type="checkbox" id="npLlenar" checked><label for="npLlenar">Llenar la tabla con los conceptos de este tipo de servicio</label></div>' +
      '<div class="error-form" id="errNp" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn" type="submit">Crear presupuesto</button></div></form>');
    $('#npTipo').onchange = e => { const o = e.target.value === '__otro'; $('#cajaNpOtro').hidden = !o; if (o) $('#npOtro').focus(); };
    $('#npInm').onchange = e => { const i = inmueble(e.target.value); if (i && i.id) $('#npEst').value = i.nombreComercial; };
    $('#formPresu').addEventListener('submit', async e => {
      e.preventDefault();
      const tipo = ($('#npTipo').value === '__otro' ? $('#npOtro') : $('#npTipo')).value.trim(), est = $('#npEst').value.trim(), anio = +$('#npAnio').value || +hoyISO().slice(0, 4);
      if (!tipo || !est) { $('#errNp').textContent = 'Escriba el tipo de servicio y el nombre del establecimiento.'; $('#errNp').hidden = false; return; }
      const p = {
        folio: siguienteFolio(+hoyISO().slice(0, 4)), fecha: hoyISO(), estado: 'Borrador', tipoServicio: tipo, inmuebleId: $('#npInm').value, establecimiento: est, ejercicio: anio,
        conceptos: $('#npLlenar').checked ? Presupuestos.conceptosDe(tipo, anio) : [], impuestos: {}, mostrarTotal: true, condiciones: Presupuestos.CONDICIONES.slice(), autor: Datos.usuario().nombre
      };
      if (!p.conceptos.length) p.conceptos.push({ servicio: $('#npLlenar').checked ? tipo.toUpperCase() : '', descripcion: '', costo: '', cantidad: 1, nota: '' });
      const g = await guardar('presupuestos', p, 'Presupuesto ' + p.folio + ' creado');
      cerrarModal(); estado.presu = null; location.hash = '#/presupuesto/' + g.id;
    });
  }

  function htmlTotalesPresu(p) {
    const t = Presupuestos.calcular(p), imp = p.impuestos || {}, E = Presupuestos.ETIQUETAS_IMP;
    const fila = (e, v, fuerte) => '<div style="display:flex;justify-content:space-between;gap:20px;padding:4px 0;' + (fuerte ? 'font-weight:700;color:var(--marino);border-top:2px solid var(--gris-claro);margin-top:4px;padding-top:6px' : '') + '"><span>' + e + '</span><span>' + v + '</span></div>';
    return fila('Subtotal', Presupuestos.pesos(t.subtotal)) + (imp.iva ? fila(E.iva, Presupuestos.pesos(t.iva)) : '') + (imp.retIva ? fila(E.retIva, '- ' + Presupuestos.pesos(t.retIva)) : '') + (imp.retIsr ? fila(E.retIsr, '- ' + Presupuestos.pesos(t.retIsr)) : '') + fila('Total', Presupuestos.pesos(t.total), true);
  }

  function vistaPresupuesto(id) {
    const base = porId('presupuestos', id); if (!base) return '<div class="vacio">Presupuesto no encontrado.</div>';
    if (!estado.presu || estado.presu.id !== id) { estado.presu = copia(base); estado.presuSucio = false; }
    const p = estado.presu;
    titulo('Presupuesto ' + p.folio);
    const imp = p.impuestos || {};
    const conceptos = (p.conceptos || []).map((c, i) => '<div style="border:1px solid var(--gris-claro);border-radius:8px;padding:10px 12px;margin-bottom:10px;background:#fff">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="color:var(--marino)">Concepto ' + (i + 1) + '</b><span>' +
      '<button class="btn-icono" data-acc="presuMover" data-i="' + i + '" data-d="-1" title="Subir"' + (i ? '' : ' disabled') + '>↑</button><button class="btn-icono" data-acc="presuMover" data-i="' + i + '" data-d="1" title="Bajar"' + (i < p.conceptos.length - 1 ? '' : ' disabled') + '>↓</button><button class="btn-icono" data-acc="presuQuitar" data-i="' + i + '" title="Quitar">✕</button></span></div>' +
      '<div class="form form-presu-a">' +
      '<div class="campo"><label>Servicio</label><textarea rows="4" data-prc="servicio" data-i="' + i + '">' + esc(c.servicio) + '</textarea></div>' +
      '<div class="campo"><label>Descripción</label><textarea rows="6" data-prc="descripcion" data-i="' + i + '">' + esc(c.descripcion) + '</textarea></div></div>' +
      '<div class="form form-presu-b" style="margin-top:8px">' +
      '<div class="campo"><label>Costo unitario</label><input type="number" min="0" step="0.01" data-prc="costo" data-i="' + i + '" value="' + esc(c.costo) + '" placeholder="Vacío = por definir"></div>' +
      '<div class="campo"><label>Cantidad</label><input type="number" min="1" step="1" data-prc="cantidad" data-i="' + i + '" value="' + esc(c.cantidad || 1) + '"></div>' +
      '<div class="campo"><label>Nota del costo</label><input data-prc="nota" data-i="' + i + '" value="' + esc(c.nota || '') + '" placeholder="Ej. (Por curso)"></div>' +
      '<div class="campo"><label>Importe</label><div style="padding:8px 0;font-weight:700;color:var(--marino)" id="impPresu' + i + '">' + Presupuestos.pesos(Presupuestos.importe(c)) + '</div></div></div></div>').join('');
    return '<div class="migas"><a href="#/presupuestos">Presupuestos</a> › ' + esc(p.folio) + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><div><h2 style="margin:0">Presupuesto ' + esc(p.folio) + '</h2><span class="sub" id="presuSucio" style="color:var(--ambar);font-weight:600">' + (estado.presuSucio ? 'Cambios sin guardar' : '') + '</span></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-acc="presuGuardar">💾 Guardar</button><button class="btn acento" data-acc="presuVer">👁 Ver PDF</button><button class="btn sec" data-acc="presuDuplicar">Duplicar</button><button class="btn peligro" data-acc="presuBorrar">Eliminar</button></div></div>' +
      '<div class="form">' +
      '<div class="campo"><label>Fecha</label><input type="date" data-pre="fecha" value="' + esc(p.fecha) + '"></div>' +
      '<div class="campo"><label>Estado</label><select data-pre="estado">' + ESTADOS_PRESU.map(e => '<option' + (e === (p.estado || 'Borrador') ? ' selected' : '') + '>' + e + '</option>').join('') + '</select></div>' +
      '<div class="campo ancho"><label>Tipo de servicio</label><input data-pre="tipoServicio" list="l_pre_tipo" value="' + esc(p.tipoServicio) + '"><datalist id="l_pre_tipo">' + tiposPresu().map(t => '<option value="' + esc(t) + '">').join('') + '</datalist></div>' +
      '<div class="campo"><label>Establecimiento registrado</label><select data-pre="inmuebleId">' + opcionesEstablecimiento(p.inmuebleId) + '</select></div>' +
      '<div class="campo"><label>Nombre en el presupuesto</label><input data-pre="establecimiento" id="presuEst" value="' + esc(p.establecimiento) + '"></div>' +
      '</div></div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Tabla de servicios</h3><div style="display:flex;gap:8px;flex-wrap:wrap"><select id="presuCatalogo" class="buscador" style="min-width:0">' + Presupuestos.CATALOGO.map(c => '<option value="' + c.clave + '">' + esc(c.nombre) + '</option>').join('') + '</select><button class="btn sec chico" data-acc="presuAgregarCat">+ Del catálogo</button><button class="btn sec chico" data-acc="presuAgregar">+ Concepto en blanco</button></div></div>' +
      '<p class="sub">En la descripción, cada renglón que empieza con «•» se imprime con viñeta. Deje el costo vacío para «Por definir» o en 0 para «Sin costo».</p>' +
      (conceptos || '<div class="vacio">Agregue al menos un concepto.</div>') + '</div>' +
      '<div class="rejilla dos"><div class="tarjeta"><h3>Impuestos</h3>' +
      [['iva', 'Sumar IVA (16 % sobre el subtotal)'], ['retIva', 'Restar retención de IVA (10.6667 % del subtotal)'], ['retIsr', 'Restar retención de ISR (1.25 % del subtotal)']].map(([k, t]) => '<div class="campo check"><input type="checkbox" id="imp_' + k + '" data-pri="' + k + '"' + (imp[k] ? ' checked' : '') + '><label for="imp_' + k + '">' + t + '</label></div>').join('') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn sec chico" data-acc="presuMoral">Persona moral (IVA y retenciones)</button><button class="btn sec chico" data-acc="presuSinImp">Sin impuestos</button></div>' +
      '<div class="campo check" style="margin-top:8px"><input type="checkbox" id="presuTotal" data-pre="mostrarTotal"' + (p.mostrarTotal !== false ? ' checked' : '') + '><label for="presuTotal">Mostrar el total en el PDF</label></div></div>' +
      '<div class="tarjeta"><h3>Totales</h3><div id="presuTotales">' + htmlTotalesPresu(p) + '</div></div></div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Condiciones generales</h3><button class="btn sec chico" data-acc="presuCondDef">Restablecer las predeterminadas</button></div>' +
      '<div class="campo"><textarea rows="7" data-pre="condicionesTexto">' + esc((p.condiciones || []).join('\n')) + '</textarea><span class="ayuda">Una condición por renglón.</span></div></div>';
  }
  function marcarPresu() { estado.presuSucio = true; const s = $('#presuSucio'); if (s) s.textContent = 'Cambios sin guardar'; const t = $('#presuTotales'); if (t) t.innerHTML = htmlTotalesPresu(estado.presu); }
  function datosPdfPresu(p) { return Object.assign({}, p, { fecha: fechaPresu(p.fecha) }); }
  function verPresupuesto() {
    const p = copia(estado.presu);
    Presupuestos.prepararLetra();
    verArchivo({
      nombre: nombreArchivo('Presupuesto ' + p.folio + ' - ' + (p.establecimiento || '') + '.pdf'), sub: (p.tipoServicio || '') + ' · ' + (estado.presuSucio ? 'vista con los cambios aún sin guardar' : 'guardado'),
      cargando: 'Generando el presupuesto en PDF…',
      obtener: async () => { const r = await Presupuestos.pdf(datosPdfPresu(p)); if (r.letra !== 'Arial Nova Light') toast('Este equipo no tiene Arial Nova Light: el PDF se generó con una letra parecida.'); return new Blob([r.bytes], { type: 'application/pdf' }); }
    });
  }

  /* ---------- Constancias ya emitidas de un curso, en un solo PDF ---------- */
  async function verConstancias(cuId) {
    const cu = cursoPorId(cuId); const ins = instructorCurso(cu);
    if (!ins) { toast('Asigne un capacitador al curso.', true); return; }
    const ps = esEmpresa(cu)
      ? (cu.folioEmpresa && (registroDe(cu.folioEmpresa) || {}).estado !== 'cancelada' ? [{ folio: cu.folioEmpresa, leyenda: cu.leyendaEmpresa || 'El personal brigadista de', empresa: cu.empresa }] : [])
      : (cu.participantes || []).filter(p => p.folio && !p.excluir && (registroDe(p.folio) || {}).estado !== 'cancelada');
    if (!ps.length) { toast('Este curso aún no tiene constancias con folio vigente.', true); return; }
    const clave = prefijoFolio(cu).replace(/[^A-Z0-9-]+/g, '');
    verArchivo({
      nombre: 'Constancias_' + clave + '.pdf', sub: cu.curso + ' · ' + ps.length + ' constancia(s) emitida(s): ' + ps[0].folio + (ps.length > 1 ? ' a ' + ps[ps.length - 1].folio : ''),
      cargando: 'Armando las ' + ps.length + ' constancia(s)… (la primera vez tarda unos segundos)',
      obtener: async () => {
        const firma = await bytesFirma(ins);
        const res = await Constancias.generar({ curso: Object.assign({}, cu, { fechasTexto: fechasCurso(cu) }), participantes: ps, instructor: Object.assign({}, ins, { firma }), urlVerificacion: CONFIG.VERIFICACION_URL });
        return new Blob([res.lote], { type: 'application/pdf' });
      }
    });
  }

  /** Muestra un texto con formato de WhatsApp (*negritas*, _cursivas_, ```monoespaciado```). */
  function formatoWhatsApp(t) {
    return esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>')
      .replace(/```([^`]+)```/g, '<code style="color:#178c46;font-weight:700">$1</code>').replace(/\n/g, '<br>');
  }
  function tarjetaFirma() {
    const ejemplo = mensajeSimulacro({ id: 'x', servicioId: 'x', clase: 'simulacro', fecha: sumarDias(hoyISO(), 7), hora: '10:30', tipoSimulacro: 'De campo', hipotesis: 'Incendio' }, { nombreComercial: 'Nombre del inmueble' }, [], firmaWhatsApp());
    return '<div class="tarjeta"><div class="tarjeta-cab"><h3>Aviso de simulacro por WhatsApp</h3><button class="btn sec chico" data-acc="editarFirma">Cambiar firma</button></div>' +
      '<p class="sub">Así se verá el mensaje. El número de simulacro del año (primer, segundo… quinto) se calcula solo.</p>' +
      '<div style="background:#DCF8C6;border-radius:10px;padding:12px 14px;max-width:460px;font-size:14px;line-height:1.5">' + formatoWhatsApp(ejemplo) + '</div></div>';
  }

  /* ======================= Acciones ======================= */
  const ACC = {
    cerrarModal, recargar: () => cargarTodo(true),
    ir: el => { location.hash = el.dataset.h; },
    irPagos: () => { estado.pestanaServicio = 'pagos'; },
    llenarFormato: el => dialogoLlenar(el.dataset.id, el.dataset.c),
    editarFormatoCli: el => editorFormato(el.dataset.id),
    pdfFormatoCli: el => pdfFormatoCli(el.dataset.id),
    borrarFormatoCli: async el => { const d = porId('documentos', el.dataset.id); if (d && confirm('¿Eliminar «' + d.nombre + '» del expediente del cliente? Lo llenado se pierde.')) await borrar('documentos', d.id, 'Formato eliminado').catch(() => { }); },
    nuevaAct: () => formActividad(),
    editarAct: el => { const a = porId('actividades', el.dataset.id); if (a) formActividad(a); },
    filtroAct: el => { estado.filtroAct = el.dataset.f; pintar(); },
    realizarAct: el => { const a = porId('actividades', el.dataset.id); if (a) dialogoRealizada(a); },
    reabrirAct: el => { const a = porId('actividades', el.dataset.id); if (a) reabrirAct(a); },
    evidAct: el => { const a = porId('actividades', el.dataset.id); if (a) dialogoEvidencia(a); },
    segAct: async el => {
      const a = porId('actividades', el.dataset.id), t = $('#txtSegAct'); if (!a || !t) return;
      const texto = t.value.trim(); if (!texto) { t.focus(); return; }
      el.disabled = true;
      try { await guardar('actividades', Object.assign({}, a, { historial: (a.historial || []).concat(eventoAct('seguimiento', texto)) }), 'Seguimiento agregado · se avisó al equipo'); const t2 = $('#txtSegAct'); if (t2) t2.value = ''; }
      catch (e) { } finally { el.disabled = false; }
    },
    diaTareas: el => { const d = +el.dataset.d; estado.diaTareas = d ? sumarDias(estado.diaTareas || hoyISO(), d) : hoyISO(); pintar(); },
    tareaEditar: el => { const t = porId('tareas', el.dataset.id); if (t) formTarea(t); },
    tareaBorrar: async el => { const t = porId('tareas', el.dataset.id); if (t && confirm('¿Eliminar la tarea «' + t.texto + '»?')) await borrar('tareas', t.id, 'Tarea eliminada').catch(() => { }); },
    tareaMover: async el => {
      const t = porId('tareas', el.dataset.id); if (!t) return;
      const destino = el.dataset.a === 'hoy' ? hoyISO() : sumarDias(t.fecha, 1);
      await guardar('tareas', tareaMovida(t, destino), destino === hoyISO() ? 'Pasada a hoy como pendiente' : 'Pasada al ' + fechaCorta(destino) + ' como pendiente').catch(() => { });
    },
    tareasAHoy: async () => { const hoy = hoyISO(); const l = DB.tareas.filter(t => t.fecha < hoy && !t.hecha); if (l.length) await guardarTareas(l.map(t => tareaMovida(t, hoy)), l.length + ' tarea(s) pasada(s) a hoy'); },
    tareasSiguiente: async () => {
      const dia = estado.diaTareas || hoyISO(), sig = sumarDias(dia, 1);
      const l = DB.tareas.filter(t => t.fecha === dia && !t.hecha);
      if (l.length && confirm('¿Pasar las ' + l.length + ' tareas no realizadas al ' + fechaLarga(sig) + ' como pendientes?')) await guardarTareas(l.map(t => tareaMovida(t, sig)), l.length + ' tarea(s) pasada(s) al día siguiente');
    },
    nuevoCliente: () => formCliente(),
    importarClientes: () => importarClientes(),
    nuevoCurso: () => formCurso(),
    otroCurso: el => formCurso(null, null, el.dataset.id),
    reutilizarLista: el => reutilizarLista(el.dataset.id),
    editarCurso: el => formCurso(cursoPorId(el.dataset.id)),
    nuevoInstructor: () => formInstructor(),
    actualizarCapacitador: el => actualizarCapacitador(el.dataset.id),
    editarInstructor: el => formInstructor(instructorDe(el.dataset.id)),
    importarLista: el => dialogoLista(el.dataset.id),
    nuevoParticipante: el => formParticipante(el.dataset.id),
    editarParticipante: el => formParticipante(el.dataset.id, +el.dataset.k),
    quitarParticipante: async el => { const cu = cursoPorId(el.dataset.id); const p = cu.participantes[+el.dataset.k]; if (!confirm('¿Quitar a ' + nombreParticipante(p) + ' de la lista?')) return; await guardar('cursos', Object.assign({}, cu, { participantes: cu.participantes.filter((x, j) => j !== +el.dataset.k) }), 'Participante quitado'); },
    emitirCurso: el => emitirCurso(el.dataset.id),
    generarConstancias: el => generarConstancias(el.dataset.id),
    verConstancias: el => verConstancias(el.dataset.id),
    presuNuevo: () => formNuevoPresupuesto(),
    presuGuardar: async () => {
      const g = await guardar('presupuestos', estado.presu, 'Presupuesto guardado');
      estado.presu = copia(g); estado.presuSucio = false; pintar();
    },
    presuVer: () => verPresupuesto(),
    presuDuplicar: async () => {
      const p = copia(estado.presu); delete p.id; delete p.creado;
      Object.assign(p, { folio: siguienteFolio(+hoyISO().slice(0, 4)), fecha: hoyISO(), estado: 'Borrador', autor: Datos.usuario().nombre });
      const g = await guardar('presupuestos', p, 'Copia creada: ' + p.folio);
      estado.presu = null; estado.presuSucio = false; location.hash = '#/presupuesto/' + g.id;
    },
    presuBorrar: async () => {
      if (!confirm('¿Eliminar el presupuesto ' + estado.presu.folio + '? No se puede deshacer.')) return;
      const id = estado.presu.id; estado.presu = null; estado.presuSucio = false;
      await borrar('presupuestos', id, 'Presupuesto eliminado'); location.hash = '#/presupuestos';
    },
    presuAgregar: () => { estado.presu.conceptos.push({ servicio: '', descripcion: '', costo: '', cantidad: 1, nota: '' }); estado.presuSucio = true; pintar(); },
    presuAgregarCat: () => { const c = Presupuestos.concepto($('#presuCatalogo').value, estado.presu.ejercicio || +hoyISO().slice(0, 4)); if (c) { estado.presu.conceptos.push(c); estado.presuSucio = true; pintar(); } },
    presuQuitar: el => { const i = +el.dataset.i; if (!confirm('¿Quitar el concepto ' + (i + 1) + '?')) return; estado.presu.conceptos.splice(i, 1); estado.presuSucio = true; pintar(); },
    presuMover: el => { const i = +el.dataset.i, j = i + +el.dataset.d, cs = estado.presu.conceptos; if (j < 0 || j >= cs.length) return; const t = cs[i]; cs[i] = cs[j]; cs[j] = t; estado.presuSucio = true; pintar(); },
    presuMoral: () => { estado.presu.impuestos = { iva: true, retIva: true, retIsr: true }; estado.presuSucio = true; pintar(); },
    presuSinImp: () => { estado.presu.impuestos = {}; estado.presuSucio = true; pintar(); },
    presuCondDef: () => { if (!confirm('¿Cambiar las condiciones por las predeterminadas?')) return; estado.presu.condiciones = Presupuestos.CONDICIONES.slice(); estado.presuSucio = true; pintar(); },
    bajarLote: () => { if (ultimoLote) descargar(new Blob([ultimoLote.res.lote], { type: 'application/pdf' }), ultimoLote.nombreLote); },
    bajarZip: async () => { if (!ultimoLote) return; try { descargar(await Constancias.zip(ultimoLote.res, ultimoLote.nombreLote), ultimoLote.nombreZip); } catch (e) { toast(e.message, true); } },
    loteDrive: () => loteDrive(),
    generarDC3: el => generarDC3(el.dataset.id),
    verDC3: el => verDC3(el.dataset.id),
    ordenClaude: el => ordenClaude(el.dataset.id),
    cancelarConst: el => estadoConstancia(el.dataset.id, true),
    reactivarConst: el => estadoConstancia(el.dataset.id, false),
    constanciasEvento: el => constanciasEvento(el.dataset.id),
    editarCliente: el => formCliente(porId('clientes', el.dataset.id)),
    unirCliente: el => unirClientes(el.dataset.id, el.dataset.o),
    nuevoInmueble: el => formInmueble(null, el.dataset.id),
    editarInmueble: el => { const i = porId('inmuebles', el.dataset.id); formInmueble(i, i.clienteId); },
    nuevoServicio: el => formServicio(el.dataset.id),
    editarServicio: el => { const s = servicio(el.dataset.id); formServicio(s.inmuebleId, s); },
    nuevoEvento: el => formEvento(el.dataset.id),
    evento: el => { const ev = porId('eventos', el.dataset.id); formEvento(ev.servicioId, ev); },
    pestana: el => { estado.pestanaServicio = el.dataset.p; pintar(); },
    copiarEjercicio: async el => {
      const sig = estado.ejercicio + 1;
      const actuales = DB.servicios.filter(s => s.inmuebleId === el.dataset.id && +s.ejercicio === estado.ejercicio);
      const nuevos = actuales.filter(s => TIPOS_MULTIPLES.indexOf(s.tipo) >= 0 || !DB.servicios.some(x => x.inmuebleId === s.inmuebleId && x.tipo === s.tipo && +x.ejercicio === sig));
      if (!nuevos.length) { toast('Esos servicios ya existen en ' + sig + '.'); return; }
      if (!confirm('¿Copiar ' + nuevos.length + ' servicio(s) al ejercicio ' + sig + '? Se crean en cero, sin fechas ni avance.')) return;
      for (const s of nuevos) {
        const d = Object.assign({}, s.datos || {}); delete d.resultado; delete d.fechaNotificacion; delete d.escritos; delete d.resoluciones; delete d.noAplica; if (TIPOS_AVANCE_LIBRE.indexOf(s.tipo) >= 0) d.avance = 0;
        await Datos.guardar('servicios', { inmuebleId: s.inmuebleId, tipo: s.tipo, ejercicio: sig, modalidad: s.modalidad, etapas: {}, datos: d });
      }
      estado.ejercicio = sig; refrescarDB(); toast('Servicios copiados a ' + sig);
    },
    whatsapp: async el => {
      const ev = porId('eventos', el.dataset.id); const s = servicio(ev.servicioId); const { i, c } = cadena(s);
      const tel = telWhatsApp(i.contactoTel);
      if (!tel) { toast('El inmueble no tiene teléfono de contacto.', true); return; }
      window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(mensajeSimulacro(ev, i, DB.eventos, firmaWhatsApp())), '_blank', 'noopener');
      await guardar('eventos', Object.assign({}, ev, { avisoEnviado: hoyISO() }), 'Aviso marcado como enviado');
    },
    avisoHecho: async el => { const ev = porId('eventos', el.dataset.id); await guardar('eventos', Object.assign({}, ev, { avisoEnviado: hoyISO() }), 'Aviso marcado como enviado'); },
    mes: el => { const d = +el.dataset.d; if (!d) estado.calMes = hoyISO().slice(0, 7); else estado.calMes = sumarDias(estado.calMes + '-15', d * 30).slice(0, 7); pintar(); },
    mesPagos: el => { estado.mesPagos = sumarDias(estado.mesPagos + '-15', +el.dataset.d * 30).slice(0, 7); pintar(); },
    dia: el => abrirDia(el.dataset.f),
    nuevoAgenda: el => { cerrarModal(); formAgenda(null, el.dataset.f); },
    agenda: el => { const a = porId('agenda', el.dataset.id); if (a) { cerrarModal(); formAgenda(a); } },
    programarDia: el => { const sid = $('#selProg').value; cerrarModal(); formEvento(sid, null, el.dataset.f); },
    importarPrograma: el => dialogoImportar(el.dataset.id),
    verDoc: el => verDocumento(el.dataset.id),
    bajarFormato: el => bajarFormato(el.dataset.id),
    subirFormatos: () => subirFormatos(),
    plantillaParticipantes: () => {
      const d = DB.documentos.filter(x => x.categoria === 'formatoGV' && x.nombre.startsWith('GV-CA-PL-001') && x.nombre.toLowerCase().endsWith('.xlsx')).sort((x, y) => String(y.actualizado || '').localeCompare(String(x.actualizado || '')))[0];
      if (d) bajarFormato(d.id); else toast('Falta la plantilla GV-CA-PL-001: la Directora puede subirla en Formatos Grupo VIME.', true);
    },
    quitarFormato: async el => { const d = porId('documentos', el.dataset.id); if (d && confirm('¿Quitar «' + d.nombre + '» de la app? El archivo sigue en su Drive.')) await borrar('documentos', d.id, 'Formato quitado'); },
    verGuion: el => verGuion(el.dataset.id),
    editarGuion: el => formGuion(el.dataset.id),
    reporteAvance: el => dialogoReporte(el.dataset.id),
    nuevaResolucion: el => formResolucion(servicio(el.dataset.id)),
    editarResolucion: el => { const s = servicio(el.dataset.id); formResolucion(s, resolucionesPIPC(s).find(r => r.id === el.dataset.r)); },
    nuevoEscrito: el => {
      const s = servicio(el.dataset.id), rid = el.dataset.r;
      formulario('Escrito mensual de avance (PIPC CONDICIONADO)', [{ k: 'fecha', t: 'Fecha de presentación', tipo: 'date', req: true }, { k: 'nota', t: 'Nota', ancho: true }], { fecha: hoyISO() }, async v => {
        const r = resolucionesPIPC(s).find(x => x.id === rid);
        await cambiarResolucion(s.id, rid, { escritos: (r.escritos || []).filter(x => x.fecha.slice(0, 7) !== v.fecha.slice(0, 7)).concat([v]) }, 'Escrito registrado. Suba el acuse como evidencia.');
      });
    },
    borrarEscrito: async el => {
      if (!confirm('¿Quitar este escrito?')) return;
      const r = resolucionesPIPC(servicio(el.dataset.id)).find(x => x.id === el.dataset.r);
      await cambiarResolucion(el.dataset.id, el.dataset.r, { escritos: (r.escritos || []).filter(x => x.fecha !== el.dataset.f) });
    },
    docRes: el => dialogoDoc(el.dataset.id, el.dataset.modo === 'archivo', { eventoId: el.dataset.ev, resolucionId: el.dataset.res, categoria: el.dataset.cat, escritoMes: el.dataset.esc, titulo: el.dataset.tit }),
    subirDoc: el => dialogoDoc(el.dataset.id, true),
    enlaceDoc: el => dialogoDoc(el.dataset.id, false),
    borrarDoc: async el => { if (confirm('¿Quitar este documento de la lista? (El archivo en Drive no se borra.)')) await borrar('documentos', el.dataset.id, 'Documento quitado'); },
    nuevoPendiente: el => formPendiente(el.dataset.id),
    editarPendiente: el => { const p = porId('pendientes', el.dataset.id); formPendiente(p.servicioId, p); },
    agregarNota: async el => {
      const t = $('#txtNota').value.trim(); if (!t) return;
      await guardar('notas', { servicioId: el.dataset.id, texto: t, autor: Datos.usuario().nombre, fecha: hoyISO() }, 'Nota agregada');
    },
    nuevoMov: el => {
      const tipo = el.dataset.t, sid = el.dataset.id;
      if (!DB.cobros) { toast('Espere a que carguen los pagos.', true); return; }
      const campos = [{ k: 'fecha', t: 'Fecha', tipo: 'date', req: true }, { k: 'monto', t: 'Monto', tipo: 'moneda', req: true }, { k: 'folio', t: tipo === 'factura' ? 'Folio de la factura' : 'Forma de pago / referencia' }, { k: 'nota', t: 'Nota', ancho: true }];
      formulario(tipo === 'pago' ? 'Registrar pago o anticipo' : 'Registrar factura emitida', campos, { fecha: hoyISO() }, async v => {
        const c = (DB.cobros || []).find(x => x.id === sid) || { id: sid, precio: 0, requiereFactura: false, movimientos: [] };
        await guardar('cobros', Object.assign({}, c, { movimientos: (c.movimientos || []).concat([Object.assign({ id: Datos.nuevoId('mov'), tipo }, v)]) }), 'Movimiento registrado');
      });
    },
    borrarMov: async el => {
      if (!confirm('¿Eliminar este movimiento?')) return;
      const c = DB.cobros.find(x => x.id === el.dataset.id);
      await guardar('cobros', Object.assign({}, c, { movimientos: c.movimientos.filter(m => m.id !== el.dataset.m) }), 'Movimiento eliminado');
    },
    editarFirma: () => formulario('Firma del aviso de WhatsApp', [
      { k: 'empresa', t: 'Empresa', req: true }, { k: 'area', t: 'Área (en negritas)', req: true },
      { k: 'telefono', t: 'Teléfono', req: true }, { k: 'nombre', t: 'Nombre (en cursivas)', req: true }
    ], firmaWhatsApp(), async v => {
      await guardar('ajustes', Object.assign({}, (DB.ajustes || []).find(x => x.id === 'firmaWhatsApp') || { id: 'firmaWhatsApp' }, v), 'Firma guardada');
    }),
    nuevoResp: () => formulario('Responsable externo', [{ k: 'nombre', t: 'Nombre (persona o empresa)', req: true, ancho: true }], {}, async v => { await guardar('responsables', v, 'Agregado'); }),
    borrarResp: async el => { if (confirm('¿Quitar de la lista?')) await borrar('responsables', el.dataset.id); },
    reiniciar: () => { if (confirm('¿Borrar todo y volver a los datos ficticios de prueba?')) { Datos.reiniciarPrueba(); cargarTodo(); } },
    salir: () => { Datos.cerrarSesion(); location.reload(); }
  };

  function formPendiente(servicioId, p) {
    formulario(p ? 'Editar documento pendiente' : 'Documento que debe entregar el cliente', [
      { k: 'descripcion', t: 'Documento', req: true, ancho: true },
      { k: 'fechaLimite', t: 'Fecha límite', tipo: 'date' },
      { k: 'entregado', t: 'Fecha de entrega', tipo: 'date', ayuda: 'Déjelo vacío si aún no lo entrega.' }
    ], p || {}, async v => { await guardar('pendientes', Object.assign({ servicioId }, p || {}, v), 'Guardado'); }, p ? { borrar: async () => borrar('pendientes', p.id) } : null);
  }

  function dialogoDoc(servicioId, archivo, extra) {
    extra = extra || null;
    const evs = DB.eventos.filter(e => e.servicioId === servicioId && !e.cancelado);
    const selEv = !extra && evs.length ? '<div class="campo ancho"><label>Relacionado con</label><select id="docEvento"><option value="">Todo el servicio</option>' + evs.map(e => '<option value="' + e.id + '">' + esc(tituloEvento(e) + ' · ' + fechaCorta(e.fecha)) + '</option>').join('') + '</select></div>' : '';
    abrirModal((archivo ? 'Subir PDF o foto' : 'Agregar enlace de Drive') + (extra ? ' · ' + extra.titulo : ''), '<form class="form" id="formDoc">' +
      (archivo ? '<div class="campo ancho"><label>Archivos (PDF o fotos, hasta 20 MB cada uno)</label><input type="file" id="docArchivo" accept="' + (extra && extra.categoria === 'guion' ? '.pdf,.doc,.docx,application/pdf,image/*' : 'application/pdf,image/*') + '" multiple required></div>'
        : '<div class="campo ancho"><label>Nombre del documento *</label><input id="docNombre" required></div><div class="campo ancho"><label>Enlace (Google Drive) *</label><input id="docUrl" type="url" placeholder="https://drive.google.com/…" required></div>') +
      selEv + '<div class="error-form" id="errDoc" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn" type="submit">' + (archivo ? 'Subir' : 'Agregar') + '</button></div></form>');
    $('#formDoc').addEventListener('submit', async e => {
      e.preventDefault();
      const evId = $('#docEvento') ? $('#docEvento').value : '';
      const err = $('#errDoc'); const btn = e.submitter; btn.disabled = true;
      try {
        const s = servicio(servicioId); const { i, c } = cadena(s);
        const base = Object.assign({ servicioId, eventoId: evId, autor: Datos.usuario().nombre, fecha: hoyISO() }, extra ? { eventoId: extra.eventoId || evId, resolucionId: extra.resolucionId || '', categoria: extra.categoria, escritoMes: extra.escritoMes || '' } : {});
        if (archivo) {
          const fs = Array.from($('#docArchivo').files);
          if (!fs.length) throw new Error('Elija al menos un archivo.');
          for (const f of fs) {
            btn.textContent = 'Subiendo ' + f.name + '…';
            const r = await Datos.subirArchivo(f, [nombreCli(c), i.nombreComercial, String(s.ejercicio), cortoServicio(s)].concat(extra ? [extra.resolucionId ? 'Resoluciones' : extra.eventoId ? 'Guiones' : 'Otros'] : []));
            await Datos.guardar('documentos', Object.assign({ nombre: r.nombre, url: r.url, driveId: r.driveId || '' }, base));
          }
        } else {
          const url = $('#docUrl').value.trim(); if (!/^https?:\/\//.test(url)) throw new Error('El enlace debe empezar con https://');
          await Datos.guardar('documentos', Object.assign({ nombre: $('#docNombre').value.trim(), url }, base));
        }
        cerrarModal(); refrescarDB(); toast('Documento agregado');
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; btn.textContent = archivo ? 'Subir' : 'Agregar'; }
    });
  }

  /* ======================= Capacitaciones: cursos, participantes y constancias ======================= */
  const MODALIDADES = ['Presencial', 'En línea', 'Mixta'];
  const regAjuste = id => (DB.ajustes || []).find(x => x.id === id);
  // Los retirados (y las firmas reemplazadas) se conservan ocultos: los cursos ya emitidos los necesitan para reimprimir
  function instructoresTodos() { return (regAjuste('instructores') || {}).lista || []; }
  function instructores() { return instructoresTodos().filter(x => !x.archivado); }
  function instructorDe(id) { return instructoresTodos().find(x => x.id === id) || null; }
  const nombreIns = x => x ? ((x.titulo || '') + ' ' + (x.nombre || '')).trim() : '';
  const anioCurso = cu => String(cu.fechaFin || cu.fechaInicio || hoyISO()).slice(0, 4);
  /** Registros que aplican en un año: los de ese año y, si una casilla está vacía, los generales. */
  function registrosDe(ins, anio) { const g = ins.registros || [], a = (ins.registrosAnio || {})[anio] || []; return [0, 1].map(k => a[k] || g[k] || ''); }
  /** El capacitador maneja registros por año y falta el de ese año. */
  function faltaRegistroAnio(ins, anio) { const R = ins.registrosAnio || {}; return Object.keys(R).length > 0 && !R[anio]; }
  /** Copia fija del capacitador para un curso: es lo que se imprime aunque después cambie su ficha. */
  function fotoInstructor(ins, cu) {
    const o = { id: ins.id, titulo: ins.titulo || '', nombre: ins.nombre || '', cargo: ins.cargo || '', registros: registrosDe(ins, anioCurso(cu)), fijado: hoyISO() };
    if (ins.firmaDriveId) o.firmaDriveId = ins.firmaDriveId; if (ins.firmaData) o.firmaData = ins.firmaData;
    return o;
  }
  /** Capacitador con el que sale un curso: el fijado al emitir o, si aún no se emite, su ficha actual con los registros del año del curso. */
  function instructorCurso(cu) {
    if (cu.instructorFijo) return cu.instructorFijo;
    const ins = instructorDe(cu.instructorId); return ins ? Object.assign({}, ins, { registros: registrosDe(ins, anioCurso(cu)) }) : null;
  }
  const cursoEmitido = cu => tieneFolios(cu) || !!cu.generadas || !!cu.dc3Generadas;
  /** Curso con los datos del capacitador fijados (si ya lo estaban, no cambian). */
  function conFoto(cu) { if (cu.instructorFijo) return cu; const ins = instructorDe(cu.instructorId); return ins ? Object.assign({}, cu, { instructorFijo: fotoInstructor(ins, cu) }) : cu; }
  /** Antes de cambiar o retirar un capacitador: fija sus datos actuales en los cursos ya emitidos que aún no los tenían. */
  async function fijarCursosDe(insId) {
    await Datos.cargar(); DB = Datos.vista();
    const l = (DB.cursos || []).filter(c => c.instructorId === insId && cursoEmitido(c) && !c.instructorFijo);
    for (const c of l) await Datos.guardar('cursos', conFoto(c));
    DB = Datos.vista(); return l.length;
  }
  async function actualizarCapacitador(cuId) {
    const cu = cursoPorId(cuId), ins = instructorDe(cu.instructorId); if (!ins) return;
    const n = fotoInstructor(ins, cu), f = cu.instructorFijo || {};
    if (!confirm('Las constancias de este curso se reimprimirán con los datos ACTUALES del capacitador para ' + anioCurso(cu) + ':\n\n' + nombreIns(n) + '\n' + (n.registros.filter(Boolean).join('\n') || 'Sin registros') + '\n\nAhora tienen:\n' + nombreIns(f) + '\n' + ((f.registros || []).filter(Boolean).join('\n') || 'Sin registros') + '\n\nÚselo solo para corregir un error. ¿Continuar?')) return;
    try { await cambiarNombreValidacion(cu, nombreIns(n)); await guardar('cursos', Object.assign({}, cu, { instructorFijo: n }), 'Datos del capacitador actualizados en este curso'); } catch (e) { toast(e.message, true); }
  }
  /** La página pública de validación debe mostrar el mismo capacitador que la constancia. */
  async function cambiarNombreValidacion(cu, nombre) {
    const fs = (cu.folioEmpresa ? [cu.folioEmpresa] : []).concat((cu.participantes || []).map(p => p.folio).filter(Boolean));
    for (const f of fs) { const g = registroDe(f); if (g && g.instructor !== nombre) await Datos.guardar('constancias', Object.assign({}, g, { instructor: nombre })); }
    DB = Datos.vista();
  }
  async function guardarInstructores(lista, msg) { await guardar('ajustes', Object.assign({ id: 'instructores' }, regAjuste('instructores') || {}, { lista }), msg); }
  const cursoPorId = id => porId('cursos', id);
  function quienCurso(cu) {
    const s = cu.servicioId && servicio(cu.servicioId);
    if (s) { const { i, c } = cadena(s); return nombreCli(c) + ' · ' + (i.nombreComercial || ''); }
    return cu.empresa || 'Grupo abierto';
  }
  function fechasCurso(cu) { return cu.fechasTexto || textoFechasCurso(cu.fechaInicio, cu.fechaFin); }
  function registroDe(folio) { return (DB.constancias || []).find(x => x.folio === folio); }
  const aplicaDC3 = cu => cu.aplicaDC3 !== 'no';
  // Si un navegador aún tiene la página anterior en memoria, no debe romperse la vista del curso
  const dc3Listo = () => typeof Dc3 !== 'undefined' && typeof Dc3.textoOcupacion === 'function';
  const textoOcup = v => dc3Listo() ? Dc3.textoOcupacion(v) : String(v || '');
  const opcionesOcup = primera => dc3Listo() ? Dc3.opcionesOcupacion(primera) : [primera];
  /** Ocupación con la que sale en la DC-3: la del participante o, si no tiene, la del curso. */
  const ocupacionDe = (p, cu) => String(p.ocupacion || '').trim() || String(cu.ocupacionDefault || '').trim();
  const areasDC3 = () => (typeof Dc3 !== 'undefined' ? Dc3.AREAS : [['6000', 'Seguridad']]);
  // Representantes de la DC-3: «aplica» (con nombre), «no_aplica» o «no_cuenta» (en ambos casos queda en blanco en la DC-3)
  const ESTADOS_REP = [{ v: 'aplica', t: 'APLICA (escribir el nombre)' }, { v: 'no_aplica', t: 'NO APLICA' }, { v: 'no_cuenta', t: 'NO CUENTA con el dato' }];
  const TEXTO_REP = { aplica: 'APLICA', no_aplica: 'NO APLICA', no_cuenta: 'NO CUENTA con el dato' };
  const estadoRep = (cu, k) => cu[k + 'Estado'] || 'aplica';
  const nombreRep = (cu, k) => estadoRep(cu, k) === 'aplica' ? String(cu[k] || '').trim() : '';
  const RFC_VALIDO = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
  /** Datos de la empresa que faltan para poder emitir las DC-3. */
  function faltaDC3(cu) {
    if (!aplicaDC3(cu)) return [];
    const f = [];
    if (!cu.rfcEmpresa) f.push('RFC de la empresa'); else if (!RFC_VALIDO.test(cu.rfcEmpresa)) f.push('RFC de la empresa válido');
    if (estadoRep(cu, 'repLegal') === 'aplica' && !nombreRep(cu, 'repLegal')) f.push('nombre del representante legal');
    if (estadoRep(cu, 'repTrab') === 'aplica' && !nombreRep(cu, 'repTrab')) f.push('nombre del representante de los trabajadores');
    return f;
  }
  const textoRep = (cu, k) => estadoRep(cu, k) === 'aplica' ? (esc(nombreRep(cu, k)) || '<span style="color:var(--rojo)">Falta el nombre</span>') : '<span class="sub">' + TEXTO_REP[estadoRep(cu, k)] + ' (en blanco en la DC-3)</span>';
  const esEmpresa = cu => cu.tipoConstancia === 'empresa';
  const tieneFolios = cu => !!cu.folioEmpresa || (cu.participantes || []).some(p => p.folio);
  function problemas(p, todos, dc3) {
    const e = [];
    if (!p.nombres) e.push('Falta nombre');
    if (!p.apellidoPaterno) e.push('Falta apellido paterno');
    if (dc3) {
      const v = Constancias.validarCURP(p.curp); if (v) e.push(v);
      if (!p.curp) e.push('Falta CURP (DC-3)');
    }
    if (p.curp && todos.filter(x => x.curp === p.curp).length > 1) e.push('CURP repetida');
    return e;
  }
  function descargar(blob, nombre) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function urlValidacion(folio) { return 'verifica.html' + (folio ? '?f=' + encodeURIComponent(folio) : ''); } // misma página pública que abre el QR

  function vistaCapacitaciones() {
    titulo('Capacitaciones');
    const cursos = (DB.cursos || []).slice().sort((a, b) => String(b.fechaInicio || '').localeCompare(String(a.fechaInicio || '')));
    const regs = DB.constancias || [];
    const nPart = cursos.reduce((t, c) => t + (c.participantes || []).length, 0);
    const f = norm(estado.filtroConst || '');
    const lista = regs.filter(r => !f || norm(r.folio + ' ' + r.nombre + ' ' + r.curso).includes(f)).sort((a, b) => String(b.emitida || '').localeCompare(String(a.emitida || '')) || String(b.folio).localeCompare(String(a.folio)));
    return '<div class="kpis">' +
      '<div class="kpi"><b>' + cursos.length + '</b><span>Cursos registrados</span></div>' +
      '<div class="kpi"><b>' + nPart + '</b><span>Participantes</span></div>' +
      '<div class="kpi"><b>' + regs.filter(r => r.estado !== 'cancelada').length + '</b><span>Constancias vigentes</span></div>' +
      '<div class="kpi"><b>' + instructores().length + '</b><span>Capacitadores</span></div></div>' +
      '<div class="rejilla dos"><div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Cursos impartidos</h3><button class="btn" data-acc="nuevoCurso">+ Nuevo curso</button></div>' +
      '<p class="sub">Cada curso guarda su lista de participantes, el capacitador y los folios de sus constancias. Desde una capacitación del calendario también puede abrir su curso con «Participantes y constancias».</p>' +
      (cursos.length ? '<div class="lista">' + cursos.map(cu => {
        const ps = cu.participantes || []; const em = ps.filter(p => p.folio).length;
        return '<div class="fila clic" data-acc="ir" data-h="#/curso/' + cu.id + '"><div style="width:6px;align-self:stretch;border-radius:3px;background:var(--azul)"></div><div class="crece"><b>' + esc(cu.curso) + '</b>' +
          (esEmpresa(cu) ? (cu.folioEmpresa ? ' <span class="etiqueta" style="background:var(--verde)">Constancia de empresa emitida</span>' : ' <span class="etiqueta borde" style="color:var(--marino)">Constancia para toda la empresa</span>')
            : ps.length && em === ps.length ? ' <span class="etiqueta" style="background:var(--verde)">Constancias emitidas</span>' : em ? ' <span class="etiqueta" style="background:var(--ambar)">' + em + ' de ' + ps.length + ' emitidas</span>' : '') +
          (aplicaDC3(cu) ? '' : ' <span class="etiqueta borde" style="color:var(--gris)">Sin DC-3</span>') +
          '<div class="sub">' + esc(quienCurso(cu)) + ' · ' + esc(fechaCorta(cu.fechaInicio)) + (cu.fechaFin && cu.fechaFin !== cu.fechaInicio ? ' al ' + esc(fechaCorta(cu.fechaFin)) : '') + ' · ' + esc(cu.modalidad || '') + ' · ' + esc(cu.horas || '—') + ' h · ' + ps.length + ' participante' + (ps.length === 1 ? '' : 's') + '</div></div></div>';
      }).join('') + '</div>' : '<div class="vacio">Aún no hay cursos. Cree uno con «+ Nuevo curso».</div>') + '</div></div>' +
      '<div><div class="tarjeta"><div class="tarjeta-cab"><h3>Capacitadores</h3><button class="btn chico" data-acc="nuevoInstructor">+ Agregar</button></div>' +
      '<p class="sub">Nombre, registros y firma digital que se imprimen en la constancia (un capacitador por constancia). Si un registro se renueva cada año, agregue el nuevo en «Editar»: lo ya emitido no cambia.</p>' +
      (instructores().length ? instructores().map(x => '<div class="fila"><div class="avatar">' + esc((x.nombre || '?')[0]) + '</div><div class="crece"><b>' + esc(((x.titulo || '') + ' ' + x.nombre).trim()) + '</b><div class="sub">' + esc(registrosDe(x, hoyISO().slice(0, 4)).filter(Boolean).join(' · ') || 'Sin registros') + (Object.keys(x.registrosAnio || {}).length ? '<br>Registros por año: ' + esc(Object.keys(x.registrosAnio).sort().join(', ')) : '') + '</div></div>' +
        ((x.firmaData || x.firmaDriveId) ? '<span class="etiqueta" style="background:var(--verde)">Firma ✓</span>' : '<span class="etiqueta" style="background:var(--rojo)">Sin firma</span>') +
        '<button class="btn sec chico" data-acc="editarInstructor" data-id="' + x.id + '">Editar</button></div>').join('') : '<div class="vacio">Agregue al menos un capacitador con su firma.</div>') + '</div>' +
      '<div class="tarjeta"><h3>Validación pública</h3><p class="sub">Cada constancia lleva un folio y un código QR. Cualquier persona puede escanearlo o abrir la página de validación y escribir el folio: verá el nombre, el curso, las fechas, las horas, el capacitador y si la constancia está vigente. La CURP nunca se muestra.</p>' +
      '<a class="btn sec" href="' + esc(urlValidacion('')) + '" target="_blank" rel="noopener">Abrir página de validación</a></div></div></div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Registro de constancias emitidas (' + regs.length + ')</h3><input class="buscador" id="buscarConst" placeholder="Buscar folio, nombre o curso…" value="' + esc(estado.filtroConst || '') + '"></div>' +
      (lista.length ? '<div style="overflow-x:auto"><table class="tabla"><thead><tr><th>Folio</th><th>Participante</th><th>Curso</th><th>Emitida</th><th>Estado</th><th></th></tr></thead><tbody>' +
        lista.slice(0, 200).map(r => '<tr><td><b>' + esc(r.folio) + '</b></td><td>' + esc(r.nombre) + '</td><td>' + esc(r.curso) + '</td><td>' + esc(fechaCorta(String(r.emitida || '').slice(0, 10))) + '</td><td>' +
          (r.estado === 'cancelada' ? '<span class="etiqueta" style="background:var(--rojo)">Cancelada</span>' : '<span class="etiqueta" style="background:var(--verde)">Vigente</span>') + '</td><td style="white-space:nowrap">' +
          '<a class="btn-icono" href="' + esc(urlValidacion(r.folio)) + '" target="_blank" rel="noopener" title="Ver validación pública">🔎</a>' +
          (r.estado === 'cancelada' ? '<button class="btn sec chico" data-acc="reactivarConst" data-id="' + esc(r.folio) + '">Reactivar</button>' : '<button class="btn sec chico" data-acc="cancelarConst" data-id="' + esc(r.folio) + '">Cancelar</button>') + '</td></tr>').join('') +
        '</tbody></table></div>' : '<div class="vacio">' + (regs.length ? 'Sin resultados.' : 'Aún no se ha emitido ninguna constancia.') + '</div>') + '</div>';
  }
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  function vistaCurso(id) {
    const cu = cursoPorId(id); if (!cu) return '<div class="vacio">Curso no encontrado.</div>';
    titulo('Curso · ' + cu.curso);
    const ins = instructorCurso(cu), insAct = instructorDe(cu.instructorId);
    const ps = cu.participantes || [];
    const pend = ps.filter(p => !p.folio && !p.excluir);
    const dc3 = aplicaDC3(cu), emp = esEmpresa(cu);
    const conErr = ps.filter(p => problemas(p, ps, dc3).length);
    const regEmp = cu.folioEmpresa && registroDe(cu.folioEmpresa);
    const emitidas = ps.filter(p => p.folio);
    const anio = String(cu.fechaFin || cu.fechaInicio || '').slice(0, 4);
    const dato = (t, v) => '<div class="dato"><small>' + t + '</small><div>' + v + '</div></div>';
    return '<div class="migas"><a href="#/capacitaciones">Capacitaciones</a> › ' + esc(cu.curso) + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><div><span class="etiqueta" style="background:var(--azul)">Curso</span><h2 style="margin-top:8px">' + esc(cu.curso) + '</h2><div class="sub">' + esc(quienCurso(cu)) + '</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn acento chico" data-acc="otroCurso" data-id="' + cu.id + '" title="Nuevo curso con los datos de esta empresa y sus participantes">♻ Otro curso para esta empresa</button><button class="btn sec chico" data-acc="editarCurso" data-id="' + cu.id + '">Editar</button></div></div>' +
      '<div class="datos">' + dato('Modalidad', esc(cu.modalidad || '—')) + dato('Fechas', esc(fechasCurso(cu) || '—')) + dato('Duración', esc(cu.horas || '—') + ' horas') +
      dato('Sede', esc(cu.sede || '—')) + dato('Capacitador', ins ? esc(nombreIns(ins)) + ((ins.firmaData || ins.firmaDriveId) ? '' : ' <span class="etiqueta" style="background:var(--rojo)">sin firma</span>') : '<span style="color:var(--rojo)">Sin asignar</span>') +
      (ins ? dato('Registros que se imprimen', (ins.registros || []).filter(Boolean).map(esc).join('<br>') || '<span class="sub">Sin registros</span>') : '') +
      (cu.instructorFijo ? dato('Datos del capacitador', '🔒 Fijados el ' + esc(fechaCorta(cu.instructorFijo.fijado)) + (insAct ? ' <button class="btn sec chico" data-acc="actualizarCapacitador" data-id="' + cu.id + '" title="Solo para corregir un error">Actualizar</button>' : '')) : '') +
      dato('Constancia de participación', emp ? 'Una para toda la empresa: «' + esc(textoEmpresa(cu)) + '»' : 'Una por participante') +
      dato('DC-3', dc3 ? '<b style="color:var(--verde)">APLICA</b>' : '<b style="color:var(--gris)">NO APLICA</b>') +
      (dc3 ? dato('Área temática', esc(((areasDC3().find(a => a[0] === cu.areaTematica) || [])[0] || '—') + ' ' + ((areasDC3().find(a => a[0] === cu.areaTematica) || [])[1] || ''))) + dato('Ocupación predeterminada', cu.ocupacionDefault ? esc(textoOcup(cu.ocupacionDefault)) : '<span class="sub">Ninguna (cada participante con la suya)</span>') + dato('RFC de la empresa', cu.rfcEmpresa ? esc(cu.rfcEmpresa) + (RFC_VALIDO.test(cu.rfcEmpresa) ? '' : ' <span class="etiqueta" style="background:var(--rojo)">revisar</span>') : '<span style="color:var(--rojo)">Falta</span>') +
        dato('Representante legal', textoRep(cu, 'repLegal')) + dato('Representante de los trabajadores', textoRep(cu, 'repTrab')) : '') +
      dato('Folios', esc(prefijoFolio(cu)) + (emp ? '-NNN (uno para la empresa)' : '-001, -002…')) + '</div>' +
      (!cu.instructorFijo && insAct && faltaRegistroAnio(insAct, anioCurso(cu)) ? '<div class="aviso-it ambar" style="margin-top:12px;cursor:default"><div><b>Falta el registro ' + esc(anioCurso(cu)) + ' del capacitador</b><span>Captúrelo en Capacitaciones › Capacitadores antes de emitir; si no, se imprimirán sus registros generales.</span></div></div>' : '') +
      (faltaDC3(cu).length ? '<div class="aviso-it rojo" style="margin-top:12px;cursor:default"><div><b>Faltan datos para emitir las DC-3</b><span>Complete en «Editar»: ' + esc(faltaDC3(cu).join(', ')) + '.</span></div></div>' : '') + '</div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>Participantes (' + ps.length + ')</h3><div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btn sec" data-acc="plantillaParticipantes" title="Plantilla para que el cliente llene los datos de sus trabajadores">⬇ Plantilla de Excel</button><button class="btn sec" data-acc="importarLista" data-id="' + cu.id + '">📥 Importar lista (Excel, Word o foto)</button><button class="btn sec" data-acc="reutilizarLista" data-id="' + cu.id + '" title="Copiar los participantes de otro curso ya registrado">♻ Reutilizar lista</button><button class="btn acento" data-acc="nuevoParticipante" data-id="' + cu.id + '">+ Agregar</button></div></div>' +
      (emp ? '<p class="sub">Con constancia para toda la empresa la lista es opcional' + (dc3 ? ', pero se necesita para las DC-3.' : '; sirve como registro de asistencia.') + '</p>' : '') +
      (conErr.length ? '<div class="aviso-it ambar"><div><b>' + conErr.length + ' participante' + (conErr.length === 1 ? '' : 's') + ' con datos por revisar</b><span>' + (dc3 ? 'La CURP correcta es obligatoria para la DC-3.' : 'Revise nombres y apellidos.') + '</span></div></div>' : '') +
      (ps.length ? '<div style="overflow-x:auto"><table class="tabla"><thead><tr><th>#</th><th>Nombre</th><th>CURP</th><th>Puesto</th><th>Folio</th><th></th></tr></thead><tbody>' +
        ps.map((p, k) => {
          const pr = problemas(p, ps, dc3); const r = p.folio && registroDe(p.folio);
          return '<tr><td>' + (k + 1) + '</td><td><b>' + esc(nombreParticipante(p)) + '</b>' + (pr.length ? '<div class="sub" style="color:var(--rojo)">' + esc(pr.join(' · ')) + '</div>' : '') + '</td><td>' + esc(p.curp || '—') + '</td><td>' + esc(p.puesto || '') + '</td><td>' +
            (p.folio ? '<b>' + esc(p.folio) + '</b>' + (r && r.estado === 'cancelada' ? ' <span class="etiqueta" style="background:var(--rojo)">Cancelada</span>' : '') : '<span class="sub">' + (emp ? 'En la de empresa' : 'Por emitir') + '</span>') + '</td><td style="white-space:nowrap">' +
            '<button class="btn-icono" data-acc="editarParticipante" data-id="' + cu.id + '" data-k="' + k + '" title="Editar">✎</button>' +
            (p.folio ? '' : '<button class="btn-icono" data-acc="quitarParticipante" data-id="' + cu.id + '" data-k="' + k + '" title="Quitar">✕</button>') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="vacio">Importe la lista de asistencia desde Excel, Word o una foto, o péguela desde la hoja de cálculo.</div>') + '</div>' +
      '<div class="tarjeta"><h3>Constancias de participación</h3>' +
      '<div class="etapa' + (ins && (ins.firmaData || ins.firmaDriveId) ? ' hecha' : '') + '"><span class="txt">1. Capacitador con firma digital asignado</span></div>' +
      (emp ? '<div class="etapa' + (cu.folioEmpresa ? ' hecha' : '') + '"><span class="txt">2. Folio de la constancia para toda la empresa' + (cu.folioEmpresa ? ': <b>' + esc(cu.folioEmpresa) + '</b>' + (regEmp && regEmp.estado === 'cancelada' ? ' <span class="etiqueta" style="background:var(--rojo)">Cancelada</span>' : '') : '') + '<div class="sub">«' + esc(textoEmpresa(cu)) + '»</div></span>' +
          (cu.folioEmpresa ? '' : '<button class="btn chico" data-acc="emitirCurso" data-id="' + cu.id + '">Asignar folio</button>') + '</div>'
        : '<div class="etapa' + (ps.length && !pend.length ? ' hecha' : '') + '"><span class="txt">2. Folios asignados y registrados para validación (' + emitidas.length + ' de ' + ps.length + ')</span>' +
          (pend.length ? '<button class="btn chico" data-acc="emitirCurso" data-id="' + cu.id + '">Asignar ' + pend.length + ' folio' + (pend.length === 1 ? '' : 's') + '</button>' : '') + '</div>') +
      '<div class="etapa' + (cu.generadas ? ' hecha' : '') + '"><span class="txt">3. ' + (emp ? 'Constancia de la empresa en PDF' : 'Constancias en PDF (lote para imprimir + una por participante)') + (cu.generadas ? ' <span class="sub">· última vez ' + esc(fechaCorta(String(cu.generadas).slice(0, 10))) + '</span>' : '') + '</span>' +
      ((emp ? cu.folioEmpresa : emitidas.length) ? '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sec chico" data-acc="verConstancias" data-id="' + cu.id + '">👁 Ver constancias emitidas</button>' + '<button class="btn acento chico" data-acc="generarConstancias" data-id="' + cu.id + '">⬇ Generar PDF</button>' + '</span>' : '') + '</div>' +
      (dc3 ? (() => {
        const L = listaDC3(cu);
        return '<div class="etapa' + (cu.dc3Generadas ? ' hecha' : '') + '"><span class="txt">4. DC-3 en PDF (formato STPS, sin QR) · ' + L.ps.length + ' participante' + (L.ps.length === 1 ? '' : 's') +
          (cu.dc3Generadas ? ' <span class="sub">· última vez ' + esc(fechaCorta(String(cu.dc3Generadas).slice(0, 10))) + '</span>' : '') +
          (L.faltas.length ? '<div class="sub" style="color:var(--rojo)">Falta: ' + esc(L.faltas.join('; ')) + '</div>' : '') + '</span>' +
          (!L.faltas.length && L.ps.length ? '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sec chico" data-acc="verDC3" data-id="' + cu.id + '">👁 Ver DC-3</button><button class="btn acento chico" data-acc="generarDC3" data-id="' + cu.id + '">⬇ Generar DC-3</button></span>' : '') + '</div>';
      })() : '') +
      '<p class="sub" style="margin-top:10px">Los PDF se arman en este equipo. Constancias de participación: diseño oficial con folio y QR (los folios los asigna el servidor y nunca se repiten). ' + (dc3 ? 'DC-3: formato de la STPS con los logotipos del asesor y del cliente, sin QR.' : '') + '</p></div>' +
      '<div class="tarjeta"><div class="tarjeta-cab"><h3>' + 'Material didáctico' + '</h3><button class="btn sec" data-acc="ordenClaude" data-id="' + cu.id + '">🤖 Orden para Claude</button></div>' +
      '<p class="sub">El material didáctico (Manual del Participante, Guía Visual y póster) lo genera la skill «Aula Virtual Grupo VIME» en Claude. Este botón arma la orden con los datos del curso, el capacitador, la lista y los folios para que solo la pegue en el chat junto con el contenido del curso. Las DC-3 ya se emiten aquí, en «Constancias de participación».</p></div>';
  }

  /* ---------- Reutilizar empresa y participantes de un curso anterior ---------- */
  const CAMPOS_EMPRESA_CURSO = ['empresa', 'rfcEmpresa', 'aplicaDC3', 'repLegalEstado', 'repLegal', 'repTrabEstado', 'repTrab', 'ocupacionDefault', 'tipoConstancia', 'leyendaEmpresa', 'sede'];
  const nombreLlano = p => norm([p.nombres, p.apellidoPaterno, p.apellidoMaterno].join(' ')).replace(/[^a-z0-9]+/g, ' ').trim();
  /** Participante para otro curso: sin folio ni marcas del curso anterior. */
  function copiaParticipante(p) { const o = {}; ['nombres', 'apellidoPaterno', 'apellidoMaterno', 'curp', 'puesto', 'ocupacion', 'empresa'].forEach(k => { o[k] = p[k] || ''; }); return o; }
  /** Ya está en la lista: misma CURP o, si a alguno le falta, mismo nombre completo. */
  function yaEnLista(p, lista) { return lista.some(x => p.curp && x.curp ? p.curp === x.curp : nombreLlano(p) === nombreLlano(x)); }
  /** Opciones de cursos agrupadas por empresa; primero la del curso de referencia. */
  function opcionesReutilizar(salvo, soloConLista, ref, elegido) {
    const g = {};
    (DB.cursos || []).filter(c => c.id !== salvo && (!soloConLista || (c.participantes || []).length)).forEach(c => { const n = c.empresa || quienCurso(c) || 'Sin empresa'; const k = claveRazon(n) || 'sin'; (g[k] = g[k] || { n, l: [] }).l.push(c); });
    const kr = ref ? claveRazon(ref) : '';
    return Object.keys(g).sort((a, b) => (b === kr) - (a === kr) || g[a].n.localeCompare(g[b].n)).map(k => '<optgroup label="' + esc(g[k].n) + '">' + g[k].l.sort((a, b) => String(b.fechaInicio || '').localeCompare(String(a.fechaInicio || ''))).map(c => { const n = (c.participantes || []).length; return '<option value="' + esc(c.id) + '"' + (c.id === elegido ? ' selected' : '') + '>' + esc(c.curso + ' · ' + fechaCorta(c.fechaInicio) + ' · ' + (n ? n + ' participante' + (n === 1 ? '' : 's') : 'sin lista')) + '</option>'; }).join('') + '</optgroup>').join('');
  }
  /** Lista con casillas para elegir participantes. «existentes»: los que ya están en el curso (no se repiten). */
  function pintarElegir(caja, ps, existentes, alCambiar) {
    const datos = ps.map(p => ({ p, ya: yaEnLista(p, existentes) }));
    caja.innerHTML = !ps.length ? '<p class="sub">Ese curso no tiene lista de participantes.</p>' : '<div class="campo check"><input type="checkbox" id="reuTodos" checked><label for="reuTodos">Seleccionar todos</label></div><div style="max-height:220px;overflow:auto;border:1px solid var(--gris-claro);border-radius:8px;padding:2px 10px;background:#fff">' +
      datos.map((d, k) => '<label style="display:flex;gap:8px;align-items:center;padding:5px 0;border-top:' + (k ? '1px solid #EEF1F5' : '0') + ';font-weight:400"><input type="checkbox" data-reu="' + k + '"' + (d.ya ? ' disabled' : ' checked') + '><span style="flex:1">' + esc(nombreParticipante(d.p)) + (d.p.puesto ? ' <span class="sub">· ' + esc(d.p.puesto) + '</span>' : '') + '</span><span class="sub">' + (d.ya ? 'Ya está en la lista' : esc(d.p.curp || 'Sin CURP')) + '</span></label>').join('') + '</div>';
    const cs = () => Array.from(caja.querySelectorAll('[data-reu]:not([disabled])'));
    const avisar = () => { const t = caja.querySelector('#reuTodos'); if (t) { t.checked = cs().length > 0 && cs().every(x => x.checked); t.disabled = !cs().length; } if (alCambiar) alCambiar(cs().filter(x => x.checked).length); };
    cs().forEach(x => x.addEventListener('change', avisar));
    const t = caja.querySelector('#reuTodos'); if (t) t.addEventListener('change', () => { cs().forEach(x => { x.checked = t.checked; }); avisar(); });
    avisar();
    return () => cs().filter(x => x.checked).map(x => copiaParticipante(datos[+x.dataset.reu].p));
  }
  function reutilizarLista(cuId) {
    const cu = cursoPorId(cuId), ops = opcionesReutilizar(cuId, true, cu.empresa || quienCurso(cu));
    if (!ops) { toast('Aún no hay otro curso con lista de participantes.', true); return; }
    let elegir = null;
    abrirModal('Reutilizar lista de participantes · ' + cu.curso, '<form class="form" id="formReu"><div class="campo ancho"><label for="reuCurso">Tomar la lista de este curso</label><select id="reuCurso"><option value="">Elija un curso…</option>' + ops + '</select><span class="ayuda">Se copian nombre, CURP, puesto y ocupación. Los folios y las constancias del otro curso no se tocan.</span></div><div class="campo ancho" id="reuLista"></div><div class="error-form" id="errReu" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn" type="submit" id="reuOk" disabled>Agregar</button></div></form>');
    $('#reuCurso').addEventListener('change', e => {
      const o = cursoPorId(e.target.value); elegir = null; $('#reuLista').innerHTML = ''; $('#reuOk').disabled = true; $('#reuOk').textContent = 'Agregar';
      if (o) elegir = pintarElegir($('#reuLista'), o.participantes || [], cu.participantes || [], n => { $('#reuOk').disabled = !n; $('#reuOk').textContent = 'Agregar ' + n + ' participante' + (n === 1 ? '' : 's'); });
    });
    let ocupado = false;
    $('#formReu').addEventListener('submit', async e => {
      e.preventDefault(); if (ocupado || !elegir) return; const nuevos = elegir(); if (!nuevos.length) return;
      ocupado = true; $('#reuOk').disabled = true;
      try { const act = cursoPorId(cuId); await guardar('cursos', Object.assign({}, act, { participantes: (act.participantes || []).concat(nuevos) })); cerrarModal(); toast(nuevos.length + ' participante' + (nuevos.length === 1 ? ' agregado' : 's agregados')); }
      catch (ex) { ocupado = false; $('#reuOk').disabled = false; $('#errReu').textContent = ex.message; $('#errReu').hidden = false; }
    });
  }

  function formCurso(cu, pre, fuenteId) {
    let elegirPart = null;
    const opsReu = cu && tieneFolios(cu) ? '' : opcionesReutilizar(cu && cu.id, false, (cu || pre || {}).empresa, fuenteId);
    const servs = DB.servicios.filter(s => s.tipo === 'CAPACITACIONES' && !s.archivado);
    const val = Object.assign({ modalidad: 'Presencial', instructorId: (instructores()[0] || {}).id || '', tipoConstancia: 'individual', aplicaDC3: 'si', leyendaEmpresa: 'El personal brigadista de', repLegalEstado: 'aplica', repTrabEstado: 'aplica', areaTematica: '6000' }, pre || {}, cu || {});
    if (!val.rfcEmpresa && val.servicioId) val.rfcEmpresa = empresaDe(servicio(val.servicioId)).rfc;
    const campos = [
      { k: 'curso', t: 'Nombre del curso', req: true, ancho: true },
      { k: 'prefijoFolio', t: 'Prefijo del folio', ayuda: 'Se imprime tal cual, seguido de -001, -002… Ej.: GV.FB2026 → GV.FB2026-001. Si lo deja vacío: AV.{clave}{año}.' },
      { k: 'clave', t: 'Clave corta del curso', ayuda: 'Para nombres de archivo y DC-3, p. ej. FBR. Si la deja vacía se forma con las iniciales.' },
      { k: 'modalidad', t: 'Modalidad', tipo: 'select', opciones: MODALIDADES },
      { k: 'fechaInicio', t: 'Fecha de inicio', tipo: 'date', req: true },
      { k: 'fechaFin', t: 'Fecha de término', tipo: 'date', ayuda: 'Déjela vacía si fue un solo día.' },
      { k: 'fechasTexto', t: 'Fechas como deben leerse (opcional)', ancho: true, ayuda: 'Solo si no fueron días seguidos. Ej.: «los días 25 al 29 de mayo y del 01 al 05 de junio de 2026».' },
      { k: 'horas', t: 'Duración total (horas)', tipo: 'number', req: true, min: 1, paso: 0.5 },
      { k: 'sede', t: 'Sede (si fue presencial)' },
      { k: 'instructorId', t: 'Capacitador', tipo: 'select', req: true, opciones: [{ v: '', t: instructores().length ? 'Elija…' : 'Primero agregue un capacitador' }].concat(instructoresTodos().filter(x => !x.archivado || (cu && x.id === cu.instructorId)).map(x => ({ v: x.id, t: nombreIns(x) + (x.archivado ? ' (retirado)' : '') }))) },
      { k: 'servicioId', t: 'Cliente (servicio de capacitaciones)', tipo: 'select', opciones: [{ v: '', t: 'Grupo abierto / sin cliente' }].concat(servs.map(s => { const { i, c } = cadena(s); return { v: s.id, t: nombreCli(c) + ' · ' + (i.nombreComercial || '') + ' · ' + s.ejercicio }; })) },
      { k: 'empresa', t: 'Razón social de la empresa', ancho: true, ayuda: 'Se usa en la DC-3 y en la constancia para toda la empresa.' },
      { k: 'aplicaDC3', t: 'DC-3', tipo: 'select', opciones: [{ v: 'si', t: 'APLICA' }, { v: 'no', t: 'NO APLICA (solo constancia de participación)' }] },
      { k: 'areaTematica', t: 'Área temática del curso (DC-3)', tipo: 'select', opciones: areasDC3().map(([c, n]) => ({ v: c, t: c + ' · ' + n })) },
      { k: 'ocupacionDefault', t: 'Ocupación específica predeterminada (DC-3)', tipo: 'select', opciones: opcionesOcup({ v: '', t: 'Elija… (cada participante puede tener la suya)' }), ayuda: 'Catálogo Nacional de Ocupaciones. Se usa para los participantes que no tengan una propia.' },
      { k: 'rfcEmpresa', t: 'RFC de la empresa (DC-3)', ayuda: 'Obligatorio para emitir las DC-3. Si eligió un cliente, se toma su RFC.' },
      { k: 'repLegalEstado', t: 'Representante legal (DC-3)', tipo: 'select', opciones: ESTADOS_REP, ayuda: 'NO APLICA o NO CUENTA: el espacio queda en blanco en la DC-3.' },
      { k: 'repLegal', t: 'Nombre del representante legal' },
      { k: 'repTrabEstado', t: 'Representante de los trabajadores (DC-3)', tipo: 'select', opciones: ESTADOS_REP, ayuda: 'Se requiere si la empresa tiene más de 50 trabajadores. NO APLICA o NO CUENTA: queda en blanco.' },
      { k: 'repTrab', t: 'Nombre del representante de los trabajadores' },
      { k: 'tipoConstancia', t: 'Constancia de participación', tipo: 'select', opciones: [{ v: 'individual', t: 'Una por participante' }, { v: 'empresa', t: 'Una para toda la empresa' }] },
      { k: 'leyendaEmpresa', t: 'Leyenda de la constancia para toda la empresa', ancho: true, ayuda: 'Va antes de la razón social. Ej.: «El personal brigadista de» → «El personal brigadista de Hotelera Tlahuica, S.A. de C.V.»' }
    ];
    formulario(cu ? 'Editar curso' : 'Nuevo curso', campos, val, async v => {
      if (v.clave) v.clave = String(v.clave).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      v.prefijoFolio = String(v.prefijoFolio || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9.\-]/g, '').replace(/^[.\-]+|[.\-]+$/g, '').slice(0, 24);
      if (v.fechaFin && v.fechaFin < v.fechaInicio) return { error: 'La fecha de término es anterior a la de inicio.' };
      v.rfcEmpresa = String(v.rfcEmpresa || '').toUpperCase().replace(/[\s-]/g, '');
      if (!v.rfcEmpresa && v.servicioId) v.rfcEmpresa = empresaDe(servicio(v.servicioId)).rfc;
      if (v.repLegalEstado !== 'aplica') v.repLegal = '';
      if (v.repTrabEstado !== 'aplica') v.repTrab = '';
      if (v.aplicaDC3 !== 'no') {
        if (!v.rfcEmpresa) return { error: 'Para las DC-3 escriba el RFC de la empresa.' };
        if (!RFC_VALIDO.test(v.rfcEmpresa)) return { error: 'El RFC «' + v.rfcEmpresa + '» no tiene el formato correcto (12 caracteres persona moral, 13 persona física).' };
        if (v.repLegalEstado === 'aplica' && !v.repLegal) return { error: 'Escriba el nombre del representante legal o elija NO APLICA / NO CUENTA.' };
        if (v.repTrabEstado === 'aplica' && !v.repTrab) return { error: 'Escriba el nombre del representante de los trabajadores o elija NO APLICA / NO CUENTA.' };
      }
      let fijo = null;
      if (cu && cursoEmitido(cu) && v.instructorId !== cu.instructorId) {
        const n = instructorDe(v.instructorId); if (!n) return { error: 'Elija el capacitador.' };
        if (!confirm('Este curso ya tiene constancias o DC-3 emitidas con ' + nombreIns(instructorCurso(cu)) + '.\n\nSi continúa, se reimprimirán con ' + nombreIns(n) + ' y la validación pública también cambiará. Deberá volver a generarlas e imprimirlas.\n\n¿Continuar?')) return { error: 'No se cambió el capacitador.' };
        fijo = fotoInstructor(n, Object.assign({}, cu, v));
      }
      let reasignar = false;
      if (cu && tieneFolios(cu) && prefijoFolio(Object.assign({}, cu, v)) !== prefijoFolio(cu)) {
        const n = cu.folioEmpresa ? 1 : (cu.participantes || []).filter(p => p.folio).length;
        if (!confirm('Ya hay ' + n + ' folio(s) emitidos con el prefijo ' + prefijoFolio(cu) + '.\n\nSi continúa, esos folios quedarán CANCELADOS en el registro y se asignarán folios nuevos con el prefijo ' + prefijoFolio(Object.assign({}, cu, v)) + '. Deberá volver a generar e imprimir las constancias.\n\n¿Continuar?')) return { error: 'No se cambió el prefijo.' };
        reasignar = true;
      }
      if (cu && tieneFolios(cu) && v.tipoConstancia !== (cu.tipoConstancia || 'individual')) return { error: 'Ya hay folios emitidos; no se puede cambiar el tipo de constancia de este curso.' };
      if (!v.empresa && v.servicioId) v.empresa = empresaDe(servicio(v.servicioId)).razonSocial;
      if (v.tipoConstancia === 'empresa' && !v.empresa) return { error: 'Para la constancia de toda la empresa escriba la razón social.' };
      if (cu && cu.folioEmpresa && (v.empresa !== cu.empresa || v.leyendaEmpresa !== cu.leyendaEmpresa)) return { error: 'La constancia de la empresa ya tiene folio con esa razón social y leyenda; no se pueden cambiar.' };
      v.leyendaEmpresa = v.leyendaEmpresa || 'El personal brigadista de';
      if (reasignar) {
        const viejos = cu.folioEmpresa ? [cu.folioEmpresa] : cu.participantes.filter(p => p.folio).map(p => p.folio);
        for (const f of viejos) { const r = registroDe(f); if (r && r.estado !== 'cancelada') await Datos.guardar('constancias', Object.assign({}, r, { estado: 'cancelada', canceladaPor: Datos.usuario().nombre, fechaCancelacion: hoyISO(), motivo: 'Reemplazada por cambio de prefijo de folio' })); }
        const limpio = Object.assign({}, conFoto(Object.assign({}, cu, v, fijo ? { instructorFijo: fijo } : {})), { folioEmpresa: '', generadas: '', participantes: (cu.participantes || []).map(p => Object.assign({}, p, { folio: '' })) });
        const g = await guardar('cursos', limpio);
        const r = await Datos.emitir(g, nombreIns(g.instructorFijo));
        refrescarDB(); toast(viejos.length + ' folio(s) cancelado(s) y ' + r.nuevos.length + ' nuevo(s): ' + ((r.nuevos[0] || {}).folio || ''));
        return;
      }
      if (fijo) { await cambiarNombreValidacion(cu, nombreIns(fijo)); v.instructorFijo = fijo; }
      const g = await guardar('cursos', Object.assign({ participantes: !cu && elegirPart ? elegirPart() : [] }, pre || {}, cu || {}, v), cu ? 'Curso actualizado' : 'Curso creado');
      if (!cu) location.hash = '#/curso/' + g.id;
    }, Object.assign({
      extraHtml: opsReu ? '<div class="campo ancho" id="cajaReu" style="border:1px solid var(--dorado);border-radius:10px;padding:10px 12px;background:#FFFBF2"><label for="reuFuente">♻ Reutilizar datos de un curso registrado (opcional)</label><select id="reuFuente"><option value="">No reutilizar: capturar todo</option>' + opsReu + '</select><span class="ayuda">' + (cu ? 'Llena los datos de la empresa con los de otro curso; revíselos antes de guardar.' : 'Llena los datos de la empresa y copia la lista de participantes. Solo capture el nombre del curso, las fechas y las horas.') + '</span><div id="reuPart"></div></div>' : '',
      alAbrir: () => {
        const ver = (k, si) => { const el = $('#f_' + k); if (el) el.closest('.campo').hidden = !si; };
        if (opsReu) {
          $('#formModal').prepend($('#cajaReu'));
          const usar = () => {
            const o = cursoPorId($('#reuFuente').value); elegirPart = null; $('#reuPart').innerHTML = '';
            if (!o) return;
            const D = { aplicaDC3: 'si', repLegalEstado: 'aplica', repTrabEstado: 'aplica', tipoConstancia: 'individual', leyendaEmpresa: 'El personal brigadista de' };
            CAMPOS_EMPRESA_CURSO.forEach(k => { const el = $('#f_' + k); if (el) el.value = o[k] || D[k] || ''; });
            const sv = $('#f_servicioId'); if (!(pre && pre.eventoId) && !(cu && cu.eventoId)) sv.value = Array.from(sv.options).some(x => x.value === o.servicioId) ? o.servicioId : '';
            if (!$('#f_rfcEmpresa').value && o.servicioId) $('#f_rfcEmpresa').value = empresaDe(servicio(o.servicioId)).rfc;
            ajustar();
            if (!cu && (o.participantes || []).length) {
              $('#reuPart').innerHTML = '<div class="campo check" style="margin-top:8px"><input type="checkbox" id="reuSi" checked><label for="reuSi">Copiar también su lista de participantes</label></div><div id="reuLista"></div>';
              const pintarL = () => { if ($('#reuSi').checked) elegirPart = pintarElegir($('#reuLista'), o.participantes, []); else { elegirPart = null; $('#reuLista').innerHTML = ''; } };
              $('#reuSi').addEventListener('change', pintarL); pintarL();
            }
          };
          $('#reuFuente').addEventListener('change', usar);
          setTimeout(() => { if (fuenteId && $('#reuFuente')) usar(); }, 0);
        }
        const ajustar = () => {
          const dc3 = $('#f_aplicaDC3').value !== 'no';
          ['areaTematica', 'ocupacionDefault', 'rfcEmpresa', 'repLegalEstado', 'repTrabEstado'].forEach(k => ver(k, dc3));
          ver('repLegal', dc3 && $('#f_repLegalEstado').value === 'aplica');
          ver('repTrab', dc3 && $('#f_repTrabEstado').value === 'aplica');
        };
        ['aplicaDC3', 'repLegalEstado', 'repTrabEstado'].forEach(k => $('#f_' + k).addEventListener('change', ajustar));
        $('#f_servicioId').addEventListener('change', e => { const s = servicio(e.target.value); if (s && !$('#f_rfcEmpresa').value) $('#f_rfcEmpresa').value = empresaDe(s).rfc; });
        ajustar();
      }
    }, cu && !tieneFolios(cu) ? { borrar: async () => { await borrar('cursos', cu.id, 'Curso eliminado'); location.hash = '#/capacitaciones'; }, borrarPregunta: '¿Eliminar este curso y su lista de participantes?' } : {}));
  }

  /** Firma lista para imprimir: quita el fondo blanco o claro (queda transparente), recorta los márgenes vacíos
   *  y la reduce a un PNG ligero (máx. 900 px de ancho). Sirve para fotos, escaneos y PNG con fondo. */
  function prepararFirma(file) {
    return new Promise((ok, mal) => {
      const img = new Image(); const u = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(u);
        const k = Math.min(1, 900 / img.width); const W = Math.max(1, Math.round(img.width * k)), H = Math.max(1, Math.round(img.height * k));
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d');
        cx.drawImage(img, 0, 0, W, H);
        const d = cx.getImageData(0, 0, W, H), px = d.data;
        // fondo = tono del papel (percentil claro de la imagen); lo que se parece al papel se vuelve transparente
        const lum = []; for (let i = 0; i < px.length; i += 16) if (px[i + 3] > 200) lum.push(0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]);
        lum.sort((a, b) => a - b);
        // si casi todo ya es transparente (PNG limpio), el papel no existe: solo se recorta
        const papel = lum.length > (W * H / 16) * 0.3 ? Math.max(120, Math.min(250, lum[Math.floor(lum.length * 0.9)])) : 999, corte = papel - 45;
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4, L = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
          const a = papel > 255 ? px[i + 3] : px[i + 3] * (L >= papel - 12 ? 0 : L <= corte ? 1 : (papel - 12 - L) / (papel - 12 - corte));
          px[i + 3] = Math.round(a);
          if (a > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        cx.putImageData(d, 0, 0);
        if (x1 < 0) { mal(new Error('No encontré trazos en la imagen de la firma.')); return; }
        const m = 6; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
        const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
        out.getContext('2d').drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
        out.toBlob(b => b ? ok(b) : mal(new Error('No se pudo leer la imagen de la firma.')), 'image/png');
      };
      img.onerror = () => { URL.revokeObjectURL(u); mal(new Error('La firma debe ser una imagen PNG o JPG.')); }; img.src = u;
    });
  }
  function formInstructor(ins) {
    const campos = [
      { k: 'titulo', t: 'Título (opcional)', ayuda: 'Ej.: Lic., Ing., Mtra.' },
      { k: 'nombre', t: 'Nombre completo', req: true },
      { k: 'cargo', t: 'Leyenda bajo el nombre', def: 'Capacitador' },
      { k: 'reg1', t: 'Registro 1 (general)', ancho: true, ayuda: 'Ej.: Registro STPS (agente capacitador): XXXX-000000-XXX-0000' },
      { k: 'reg2', t: 'Registro 2 (general)', ancho: true, ayuda: 'Ej.: Registro de Protección Civil: CEPC/RT/0000/2026. Si se renueva cada año, captúrelo abajo con su año.' }
    ];
    const val = Object.assign({}, ins || {}, { reg1: ((ins || {}).registros || [])[0] || '', reg2: ((ins || {}).registros || [])[1] || '' });
    let anios = Object.keys((ins || {}).registrosAnio || {}).sort().map(a => ({ a, r: ins.registrosAnio[a].slice() }));
    const leerAnios = () => { anios = Array.from(document.querySelectorAll('#insAnios [data-fila]')).map(f => ({ a: f.querySelector('[data-a]').value.trim(), r: [f.querySelector('[data-r1]').value.trim(), f.querySelector('[data-r2]').value.trim()] })); };
    const pintarAnios = () => {
      $('#insAnios').innerHTML = anios.map((x, k) => '<div data-fila="' + k + '" style="border:1px solid var(--gris-claro);border-radius:8px;padding:8px;margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input data-a type="number" min="2020" max="2100" value="' + esc(x.a) + '" aria-label="Año" style="width:90px"><input data-r1 value="' + esc(x.r[0] || '') + '" placeholder="Registro 1 (vacío = el general)" style="flex:1;min-width:180px"><input data-r2 value="' + esc(x.r[1] || '') + '" placeholder="Registro 2 (vacío = el general)" style="flex:1;min-width:180px"><button type="button" class="btn-icono" data-quita="' + k + '" title="Quitar este año">✕</button></div>').join('');
      $('#insAnios').querySelectorAll('[data-quita]').forEach(b => b.addEventListener('click', () => { leerAnios(); anios.splice(+b.dataset.quita, 1); pintarAnios(); }));
    };
    const usado = ins && (DB.cursos || []).some(c => c.instructorId === ins.id);
    formulario(ins ? 'Editar capacitador' : 'Nuevo capacitador', campos, val, async v => {
      const arch = $('#insFirma').files[0];
      leerAnios(); const registrosAnio = {};
      for (const x of anios) {
        if (!x.a && !x.r[0] && !x.r[1]) continue;
        if (!/^20\d\d$/.test(x.a)) return { error: 'Escriba el año del registro con 4 dígitos.' };
        if (registrosAnio[x.a]) return { error: 'El año ' + x.a + ' está repetido.' };
        if (!x.r[0] && !x.r[1]) return { error: 'Escriba al menos un registro para ' + x.a + '.' };
        registrosAnio[x.a] = x.r;
      }
      const nuevo = Object.assign({ id: (ins && ins.id) || Datos.nuevoId('ins') }, ins || {}, { titulo: v.titulo, nombre: v.nombre, cargo: v.cargo || 'Capacitador', registros: [v.reg1, v.reg2], registrosAnio });
      if (!arch && !nuevo.firmaData && !nuevo.firmaDriveId) return { error: 'Suba la firma digital (imagen PNG, de preferencia con fondo transparente).' };
      const fijados = ins ? await fijarCursosDe(ins.id) : 0;   // lo ya emitido conserva los datos anteriores
      const extra = [];
      if (arch) {
        const png = await prepararFirma(arch);
        if (Datos.MODO_PRUEBA) nuevo.firmaData = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(png); });
        else { const f = new File([png], 'Firma_' + v.nombre.replace(/\s+/g, '_') + '.png', { type: 'image/png' }); const r = await Datos.subirArchivo(f, ['Capacitaciones', 'Firmas']); nuevo.firmaDriveId = r.driveId; nuevo.firmaUrl = r.url; delete nuevo.firmaData; }
        // la firma anterior se conserva (oculta) para poder reimprimir lo emitido con ella
        if (ins && ins.firmaDriveId && ins.firmaDriveId !== nuevo.firmaDriveId) extra.push({ id: Datos.nuevoId('ins'), archivado: true, firmaAnteriorDe: ins.id, nombre: ins.nombre, firmaDriveId: ins.firmaDriveId });
      }
      const lista = instructoresTodos().filter(x => x.id !== nuevo.id).concat([nuevo], extra);
      await guardarInstructores(lista, 'Capacitador guardado' + (fijados ? ' · ' + fijados + ' curso(s) emitido(s) conservan los datos anteriores' : ''));
    }, Object.assign({ extraHtml: '<div class="campo ancho"><label>Registros por año</label><span class="ayuda">Para registros con vigencia anual. Cada curso imprime el de su año; si una casilla está vacía, usa el general. Agregue también el año en curso.</span><div id="insAnios"></div><div style="margin-top:8px"><button type="button" class="btn sec chico" id="insMasAnio">+ Agregar año</button></div></div>' +
      '<div class="campo ancho"><label>Firma digital' + (ins && (ins.firmaData || ins.firmaDriveId) ? ' (ya cargada; suba otra solo para reemplazarla)' : ' *') + '</label><input type="file" id="insFirma" accept="image/png,image/jpeg"><span class="ayuda">PNG o JPG (foto o escaneo). El fondo blanco se quita solo. Se imprime arriba del nombre en cada constancia.</span>' +
      (ins && ins.firmaData ? '<img src="' + esc(ins.firmaData) + '" alt="Firma" style="max-height:70px;margin-top:6px;background:#fff;border:1px solid var(--gris-claro);border-radius:6px;padding:4px">' : '') + '</div>' +
      (ins ? '<div class="campo ancho"><span class="ayuda">🔒 Los cursos ya emitidos conservan el nombre, los registros y la firma con que se emitieron.</span></div>' : ''),
      alAbrir: () => {
        pintarAnios();
        $('#insMasAnio').addEventListener('click', () => { leerAnios(); let a = +hoyISO().slice(0, 4); while (anios.some(x => +x.a === a)) a++; anios.push({ a: String(a), r: ['', ''] }); pintarAnios(); });
      } },
      ins ? { borrar: async () => {
        if (!usado) { await guardarInstructores(instructoresTodos().filter(x => x.id !== ins.id), 'Capacitador eliminado'); return; }
        await fijarCursosDe(ins.id);
        await guardarInstructores(instructoresTodos().map(x => x.id === ins.id ? Object.assign({}, x, { archivado: true }) : x), 'Capacitador retirado; sus cursos se conservan');
      }, borrarPregunta: usado ? 'Este capacitador tiene cursos registrados, así que no se borra: se RETIRA. Ya no aparecerá para cursos nuevos y los anteriores se podrán reimprimir igual. ¿Continuar?' : '¿Eliminar este capacitador?' } : {}));
  }

  const CAMPOS_PART = [
    { k: 'nombres', t: 'Nombre(s)', req: true }, { k: 'apellidoPaterno', t: 'Apellido paterno', req: true }, { k: 'apellidoMaterno', t: 'Apellido materno' },
    { k: 'curp', t: 'CURP', ayuda: 'Obligatoria solo para la DC-3.' }, { k: 'puesto', t: 'Puesto' }, { k: 'ocupacion', t: 'Ocupación específica (DC-3)', tipo: 'select', ancho: true, opciones: [], ayuda: 'Catálogo Nacional de Ocupaciones. Déjela en «la del curso» si es la misma para todos.' }
  ];
  function formParticipante(cuId, k) {
    const cu = cursoPorId(cuId); const p = k == null ? null : cu.participantes[k];
    const campos = CAMPOS_PART.map(c => c.k !== 'ocupacion' ? c : Object.assign({}, c, { opciones: opcionesOcup({ v: '', t: cu.ocupacionDefault ? 'La del curso: ' + textoOcup(cu.ocupacionDefault) : 'Sin elegir (use la del curso o elija una)' }).concat(p && p.ocupacion && textoOcup(p.ocupacion) === p.ocupacion ? [{ v: p.ocupacion, t: p.ocupacion + ' (escrita antes)' }] : []) }));
    formulario(p ? 'Editar participante' : 'Agregar participante', campos, p || {}, async v => {
      v.curp = String(v.curp || '').toUpperCase().replace(/\s+/g, '');
      const e = Constancias.validarCURP(v.curp); if (e) return { error: e + '. Corríjala o déjela vacía.' };
      const lista = (cu.participantes || []).slice();
      if (v.curp && lista.some((x, j) => j !== k && x.curp === v.curp)) return { error: 'Esa CURP ya está en la lista.' };
      if (p) lista[k] = Object.assign({}, p, v); else lista.push(v);
      await guardar('cursos', Object.assign({}, cu, { participantes: lista }), 'Participante guardado');
    });
  }
  function dialogoLista(cuId) {
    const cu = cursoPorId(cuId); let filas = [];
    abrirModal('Importar lista de asistencia · ' + cu.curso, '<form class="form" id="formLista">' +
      '<div class="campo ancho"><label>Lista en Excel, Word o imagen</label><input type="file" id="lisArchivo" accept=".xlsx,.xls,.csv,.txt,.docx,image/*">' +
      '<span class="ayuda">Excel o CSV (la plantilla de la skill o cualquier tabla con Nombre(s), Apellidos y CURP) · Word (.docx) con la lista en tabla · Foto o escaneo de la lista firmada (JPG o PNG). La foto se lee en este equipo; funciona mejor con lista impresa o letra de molde clara, bien iluminada y derecha.</span></div>' +
      '<div class="campo ancho"><label>…o pegue aquí las celdas copiadas de Excel</label><textarea id="lisTexto" rows="4" placeholder="Apellido paterno	Apellido materno	Nombre(s)	CURP	Puesto"></textarea></div>' +
      '<div class="form-pie" style="justify-content:flex-start"><button type="button" class="btn sec" id="lisLeer">Leer lista</button><span class="sub" id="lisEstado"></span></div>' +
      '<div id="lisRevision"></div>' +
      '<div class="error-form" id="errLista" hidden></div><div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cancelar</button><button class="btn" type="submit" id="lisGuardar" disabled>Guardar participantes</button></div></form>');
    document.querySelector('.modal').classList.add('ancha');
    const err = $('#errLista'), est = $('#lisEstado');
    const campos = [['nombres', 'Nombre(s)'], ['apellidoPaterno', 'Apellido paterno'], ['apellidoMaterno', 'Apellido materno'], ['curp', 'CURP'], ['puesto', 'Puesto']];
    function pintarRevision(origenFoto) {
      const dc3 = aplicaDC3(cu);
      $('#lisRevision').innerHTML = filas.length ? '<div class="aviso-it ' + (origenFoto ? 'ambar' : 'azul') + '"><div><b>Revise antes de guardar (' + filas.length + ' encontrados)</b><span>' +
        (origenFoto ? 'La lectura de una foto puede confundir letras: compare con la lista original y corrija aquí. ' : '') + 'Puede corregir cualquier celda o quitar renglones.' + (dc3 ? ' Para DC-3 la CURP debe ser correcta.' : '') + '</span></div></div>' +
        (filas.some(f => f.completo) ? '<div style="margin:6px 0"><button type="button" class="btn sec chico" id="lisOrden">⇄ En la lista los apellidos van primero</button></div>' : '') +
        '<div style="overflow-x:auto;max-height:46vh"><table class="tabla"><thead><tr><th>#</th>' + campos.map(c => '<th>' + c[1] + '</th>').join('') + '<th></th></tr></thead><tbody>' +
        filas.map((f, k) => { const e = dc3 || f.curp ? Constancias.validarCURP(f.curp) : '';
          return '<tr><td>' + (k + 1) + '</td>' + campos.map(c => '<td><input data-k="' + k + '" data-c="' + c[0] + '" value="' + esc(f[c[0]] || '') + '" style="width:100%;min-width:' + (c[0] === 'curp' ? 170 : 110) + 'px' + (c[0] === 'curp' && e ? ';border-color:var(--rojo)' : '') + '"' + (c[0] === 'curp' && e ? ' title="' + esc(e) + '"' : '') + '></td>').join('') +
            '<td><button type="button" class="btn-icono" data-quitar="' + k + '" title="Quitar">✕</button></td></tr>'; }).join('') + '</tbody></table></div>' +
        '<div class="campo check ancho" style="margin-top:8px"><input type="checkbox" id="lisReemplazar"><label for="lisReemplazar">Reemplazar la lista actual (se conservan quienes ya tienen folio)</label></div>' : '';
      $('#lisGuardar').disabled = !filas.length; $('#lisGuardar').textContent = 'Guardar ' + filas.length + ' participante' + (filas.length === 1 ? '' : 's');
      $('#lisRevision').querySelectorAll('input[data-k]').forEach(i => i.addEventListener('input', () => { const f = filas[+i.dataset.k]; f[i.dataset.c] = i.dataset.c === 'curp' ? i.value.toUpperCase().trim() : i.value; delete f.completo; }));
      $('#lisRevision').querySelectorAll('[data-quitar]').forEach(bn => bn.addEventListener('click', () => { filas.splice(+bn.dataset.quitar, 1); pintarRevision(origenFoto); }));
      const bo = $('#lisOrden');
      if (bo) bo.addEventListener('click', () => { filas.forEach(f => { if (f.completo) Object.assign(f, Constancias.partirNombre(f.completo, !f._apPrimero), { _apPrimero: !f._apPrimero }); }); pintarRevision(origenFoto); });
    }
    async function leer() {
      err.hidden = true;
      const f = $('#lisArchivo').files[0], t = $('#lisTexto').value.trim();
      if (!f && !t) { err.textContent = 'Elija un archivo o pegue la lista.'; err.hidden = false; return; }
      const foto = !!(f && (/^image\//.test(f.type) || /\.(jpe?g|png|webp|bmp|heic)$/i.test(f.name)));
      $('#lisLeer').disabled = true; est.textContent = foto ? 'Leyendo la imagen… (la primera vez descarga el lector, unos segundos)' : 'Leyendo…';
      try {
        filas = f ? await Constancias.leerArchivo(f, pct => { est.textContent = 'Leyendo la imagen… ' + pct + '%'; }) : Constancias.deTexto(t);
        filas = filas.map(x => Object.assign({ nombres: '', apellidoPaterno: '', apellidoMaterno: '', curp: '', puesto: '' }, x));
        if (!filas.length) throw new Error(foto ? 'No pude leer nombres en la imagen. Intente con una foto más nítida y derecha, o capture la lista en Excel.' : 'No encontré participantes. Revise que la tabla tenga nombres y apellidos.');
        est.textContent = ''; pintarRevision(foto);
      } catch (ex) { est.textContent = ''; err.textContent = ex.message; err.hidden = false; }
      $('#lisLeer').disabled = false;
    }
    $('#lisLeer').addEventListener('click', leer);
    $('#lisArchivo').addEventListener('change', leer);
    $('#formLista').addEventListener('submit', async e => {
      e.preventDefault(); const btn = e.submitter; btn.disabled = true;
      try {
        let nuevos = filas.map(x => ({ nombres: String(x.nombres || '').trim(), apellidoPaterno: String(x.apellidoPaterno || '').trim(), apellidoMaterno: String(x.apellidoMaterno || '').trim(), curp: String(x.curp || '').toUpperCase().replace(/\s+/g, ''), puesto: String(x.puesto || '').trim(), ocupacion: (String(x.ocupacion || '').trim().match(/^(\d{2}\.\d)(?=\s|$)/) || [])[1] || String(x.ocupacion || '').trim(), empresa: x.empresa || '' }))
          .filter(x => x.nombres || x.apellidoPaterno);
        if (!nuevos.length) throw new Error('No hay participantes para guardar.');
        const base = $('#lisReemplazar') && $('#lisReemplazar').checked ? (cu.participantes || []).filter(p => p.folio) : (cu.participantes || []).slice();
        const curps = new Set(base.map(p => p.curp).filter(Boolean));
        const repetidos = nuevos.filter(p => p.curp && curps.has(p.curp)).length;
        nuevos = nuevos.filter(p => !(p.curp && curps.has(p.curp)));
        const malos = nuevos.filter(p => p.curp && Constancias.validarCURP(p.curp)).length;
        await guardar('cursos', Object.assign({}, cu, { participantes: base.concat(nuevos) }));
        cerrarModal(); toast(nuevos.length + ' participante' + (nuevos.length === 1 ? '' : 's') + ' guardado' + (nuevos.length === 1 ? '' : 's') + (repetidos ? ' · ' + repetidos + ' repetido(s) omitido(s)' : '') + (malos ? ' · ' + malos + ' con CURP por revisar' : ''));
      } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; }
    });
  }

  async function emitirCurso(cuId) {
    const cu = cursoPorId(cuId); const ins = instructorDe(cu.instructorId);
    if (!ins) { toast('Asigne un capacitador al curso (botón Editar).', true); return; }
    if (!cu.instructorFijo && faltaRegistroAnio(ins, anioCurso(cu)) && !confirm('El capacitador ' + nombreIns(ins) + ' no tiene capturado su registro ' + anioCurso(cu) + '.\n\nSe imprimirán sus registros generales:\n' + (registrosDe(ins, anioCurso(cu)).filter(Boolean).join('\n') || 'Sin registros') + '\n\n¿Emitir de todos modos?')) return;
    const cuF = conFoto(cu), nomF = nombreIns(cuF.instructorFijo);
    if (esEmpresa(cu)) {
      if (cu.folioEmpresa) { toast('La constancia de la empresa ya tiene folio: ' + cu.folioEmpresa); return; }
      if (!cu.empresa) { toast('Falta la razón social del curso (botón Editar).', true); return; }
      if (!confirm('Se asignará 1 folio a la constancia para toda la empresa:\n\n«' + textoEmpresa(cu) + '»\n\nRevise que la razón social esté bien escrita: el folio queda ligado a ese texto.\n\n¿Continuar?')) return;
      try {
        sinc('Asignando folio…');
        const r = await Datos.emitir(cuF, nomF);
        refrescarDB(); sinc(''); toast('Folio asignado: ' + (r.curso.folioEmpresa || ''));
      } catch (e) { sinc(''); toast(e.message, true); }
      return;
    }
    const pend = (cu.participantes || []).filter(p => !p.folio && !p.excluir);
    const sinNombre = pend.filter(p => !p.nombres || !p.apellidoPaterno);
    if (sinNombre.length) { toast('Hay ' + sinNombre.length + ' participante(s) sin nombre o apellido paterno.', true); return; }
    if (!confirm('Se asignarán ' + pend.length + ' folio(s) y quedarán registrados para validación pública.\n\nRevise que los nombres estén bien escritos: el folio queda ligado a ese nombre.\n\n¿Continuar?')) return;
    try {
      sinc('Asignando folios…');
      const r = await Datos.emitir(cuF, nomF);
      refrescarDB(); sinc(''); toast(r.nuevos.length + ' folio(s) asignados: ' + (r.nuevos[0] || {}).folio + (r.nuevos.length > 1 ? ' a ' + r.nuevos[r.nuevos.length - 1].folio : ''));
    } catch (e) { sinc(''); toast(e.message, true); }
  }

  async function bytesFirma(ins) {
    const b = await Datos.obtenerArchivo({ url: ins.firmaData || '', driveId: ins.firmaDriveId || '' });
    if (!b) throw new Error('No pude obtener la firma de ' + ins.nombre + '. Vuelva a subirla en Capacitaciones › Capacitadores.');
    let limpia = b; try { limpia = await prepararFirma(b); } catch (e) { console.warn(e); }   // también limpia firmas subidas antes con fondo
    return { bytes: new Uint8Array(await limpia.arrayBuffer()), tipo: 'image/png' };
  }
  let ultimoLote = null;

  /* ---------- DC-3 en PDF (mismas opciones que las constancias, sin QR) ---------- */
  function listaDC3(cu) {
    const todos = cu.participantes || [];
    const ps = todos.filter(p => !p.excluir);
    const faltas = faltaDC3(cu).slice();
    const ins = instructorCurso(cu);
    if (!ins) faltas.push('asignar un capacitador'); else if (!(ins.firmaData || ins.firmaDriveId)) faltas.push('firma digital del capacitador');
    if (!cu.areaTematica) faltas.push('área temática del curso (Editar)');
    const malos = ps.filter(p => problemas(p, todos, true).length);
    const sinOcup = ps.filter(p => !ocupacionDe(p, cu));
    if (sinOcup.length) faltas.push('ocupación específica de ' + sinOcup.length + ' participante(s): elija la predeterminada del curso (Editar) o la de cada uno');
    if (malos.length) faltas.push(malos.length + ' participante(s) con CURP o nombre por corregir (' + malos.slice(0, 3).map(nombreParticipante).join(', ') + (malos.length > 3 ? '…' : '') + ')');
    if (!ps.length) faltas.push('lista de participantes');
    return { ps, faltas };
  }
  async function bytesLogo(v) {
    try { const src = await Docs.logoSrc(DB, v); if (!src) return null; const b = await (await fetch(src)).blob(); return { bytes: new Uint8Array(await b.arrayBuffer()), tipo: b.type || 'image/png' }; }
    catch (e) { return null; }
  }
  async function armarDC3(cu) {
    const L = listaDC3(cu); if (L.faltas.length) throw new Error('Para las DC-3 falta: ' + L.faltas.join('; ') + '.');
    const ins = instructorCurso(cu);
    const firma = await bytesFirma(ins);
    const s = cu.servicioId ? servicio(cu.servicioId) : null; const inm = s ? cadena(s).i : null;
    const lg = inm ? logosDe(inm) : { izq: 'gv', der: '' };
    return Dc3.generar({
      curso: { curso: cu.curso, horas: cu.horas, fechaInicio: cu.fechaInicio, fechaFin: cu.fechaFin || cu.fechaInicio, areaTematica: cu.areaTematica },
      participantes: L.ps.map(p => Object.assign({}, p, { ocupacion: ocupacionDe(p, cu) })), instructor: { nombre: ins.nombre, firma },
      empresa: { razonSocial: cu.empresa || '', rfc: cu.rfcEmpresa || '', representanteLegal: nombreRep(cu, 'repLegal'), representanteTrabajadores: nombreRep(cu, 'repTrab') },
      logos: { izq: await bytesLogo(lg.izq), der: await bytesLogo(lg.der) }
    });
  }
  async function generarDC3(cuId) {
    const cu = cursoPorId(cuId); const n = listaDC3(cu).ps.length;
    abrirModal('DC-3 · ' + cu.curso, '<div class="vacio">Armando ' + n + ' DC-3…</div>');
    try {
      const res = await armarDC3(cu);
      const clave = prefijoFolio(cu).replace(/[^A-Z0-9-]+/g, '');
      ultimoLote = { cuId, res, tipo: 'dc3', nombreLote: 'LOTE_DC3_' + clave + '.pdf', nombreZip: 'DC3_' + clave + '.zip' };
      await Datos.guardar('cursos', Object.assign({}, conFoto(cu), { dc3Generadas: new Date().toISOString() })); DB = Datos.vista();
      $('#modalCuerpo').innerHTML = '<p>Listas <b>' + n + '</b> DC-3.</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button class="btn" data-acc="bajarLote">⬇ Lote para imprimir (un PDF)</button><button class="btn sec" data-acc="bajarZip">⬇ ZIP: lote + una por participante</button>' +
        (cu.servicioId ? '<button class="btn sec" data-acc="loteDrive">☁ Guardar lote en Documentos del servicio</button>' : '') + '</div>' +
        '<p class="sub">Imprima en tamaño carta «ajustar a la página». Recuerde recabar la firma del patrón o representante legal (y del representante de los trabajadores, si aplica).</p>';
    } catch (e) { $('#modalCuerpo').innerHTML = '<div class="error-form">' + esc(e.message) + '</div>'; }
  }
  function verDC3(cuId) {
    const cu = cursoPorId(cuId); const n = listaDC3(cu).ps.length;
    verArchivo({
      nombre: 'DC3_' + prefijoFolio(cu).replace(/[^A-Z0-9-]+/g, '') + '.pdf', sub: cu.curso + ' · ' + n + ' DC-3',
      cargando: 'Armando ' + n + ' DC-3…',
      obtener: async () => new Blob([(await armarDC3(cu)).lote], { type: 'application/pdf' })
    });
  }
  async function generarConstancias(cuId) {
    const cu = cursoPorId(cuId); const ins = instructorCurso(cu);
    if (!ins) { toast('Asigne un capacitador al curso.', true); return; }
    const ps = esEmpresa(cu)
      ? (cu.folioEmpresa && (registroDe(cu.folioEmpresa) || {}).estado !== 'cancelada' ? [{ folio: cu.folioEmpresa, leyenda: cu.leyendaEmpresa || 'El personal brigadista de', empresa: cu.empresa }] : [])
      : (cu.participantes || []).filter(p => p.folio && !p.excluir && (registroDe(p.folio) || {}).estado !== 'cancelada');
    if (!ps.length) { toast('No hay constancias con folio vigente.', true); return; }
    abrirModal('Constancias · ' + cu.curso, '<div class="vacio" id="genEstado">Armando ' + ps.length + ' constancia(s)… (la primera vez tarda unos segundos en cargar el diseño)</div>');
    try {
      const firma = await bytesFirma(ins);
      const res = await Constancias.generar({ curso: Object.assign({}, cu, { fechasTexto: fechasCurso(cu) }), participantes: ps, instructor: Object.assign({}, ins, { firma }), urlVerificacion: CONFIG.VERIFICACION_URL });
      const clave = prefijoFolio(cu).replace(/[^A-Z0-9-]+/g, '');
      ultimoLote = { cuId, res, nombreLote: 'LOTE_PARTICIPACION_' + clave + '.pdf', nombreZip: 'Constancias_' + clave + '.zip' };
      await Datos.guardar('cursos', Object.assign({}, conFoto(cu), { generadas: new Date().toISOString() })); DB = Datos.vista();
      $('#modalCuerpo').innerHTML = '<p>Listas <b>' + ps.length + '</b> constancias (' + esc(ps[0].folio) + (ps.length > 1 ? ' a ' + esc(ps[ps.length - 1].folio) : '') + ').</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button class="btn" data-acc="bajarLote">⬇ Lote para imprimir (un PDF)</button><button class="btn sec" data-acc="bajarZip">⬇ ZIP: lote + una por participante</button>' +
        (cu.servicioId ? '<button class="btn sec" data-acc="loteDrive">☁ Guardar lote en Documentos del servicio</button>' : '') + '</div>' +
        '<p class="sub">Imprima en tamaño carta o A4 «ajustar a la página». Las constancias individuales sirven para enviarlas por correo o WhatsApp.</p>';
    } catch (e) { $('#modalCuerpo').innerHTML = '<div class="error-form">' + esc(e.message) + '</div>'; }
  }
  async function loteDrive() {
    const L = ultimoLote; if (!L) return; const cu = cursoPorId(L.cuId); const s = servicio(cu.servicioId); const { i, c } = cadena(s);
    try {
      sinc('Subiendo…');
      const f = new File([L.res.lote], L.nombreLote, { type: 'application/pdf' });
      const r = await Datos.subirArchivo(f, [nombreCli(c), i.nombreComercial, String(s.ejercicio), cortoServicio(s), L.tipo === 'dc3' ? 'DC-3' : 'Constancias']);
      await Datos.guardar('documentos', { nombre: r.nombre, url: r.url, driveId: r.driveId || '', servicioId: s.id, eventoId: cu.eventoId || '', autor: Datos.usuario().nombre, fecha: hoyISO(), categoria: 'constancias' });
      sinc(''); refrescarDB(); toast('Lote guardado en Documentos del servicio');
    } catch (e) { sinc(''); toast(e.message, true); }
  }

  function ordenClaude(cuId) {
    const cu = cursoPorId(cuId); const ins = instructorCurso(cu) || {};
    const ps = cu.participantes || [];
    const orden = {
      grupo: { curso: cu.curso, clave: claveCurso(cu), cliente: quienCurso(cu), empresa_razon_social: cu.empresa || '', modalidad: (cu.modalidad || '').toLowerCase(),
        fecha_inicio: cu.fechaInicio, fecha_fin: cu.fechaFin || cu.fechaInicio, fechas_texto: fechasCurso(cu), horas: String(cu.horas || ''), sede: cu.sede || '',
        instructor: { titulo: ins.titulo || '', nombre: ins.nombre || '', cargo: ins.cargo || 'Capacitador', registros: ins.registros || [] } },
      participantes: ps.map(p => ({ nombres: p.nombres, apellido_paterno: p.apellidoPaterno, apellido_materno: p.apellidoMaterno || '', curp: p.curp || '', puesto: p.puesto || '', ocupacion_especifica: p.ocupacion || '', empresa_razon_social: p.empresa || cu.empresa || '', folio_participacion: p.folio || '' })),
      folios_asignados: ps.filter(p => p.folio).reduce((o, p) => { o[p.curp || nombreParticipante(p)] = p.folio; return o; }, {}),
      tipo_constancia: esEmpresa(cu) ? 'empresa' : 'individual',
      constancia_empresa: esEmpresa(cu) ? { texto: textoEmpresa(cu), folio: cu.folioEmpresa || '' } : null,
      origen: 'Cerebro Grupo VIME · ' + hoyISO()
    };
    const texto = sel => 'ORDEN VIME CURSO ' + claveCurso(cu) + '\nGenera con la skill Aula Virtual Grupo VIME: ' + sel.join(', ') + '.\n' +
      'Las constancias de participación ya se emiten en Cerebro: NO generes folios nuevos; usa folios_asignados si te pido constancias.\n' +
      'Las DC-3 también se emiten en Cerebro: NO generes DC-3. Te adjunto el contenido del curso.' + '\n\n```json\n' + JSON.stringify(orden, null, 1) + '\n```';
    const ops = ['Manual del Participante (Word)', 'Guía Visual (Word)', 'Póster o infografía (Word)'];
    abrirModal('Orden para Claude · ' + cu.curso, '<div class="form"><div class="campo ancho"><label>¿Qué necesita?</label>' + ops.map((o, k) => '<div class="campo check"><input type="checkbox" id="oc' + k + '"' + (k < 1 ? ' checked' : '') + '><label for="oc' + k + '">' + esc(o) + '</label></div>').join('') + '</div>' +
      '<div class="campo ancho"><label>Orden (cópiela y péguela en Claude)</label><textarea id="ocTexto" rows="12" readonly style="font-family:monospace;font-size:12px"></textarea>' +
      '<span class="ayuda">' + 'Adjunte en el chat el documento de contenido del curso. Las DC-3 se emiten en Cerebro, en «Constancias de participación».' + '</span></div>' +
      '<div class="form-pie"><button type="button" class="btn sec" data-acc="cerrarModal">Cerrar</button><button type="button" class="btn" id="ocCopiar">Copiar orden</button></div></div>');
    document.querySelector('.modal').classList.add('ancha');
    const act = () => { $('#ocTexto').value = texto(ops.filter((o, k) => $('#oc' + k).checked)); };
    ops.forEach((o, k) => $('#oc' + k).addEventListener('change', act)); act();
    $('#ocCopiar').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#ocTexto').value); toast('Orden copiada'); } catch (e) { $('#ocTexto').select(); document.execCommand('copy'); toast('Orden copiada'); } });
  }

  async function estadoConstancia(folio, cancelar) {
    const r = registroDe(folio); if (!r) return;
    if (cancelar && !confirm('¿Cancelar la constancia ' + folio + '? La página de validación la mostrará como CANCELADA.')) return;
    await guardar('constancias', Object.assign({}, r, cancelar ? { estado: 'cancelada', canceladaPor: Datos.usuario().nombre, fechaCancelacion: hoyISO() } : { estado: 'vigente', canceladaPor: '', fechaCancelacion: '' }), cancelar ? 'Constancia cancelada' : 'Constancia reactivada');
  }
  function constanciasEvento(evId) {
    const ev = porId('eventos', evId); const ya = (DB.cursos || []).find(c => c.eventoId === evId);
    if (ya) { location.hash = '#/curso/' + ya.id; return; }
    const s = servicio(ev.servicioId) || {}; const { c } = s.id ? cadena(s) : { c: {} };
    const mod = MODALIDADES.find(m => norm(m) === norm(ev.modalidad)) || (/l[ií]nea/i.test(ev.modalidad || '') ? 'En línea' : /h[ií]brid|mixt/i.test(ev.modalidad || '') ? 'Mixta' : 'Presencial');
    formCurso(null, { curso: ev.curso || '', modalidad: mod, fechaInicio: ev.fecha, fechaFin: ev.fecha, horas: ev.cargaHoraria || '', servicioId: ev.servicioId || '', eventoId: ev.id, empresa: empresaDe(servicio(ev.servicioId)).razonSocial });
  }

  /* Cambios en casillas, fechas y selectores */
  const CAMBIO = {
    etapa: async el => {
      const obj = porId(el.dataset.col, el.dataset.id);
      const et = Object.assign({}, obj.etapas || {});
      if (el.checked) et[el.dataset.k] = hoyISO(); else delete et[el.dataset.k];
      await guardar(el.dataset.col, Object.assign({}, obj, { etapas: et }));
    },
    etapaAplica: async el => {
      const x = servicio(el.dataset.id), k = el.dataset.k, na = Object.assign({}, (x.datos || {}).noAplica), et = Object.assign({}, x.etapas || {});
      if (el.value === 'no') { na[k] = true; delete et[k]; } else delete na[k];
      await guardar('servicios', Object.assign({}, x, { etapas: et, datos: Object.assign({}, x.datos, { noAplica: na }) }));
    },
    etapaFecha: async el => {
      if (!el.value) return;
      const obj = porId(el.dataset.col, el.dataset.id);
      await guardar(el.dataset.col, Object.assign({}, obj, { etapas: Object.assign({}, obj.etapas, { [el.dataset.k]: el.value }) }));
    },
    resCampo: async el => { await cambiarResolucion(el.dataset.id, el.dataset.r, { [el.dataset.campo]: el.checked ? hoyISO() : '' }); },
    resFecha: async el => { if (el.value) await cambiarResolucion(el.dataset.id, el.dataset.r, { [el.dataset.campo]: el.value }); },
    avanceStps: async el => { const s = servicio(el.dataset.id); await guardar('servicios', Object.assign({}, s, { datos: Object.assign({}, s.datos, { avance: +el.value }) })); },
    actHecha: el => {
      const a = porId('actividades', el.dataset.id); if (!a) return;
      el.checked = !el.checked; // se confirma en el cuadro de diálogo
      if (a.realizada) reabrirAct(a); else dialogoRealizada(a);
    },
    actMias: el => { estado.actMias = el.checked; pintar(); },
    tarea: async el => { const t = porId('tareas', el.dataset.id); if (t) await guardar('tareas', Object.assign({}, t, { hecha: el.checked ? hoyISO() : '' }), el.checked ? 'Tarea realizada ✓' : '').catch(() => { el.checked = !el.checked; }); },
    pendiente: async el => { const p = porId('pendientes', el.dataset.id); await guardar('pendientes', Object.assign({}, p, { entregado: el.checked ? hoyISO() : '' })); }
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-acc]');
    const enlace = e.target.closest('a[href]');
    if (el && enlace && enlace !== el && el.contains(enlace)) return;
    if (!el) { if (e.target.id === 'capaModal') cerrarModal(); return; }
    const f = ACC[el.dataset.acc]; if (!f) return;
    if (el.tagName !== 'A' || el.dataset.acc !== 'irPagos') e.preventDefault();
    e.stopPropagation();
    f(el);
  });
  document.addEventListener('submit', e => { if (e.target.dataset && e.target.dataset.form === 'tarea') { e.preventDefault(); agregarTarea(); } });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'selEjercicio') { estado.ejercicio = +el.value; pintar(); return; }
    if (el.dataset && el.dataset.cambio && CAMBIO[el.dataset.cambio]) CAMBIO[el.dataset.cambio](el);
  });
  document.addEventListener('input', e => {
    const t = e.target, p = estado.presu;
    if (p && t.dataset) {
      if (t.dataset.pre) {
        const k = t.dataset.pre;
        if (k === 'condicionesTexto') p.condiciones = t.value.split(/\n/);
        else if (k === 'mostrarTotal') p.mostrarTotal = t.checked;
        else p[k] = t.value;
        if (k === 'inmuebleId') { const i = inmueble(t.value); if (i && i.id) { p.establecimiento = i.nombreComercial; const c = $('#presuEst'); if (c) c.value = i.nombreComercial; } }
        marcarPresu(); return;
      }
      if (t.dataset.prc) {
        const c = p.conceptos[+t.dataset.i], k = t.dataset.prc;
        c[k] = k === 'costo' ? (t.value === '' ? '' : +t.value) : k === 'cantidad' ? (+t.value || 1) : t.value;
        const s = document.getElementById('impPresu' + t.dataset.i); if (s) s.textContent = Presupuestos.pesos(Presupuestos.importe(c));
        marcarPresu(); return;
      }
      if (t.dataset.pri) { p.impuestos = Object.assign({}, p.impuestos, { [t.dataset.pri]: t.checked }); marcarPresu(); return; }
    }
    if (e.target.id === 'buscarFormato') { estado.filtroFormatos = e.target.value; repintarLuego(); }
    if (e.target.id === 'buscarPresu') { estado.filtroPresu = e.target.value; repintarLuego(); }
    if (e.target.id === 'buscarCliente') { estado.filtroClientes = e.target.value; repintarLuego(); }
    if (e.target.id === 'buscarConst') { estado.filtroConst = e.target.value; repintarLuego(); }
    if (e.target.dataset && e.target.dataset.cambio === 'avanceStps') $('#numStps').textContent = e.target.value + '%';
  });
  /** Redibuja poco después de la última tecla (en el celular, dibujar con cada letra lo traba). */
  function repintarLuego() { clearTimeout(repintarLuego.t); repintarLuego.t = setTimeout(pintar, 220); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#capaModal').hidden) cerrarModal(); });
  window.addEventListener('hashchange', () => {
    if (estado.presu && estado.presuSucio && location.hash !== '#/presupuesto/' + estado.presu.id) {
      if (!confirm('El presupuesto ' + estado.presu.folio + ' tiene cambios sin guardar. ¿Salir sin guardarlos?')) { location.hash = '#/presupuesto/' + estado.presu.id; return; }
      estado.presuSucio = false; estado.presu = null;
    }
    pintar();
  });
  window.addEventListener('beforeunload', e => { if (estado.presuSucio) { e.preventDefault(); e.returnValue = ''; } });

  /* ======================= Arranque ======================= */
  function pintarUsuario() {
    const u = Datos.usuario();
    $('#usuarioCaja').innerHTML = '<div class="avatar">' + esc(u.nombre[0]) + '</div><div class="nombre-u"><b>' + esc(u.nombre) + '</b><small>' + esc(u.rol) + '</small></div>';
    if (Datos.MODO_PRUEBA) {
      const fr = $('#franjaPrueba'); fr.hidden = false;
      fr.innerHTML = 'VERSIÓN DE PRUEBA · datos ficticios · Ver la app como: <select id="selUsuarioPrueba">' + USUARIOS.map(x => '<option value="' + x.id + '"' + (x.id === u.id ? ' selected' : '') + '>' + esc(x.nombre + ' (' + x.rol + ')') + '</option>').join('') + '</select>';
      $('#selUsuarioPrueba').onchange = async ev => { await Datos.entrar(ev.target.value); pintarUsuario(); cargarTodo(); };
    }
  }

  let cargando = null, ultimaCarga = 0;
  function cargarTodo(manual) {
    if (cargando) { if (manual) toast('Ya se está actualizando…'); return cargando; }
    cargando = (async () => {
      try {
        sinc('Sincronizando…');
        const v = await Datos.cargar();
        if (!v) { sinc(''); setTimeout(() => cargarTodo(manual), 1500); return; } // se guardó algo mientras tanto: se vuelve a pedir
        ultimaCarga = Date.now();
        sinc(Datos.MODO_PRUEBA ? '' : 'Actualizado ' + new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }));
        const primera = !DB;
        DB = v;
        if (primera || manual || Datos.huboCambio()) repintarCuandoPueda();
        if (manual) toast('Datos actualizados');
      } catch (e) {
        sinc(DB ? 'Sin conexión · datos de la última vez' : 'Sin conexión');
        if (e.codigo === 'clave') { Datos.cerrarSesion(); pantallaEntrada('Su sesión ya no es válida. Entre de nuevo.'); return; }
        if (manual || !DB) toast('No se pudo sincronizar: ' + e.message, true);
      } finally { cargando = null; }
    })();
    return cargando;
  }
  /** Redibuja con los datos nuevos sin interrumpir a quien está capturando en la página. */
  function repintarCuandoPueda() {
    clearTimeout(repintarCuandoPueda.t);
    const a = document.activeElement, enPagina = a && a !== document.body && $('#principal').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !a.id;
    if (enPagina || estado.presuSucio) { repintarCuandoPueda.t = setTimeout(repintarCuandoPueda, 3000); return; }
    pintar();
  }

  function pantallaEntrada(msg) {
    document.body.innerHTML = '<div class="entrada"><div class="caja"><img src="img/logo_gv.png" alt="Grupo VIME"><div class="marca-app" style="margin:10px 0 0">CEREBRO</div>' +
      '<form class="form" id="formEntrada"><div class="campo"><label>¿Quién entra?</label><select id="eUsuario">' + USUARIOS.map(u => '<option value="' + u.id + '">' + esc(u.nombre + ' · ' + u.rol) + '</option>').join('') + '</select></div>' +
      '<div class="campo"><label>Clave personal</label><input id="eClave" type="password" autocomplete="current-password" required></div>' +
      '<div class="error-form" id="eErr"' + (msg ? '' : ' hidden') + '>' + esc(msg || '') + '</div><button class="btn" type="submit" style="justify-content:center">Entrar</button></form></div></div>';
    document.getElementById('formEntrada').addEventListener('submit', async e => {
      e.preventDefault(); const b = e.submitter; b.disabled = true; b.textContent = 'Verificando…';
      try { await Datos.entrar(document.getElementById('eUsuario').value, document.getElementById('eClave').value); location.reload(); }
      catch (ex) { const er = document.getElementById('eErr'); er.textContent = ex.message; er.hidden = false; b.disabled = false; b.textContent = 'Entrar'; }
    });
  }

  function iniciar() {
    Datos.leerSesion();
    if (!Datos.usuario()) { pantallaEntrada(); return; }
    pintarUsuario();
    // En el celular abre al instante con los datos de la última vez y luego se pone al día
    const copia = Datos.desdeCopia();
    if (copia) { DB = copia; pintar(); }
    cargarTodo();
    if (!Datos.MODO_PRUEBA) {
      const alDia = () => document.visibilityState === 'visible' && $('#capaModal').hidden && !estado.presuSucio;
      setInterval(() => { if (alDia() && Date.now() - ultimaCarga > 240000) cargarTodo(); }, 60000);
      // al volver a la app (p. ej. después de WhatsApp o de elegir una foto) solo si ya pasó un rato
      document.addEventListener('visibilitychange', () => { if (alDia() && Date.now() - ultimaCarga > 90000) cargarTodo(); });
      if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
    }
  }
  iniciar();
})();
