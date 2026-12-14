/**
 * Cerebro Grupo VIME · Editor de formatos para llenarlos por cliente.
 *  - Word (.docx): se ve con su diseño (docx-preview) y se escribe directo sobre la hoja.
 *    Lo llenado se guarda como página (HTML) en Drive, junto al cliente.
 *  - PDF: si es un PDF editable (con campos), los campos se llenan en su lugar;
 *    además se pueden poner cuadros de texto en cualquier parte de la hoja.
 *    Lo llenado se guarda como datos (campos y textos); el PDF original no se toca.
 *  - Ambos se descargan en PDF listo para imprimir o enviar al cliente.
 */
const EditorFormatos = (() => {
  const LIB = {
    pdflib: 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    html2canvas: 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'
  };
  const cargados = {};
  function cargar(url) {
    if (cargados[url]) return cargados[url];
    cargados[url] = new Promise((ok, mal) => {
      const s = document.createElement('script'); s.src = url; s.onload = ok;
      s.onerror = () => { delete cargados[url]; s.remove(); mal(new Error('No se pudo cargar el editor. Revise su conexión a internet e intente de nuevo.')); };
      document.head.appendChild(s);
    });
    return cargados[url];
  }

  /** Quita todo lo que pudiera ejecutar código (scripts, atributos on…, enlaces javascript:). */
  function sanear(html) {
    const d = new DOMParser().parseFromString('<!doctype html><html><head></head><body>' + String(html || '') + '</body></html>', 'text/html');
    d.querySelectorAll('script,iframe,object,embed,base,meta,link,form').forEach(n => n.remove());
    d.querySelectorAll('*').forEach(n => {
      Array.from(n.attributes).forEach(a => {
        if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value) || a.name === 'contenteditable') n.removeAttribute(a.name);
      });
    });
    return d.body.innerHTML;
  }

  /** Texto que la letra estándar del PDF puede escribir (acentos y ñ sí; emojis no). */
  function limpio(s) {
    return String(s == null ? '' : s).replace(/\r/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-')
      .replace(/\t/g, ' ').replace(/[^\n\x20-\x7E\xA0-\xFF€•]/g, '');
  }
  function bytesDeDataUrl(u) { const b = atob(u.split(',')[1]); const a = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) a[k] = b.charCodeAt(k); return a; }

  /* ======================= Word ======================= */
  const CSS_WORD = 'html,body{margin:0;background:#E9ECF1}' +
    '.docx-wrapper{background:#E9ECF1!important;padding:14px 10px!important}' +
    '.docx-wrapper>section.docx{box-shadow:0 1px 6px rgba(0,0,0,.22)!important;margin-bottom:14px!important}' +
    'body:focus,*:focus{outline:none}';

  /** Convierte el Word original en una hoja editable (HTML con las imágenes incluidas). */
  async function htmlDeDocx(blob) {
    const tmp = document.createElement('div');
    tmp.style.cssText = 'position:fixed;left:-20000px;top:0;width:1000px';
    document.body.appendChild(tmp);
    try {
      await Docs.verDocx(blob, tmp, { useBase64URL: true, renderEmbeddedFonts: false });
      return tmp.innerHTML;
    } finally { tmp.remove(); }
  }

  /**
   * Dibuja una hoja con el propio navegador (imagen SVG con la página dentro): el texto vertical,
   * los guiones y las tablas salen igual que en pantalla.
   */
  async function hojaConNavegador(s, estilos, escala) {
    const w = s.offsetWidth, h = s.offsetHeight;
    const envoltura = document.createElement('div');
    envoltura.className = 'docx-wrapper';
    envoltura.setAttribute('style', 'padding:0;margin:0;background:#fff;display:block;width:' + w + 'px');
    estilos.forEach(e => envoltura.appendChild(e.cloneNode(true)));
    envoltura.appendChild(s.cloneNode(true));
    const xhtml = new XMLSerializer().serializeToString(envoltura);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><foreignObject x="0" y="0" width="' + w + '" height="' + h + '">' + xhtml + '</foreignObject></svg>';
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const cv = document.createElement('canvas'); cv.width = Math.round(w * escala); cv.height = Math.round(h * escala);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.92); // falla si el navegador no permite este dibujo → se usa el otro método
  }

  /** PDF a partir de la hoja de Word llenada: una página del PDF por cada hoja. */
  async function pdfDeHtml(html) {
    await cargar(LIB.pdflib);
    const caja = document.createElement('div');
    caja.style.cssText = 'position:fixed;left:-20000px;top:0;width:1000px;background:#fff';
    caja.innerHTML = sanear(html);
    document.body.appendChild(caja);
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const hojas = caja.querySelectorAll('section.docx');
      if (!hojas.length) throw new Error('El formato no tiene hojas para convertir.');
      const out = await PDFLib.PDFDocument.create();
      const estilos = Array.from(caja.querySelectorAll('style'));
      for (const s of hojas) {
        s.style.boxShadow = 'none'; s.style.margin = '0';
        let jpg;
        try { jpg = await hojaConNavegador(s, estilos, 2); }
        catch (e) {
          console.warn('Dibujo directo no disponible, se usa html2canvas: ' + e.message);
          await cargar(LIB.html2canvas);
          jpg = (await html2canvas(s, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true })).toDataURL('image/jpeg', 0.9);
        }
        const img = await out.embedJpg(bytesDeDataUrl(jpg));
        const w = s.offsetWidth * 0.75, h = s.offsetHeight * 0.75; // px → puntos
        // Tamaño de hoja del Word (carta, oficio…); si el contenido quedó más largo, se ajusta a la hoja
        const enPt = v => /pt$/.test(v) ? parseFloat(v) : /px$/.test(v) ? parseFloat(v) * 0.75 : 0;
        const pw = enPt(s.style.width) || w, ph = enPt(s.style.minHeight) || h;
        const k = Math.min(1, pw / w, ph / h), iw = w * k, ih = h * k;
        out.addPage([pw, ph]).drawImage(img, { x: (pw - iw) / 2, y: ph - ih, width: iw, height: ih });
      }
      return new Blob([await out.save()], { type: 'application/pdf' });
    } finally { caja.remove(); }
  }

  async function editorWord(caja, o) {
    const html = sanear(o.html || await htmlDeDocx(o.base));
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-same-origin'); // sin scripts: solo se escribe sobre la hoja
    f.setAttribute('title', 'Hoja del formato');
    f.style.cssText = 'width:100%;height:100%;min-height:60vh;border:0;display:block;background:#E9ECF1';
    caja.innerHTML = ''; caja.appendChild(f);
    await new Promise(ok => { f.onload = ok; f.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>' + CSS_WORD + '</style></head><body spellcheck="true">' + html + '</body></html>'; });
    const d = f.contentDocument;
    d.designMode = 'on';
    let cambios = false;
    d.addEventListener('input', () => { cambios = true; if (o.alCambiar) o.alCambiar(); });
    const ajustar = () => {
      d.body.style.zoom = 1;
      const s = d.querySelector('section.docx'); if (!s) return;
      d.body.style.zoom = Math.min(1, (f.clientWidth - 4) / (s.offsetWidth + 24)); // en el celular se ve la hoja completa
    };
    ajustar();
    window.addEventListener('resize', ajustar);
    return {
      tipo: 'docx',
      insertar(texto) {
        f.contentWindow.focus();
        const sel = f.contentWindow.getSelection();
        if (!sel || !sel.rangeCount) return false;
        d.execCommand('insertText', false, texto);
        return true;
      },
      html: () => d.body.innerHTML,
      cambio: () => cambios,
      pdf: () => pdfDeHtml(d.body.innerHTML),
      cerrar() { window.removeEventListener('resize', ajustar); }
    };
  }

  /* ======================= PDF ======================= */
  function tipoCampo(f) {
    const L = PDFLib;
    if (f instanceof L.PDFTextField) return 'texto';
    if (f instanceof L.PDFCheckBox) return 'casilla';
    if (f instanceof L.PDFRadioGroup) return 'opcion';
    if (f instanceof L.PDFDropdown || f instanceof L.PDFOptionList) return 'lista';
    return '';
  }
  /** Campos del PDF editable con su lugar en la hoja. */
  function leerCampos(doc) {
    const paginas = doc.getPages(), dePag = new Map();
    paginas.forEach((pg, i) => {
      const an = pg.node.Annots(); if (!an) return;
      for (let k = 0; k < an.size(); k++) { const r = an.get(k); if (r) dePag.set(String(r), i); }
    });
    const out = [];
    let form; try { form = doc.getForm(); } catch (e) { return out; }
    form.getFields().forEach(f => {
      const tipo = tipoCampo(f); if (!tipo) return;
      let valores = [];
      try { if (tipo === 'opcion') valores = f.acroField.getOnValues().map(v => v.decodeText ? v.decodeText() : String(v).replace(/^\//, '')); } catch (e) { }
      f.acroField.getWidgets().forEach((w, wi) => {
        const ref = doc.context.getObjectRef(w.dict);
        let p = ref ? dePag.get(String(ref)) : undefined;
        if (p === undefined) { const pr = w.P(); if (pr) p = paginas.findIndex(pg => pg.ref === pr || String(pg.ref) === String(pr)); }
        if (p === undefined || p < 0) return;
        const r = w.getRectangle();
        out.push({ nombre: f.getName(), tipo, p, r, valor: valores[wi], f });
      });
    });
    return out;
  }
  function valorInicial(c) {
    try {
      if (c.tipo === 'texto') return c.f.getText() || '';
      if (c.tipo === 'casilla') return c.f.isChecked();
      if (c.tipo === 'lista') return (c.f.getSelected() || [])[0] || '';
      if (c.tipo === 'opcion') return c.f.getSelected() || '';
    } catch (e) { }
    return '';
  }

  /** Genera el PDF llenado: campos con su valor, textos agregados y todo fijo para imprimir. */
  async function pdfLlenado(base, datos) {
    await cargar(LIB.pdflib);
    const L = PDFLib;
    const out = await L.PDFDocument.load(new Uint8Array(base).slice(), { ignoreEncryption: true });
    const letra = await out.embedFont(L.StandardFonts.Helvetica);
    const campos = (datos && datos.campos) || {};
    let form = null; try { form = out.getForm(); } catch (e) { }
    if (form) {
      Object.keys(campos).forEach(nombre => {
        let f; try { f = form.getField(nombre); } catch (e) { return; }
        const v = campos[nombre];
        try {
          const t = tipoCampo(f);
          if (t === 'texto') {
            const ml = f.getMaxLength(); let s = limpio(v); if (ml) s = s.slice(0, ml); f.setText(s);
            // letra de documento formal (si no, el PDF agranda la letra hasta llenar el campo)
            const r = f.acroField.getWidgets()[0].getRectangle(), multi = f.isMultiline(), lineas = Math.max(1, s.split('\n').length);
            f.setFontSize(Math.max(6, Math.min(11, multi ? (r.height - 4) / (lineas * 1.2) : (r.height - 3) * 0.75)));
          }
          else if (t === 'casilla') { if (v) f.check(); else f.uncheck(); }
          else if (t === 'lista' || t === 'opcion') { if (v) f.select(String(v)); else f.clear(); }
        } catch (e) { console.warn('Campo ' + nombre + ': ' + e.message); }
      });
      try { form.updateFieldAppearances(letra); } catch (e) { console.warn(e); }
      try { form.flatten(); } catch (e) { console.warn('No se pudo fijar el formulario: ' + e.message); }
    }
    const pags = out.getPages();
    ((datos && datos.textos) || []).forEach(t => {
      const pg = pags[t.p]; const txt = limpio(t.t); if (!pg || !txt.trim()) return;
      const tam = +t.tam || 10;
      txt.split('\n').forEach((lin, k) => { if (lin) pg.drawText(lin, { x: t.x, y: t.y - tam * (0.82 + 1.2 * k), size: tam, font: letra, color: L.rgb(0, 0, 0) }); });
    });
    return new Blob([await out.save()], { type: 'application/pdf' });
  }

  async function editorPdf(caja, o) {
    await cargar(LIB.pdflib);
    const base = new Uint8Array(o.base).slice();
    const datos = { campos: Object.assign({}, (o.datos || {}).campos), textos: ((o.datos || {}).textos || []).map(x => Object.assign({}, x)) };
    let cambios = false;
    const avisar = () => { cambios = true; if (o.alCambiar) o.alCambiar(); };
    const docLib = await PDFLib.PDFDocument.load(base.slice(), { ignoreEncryption: true });
    const campos = leerCampos(docLib);
    const lib = await Importador.pdfjs();
    const pdf = await lib.getDocument({ data: base.slice() }).promise;
    caja.innerHTML = '';
    const ancho = Math.max(280, Math.min(900, caja.clientWidth - 24));
    const paginas = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const pag = await pdf.getPage(p);
      const b = pag.getViewport({ scale: 1 });
      const escala = ancho / b.width, vp = pag.getViewport({ scale: escala });
      const dpr = Math.min(2, window.devicePixelRatio || 1), vpc = pag.getViewport({ scale: escala * dpr });
      const hoja = document.createElement('div');
      hoja.className = 'ef-hoja'; hoja.style.width = vp.width + 'px'; hoja.style.height = vp.height + 'px';
      const cv = document.createElement('canvas'); cv.width = vpc.width; cv.height = vpc.height;
      const capa = document.createElement('div'); capa.className = 'ef-capa'; capa.dataset.p = p - 1;
      hoja.appendChild(cv); hoja.appendChild(capa); caja.appendChild(hoja);
      await pag.render({ canvasContext: cv.getContext('2d'), viewport: vpc }).promise;
      paginas.push({ capa, vp, escala });
    }
    let enfocado = null, activa = null, colocar = false;

    /* campos del PDF editable */
    const grupos = {};
    campos.forEach(c => {
      const pg = paginas[c.p]; if (!pg) return;
      const [x1, y1] = pg.vp.convertToViewportPoint(c.r.x, c.r.y), [x2, y2] = pg.vp.convertToViewportPoint(c.r.x + c.r.width, c.r.y + c.r.height);
      const izq = Math.min(x1, x2), arr = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
      const v = c.nombre in datos.campos ? datos.campos[c.nombre] : valorInicial(c);
      let el;
      if (c.tipo === 'casilla') { el = document.createElement('input'); el.type = 'checkbox'; el.checked = !!v; el.onchange = () => { datos.campos[c.nombre] = el.checked; avisar(); }; }
      else if (c.tipo === 'opcion') {
        el = document.createElement('input'); el.type = 'radio'; el.name = 'ef_' + c.nombre; el.checked = v && v === c.valor;
        el.onchange = () => { if (el.checked) { datos.campos[c.nombre] = c.valor; avisar(); } };
        (grupos[c.nombre] = grupos[c.nombre] || []).push(el);
      } else if (c.tipo === 'lista') {
        el = document.createElement('select');
        let ops = []; try { ops = c.f.getOptions(); } catch (e) { }
        el.innerHTML = '<option value=""></option>' + ops.map(x => '<option>' + String(x).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])) + '</option>').join('');
        el.value = v || ''; el.onchange = () => { datos.campos[c.nombre] = el.value; avisar(); };
        el.style.fontSize = Math.max(7, Math.min(h * 0.6, 11 * pg.escala)) + 'px';
        el.onfocus = () => { enfocado = null; };
      } else {
        let multi = false; try { multi = c.f.isMultiline(); } catch (e) { }
        el = document.createElement(multi ? 'textarea' : 'input');
        if (!multi) el.type = 'text';
        try { const ml = c.f.getMaxLength(); if (ml) el.maxLength = ml; } catch (e) { }
        el.value = v || '';
        el.style.fontSize = Math.max(8, Math.min(h * (multi ? 0.32 : 0.68), 11 * pg.escala)) + 'px';
        el.oninput = () => { datos.campos[c.nombre] = el.value; avisar(); };
        el.onfocus = () => { enfocado = el; };
      }
      el.className = 'ef-campo ' + c.tipo; el.title = c.nombre;
      el.style.left = izq + 'px'; el.style.top = arr + 'px'; el.style.width = w + 'px'; el.style.height = h + 'px';
      pg.capa.appendChild(el);
    });

    /* cuadros de texto libres */
    function medir(ta, t, pg) {
      const fs = t.tam * pg.escala, lineas = String(ta.value || ' ').split('\n');
      const largo = Math.max(4, ...lineas.map(l => l.length));
      ta.style.fontSize = fs + 'px';
      ta.style.width = Math.min(pg.vp.width, largo * fs * 0.56 + 10) + 'px';
      ta.style.height = (lineas.length * fs * 1.2 + 4) + 'px';
    }
    function cuadro(t) {
      const pg = paginas[t.p]; if (!pg) return;
      const [l, a] = pg.vp.convertToViewportPoint(t.x, t.y);
      const el = document.createElement('div'); el.className = 'ef-texto';
      el.style.left = l + 'px'; el.style.top = a + 'px';
      el.innerHTML = '<span class="ef-mover" title="Arrastrar para mover">✥</span><textarea rows="1" spellcheck="true" aria-label="Texto"></textarea><button type="button" class="ef-quitar" title="Quitar este texto">✕</button>';
      const ta = el.querySelector('textarea'); ta.value = t.t || ''; medir(ta, t, pg);
      ta.oninput = () => { t.t = ta.value; medir(ta, t, pg); avisar(); };
      ta.onfocus = () => { enfocado = ta; activa = { t, ta, pg }; };
      el.querySelector('.ef-quitar').onclick = () => { datos.textos = datos.textos.filter(x => x !== t); el.remove(); if (activa && activa.t === t) activa = null; avisar(); };
      const mover = el.querySelector('.ef-mover');
      mover.addEventListener('pointerdown', e => {
        e.preventDefault(); mover.setPointerCapture(e.pointerId);
        const x0 = e.clientX, y0 = e.clientY, l0 = parseFloat(el.style.left), a0 = parseFloat(el.style.top);
        const mov = ev => {
          el.style.left = Math.max(0, Math.min(pg.vp.width - 10, l0 + ev.clientX - x0)) + 'px';
          el.style.top = Math.max(0, Math.min(pg.vp.height - 10, a0 + ev.clientY - y0)) + 'px';
        };
        const fin = () => {
          mover.removeEventListener('pointermove', mov); mover.removeEventListener('pointerup', fin); mover.removeEventListener('pointercancel', fin);
          const [x, y] = pg.vp.convertToPdfPoint(parseFloat(el.style.left), parseFloat(el.style.top)); t.x = x; t.y = y; avisar();
        };
        mover.addEventListener('pointermove', mov); mover.addEventListener('pointerup', fin); mover.addEventListener('pointercancel', fin);
      });
      pg.capa.appendChild(el);
      return ta;
    }
    datos.textos.forEach(cuadro);
    paginas.forEach((pg, i) => {
      pg.capa.addEventListener('click', e => {
        if (!colocar || e.target !== pg.capa) return;
        colocar = false; caja.classList.remove('ef-colocar');
        const r = pg.capa.getBoundingClientRect();
        const [x, y] = pg.vp.convertToPdfPoint(e.clientX - r.left, e.clientY - r.top - 8);
        const t = { p: i, x, y, t: '', tam: activa ? activa.t.tam : 10 };
        datos.textos.push(t); const ta = cuadro(t); if (ta) ta.focus(); avisar();
      });
    });

    return {
      tipo: 'pdf',
      hayCampos: campos.length > 0,
      colocarTexto(si) { colocar = si !== false; caja.classList.toggle('ef-colocar', colocar); },
      tamano(d) {
        if (!activa) return false;
        activa.t.tam = Math.max(6, Math.min(30, (+activa.t.tam || 10) + d)); medir(activa.ta, activa.t, activa.pg); avisar(); activa.ta.focus(); return true;
      },
      insertar(texto) {
        if (!enfocado || !enfocado.isConnected) return false;
        const a = enfocado.selectionStart, b = enfocado.selectionEnd;
        enfocado.setRangeText(texto, a == null ? enfocado.value.length : a, b == null ? enfocado.value.length : b, 'end');
        enfocado.dispatchEvent(new Event('input')); enfocado.focus(); return true;
      },
      datos: () => JSON.parse(JSON.stringify(datos)),
      cambio: () => cambios,
      pdf: () => pdfLlenado(base, datos),
      cerrar() { }
    };
  }

  /** Abre el editor dentro de «caja». o = { tipo: 'docx'|'pdf', base: Blob|ArrayBuffer, html?, datos?, alCambiar? } */
  async function abrir(caja, o) { return o.tipo === 'pdf' ? editorPdf(caja, o) : editorWord(caja, o); }
  /** PDF sin abrir el editor (para descargar desde la lista). */
  async function pdfDirecto(o) { return o.tipo === 'pdf' ? pdfLlenado(o.base, o.datos) : pdfDeHtml(o.html || await htmlDeDocx(o.base)); }

  return { abrir, pdfDirecto, sanear, limpio };
})();
if (typeof module !== 'undefined') module.exports = EditorFormatos;
