/* Materials and works kept apart. Civil works have quantities taken from the drawing (per metre or per cubic metre) or typed,
   and the user adds any item of their own to either list. Prices are in the project's currency.
   Project data: state.cfg.works = { id: {price, basis, qty} } · state.cfg.items = [{id, sec:'mat'|'work', name, unit, price, basis, qty}] */
(function (G) {
  'use strict';
  const FT = G.FT = G.FT || {};
  const W = FT.works = {};
  const ar = () => FT.lang === 'ar', tx = (a, e) => ar() ? a : e;
  const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const num = v => { const x = parseFloat(String(v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,]/g, '.')); return isNaN(x) || x < 0 ? 0 : x; };

  // per duct: how its length counts in the excavation of the main lines
  W.DIG = [['', 'تلقائي: خط الشارع بينحسب، والوصلة للبناية لأ', 'Automatic: the street run counts, the lead-in to the building does not'], ['main', 'خط رئيسي كلو', 'All of it is main line'], ['branch', 'تفريعة (ما بتنحسب)', 'Branch (not counted)'], ['none', 'بلا حفر (مسار موجود)', 'No digging (existing route)']];
  W.PULL = [['', 'بالهوا', 'Air-blown'], ['hand', 'باليد', 'Pulled by hand']];
  // where a quantity comes from
  W.BASES = [
    ['manual', 'كمية بكتبها', 'Typed quantity', ''],
    ['trench', 'طول الحفر كلو', 'All trench length', 'm'], ['trench3', 'حجم الحفر كلو', 'All trench volume', 'm³'], ['main', 'طول الخطوط الرئيسية', 'Main-line length', 'm'], ['main3', 'حجم حفر الخطوط الرئيسية', 'Main-line volume', 'm³'],
    ['duct', 'طول الأنابيب', 'Duct length', 'm'], ['cable', 'طول الكابلات كلها', 'All cable length', 'm'], ['blown', 'كابلات بالهوا', 'Air-blown cable', 'm'], ['pulled', 'كابلات باليد', 'Hand-pulled cable', 'm'],
    ['boxes', 'عدد علب FDB', 'FDB boxes', 'pc'], ['chambers', 'عدد المناهل والغرف', 'Manholes and handholes', 'pc'],
  ];
  // starting list of civil works: no price is invented, the engineer types the real ones
  W.LIST = [
    ['w_duct', 'تمديد الأنابيب', 'Duct laying', 'duct'], ['w_blow', 'سحب الكبل بالهوا', 'Cable blowing', 'blown'], ['w_pull', 'سحب الكبل باليد', 'Cable pulling by hand', 'pulled'],
    ['w_sand', 'ردم رمل', 'Sand bedding', 'manual'], ['w_conc', 'أعمال إسمنت (بيتون)', 'Concrete works', 'manual'], ['w_asph', 'إعادة الزفت', 'Asphalt reinstatement', 'manual'],
  ];
  const unitOf = (basis, own) => { const b = W.BASES.find(x => x[0] === basis); return (b && b[3]) || own || 'm'; };

  // ---------------- quantities from the drawing ----------------
  // A main line is what runs in the street. Left out automatically: the last stretch that goes from the street into the box of a
  // building (40 m at most; a duct with no corner at all counts as a lead-in only when it is 25 m or shorter). Each duct can say otherwise.
  W.LEAD_MAX = 40; W.LEAD_STRAIGHT = 25;
  W.isLead = function (p, i) { // segment i (from point i-1 to point i)
    if (p.dig === 'branch') return true;
    if (p.dig === 'main') return false;
    const n = p.pts.length - 1, box = id => { const x = FT.state.nodes[id]; return !!x && x.type === 'bk'; };
    if (!((i === 1 && box(p.a)) || (i === n && box(p.b)))) return false;
    return FT.dist(p.pts[i - 1], p.pts[i]) <= (n > 1 ? W.LEAD_MAX : W.LEAD_STRAIGHT);
  };
  // two ducts drawn along the very same stretch share one trench: a stretch is counted once, with the largest section drawn on it
  W.quantities = function (scope) {
    const S = FT.state, inS = (set, id) => !scope || scope[set].has(id), seg = new Map(), q = {}, set = W.dig();
    W.BASES.forEach(x => { if (x[0] !== 'manual') q[x[0]] = 0; });
    const key = p => p[0].toFixed(6) + ',' + p[1].toFixed(6);
    Object.values(S.pipes).filter(p => inS('pipes', p.id)).forEach(p => {
      q.duct += FT.pathLen(p.pts) * (p.qty || 1);
      if (p.ptype === 'aerial' || p.dig === 'none') return;
      for (let i = 1; i < p.pts.length; i++) {
        const u = key(p.pts[i - 1]), v = key(p.pts[i]), k = u < v ? u + '|' + v : v + '|' + u, main = !W.isLead(p, i);
        const area = ((p.depth == null ? 30 : +p.depth) / 100) * ((p.width == null ? 6 : +p.width) / 100), cur = seg.get(k);
        if (!cur) seg.set(k, { len: FT.dist(p.pts[i - 1], p.pts[i]), area, main }); else { cur.area = Math.max(cur.area, area); cur.main = cur.main || main; }
      }
    });
    // the main lines take the project's own trench section when one is typed, otherwise the section of each duct
    const fixed = set.width > 0 && set.depth > 0 ? set.width / 100 * set.depth / 100 : 0;
    seg.forEach(s => { q.trench += s.len; q.trench3 += s.len * s.area; if (s.main) { q.main += s.len; q.main3 += s.len * (fixed || s.area); } });
    Object.values(S.cables).filter(c => inS('cables', c.id)).forEach(c => { const l = FT.fiber ? FT.fiber.cableNeed(c) : FT.cableLength(c); q.cable += l; q[c.pull === 'hand' ? 'pulled' : 'blown'] += l; });
    Object.values(S.nodes).filter(n => inS('nodes', n.id)).forEach(n => { if (n.type === 'bk') q.boxes++; if (n.type === 'mh' || n.type === 'hh') q.chambers++; });
    return q;
  };
  const cfg = () => FT.state.cfg || {};
  W.rows = function () {
    const own = cfg().works || {};
    return W.LIST.map(d => Object.assign({ id: d[0], sec: 'work', name: tx(d[1], d[2]), basis: d[3], price: 0, qty: 0, builtin: true }, own[d[0]] || {}))
      .concat((cfg().items || []).map(x => Object.assign({ basis: 'manual', price: 0, qty: 0 }, x)));
  };
  // ---------------- excavation of the main lines: by hand OR by machine, one price per cubic metre ----------------
  W.METHODS = { hand: ['حفر يدوي (عمالة)', 'Hand digging (labour)', 'Manual'], machine: ['حفر بالآليات', 'Machine digging', 'Machine'] };
  W.dig = () => (FT.state.cfg && FT.state.cfg.dig) || {};
  W.excavation = function (scope) { const d = W.dig(), q = W.quantities(scope), m = W.METHODS[d.method]; return { method: m ? d.method : '', name: m ? tx(m[0], m[1]) : '', english: m ? m[2] : '', len: q.main, vol: q.main3, price: m ? +d.price || 0 : 0, total: m ? q.main3 * (+d.price || 0) : 0 }; };
  W.digLine = function (scope) { const e = W.excavation(scope); return e.method && e.price > 0 && e.vol > 0 ? { kind: 'work', name: tx('حفر الخطوط الرئيسية: ', 'Main-line excavation: ') + e.name, qty: e.vol, unit: 'm³', price: e.price, total: e.total } : null; };
  W.digHtml = function (fresh) {
    const d = fresh ? {} : W.dig(), q = fresh ? null : W.quantities();
    const box = id => '<div class="digopt"><label>' + esc(tx(W.METHODS[id][0], W.METHODS[id][1])) + '</label><input data-dig="' + id + '" data-money="1" inputmode="decimal" value="' + (d.method === id ? d.price : '') + '" placeholder="' + tx('سعر المتر المكعب', 'price per m³') + '" style="direction:ltr"></div>';
    return '<div class="digbox" id="digBox"><h4>⛏ ' + tx('أجور حفر الخطوط الرئيسية (للمتر المكعب)', 'Excavation of the main lines (per m³)') + '</h4><p class="d">' + tx('اختار طريقة وحدة: اكتب سعرها، والتانية بتتقفل. امسح الخانة لتغيّر الاختيار.', 'Choose one method: type its price and the other locks. Clear the box to change.') + '</p><div class="two">' + box('hand') + box('machine') + '</div>' +
      '<div class="two"><div class="f"><label>' + tx('عرض الخندق سم (فاضي = مقطع كل أنبوب)', 'Trench width cm (empty = each duct\'s own)') + '</label><input data-digsec="width" value="' + (d.width || '') + '" placeholder="6" style="direction:ltr"></div><div class="f"><label>' + tx('عمق الخندق سم', 'Trench depth cm') + '</label><input data-digsec="depth" value="' + (d.depth || '') + '" placeholder="30" style="direction:ltr"></div></div>' +
      '<p class="d" style="margin:0">' + tx('الحجم = طول خطوط الشوارع × العرض × العمق. الوصلة من الشارع لعلبة البناية ما بتنحسب.', 'Volume = length of the street runs × width × depth. The lead-in from the street to a building box is not counted.') + (q ? ' <b>' + tx('بالرسم هلأ: ', 'In the drawing now: ') + FT.lt((Math.round(q.main * 10) / 10) + ' m') + ' = ' + FT.lt((Math.round(q.main3 * 100) / 100) + ' m³') + '</b>' : '') + '</p></div>';
  };
  W.wireDig = function (root) {
    const a = root.querySelector('[data-dig="hand"]'), b = root.querySelector('[data-dig="machine"]'); if (!a || !b) return;
    const lock = () => { [[a, b], [b, a]].forEach(([me, other]) => { const off = other.value.trim() !== '' && me.value.trim() === ''; me.disabled = off; me.closest('.digopt').classList.toggle('off', off); me.closest('.digopt').classList.toggle('on', me.value.trim() !== ''); }); };
    a.addEventListener('input', lock); b.addEventListener('input', lock); lock();
  };
  W.readDig = function (root) {
    const val = s => { const e = root.querySelector(s); return e && !e.disabled ? num(e.value) : 0; };
    const hand = val('[data-dig="hand"]'), machine = val('[data-dig="machine"]'), out = hand > 0 ? { method: 'hand', price: hand } : machine > 0 ? { method: 'machine', price: machine } : {};
    const wd = val('[data-digsec="width"]'), dp = val('[data-digsec="depth"]'); if (wd > 0) out.width = wd; if (dp > 0) out.depth = dp;
    return out;
  };
  // cost lines: shown when they have a quantity and either a price or a typed quantity. Typed quantities belong to the whole project only
  W.lines = function (scope) {
    const rows = W.rows(), q = W.quantities(scope), out = [], dig = W.digLine(scope); if (dig) out.push(dig);
    rows.forEach(r => {
      const typed = r.basis === 'manual', qty = typed ? (scope ? 0 : +r.qty || 0) : q[r.basis] || 0;
      if (!(qty > 0) || (!typed && !(r.price > 0))) return;
      out.push({ kind: r.sec === 'work' ? 'work' : 'material', name: r.name, qty, unit: unitOf(r.basis, r.unit), price: +r.price || 0, total: qty * (+r.price || 0) });
    });
    return out;
  };
  W.isWork = line => line.kind === 'work' || line.kind === 'labour';
  W.sections = lines => [['mat', tx('المواد', 'Materials'), lines.filter(l => !W.isWork(l))], ['work', tx('الأعمال', 'Works'), lines.filter(W.isWork)]].filter(s => s[2].length).map(s => ({ id: s[0], title: s[1], lines: s[2], total: s[2].reduce((a, l) => a + l.total, 0) }));

  // ---------------- the editor inside the prices window ----------------
  const basisSelect = (cur, dis) => '<select data-wk="basis" style="min-width:150px"' + (dis ? ' disabled' : '') + '>' + W.BASES.map(b => '<option value="' + b[0] + '"' + (b[0] === cur ? ' selected' : '') + '>' + esc(tx(b[1], b[2])) + '</option>').join('') + '</select>';
  const fmtQty = v => (Math.round(v * 100) / 100).toLocaleString('en-US');
  const rowHtml = (r, q) => {
    const typed = r.basis === 'manual', unit = unitOf(r.basis, r.unit);
    return '<tr data-w="' + esc(r.id) + '" data-sec="' + r.sec + '"' + (r.builtin ? ' data-builtin="1"' : '') + '><td>' + (r.builtin ? esc(r.name) : '<input data-wk="name" value="' + esc(r.name) + '" placeholder="' + tx('اسم البند', 'Item name') + '">') + '</td><td>' + basisSelect(r.basis) + '</td><td style="white-space:nowrap"><input data-wk="qty" value="' + (r.qty || '') + '" style="direction:ltr;width:70px;' + (typed ? '' : 'display:none') + '"><b data-wk="auto" style="' + (typed ? 'display:none' : '') + '">' + fmtQty(q[r.basis] || 0) + '</b></td><td>' + (typed && !r.builtin ? '<input data-wk="unit" value="' + esc(r.unit || '') + '" placeholder="' + tx('وحدة', 'unit') + '" style="width:56px">' : typed ? '<select data-wk="unit" style="width:70px">' + ['m', 'm³', 'm²', 'pc'].map(u => '<option' + (u === unit ? ' selected' : '') + '>' + u + '</option>').join('') + '</select>' : '<span data-wk="unitTxt">' + unit + '</span>') + '</td><td><input data-wk="price" data-money="1" value="' + (r.price || 0) + '" style="direction:ltr;width:80px"></td><td style="width:28px">' + (r.builtin ? '' : '<button type="button" class="ib sm" data-wdel="1">🗑</button>') + '</td></tr>';
  };
  const table = (sec, rows, q) => '<div style="overflow:auto"><table class="t" data-wtab="' + sec + '"><tr><th>' + tx('البند', 'Item') + '</th><th>' + tx('الكمية من وين', 'Quantity from') + '</th><th>' + tx('الكمية', 'Quantity') + '</th><th>' + tx('الوحدة', 'Unit') + '</th><th>' + tx('سعر الوحدة', 'Unit price') + '</th><th></th></tr>' + rows.map(r => rowHtml(r, q)).join('') + '</table></div><button type="button" class="btn" data-wadd="' + sec + '" style="margin:8px 0 4px">＋ ' + (sec === 'work' ? tx('أضف بند أعمال', 'Add a work item') : tx('أضف مادة', 'Add a material')) + '</button>';
  W.editorHtml = function (sec, fresh) {
    const q = fresh ? {} : W.quantities(), rows = (fresh ? W.LIST.map(d => ({ id: d[0], sec: 'work', name: tx(d[1], d[2]), basis: d[3], price: 0, qty: 0, builtin: true })) : W.rows()).filter(r => r.sec === sec);
    return sec === 'work' ? '<h4>' + tx('الأعمال المدنية', 'Civil works') + '</h4><p class="d">' + tx('الأسعار صفر لحد ما تحطها. الكمية «من الرسم» بتنحسب لحالها، وطريقة الحفر وسحب الكبل بتتحدد من خصائص الأنبوب والكبل. المكعب = الطول × العمق × العرض. أنبوبين على نفس الخط بالظبط بينحسبلهن حفر واحد.', 'Prices are zero until you type them. Quantities from the drawing are computed; set the digging and pulling method in the duct and cable properties. Volume = length × depth × width. Two ducts on exactly the same line count one trench.') + '</p>' + table('work', rows, q)
      : '<h4>' + tx('مواد بتضيفها إنت', 'Your own materials') + '</h4>' + table('mat', rows, q);
  };
  W.wireEditor = function (root, fresh) {
    const q = fresh ? {} : W.quantities();
    const wire = tr => {
      const b = tr.querySelector('[data-wk="basis"]'), del = tr.querySelector('[data-wdel]'); if (del) del.onclick = () => tr.remove();
      b.onchange = () => { const typed = b.value === 'manual', qi = tr.querySelector('[data-wk="qty"]'), au = tr.querySelector('[data-wk="auto"]'), un = tr.querySelector('[data-wk="unitTxt"]'); qi.style.display = typed ? '' : 'none'; au.style.display = typed ? 'none' : ''; au.textContent = fmtQty(q[b.value] || 0); if (un && !typed) un.textContent = unitOf(b.value); };
    };
    root.querySelectorAll('tr[data-w]').forEach(wire);
    root.querySelectorAll('[data-wadd]').forEach(btn => btn.onclick = () => {
      const sec = btn.dataset.wadd, tab = root.querySelector('[data-wtab="' + sec + '"] tbody');
      tab.insertAdjacentHTML('beforeend', rowHtml({ id: FT.uid('w'), sec, name: '', basis: 'manual', unit: sec === 'work' ? 'm' : 'pc', price: 0, qty: 0 }, q)); wire(tab.lastElementChild); tab.lastElementChild.querySelector('[data-wk="name"]').focus();
    });
  };
  W.read = function (root) {
    const works = {}, items = [];
    root.querySelectorAll('tr[data-w]').forEach(tr => {
      const g = k => { const e = tr.querySelector('[data-wk="' + k + '"]'); return e ? e.value : ''; };
      const o = { basis: g('basis') || 'manual', price: num(g('price')), qty: num(g('qty')) }, unit = g('unit'); if (unit) o.unit = unit;
      if (tr.dataset.builtin) { const d = W.LIST.find(x => x[0] === tr.dataset.w); if (o.price || o.qty || o.basis !== d[3] || (o.basis === 'manual' && o.unit && o.unit !== 'm')) works[tr.dataset.w] = o; }
      else if (g('name').trim()) items.push(Object.assign({ id: tr.dataset.w, sec: tr.dataset.sec, name: g('name').trim() }, o));
    });
    return { works, items, dig: W.readDig(root) };
  };
  W.store = function (data) { FT.state.cfg = FT.state.cfg || {}; FT.state.cfg.works = data.works; FT.state.cfg.items = data.items; if (data.dig) FT.state.cfg.dig = data.dig; };
})(typeof window !== 'undefined' ? window : globalThis);
