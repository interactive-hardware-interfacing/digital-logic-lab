// SPDX-License-Identifier: GPL-2.0-only
// Tab 17: free-build sandbox. Add switches, gates, flip-flops and LEDs, wire output pins to input pins,
// and the circuit simulates live. Build tasks are checked automatically.
import { h, s } from '../dom.js';
import { truthTable as ttView } from '../components.js';
import * as K from '../../engine/circuit.js';
import { X } from '../../engine/logic.js';
import { gate, wireClass } from '../schematic.js';

const W = 900, H = 560;
const PALETTE = ['SW', 'CLK', 'LED', 'NOT', 'AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR', 'DFF'];

const strip = sim => ({ v: sim.v, dff: sim.dff });

// Geometry and drawing of one component: body elements and pin positions.
function geom(c) {
  const { x, y } = c;
  if (c.type === 'SW' || c.type === 'CLK') {
    return { box: [x, y, 52, 36], ins: [], outs: [[x + 66, y + 18]], stubs: [[[x + 52, y + 18], [x + 66, y + 18]]] };
  }
  if (c.type === 'LED') return { box: [x, y, 36, 36], ins: [[x - 14, y + 18]], outs: [], stubs: [[[x - 14, y + 18], [x + 4, y + 18]]] };
  if (c.type === 'DFF') {
    return {
      box: [x, y, 72, 84], ins: [[x - 14, y + 24], [x - 14, y + 60]], outs: [[x + 86, y + 24], [x + 86, y + 60]],
      stubs: [[[x - 14, y + 24], [x, y + 24]], [[x - 14, y + 60], [x, y + 60]], [[x + 72, y + 24], [x + 86, y + 24]], [[x + 72, y + 60], [x + 86, y + 60]]],
    };
  }
  const n = K.TYPES[c.type].ins.length;
  const g = gate(c.type, x, y, n, { w: 50, size: n === 1 ? 34 : 44 });
  return {
    gate: g, box: [x - 10, y - 4, (g.out[0] - x) + 14, g.h + 8],
    ins: g.ins.map(([, py]) => [x - 16, py]), outs: [[g.out[0] + 14, g.out[1]]],
    stubs: [...g.ins.map(([px, py]) => [[x - 16, py], [px, py]]), [g.out, [g.out[0] + 14, g.out[1]]]],
  };
}

function wirePath([x1, y1], [x2, y2]) {
  if (x2 >= x1 + 24) { const mx = Math.round((x1 + x2) / 2); return `M${x1} ${y1}H${mx}V${y2}H${x2}`; }
  const ym = Math.max(y1, y2) + 46;
  return `M${x1} ${y1}H${x1 + 16}V${ym}H${x2 - 16}V${y2}H${x2}`;
}

function freeSpot(comps) {
  for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 4; gx++) {
    const x = 220 + gx * 140, y = 60 + gy * 110;
    if (!comps.some(c => Math.abs(c.x - x) < 110 && Math.abs(c.y - y) < 80)) return [x, y];
  }
  return [400, 260];
}

