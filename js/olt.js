/* The exchange (OLT): transmit power chosen from a list, number of PON ports, an SFP part per port, the SFP catalogue and
   the equipment data sheet. Also the capacity a building box is chosen for. */
(function (G) {
  'use strict';
  const FT = G.FT = G.FT || {};
  const O = FT.olt = {};
  const ar = () => FT.lang === 'ar', tx = (a, e) => ar() ? a : e;
  const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const num = v => parseFloat(String(v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,−]/g, m => m === '−' ? '-' : '.'));
  const F = () => FT.fiber, $ = s => document.querySelector(s);
  const readOnly = () => !!(FT.store && FT.store.mode === 'view');
  O.MAX_PON = 512;

  const power = s => s && s.oltTx != null && s.oltTx !== '' ? (s.oltTxMax != null && s.oltTxMax !== '' && +s.oltTxMax !== +s.oltTx ? sign(s.oltTx) + ' … ' + sign(s.oltTxMax) : sign(s.oltTx)) + ' dBm' : '';
  const sign = v => (+v > 0 ? '+' : '') + (+v);
  O.label = id => { const s = F().sfps()[id]; if (!s) return id; const p = power(s), miss = F().sfpMissing(id).length; return id + (p ? ' · ' + p : '') + (miss ? tx(p ? ' · قيم ناقصة' : ' · عبّي قيمها', ' · values missing') : ''); };
  const options = (cur, first, custom) => [['', first]].concat(Object.keys(F().sfps()).map(id => [id, O.label(id)])).concat(custom ? [['custom', tx('قدرة بكتبها بإيدي (dBm)', 'A power I type (dBm)')]] : [])
    .map(o => '<option value="' + esc(o[0]) + '"' + (o[0] === (cur || '') ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
  const field = (label, html) => '<div class="f"><label>' + esc(label) + '</label>' + html + '</div>';
  const info = optics => {
    const C = Object.assign({}, F().cfg(), optics), limit = F().lossLimit(optics);
    return '<div class="kv"><span>' + tx('الحساب على قدرة إرسال', 'Calculated with transmit power') + '</span><b>' + sign(C.oltTx) + ' dBm</b></div><div class="kv"><span>' + tx('حساسية جهاز المشترك', 'ONU sensitivity') + '</span><b>' + C.onuSens + ' dBm</b></div><div class="kv"><span>' + tx('أقصى فقد مسموح', 'Largest allowed loss') + '</span><b>' + limit + ' dB</b></div>';
  };
  // the same three fields serve the placing tool and the selected OLT
  const form = (v, pon) => field(tx('قدرة إرسال المقسم (قطعة SFP)', 'OLT transmit power (SFP part)'), '<select id="oltSfp">' + options(v.sfp, tx('حسب قيم المشروع', "The project's values"), true) + '</select>') +
    (v.sfp === 'custom' ? field(tx('قدرة الإرسال dBm', 'Transmit power dBm'), '<input id="oltTxp" value="' + (v.txp == null ? '' : v.txp) + '" placeholder="+3" style="direction:ltr">') : '') +
    field(tx('عدد منافذ PON (لحد ' + O.MAX_PON + ')', 'PON ports (up to ' + O.MAX_PON + ')'), '<input id="oltPon" value="' + pon + '" inputmode="numeric" style="direction:ltr">');

  O.toolHtml = () => { const u = FT.state.ui; return form({ sfp: u.oltSfp || '', txp: u.oltTxp }, u.oltPon || 16) + '<p class="d">' + tx('المقسم اللي بتنزّلو بياخد هالقيم، وبتقدر تغيّرها بعدين من خصائصو.', 'The OLT you place takes these values; change them later in its properties.') + '</p>'; };
  O.wireTool = function (body) {
    const u = FT.state.ui, s = body.querySelector('#oltSfp'); if (!s) return;
    s.onchange = () => { u.oltSfp = s.value; FT.UI.renderPanel(); };
    const p = body.querySelector('#oltTxp'); if (p) p.oninput = () => { const v = num(p.value); u.oltTxp = isNaN(v) ? undefined : v; };
    const c = body.querySelector('#oltPon'); c.onchange = () => { const v = Math.round(num(c.value)); u.oltPon = v > 0 ? Math.min(O.MAX_PON, v) : 16; c.value = u.oltPon; };
  };

  O.propsHtml = function (n) {
    const used = F().usedPon(n.id).length;
    return '<div id="oltBox">' + form(n, n.pon || 16) + info(F().opticsFor(n.id)) +
      '<div style="display:flex;gap:6px;margin:8px 0"><button type="button" class="btn full" id="oltPorts">' + tx('منافذ PON', 'PON ports') + ' (' + used + '/' + (n.pon || 16) + ')</button><button type="button" class="btn full" id="oltCat">' + tx('قطع SFP وقيمها', 'SFP parts') + '</button></div>' +
      field(tx('كتالوج المعدة: رابط', 'Equipment data sheet: link'), '<input id="oltUrl" value="' + esc(n.catUrl || '') + '" placeholder="https://…" style="direction:ltr">') +
      '<div style="display:flex;gap:6px;margin-bottom:4px"><button type="button" class="btn full" id="oltPdf">📎 ' + tx('أرفق ملف PDF', 'Attach a PDF') + '</button><button type="button" class="btn full" id="oltOpen" style="display:none">' + tx('افتح الملف', 'Open the file') + '</button></div><p class="d" id="oltPdfNote">' + (n.catName ? esc(n.catName) : '') + '</p></div>';
  };
  const change = (n, fn) => { if (readOnly()) { FT.UI.toast(FT.t('ro_msg')); return; } FT.commit(); fn(); FT.changed('prop'); FT.UI.renderPanel(); };
  O.wireProps = function (body, n) {
    const q = s => body.querySelector(s); if (!q('#oltSfp')) return;
    q('#oltSfp').onchange = e => change(n, () => { n.sfp = e.target.value; });
    const p = q('#oltTxp'); if (p) p.onchange = () => change(n, () => { const v = num(p.value); if (isNaN(v)) delete n.txp; else n.txp = v; });
    q('#oltPon').onchange = e => change(n, () => { const v = Math.round(num(e.target.value)); n.pon = v > 0 ? Math.min(O.MAX_PON, v) : 16; });
    q('#oltPorts').onclick = () => O.openPorts(n.id);
    q('#oltCat').onclick = () => O.openCatalogue();
    q('#oltUrl').onchange = e => change(n, () => { n.catUrl = e.target.value.trim(); });
    q('#oltPdf').onclick = () => attach(n);
    files.get(n.id).then(f => { const open = q('#oltOpen'); if (!open) return; if (f) { open.style.display = ''; open.onclick = () => { const url = URL.createObjectURL(f); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000); }; } else if (n.catName) q('#oltPdfNote').textContent = n.catName + ' — ' + tx('الملف محفوظ على الجهاز اللي أرفقو', 'the file is stored on the computer that attached it'); });
  };

  // the PDF itself stays in this browser (a project row on the server is no place for a large file); its name and the link are shared
  const db = () => new Promise((res, rej) => { const r = indexedDB.open('ft2_catalog', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const key = id => ((FT.store && FT.store.cur && FT.store.cur.id) || 'local') + '/' + id;
  const files = {
    get: async id => { try { const d = await db(); return await new Promise(res => { const r = d.transaction('f').objectStore('f').get(key(id)); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch (e) { return null; } },
    put: async (id, f) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('f', 'readwrite'); t.objectStore('f').put(f, key(id)); t.oncomplete = () => res(true); t.onerror = () => rej(t.error); }); },
  };
  O.files = files;
  function attach(n) {
    if (readOnly()) { FT.UI.toast(FT.t('ro_msg')); return; }
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/pdf,.pdf'; i.id = 'oltFile'; i.style.display = 'none'; document.body.appendChild(i);
    i.onchange = async () => { const f = i.files[0]; i.remove(); if (!f) return; if (f.size > 25e6) { FT.UI.toast(tx('الملف أكبر من 25 ميغا', 'The file is over 25 MB')); return; } try { await files.put(n.id, f); change(n, () => { n.catName = f.name; }); FT.UI.toast(tx('انحفظ الملف على هالجهاز', 'Saved on this computer')); } catch (e) { FT.UI.toast(tx('ما قدرنا نحفظ الملف', 'The file could not be saved')); } };
    i.click();
  }

  // ---------------- one SFP part per PON port ----------------
  O.openPorts = function (id) {
    const n = FT.state.nodes[id]; if (!n) return;
    const count = Math.max(n.pon || 16, ...F().usedPon(id), 1), used = new Set(F().usedPon(id)), by = Object.assign({}, n.sfpBy || {});
    const same = tx('متل المقسم', 'same as the OLT');
    const rows = Array.from({ length: Math.min(O.MAX_PON, count) }, (_, i) => { const p = i + 1; return '<tr><td style="width:70px"><b>PON ' + p + '</b></td><td style="width:90px;color:' + (used.has(p) ? 'var(--ok)' : 'var(--mu)') + '">' + (used.has(p) ? tx('مستعمل', 'used') : tx('فاضي', 'free')) + '</td><td><select data-port="' + p + '">' + options(by[p], same, false) + '</select></td></tr>'; }).join('');
    const body = '<p class="d">' + tx('لكل منفذ قطعة SFP خاصة إذا بدك. المنفذ اللي «متل المقسم» بياخد قدرة المقسم.', 'Give a port its own SFP part if needed; the others use the OLT value.') + '</p>' + field(tx('طبّق على كل المنافذ', 'Apply to every port'), '<select id="oltAll"><option value="-">—</option>' + options('-', same, false) + '</select>') + '<table class="t">' + rows + '</table>';
    FT.UI.modal(tx('منافذ PON', 'PON ports') + ' · ' + esc(n.code || n.name), body, [{ label: FT.t('close') }, { label: FT.t('p_save'), cls: 'pri', fn: m => { const out = {}; m.querySelectorAll('[data-port]').forEach(s => { if (s.value) out[s.dataset.port] = s.value; }); change(n, () => { n.sfpBy = out; }); } }], root => {
      root.querySelector('#oltAll').onchange = e => { if (e.target.value !== '-') root.querySelectorAll('[data-port]').forEach(s => { s.value = e.target.value; }); };
    });
  };

  // ---------------- the catalogue of SFP parts ----------------
  const COLS = [['oltTx', 'إرسال OLT أدنى', 'OLT Tx min'], ['oltTxMax', 'إرسال OLT أعلى', 'OLT Tx max'], ['onuSens', 'حساسية ONU', 'ONU sens.'], ['onuOver', 'تحمّل ONU', 'ONU overload'], ['onuTx', 'إرسال ONU أدنى', 'ONU Tx min'], ['onuTxMax', 'إرسال ONU أعلى', 'ONU Tx max'], ['oltSens', 'حساسية OLT', 'OLT sens.'], ['oltOver', 'تحمّل OLT', 'OLT overload'], ['lossMax', 'ميزانية الصنف dB', 'Class budget dB']];
  O.openCatalogue = function () {
    const list = F().sfps();
    const row = (id, s) => '<tr data-sfp="' + esc(id) + '"><td><b>' + esc(id) + '</b>' + (F().sfpMissing(id).length ? '<small class="fx-src" style="color:var(--warn)">' + tx('ناقصة', 'incomplete') + '</small>' : '') + (s.note ? '<small class="fx-src">' + esc(s.note) + '</small>' : '') + '</td>' + COLS.map(c => '<td><input data-k="' + c[0] + '" value="' + (s[c[0]] == null ? '' : s[c[0]]) + '" style="direction:ltr;width:64px;padding:4px"></td>').join('') + '</tr>';
    const body = '<p class="d">' + tx('عبّي قيم كل قطعة من ورقة مواصفاتها، وبتقدر تعدّل أي قيمة أو تضيف قطعة جديدة. الخانة الفاضية بتنحسب على قيم المشروع.', "Fill each part from its data sheet; any value can be edited and new parts added. An empty box uses the project's planning values.") + '</p><div style="overflow:auto"><table class="t" id="sfpTab"><tr><th></th>' + COLS.map(c => '<th>' + tx(c[1], c[2]) + '</th>').join('') + '</tr>' + Object.keys(list).map(id => row(id, list[id])).join('') + '</table></div><div style="display:flex;gap:6px;margin-top:10px"><input id="sfpNew" placeholder="' + tx('اسم قطعة جديدة', 'Name of a new part') + '"><button type="button" class="btn" id="sfpAdd">＋ ' + tx('أضف', 'Add') + '</button></div>';
    FT.UI.modal(tx('قطع SFP وقيمها', 'SFP parts and values'), body, [{ label: FT.t('close') }, { label: FT.t('p_save'), cls: 'pri', fn: m => {
      if (readOnly()) { FT.UI.toast(FT.t('ro_msg')); return; }
      const out = {}, base = F().SFP;
      m.querySelectorAll('tr[data-sfp]').forEach(tr => {
        const id = tr.dataset.sfp, own = {};
        tr.querySelectorAll('input[data-k]').forEach(i => { const k = i.dataset.k, v = num(i.value), was = (base[id] || {})[k]; if (isNaN(v)) { if (was != null) own[k] = ''; } else if (v !== was) own[k] = v; });
        const prev = (FT.state.cfg && FT.state.cfg.sfp && FT.state.cfg.sfp[id]) || {}; if (prev.note) own.note = prev.note;
        if (Object.keys(own).length || !base[id]) out[id] = own;
      });
      FT.commit(); FT.state.cfg = FT.state.cfg || {}; FT.state.cfg.sfp = out; FT.changed('prop'); FT.UI.toast(FT.t('toast_saved')); FT.UI.renderPanel();
    } }], root => {
      root.querySelector('#sfpAdd').onclick = () => { const i = root.querySelector('#sfpNew'), id = i.value.trim(); if (!id || id === 'custom' || [...root.querySelectorAll('tr[data-sfp]')].some(t => t.dataset.sfp === id)) return; root.querySelector('#sfpTab tbody').insertAdjacentHTML('beforeend', row(id, {})); i.value = ''; };
    });
  };

  // ---------------- the size a box is chosen for ----------------
  O.capHtml = function (n) {
    const outs = F().splittersOf(n.id).reduce((a, p) => a + p.n, 0), subs = Object.values(FT.state.subs || {}).filter(s => s.node === n.id).length, used = Math.max(outs, subs);
    const list = [''].concat(FT.BOX_CAPS.map(String)); if (n.cap && !list.includes(String(n.cap))) list.push(String(n.cap));
    return field(tx('سعة العلبة (مشتركين)', 'Box capacity (subscribers)'), '<div style="display:flex;gap:6px"><select id="boxCap">' + list.map(v => '<option value="' + v + '"' + (v === String(n.cap || '') ? ' selected' : '') + '>' + (v || tx('غير محدّدة', 'not set')) + '</option>').join('') + '<option value="other">' + tx('رقم تاني…', 'another…') + '</option></select></div>') +
      (n.cap ? '<div class="kv"><span>' + tx('المشغول من السعة', 'Used of the capacity') + '</span><b style="color:' + (used > n.cap ? 'var(--bad)' : 'var(--ok)') + '">' + used + ' / ' + n.cap + ' · ' + tx('مشتركين مربوطين ', 'connected ') + subs + '</b></div>' : '');
  };
  O.wireCap = function (body, n) {
    const s = body.querySelector('#boxCap'); if (!s) return;
    s.onchange = async () => { let v = s.value; if (v === 'other') { v = await FT.UI.ask(tx('سعة العلبة', 'Box capacity'), String(n.cap || '')); if (v == null) { FT.UI.renderPanel(); return; } } const k = Math.round(num(v)); change(n, () => { if (k > 0) n.cap = Math.min(1024, k); else delete n.cap; }); };
  };
})(typeof window !== 'undefined' ? window : globalThis);
