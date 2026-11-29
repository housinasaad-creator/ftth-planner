/* The corners of a duct or a cable. Select the line: every corner gets a white handle that can be dragged anywhere, the small
   dot in the middle of a stretch makes a new corner, and Shift+click removes one. Only the selected line moves: another line
   that passes the same point (the main street run, for example) stays where it is. A cable that runs inside a duct follows it. */
(function (G) {
  'use strict';
  const FT = G.FT = G.FT || {};
  const V = FT.vtx = { drag: null };
  const tx = (a, e) => FT.lang === 'ar' ? a : e;
  const EMPTY = { type: 'FeatureCollection', features: [] };
  const same = (a, b) => FT.dist(a, b) < 0.05;
  const round = p => [+p[0].toFixed(7), +p[1].toFixed(7)];

  // ---------------- geometry: pure functions over the project state ----------------
  const spansOf = c => FT.cableSpans(c);
  // a cable keeps its own copy of every stretch (used when its duct is removed, and by shared-trench designs)
  function ownSegs(c) {
    const ids = c.nodes || [c.a, c.b];
    if (!c.segs || c.segs.length !== ids.length - 1) c.segs = spansOf(c).map(s => s.pts.map(p => p.slice()));
    return c.segs;
  }
  function refreshPts(c) { c.pts = [].concat(...spansOf(c).map((s, i) => i ? s.pts.slice(1) : s.pts)).map(p => p.slice()); }
  // index of a node pair among the spans that really exist (same order as FT.cableSpans)
  function spanSlots(c) {
    const ids = c.nodes || [c.a, c.b], out = [];
    for (let i = 1; i < ids.length; i++) if (FT.state.nodes[ids[i - 1]] && FT.state.nodes[ids[i]]) out.push(i - 1);
    return out;
  }
  // after a duct changed, every cable that runs inside it takes the new shape
  function followDuct(p, before) {
    Object.values(FT.state.cables).forEach(c => {
      if (c.shared && c.segs) { // shared-trench design: one stretch of such a cable runs through several ducts in a row
        let moved = false;
        c.segs.forEach(g => {
          if (!g) return;
          for (const forward of [true, false]) {
            const was = forward ? before : before.slice().reverse(); let at = -1;
            for (let k = 0; at < 0 && k + was.length <= g.length; k++) if (was.every((q, i) => same(g[k + i], q))) at = k;
            if (at < 0) continue;
            g.splice(at, was.length, ...(forward ? p.pts : p.pts.slice().reverse()).map(q => q.slice())); moved = true; break;
          }
        });
        if (moved) { refreshPts(c); return; }
      }
      const spans = spansOf(c), slots = spanSlots(c); let touched = false;
      spans.forEach((s, k) => {
        const j = slots[k], forward = s.from === p.a && s.to === p.b, backward = s.from === p.b && s.to === p.a;
        if (!forward && !backward) return;
        const mine = c.segs && c.segs[j];
        if (s.pipe !== p.id) { // a shared-trench cable draws its own stretch: follow only if it was drawn on this very duct
          if (!c.shared || !mine) return;
          const was = forward ? before : before.slice().reverse();
          if (mine.length !== was.length || !mine.every((q, i) => same(q, was[i]))) return;
        }
        ownSegs(c)[j] = (forward ? p.pts : p.pts.slice().reverse()).map(q => q.slice()); touched = true;
      });
      if (touched) refreshPts(c);
    });
  }
  // what the handles of the selected line edit: [{ kind: 'pipe', id } | { kind: 'seg', id, j }] with the points of each stretch
  V.stretches = function (sel) {
    const S = FT.state; if (!sel) return [];
    if (sel.kind === 'pipe') { const p = S.pipes[sel.id]; return p ? [{ kind: 'pipe', id: p.id, pts: p.pts }] : []; }
    if (sel.kind !== 'cable') return [];
    const c = S.cables[sel.id]; if (!c) return [];
    const slots = spanSlots(c);
    return spansOf(c).map((s, k) => s.pipe ? { kind: 'pipe', id: s.pipe, pts: S.pipes[s.pipe].pts } : { kind: 'seg', id: c.id, j: slots[k], pts: s.pts });
  };
  const ptsOf = h => h.kind === 'pipe' ? FT.state.pipes[h.id] && FT.state.pipes[h.id].pts : (FT.state.cables[h.id] && ownSegs(FT.state.cables[h.id])[h.j]);
  // a duct end with nothing on it (where an automatic branch leaves the street) is a corner too; an end on a box moves with the box
  const freeEnd = (h, i, n) => { if (h.kind !== 'pipe') return false; const p = FT.state.pipes[h.id]; return !!p && ((i === 0 && !FT.state.nodes[p.a]) || (i === n - 1 && !FT.state.nodes[p.b])); };
  // op: 'move' (point i goes to ll) · 'insert' (a new point before i) · 'remove' (point i goes). Ends that sit on nodes never move.
  V.edit = function (h, op, i, ll) {
    const pts = ptsOf(h); if (!pts) return false;
    const end = op === 'move' && freeEnd(h, i, pts.length);
    if (!end && (op === 'insert' ? i < 1 || i > pts.length - 1 : i < 1 || i > pts.length - 2)) return false;
    // other duct pieces whose free end is this very point stay joined to it
    const joined = [];
    if (end) Object.values(FT.state.pipes).forEach(o => { if (o.id === h.id) return; [0, o.pts.length - 1].forEach(k => { if (same(o.pts[k], pts[i]) && freeEnd({ kind: 'pipe', id: o.id }, k, o.pts.length)) joined.push([o, k]); }); });
    const before = pts.map(q => q.slice()), next = pts.map(q => q.slice());
    if (op === 'move') next[i] = round(ll); else if (op === 'insert') next.splice(i, 0, round(ll)); else next.splice(i, 1);
    if (h.kind === 'pipe') { const p = FT.state.pipes[h.id]; p.pts = next; followDuct(p, before); }
    else { const c = FT.state.cables[h.id]; ownSegs(c)[h.j] = next; refreshPts(c); }
    joined.forEach(([o, k]) => { const old = o.pts.map(q => q.slice()), now = old.map(q => q.slice()); now[k] = round(ll); o.pts = now; followDuct(o, old); });
    return true;
  };

  // ---------------- handles on the map ----------------
  const mapObj = () => FT.map && FT.map.ready && FT.map.map;
  function layers(map) {
    if (map.getSource('vh')) return true;
    if (!map.getLayer('nodes')) return false;
    map.addSource('vh', { type: 'geojson', data: EMPTY });
    map.addLayer({ id: 'vh-m', type: 'circle', source: 'vh', minzoom: 17, filter: ['==', ['get', 'k'], 'm'], paint: { 'circle-radius': 4.5, 'circle-color': '#ff8a62', 'circle-opacity': 0.85, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.2 } });
    map.addLayer({ id: 'vh-v', type: 'circle', source: 'vh', minzoom: 17, filter: ['==', ['get', 'k'], 'v'], paint: { 'circle-radius': 7, 'circle-color': '#ffffff', 'circle-stroke-color': '#ff6a3d', 'circle-stroke-width': 3 } });
    return true;
  }
  V.usable = function () {
    const T = FT.T; if (!T || T.tool !== 'select' || T.multi || !T.sel) return false;
    if (T.sel.kind !== 'pipe' && T.sel.kind !== 'cable') return false;
    if (window.__FIELD || (FT.store && FT.store.mode === 'view') || T.locked.has(T.sel.id)) return false;
    return !(FT.map && FT.map.netHidden);
  };
  V.features = function () {
    const map = mapObj(); if (!map || !V.usable()) return [];
    const T = FT.T; if (T.tooHigh && T.tooHigh()) return [];
    const stretches = V.stretches(T.sel); V._handles = stretches;
    const out = [], pt = (k, s, i, ll) => out.push({ type: 'Feature', properties: { k, s, i }, geometry: { type: 'Point', coordinates: ll } });
    stretches.forEach((h, s) => {
      if (T.locked.has(h.id)) return;
      for (let i = 1; i < h.pts.length; i++) {
        const a = h.pts[i - 1], b = h.pts[i], pa = map.project(a), pb = map.project(b);
        if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 36) pt('m', s, i, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        if (i < h.pts.length - 1) pt('v', s, i, b);
      }
      [0, h.pts.length - 1].forEach(i => { if (freeEnd(h, i, h.pts.length)) pt('v', s, i, h.pts[i]); });
    });
    return out;
  };
  let lastKey = '';
  V.refresh = function () {
    const map = mapObj(); if (!map || !layers(map)) return;
    const f = V.features(); map.getSource('vh').setData({ type: 'FeatureCollection', features: f }); V.shown = f.length;
    const key = f.length && FT.T.sel ? FT.T.sel.id : '';
    if (key && key !== lastKey && FT.UI) FT.UI.hint(tx('اسحب النقطة البيضا لتحريك الزاوية · النقطة الصغيرة بتعمل زاوية جديدة · Shift + ضغطة بتحذف الزاوية', 'Drag a white dot to move a corner · a small dot makes a new corner · Shift+click removes one'));
    else if (!key && lastKey && FT.UI) FT.UI.hint('');
    lastKey = key;
  };
  V.pick = function (point) { // the handle under the mouse (a corner wins over a middle dot)
    const map = mapObj(); if (!map || !V.shown || !map.getLayer('vh-v')) return null;
    const found = map.queryRenderedFeatures([[point.x - 9, point.y - 9], [point.x + 9, point.y + 9]], { layers: ['vh-v', 'vh-m'] });
    if (!found.length) return null;
    const score = f => { const q = map.project(f.geometry.coordinates); return Math.hypot(q.x - point.x, q.y - point.y) + (f.properties.k === 'm' ? 7 : 0); };
    return found.slice().sort((a, b) => score(a) - score(b))[0].properties;
  };

  // ---------------- dragging (called by tools.js) ----------------
  V.down = function (e) {
    if (!V.usable()) return false;
    const hit = V.pick(e.point); if (!hit) return false;
    const h = V._handles && V._handles[hit.s]; if (!h) return false;
    V.drag = { h, i: +hit.i, k: hit.k, shift: !!e.originalEvent.shiftKey };
    return true;
  };
  V.move = function (ll, first) {
    const d = V.drag; if (!d || d.shift) return;
    if (first) { FT.commit(); if (d.k === 'm') { V.edit(d.h, 'insert', d.i, ll); d.k = 'v'; } }
    V.edit(d.h, 'move', d.i, ll);
    FT.dropPipeIndex(); FT.map.renderNet('move'); FT.map.setSelection(FT.T.sel.kind, FT.T.sel.id); V.refresh();
  };
  V.up = function (moved) {
    const d = V.drag; V.drag = null; if (!d) return;
    if (d.shift && d.k === 'v' && !moved) { const n = (ptsOf(d.h) || []).length; if (d.i > 0 && d.i < n - 1) { FT.commit(); if (V.edit(d.h, 'remove', d.i)) FT.changed('move'); } }
    else if (moved) FT.changed('move'); else return;
    if (FT.T.sel) { FT.map.setSelection(FT.T.sel.kind, FT.T.sel.id); if (FT.UI) FT.UI.selectionChanged(); }
    V.refresh();
  };

  // ---------------- keep the handles in step with the selection ----------------
  V.hook = function () {
    const T = FT.T;
    ['select', 'selectMulti', 'setTool'].forEach(name => { const was = T[name]; T[name] = function () { const r = was.apply(this, arguments); V.refresh(); return r; }; });
    FT.onChange(() => { if (!V.drag) setTimeout(V.refresh, 0); });
    const map = FT.map.map; map.on('zoomend', V.refresh);
  };
})(typeof window !== 'undefined' ? window : globalThis);