function canvas(st, api, sim) {
  const c = { comps: st.comps, wires: st.wires };
  const P = [s('defs', null, s('pattern', { id: 'sb-grid', width: 20, height: 20, patternUnits: 'userSpaceOnUse' }, s('circle', { cx: 1, cy: 1, r: 1, fill: 'var(--line)' }))),
    s('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#sb-grid)', 'data-bg': '1' })];
  const geoms = Object.fromEntries(st.comps.map(x => [x.id, geom(x)]));
  // wires first, under the parts
  st.wires.forEach((w, i) => {
    const a = geoms[w.from[0]], b = geoms[w.to[0]];
    if (!a || !b) return;
    const v = sim.v[`${w.from[0]}.${w.from[1]}`] ?? X;
    const sel = st.sel === `w${i}`;
    const d = wirePath(a.outs[w.from[1]], b.ins[w.to[1]]);
    P.push(s('path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': 12, 'data-wire': i, style: 'cursor:pointer' }));
    P.push(s('path', { d, class: wireClass(v), fill: 'none', 'stroke-width': sel ? 4 : null, style: sel ? 'stroke:var(--accent)' : null, 'pointer-events': 'none' }));
  });
  for (const comp of st.comps) {
    const g = geoms[comp.id];
    const sel = st.sel === comp.id;
    const parts = [];
    const [bx, by, bw, bh] = g.box;
    parts.push(s('rect', { x: bx - 4, y: by - 4, width: bw + 8, height: bh + 8, rx: 8, fill: sel ? 'var(--accent-soft)' : 'transparent', stroke: sel ? 'var(--accent)' : 'none', 'stroke-dasharray': '4 3' }));
    for (const [p0, p1] of g.stubs) parts.push(s('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], stroke: 'var(--ink)', 'stroke-width': 1.5 }));
    if (comp.type === 'SW' || comp.type === 'CLK') {
      const on = comp.type === 'SW' ? comp.value : 0;
      parts.push(s('rect', { x: comp.x, y: comp.y, width: 52, height: 36, rx: 8, fill: on ? 'var(--one-soft)' : 'var(--zero-soft)', stroke: on ? 'var(--one)' : 'var(--ink)', 'stroke-width': 1.5 }));
      parts.push(s('text', { x: comp.x + 26, y: comp.y + 23, 'text-anchor': 'middle', style: 'font-weight:700' }, comp.type === 'CLK' ? '⎍' : String(on)));
      parts.push(s('text', { x: comp.x + 26, y: comp.y - 8, 'text-anchor': 'middle' }, comp.label || ''));
    } else if (comp.type === 'LED') {
      const v = sim.leds[comp.id];
      parts.push(s('circle', { cx: comp.x + 18, cy: comp.y + 18, r: 14, fill: v === 1 ? '#ef4444' : v === X ? 'var(--x-soft)' : 'var(--zero-soft)', stroke: v === 1 ? '#b91c1c' : v === X ? 'var(--x)' : 'var(--line)', 'stroke-width': 2, style: v === 1 ? 'filter:drop-shadow(0 0 6px #ef4444)' : null }));
      parts.push(s('text', { x: comp.x + 18, y: comp.y - 8, 'text-anchor': 'middle' }, `${comp.label || ''}=${v}`));
    } else if (comp.type === 'DFF') {
      parts.push(s('rect', { class: 'box', x: comp.x, y: comp.y, width: 72, height: 84, rx: 4 }));
      parts.push(s('text', { x: comp.x + 6, y: comp.y + 28, class: 'muted' }, 'D'), s('text', { x: comp.x + 66, y: comp.y + 28, class: 'muted', 'text-anchor': 'end' }, 'Q'), s('text', { x: comp.x + 66, y: comp.y + 64, class: 'muted', 'text-anchor': 'end' }, "Q'"));
      parts.push(s('path', { d: `M${comp.x} ${comp.y + 52}L${comp.x + 10} ${comp.y + 60}L${comp.x} ${comp.y + 68}`, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5 }));
      const q = sim.dff[comp.id]?.q ?? 0;
      parts.push(s('text', { x: comp.x + 36, y: comp.y + 98, 'text-anchor': 'middle', class: 'muted' }, `Q=${q}`));
    } else {
      parts.push(g.gate.el);
    }
    // pins
    g.ins.forEach((p, i) => parts.push(s('circle', { cx: p[0], cy: p[1], r: 6, 'data-pin': `${comp.id}|in|${i}`, fill: st.pending === `${comp.id}|in|${i}` ? 'var(--accent)' : 'var(--panel)', stroke: 'var(--ink)', 'stroke-width': 1.5, style: 'cursor:crosshair' })));
    g.outs.forEach((p, i) => {
      const v = sim.v[`${comp.id}.${i}`] ?? X;
      parts.push(s('circle', { cx: p[0], cy: p[1], r: 6, 'data-pin': `${comp.id}|out|${i}`, fill: st.pending === `${comp.id}|out|${i}` ? 'var(--accent)' : v === 1 ? 'var(--one)' : 'var(--panel)', stroke: 'var(--ink)', 'stroke-width': 1.5, style: 'cursor:crosshair' }));
    });
    P.push(s('g', { 'data-comp': comp.id, style: 'cursor:move' }, parts));
  }
  return s('svg', { class: 'schem', viewBox: `0 0 ${W} ${H}`, width: W, role: 'group', 'aria-label': 'Circuit canvas', style: 'touch-action:none;user-select:none' }, P);
}

export default {
  defaults: () => ({ task: 'xorNand', ...K.taskStarter('xorNand'), sel: null, pending: null, sim: null, passed: [] }),

  render(root, st, api) {
    const c = { comps: st.comps, wires: st.wires };
    const sim = K.settle(c, st.sim || K.emptySim());
    const commit = (patch, base = st) => {
      const next = { ...base, ...patch };
      const start = 'sim' in patch ? (patch.sim || K.emptySim()) : (st.sim || K.emptySim()); // sim: null means start fresh
      const r = K.settle({ comps: next.comps, wires: next.wires }, start);
      const chk = K.checkTask(next.task, { comps: next.comps, wires: next.wires });
      const passed = chk.pass && !st.passed.includes(next.task) ? [...st.passed, next.task] : (next.passed || st.passed);
      api.set({ ...patch, sim: strip(r), passed });
    };
    const addPart = type => {
      const [x, y] = freeSpot(st.comps);
      const id = `c${st.next}`;
      const n = st.comps.filter(q => q.type === type).length;
      const label = type === 'SW' ? String.fromCharCode(65 + n) : type === 'LED' ? (n ? `Y${n}` : 'Y') : type === 'CLK' ? 'CLK' : undefined;
      commit({ comps: [...st.comps, { id, type, x, y, label, value: type === 'SW' || type === 'CLK' ? 0 : undefined }], next: st.next + 1, sel: id });
    };
    const removeSel = () => {
      if (!st.sel) return;
      if (st.sel.startsWith('w')) { const i = Number(st.sel.slice(1)); commit({ wires: st.wires.filter((_, j) => j !== i), sel: null }); return; }
      commit({ comps: st.comps.filter(q => q.id !== st.sel), wires: st.wires.filter(w => w.from[0] !== st.sel && w.to[0] !== st.sel), sel: null });
    };
    const pulse = id => {
      const comps1 = st.comps.map(q => (q.id === id ? { ...q, value: 1 } : q));
      const mid = K.settle({ comps: comps1, wires: st.wires }, st.sim || K.emptySim());
      commit({ comps: st.comps.map(q => (q.id === id ? { ...q, value: 0 } : q)), sim: strip(mid) });
    };
    const pinClick = pin => {
      if (!st.pending) { api.set({ pending: pin, sel: null }); return; }
      const [aId, aKind, aIdx] = st.pending.split('|');
      const [bId, bKind, bIdx] = pin.split('|');
      if (aKind === bKind) { api.set({ pending: pin }); return; }
      const out = aKind === 'out' ? [aId, Number(aIdx)] : [bId, Number(bIdx)];
      const inp = aKind === 'in' ? [aId, Number(aIdx)] : [bId, Number(bIdx)];
      const wires = st.wires.filter(w => !(w.to[0] === inp[0] && w.to[1] === inp[1])); // a new wire replaces the old one on that input
      commit({ wires: [...wires, { from: out, to: inp }], pending: null });
    };

    // ---- canvas with pointer handling (drag to move, click to toggle/select, pins to wire)
    const wrap = h('div', { class: 'sb-wrap', tabindex: 0, 'data-key': 'sb-canvas', 'data-fresh': '', style: { outline: 'none' } }, canvas(st, api, sim));
    let drag = null;
    const toSvg = e => {
      const svg = wrap.querySelector('svg');
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      return pt.matrixTransform(svg.getScreenCTM().inverse());
    };
    wrap.addEventListener('pointerdown', e => {
      const pin = e.target.closest('[data-pin]');
      if (pin) { e.preventDefault(); pinClick(pin.dataset.pin); return; }
      const w = e.target.closest('[data-wire]');
      if (w) { api.set({ sel: `w${w.dataset.wire}`, pending: null }); return; }
      const g = e.target.closest('[data-comp]');
      if (!g) { if (st.sel || st.pending) api.set({ sel: null, pending: null }); return; }
      const comp = st.comps.find(q => q.id === g.dataset.comp);
      const p = toSvg(e);
      drag = { id: comp.id, x0: p.x, y0: p.y, cx: comp.x, cy: comp.y, moved: false, comps: st.comps.map(q => ({ ...q })) };
      wrap.setPointerCapture(e.pointerId);
    });
    wrap.addEventListener('pointermove', e => {
      if (!drag) return;
      const p = toSvg(e);
      const dx = p.x - drag.x0, dy = p.y - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      const comp = drag.comps.find(q => q.id === drag.id);
      comp.x = Math.max(20, Math.min(W - 100, Math.round((drag.cx + dx) / 10) * 10));
      comp.y = Math.max(20, Math.min(H - 100, Math.round((drag.cy + dy) / 10) * 10));
      wrap.replaceChildren(canvas({ ...st, comps: drag.comps, sel: drag.id }, api, sim));
    });
    wrap.addEventListener('pointerup', () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.moved) { api.set({ comps: d.comps, sel: d.id }); return; }
      const comp = st.comps.find(q => q.id === d.id);
      if (comp.type === 'SW') commit({ comps: st.comps.map(q => (q.id === comp.id ? { ...q, value: q.value ? 0 : 1 } : q)), sel: comp.id });
      else if (comp.type === 'CLK') { pulse(comp.id); }
      else api.set({ sel: comp.id, pending: null });
    });
    wrap.addEventListener('keydown', e => {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); }
      if (e.key === 'Escape') api.set({ pending: null, sel: null });
    });

    // ---- side information
    const task = K.TASKS[st.task];
    const chk = K.checkTask(st.task, c);
    const floating = K.floatingInputs(c);
    const fb = K.hasFeedback(c);
    const sws = K.inputsOf(c), leds = K.outputsOf(c);
    let table = null;
    if (!fb && sws.length && leds.length && sws.length <= 5) {
      const t = K.truthTable(c);
      const cur = sws.reduce((acc, q) => (acc << 1) | (q.value ? 1 : 0), 0);
      table = ttView({ inputs: t.inputs, outputs: t.outputs, rows: t.rows, current: cur });
    }
    const labelled = st.comps.filter(q => q.type === 'SW' || q.type === 'LED' || q.type === 'CLK');
    const counts = Object.entries(st.comps.reduce((m, q) => (['SW', 'LED', 'CLK'].includes(q.type) ? m : { ...m, [q.type]: (m[q.type] || 0) + 1 }), {}));

    root.append(
      h('div', { class: 'controls' },
        h('label', null, 'Task',
          h('select', { 'data-key': 'sb-task', onchange: e => { const t = e.target.value; commit({ task: t, ...K.taskStarter(t), sel: null, pending: null, sim: null }); } },
            Object.entries(K.TASKS).map(([id, t]) => h('option', { value: id, selected: id === st.task ? 'selected' : null }, `${st.passed.includes(id) ? '✓ ' : ''}${t.title}`)))),
        h('button', { class: 'btn ghost small', 'data-key': 'sb-clear', onclick: () => commit({ ...K.taskStarter(st.task), sel: null, pending: null, sim: null }) }, 'Start this task over')),
      h('p', { style: { margin: 0 } }, task.desc, task.allowed && st.task !== 'free' ? h('span', { class: 'hint' }, `  Allowed: ${task.allowed.join(', ')}.`) : null),
      h('div', { class: 'panel' },
        h('div', { class: 'controls' },
          h('span', { class: 'hint', style: { margin: 0 } }, 'Add:'),
          PALETTE.map(t => h('button', { class: 'btn small', 'data-key': `sb-add-${t}`, title: K.TYPES[t].title, onclick: () => addPart(t) }, t === 'SW' ? 'Switch' : t === 'CLK' ? 'Clock' : t)),
          h('button', { class: 'btn small ghost', 'data-key': 'sb-delete', disabled: !st.sel, onclick: removeSel }, 'Delete selected')),
        wrap,
        h('p', { class: 'hint' }, st.pending
          ? `Wiring from ${st.pending.split('|')[1] === 'out' ? 'an output' : 'an input'}: now click ${st.pending.split('|')[1] === 'out' ? 'an input' : 'an output'} pin. Esc cancels.`
          : 'Drag parts to move them. Click an output pin, then an input pin, to wire them. Click a switch to flip it, the clock to pulse it. Select a part or wire and press Delete to remove it.')),
      h('div', { class: 'row' },
        h('div', { class: 'panel grow' },
          h('h2', null, 'Check'),
          st.task === 'free' ? h('p', { class: 'hint' }, 'Free build: nothing to check. Pick a task to be checked.') : h('p', { class: chk.pass ? 'ok' : 'err' }, chk.msg),
          floating.length ? h('p', { class: 'hint' }, `${floating.length} input pin${floating.length > 1 ? 's are' : ' is'} not connected, so ${floating.length > 1 ? 'they read' : 'it reads'} X.`) : null,
          !floating.length && K.stuckUnknown(c, sim) ? h('p', { class: 'hint' }, 'An output is X with every input connected: a feedback loop has never been set to 0 or 1. (A loop of inverters would oscillate in real hardware.)') : null,
          sim.oscillating ? h('p', { class: 'err' }, 'The circuit never settles: it is oscillating.') : null,
          !sim.oscillating && sim.race?.length ? h('p', { class: 'err' }, `Race: ${sim.race.length === 1 ? 'one gate output' : `${sim.race.length} gate outputs`} could settle either way, depending on which gate is faster, so ${sim.race.length === 1 ? 'it is' : 'they are'} shown as X. Real hardware can land on either value, or hang between 0 and 1 for a while (metastability).`) : null,
          h('p', { class: 'hint' }, counts.length ? `Parts: ${counts.map(([t, n]) => `${n} ${t}`).join(', ')}.` : 'No gates yet.')),
        h('div', { class: 'panel' },
          h('h2', null, 'Truth table'),
          table || h('p', { class: 'hint' }, fb ? 'This circuit has feedback (or a flip-flop), so its outputs depend on history: no single truth table.' : 'Add at least one switch and one LED.')),
        h('div', { class: 'panel' },
          h('h2', null, 'Labels'),
          labelled.length ? labelled.map(q => h('div', { class: 'controls', style: { marginBottom: '4px' } },
            h('span', { class: 'mono', style: { width: '3.5em' } }, q.type === 'SW' ? 'switch' : q.type === 'CLK' ? 'clock' : 'LED'),
            h('input', {
              type: 'text', value: q.label || '', style: { width: '70px' }, 'data-key': `sb-label-${q.id}`, 'aria-label': `Label of ${q.type} ${q.id}`,
              onchange: e => commit({ comps: st.comps.map(x => (x.id === q.id ? { ...x, label: e.target.value.trim().slice(0, 6) } : x)) }),
            }))) : h('p', { class: 'hint' }, 'Switches and LEDs appear here.'),
          h('p', { class: 'hint' }, 'Tasks find inputs and outputs by label.'))));
  },

  check(st) {
    const done = (st.passed || []).filter(t => K.TASKS[t]);
    const cur = K.checkTask(st.task, { comps: st.comps, wires: st.wires });
    if (cur.pass || done.length) return { pass: true, msg: `Tasks done: ${done.map(t => K.TASKS[t].title).join('; ') || K.TASKS[st.task].title}. Try another from the Task menu.` };
    return { pass: false, msg: st.task === 'free' ? 'Pick a build task from the Task menu.' : 'Build the circuit; the Check panel says what is still wrong.' };
  },

  csv(st) {
    const c = { comps: st.comps, wires: st.wires };
    if (K.hasFeedback(c) || !K.inputsOf(c).length) return 'component,type,label\n' + st.comps.map(q => [q.id, q.type, q.label || ''].join(',')).join('\n') + '\n';
    const t = K.truthTable(c);
    return [[...t.inputs, ...t.outputs].join(','), ...t.rows.map(r => [...r.inputs, ...r.outputs].join(','))].join('\n') + '\n';
  },
};
