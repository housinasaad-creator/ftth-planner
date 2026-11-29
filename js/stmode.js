/* "Calculations to the Syrian specification": the project-wide switch under the header, the list of drawn things that do not
   comply, the notice that appears when a new one is drawn, and the project's own values used while the switch is off. */
(function (G) {
  'use strict';
  const FT = G.FT = G.FT || {};
  const ST = FT.st = { list: [], seen: null };
  const ar = () => FT.lang === 'ar', tx = (a, e) => ar() ? a : e;
  const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const num = v => parseFloat(String(v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,]/g, '.'));
  const nm = n => FT.lt((n && (n.code || n.name)) || '?');
  const L_ = v => FT.lt(v), dbm = v => FT.lt((v < 0.1 ? v.toFixed(2) : v.toFixed(1)) + ' dB');

  // ---------------- what is drawn and does not comply (things not finished yet are not listed) ----------------
  ST.violations = function () {
    const S = FT.state, F = FT.fiber, L = FT.limits(), on = FT.stOn(), out = [], seen = new Set();
    const add = (key, kind, text, ref) => { if (!seen.has(key)) { seen.add(key); out.push({ key, kind, text, ref }); } };
    if (!Object.keys(S.nodes).length && !Object.keys(S.pipes).length && !Object.keys(S.cables).length) return out;
    const soc = FT.spec.soc(), rows = soc.rows.filter(r => r.fed), nodes = Object.values(S.nodes), badRatio = new Set();
    const cap = on ? 16 : L.maxSplit;
    nodes.forEach(n => { if (n.ratio && F.ratioN(n.ratio) > cap) { badRatio.add(n.id); add('ratio:' + n.id, 'rule', tx(nm(n) + ': مقسّم ' + L_(n.ratio) + ' أكبر من الحد ' + L_('1:' + cap), nm(n) + ': splitter ' + n.ratio + ' is above the limit 1:' + cap), { kind: 'node', id: n.id }); } });
    rows.forEach(r => {
      const ref = { kind: 'node', id: r.node.id }, who = nm(r.node);
      if ((r.split > L.maxSplit || r.stages > L.maxStages) && !r.path.some(id => badRatio.has(id))) add('split:' + r.node.id, 'rule', r.split > L.maxSplit ? tx(who + ': التقسيم الكلي 1:' + r.split + ' أكبر من 1:' + L.maxSplit, who + ': total split 1:' + r.split + ' is above 1:' + L.maxSplit) : tx(who + ': ' + r.stages + ' مراحل تقسيم، والحد ' + L.maxStages, who + ': ' + r.stages + ' splitter stages, limit ' + L.maxStages), ref);
      if (r.loss > r.limit) add('loss:' + r.node.id, 'rule', tx(who + ': الفقد ' + L_(r.loss.toFixed(r.loss - r.limit < 0.1 ? 2 : 1) + ' dB') + ' فوق الحد ' + L_(r.limit + ' dB'), who + ': loss ' + r.loss.toFixed(r.loss - r.limit < 0.1 ? 2 : 1) + ' dB is over the limit ' + r.limit + ' dB'), ref);
      if (r.sensMargin < -0.005) add('signal:' + r.node.id, 'signal', tx(who + ': الإشارة ما بتكفي، ناقصها ' + dbm(-r.sensMargin), who + ': signal too weak by ' + dbm(-r.sensMargin)), ref);
      if (r.strong) add('strong:' + r.node.id, 'signal', tx(who + ': الإشارة أقوى من تحمّل الأجهزة، بدها مخمّد', who + ': signal stronger than the receivers take, add an attenuator'), ref);
    });
    // boxes that are over the size they were chosen for, and exchanges with more PON ports used than they have
    const subs = {}; Object.values(S.subs || {}).forEach(s => { subs[s.node] = (subs[s.node] || 0) + 1; });
    nodes.forEach(n => {
      const ref = { kind: 'node', id: n.id };
      if (n.cap > 0) { const outs = F.splittersOf(n.id).reduce((a, p) => a + p.n, 0), used = Math.max(subs[n.id] || 0, outs); if (used > n.cap) add('cap:' + n.id, 'size', tx(nm(n) + ': ' + used + ' مخرج على علبة سعتها ' + n.cap, nm(n) + ': ' + used + ' outputs in a box chosen for ' + n.cap), ref); }
      if (n.type !== 'olt') return;
      const ports = F.usedPon(n.id), top = ports.length ? Math.max(...ports) : 0;
      if (n.pon > 0 && top > n.pon) add('pon:' + n.id, 'size', tx(nm(n) + ': مستعمل المنفذ ' + top + ' والجهاز فيه ' + n.pon + ' منفذ PON', nm(n) + ': port ' + top + ' is used, the OLT has ' + n.pon + ' PON ports'), ref);
      const ids = new Set([n.sfp].concat(Object.values(n.sfpBy || {})).filter(id => id && id !== 'custom'));
      ids.forEach(id => { if (F.sfpMissing(id).length) add('sfp:' + n.id + ':' + id, 'signal', tx(nm(n) + ': قيم قطعة SFP ‏' + id + ' ناقصة، والناقص محسوب على قيم المشروع. عبّيها من ورقة القطعة', nm(n) + ': SFP ' + id + ' has missing values (project planning values used). Fill them from the data sheet'), ref); });
    });
    if (on) { // rules of the specification about what is laid in the ground
      const item = id => soc.items.find(i => i.id === id) || { status: 'na', refs: [] };
      const lineRef = id => S.pipes[id] ? { kind: 'pipe', id } : S.cables[id] ? { kind: 'cable', id } : { kind: 'node', id };
      const label = id => { const o = S.pipes[id] || S.cables[id] || S.nodes[id]; return o ? (o.code || o.name) : '?'; };
      [['span', tx('أطول من ' + L.maxSpan + ' م بين منهلين', 'longer than ' + L.maxSpan + ' m between chambers')], ['trench', tx('أبعاد الخندق خارج الحدود', 'trench size out of limits')], ['fill', tx('الأنبوب ممتلئ أكتر من المسموح', 'duct filled above the limit')], ['aerial', tx('تعليق مو على جدار', 'anchor not on a wall')], ['fibre', tx('معيار الليف مو المطلوب', 'wrong fibre standard')]]
        .forEach(([id, why]) => { const it = item(id); if (it.status === 'bad') it.refs.forEach(ref => add(id + ':' + ref, 'rule', label(ref) + ': ' + why, lineRef(ref))); });
    }
    return out;
  };

  // ---------------- the switch ----------------
  const readOnly = () => !!(window.__FIELD || (FT.store && FT.store.mode === 'view'));
  ST.set = function (on) {
    FT.commit(); FT.state.cfg = FT.state.cfg || {};
    FT.state.cfg.st = { on: !!on, by: (FT.sync && FT.sync.name && FT.sync.name()) || '', at: Date.now() };
    ST.seen = null; FT.changed('prop');
  };
  async function flip() {
    if (readOnly()) { FT.UI.toast(FT.t('ro_msg')); return; }
    const next = !FT.stOn();
    const msg = next ? tx('تشغيل «الحسابات على المواصفات السورية»؟ كل الحسابات والتقارير والتصدير بترجع على المواصفة، عند كل الفريق.', 'Calculate to the Syrian specification? Every calculation, report and export follows it, for the whole team.')
      : tx('إطفاء المواصفات السورية؟ الحسابات والتقارير والتصدير بتصير على قيمك إنت، عند كل الفريق.', "Turn the Syrian specification off? Calculations, reports and exports use your own values, for the whole team.");
    if (await FT.UI.confirmBox(msg)) ST.set(next);
  }
  ST.draw = function () {
    const bar = document.getElementById('stBar'); if (!bar) return;
    const on = FT.stOn(), s = (FT.state.cfg && FT.state.cfg.st) || null, n = ST.list.length;
    bar.classList.toggle('off', !on); bar.dir = ar() ? 'rtl' : 'ltr';
    const when = s && s.at ? new Date(s.at).toLocaleDateString('en-GB') : '';
    bar.innerHTML = '<div class="st-row"><button type="button" id="stSw" class="st-sw" role="switch" aria-checked="' + on + '" aria-label="' + tx('الحسابات على المواصفات السورية', 'Syrian specification') + '"' + (readOnly() ? ' disabled' : '') + '><i></i></button><b id="stLab">' + tx('الحسابات على المواصفات السورية', 'Calculations to the Syrian specification') + '</b>' +
      (n ? '<button type="button" id="stCnt" class="st-cnt">⚠ ' + n + '</button>' : '') + (!on && !readOnly() ? '<button type="button" id="stOwn" class="st-own">⚙ ' + tx('قيمي', 'My values') + '</button>' : '') + '</div>' +
      '<small>' + (on ? '' : tx('مطفي: الحساب على قيمك · ', 'Off: your own values · ')) + tx('بينطبق على كل الفريق', 'applies to the whole team') + (when ? ' · ' + tx('آخر تغيير ', 'changed ') + esc((s.by ? s.by + ' ' : '') + when) : '') + '</small>';
    const sw = bar.querySelector('#stSw'); sw.onclick = flip;
    const c = bar.querySelector('#stCnt'); if (c) c.onclick = ST.openList;
    const o = bar.querySelector('#stOwn'); if (o) o.onclick = ST.openOwn;
  };
  function notice(fresh) {
    let box = document.getElementById('stNote');
    if (!box) { box = document.createElement('div'); box.id = 'stNote'; document.getElementById('mapwrap').appendChild(box); }
    const title = FT.stOn() && fresh.some(v => v.kind === 'rule') ? tx('غير مطابق للمواصفات السورية', 'Not compliant with the Syrian specification') : tx('انتبه', 'Check this');
    box.dir = ar() ? 'rtl' : 'ltr';
    box.innerHTML = '<div class="st-nh"><b>⚠ ' + title + '</b><button type="button" id="stNx">✕</button></div>' + fresh.slice(0, 3).map(v => '<div class="st-ni" dir="' + (ar() ? 'rtl' : 'ltr') + '">' + esc(v.text) + '</div>').join('') + '<button type="button" class="btn" id="stNa">' + tx('اعرض الكل', 'Show all') + ' (' + ST.list.length + ')</button>';
    box.style.display = 'block';
    box.querySelector('#stNx').onclick = () => { box.style.display = 'none'; };
    box.querySelector('#stNa').onclick = () => { box.style.display = 'none'; ST.openList(); };
    clearTimeout(notice.t); notice.t = setTimeout(() => { box.style.display = 'none'; }, 9000);
  }
  ST.check = function (quiet) {
    try { ST.list = ST.violations(); } catch (e) { console.error(e); return ST.list; }
    const keys = new Set(ST.list.map(v => v.key)), fresh = ST.seen ? ST.list.filter(v => !ST.seen.has(v.key)) : [];
    ST.seen = keys; ST.draw();
    const box = document.getElementById('stNote'); if (box && !ST.list.length) box.style.display = 'none';
    if (fresh.length && !quiet) notice(fresh);
    return ST.list;
  };
  ST.go = function (ref) {
    const S = FT.state, T = FT.T; if (!ref) return; FT.UI.closeModal();
    const o = ref.kind === 'node' ? S.nodes[ref.id] : ref.kind === 'pipe' ? S.pipes[ref.id] : ref.kind === 'cable' ? S.cables[ref.id] : null; if (!o) return;
    T.select(ref.kind, ref.id); FT.UI.zoomSel();
  };
  ST.openList = function () {
    ST.check(true);
    const kind = { rule: tx('مخالفة', 'Rule'), signal: tx('إشارة', 'Signal'), size: tx('سعة', 'Size') };
    const body = '<p class="d">' + FT.modeLine(ar()) + '</p>' + (ST.list.length ? '<table class="t">' + ST.list.slice(0, 300).map((v, i) => '<tr><td style="width:64px;color:var(--warn)">' + kind[v.kind] + '</td><td dir="' + (ar() ? 'rtl' : 'ltr') + '">' + esc(v.text) + '</td><td style="width:60px"><button type="button" class="fx-go" data-v="' + i + '">' + tx('روح', 'go') + '</button></td></tr>').join('') + '</table>' : '<p class="d">' + tx('ما في ولا مخالفة بالمرسوم.', 'Nothing drawn is out of the rules.') + '</p>');
    FT.UI.modal(tx('المخالفات بالمرسوم', 'Problems in the drawing') + ' · ' + ST.list.length, body, [{ label: FT.t('close') }], root => root.querySelectorAll('[data-v]').forEach(b => b.onclick = () => ST.go(ST.list[+b.dataset.v].ref)));
  };

  // ---------------- the project's own values (used while the switch is off) ----------------
  ST.OWN = [['maxSplit', 'أكبر تقسيم كلي (اكتب 64 يعني 1:64)', 'Largest total split (64 means 1:64)'], ['maxStages', 'عدد مراحل التقسيم', 'Splitter stages'], ['maxLoss', 'أقصى فقد dB (فاضي = حسب صنف قطعة SFP)', 'Largest loss dB (empty = by SFP class)'], ['maxSpan', 'أطول مسافة بين منهلين (م)', 'Longest run between chambers (m)'], ['trenchDepth', 'أكبر عمق خندق (سم)', 'Largest trench depth (cm)'], ['trenchWidth', 'أكبر عرض خندق (سم)', 'Largest trench width (cm)'], ['minCover', 'أقل غطاء (سم)', 'Least cover (cm)'], ['fillMax', 'أكبر امتلاء للأنبوب %', 'Largest duct fill %']];
  ST.openOwn = function () {
    const cfg = FT.state.cfg || {}, own = cfg.limits || {}, L = FT.limits(), loss = cfg.splitterLoss || {};
    const row = (attr, label, val, ph) => '<tr><td>' + esc(label) + '</td><td><input ' + attr + ' value="' + (val == null ? '' : val) + '" placeholder="' + (ph == null ? '' : ph) + '" style="direction:ltr;width:96px"></td></tr>';
    const body = '<p class="d">' + tx('هالقيم بتشتغل بس والمفتاح مطفي، وبتنحفظ للمشروع كلو.', 'These values work while the switch is off, for the whole project.') + '</p><table class="t">' + ST.OWN.map(f => row('data-own="' + f[0] + '"', tx(f[1], f[2]), f[0] === 'maxLoss' ? own.maxLoss : (own[f[0]] != null ? own[f[0]] : L[f[0]]), f[0] === 'maxLoss' ? tx('حسب القطعة', 'by part') : '')).join('') + '</table>' +
      '<h4 class="fx-h">' + tx('فقد المقسّمات (dB)', 'Splitter loss (dB)') + '</h4><p class="d">' + tx('من 1:64 وفوق: اضبط القيمة حسب ورقة مواصفات القطعة.', 'From 1:64 up: set the value from the part\'s data sheet.') + '</p><table class="t">' + FT.RATIOS.filter(Boolean).map(r => row('data-loss="' + r + '"', r, loss[r] != null ? loss[r] : '', FT.SPLITTER_LOSS[r])).join('') + '</table><button type="button" class="btn full" id="stBudget" style="margin-top:10px">' + tx('باقي قيم الحساب (فقد الليف واللحام والموصل والاحتياط)', 'Other budget values (fibre, splice, connector, allowances)') + '</button>';
    const save = root => {
      const lim = {}, sl = {};
      root.querySelectorAll('[data-own]').forEach(i => { const v = num(i.value); if (!isNaN(v) && v > 0) lim[i.dataset.own] = v; });
      root.querySelectorAll('[data-loss]').forEach(i => { const v = num(i.value); if (!isNaN(v) && v > 0) sl[i.dataset.loss] = v; });
      FT.commit(); FT.state.cfg = FT.state.cfg || {}; FT.state.cfg.limits = lim; FT.state.cfg.splitterLoss = sl; FT.changed('prop'); FT.UI.toast(FT.t('toast_saved'));
    };
    FT.UI.modal(tx('قيمي (والمفتاح مطفي)', 'My values (switch off)'), body, [{ label: FT.t('close') }, { label: FT.t('p_save'), cls: 'pri', fn: m => save(m) }], root => { root.querySelector('#stBudget').onclick = () => { save(root); FT.fui.openAssumptions(ST.openOwn); }; });
  };

  // ---------------- wiring ----------------
  ST.mount = function () {
    if (typeof document === 'undefined' || document.getElementById('stBar')) return;
    const wrap = document.getElementById('mapwrap'); if (!wrap) return;
    const bar = document.createElement('div'); bar.id = 'stBar'; wrap.appendChild(bar); ST.draw();
    let timer = 0, loaded = false;
    FT.onChange(why => {
      if (why === 'move' && FT.T && FT.T.isDragging && FT.T.isDragging()) return;
      if (why === 'load') { ST.seen = null; loaded = false; }
      clearTimeout(timer);
      timer = setTimeout(() => { const quiet = !loaded || why === 'load' || why === 'remote' || why === 'remote-net'; loaded = true; ST.check(quiet); }, why === 'load' ? 1500 : 700);
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
