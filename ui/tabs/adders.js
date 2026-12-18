// SPDX-License-Identifier: GPL-2.0-only
// Tab 6: half adder, full adder and a 4-bit ripple-carry adder with gate delays.
import { h, s } from '../dom.js';
import { switchEl, ledEl, segmented, truthTable, waveform, bitRow } from '../components.js';
import { evaluate, truthTable as netTable, simulate, valueAt } from '../../engine/logic.js';
import * as B from '../../engine/blocks.js';
import { gate, wire, dot } from '../schematic.js';

const RIPPLE = B.rippleAdder(4);
let worst = null;
const worstCase = () => (worst ??= B.worstCaseSettle(RIPPLE));
let anim = null;

const ivOf = r => {
  const iv = { C0: r.cin };
  for (let i = 0; i < 4; i++) { iv[`A${i}`] = (r.a >> i) & 1; iv[`B${i}`] = (r.b >> i) & 1; }
  return iv;
};

function rippleRun(st) {
  const now = ivOf(st.rip);
  if (!st.prev) {
    const v = evaluate(RIPPLE, now);
    const history = {};
    for (const k of Object.keys(v)) history[k] = [{ t: 0, v: v[k] }];
    return { history, settleTime: 0, final: v };
  }
  const before = ivOf(st.prev);
  const stim = RIPPLE.inputs.filter(n => before[n] !== now[n]).map(n => ({ t: 0, net: n, value: now[n] }));
  return simulate(RIPPLE, stim, { initial: evaluate(RIPPLE, before) });
}

function play(api, until) {
  clearInterval(anim);
  anim = setInterval(() => {
    if (!document.querySelector('[data-key="rip-scrub"]')) { clearInterval(anim); return; }
    const t = (api.state.tview ?? 0) + 0.5;
    if (t > until) { clearInterval(anim); api.set({ tview: until }); return; }
    api.set({ tview: t });
  }, 60);
}

// ---------- Half and full adder drawings ----------
function bus(x, y0, y1, v) { return s('line', { class: v ? 'wire hi' : 'wire', x1: x, y1: y0, x2: x, y2: y1 }); }

function halfAdderSvg(a, b, v) {
  const gx = gate('XOR', 170, 20, 2, { w: 56 });
  const ga = gate('AND', 170, 100, 2, { w: 56 });
  const p = [gx.el, ga.el];
  p.push(s('text', { x: 10, y: 34 }, `A=${a}`), wire([[50, 30], [100, 30]], a), bus(100, 30, ga.ins[0][1], a), dot(100, gx.ins[0][1], a));
  p.push(wire([[100, gx.ins[0][1]], [gx.ins[0][0], gx.ins[0][1]]], a), wire([[100, ga.ins[0][1]], [ga.ins[0][0], ga.ins[0][1]]], a));
  p.push(s('text', { x: 10, y: 154 }, `B=${b}`), wire([[50, 150], [130, 150]], b), bus(130, gx.ins[1][1], 150, b), dot(130, ga.ins[1][1], b));
  p.push(wire([[130, gx.ins[1][1]], [gx.ins[1][0], gx.ins[1][1]]], b), wire([[130, ga.ins[1][1]], [ga.ins[1][0], ga.ins[1][1]]], b));
  p.push(wire([gx.out, [330, gx.out[1]]], v.S), s('text', { x: 336, y: gx.out[1] + 4 }, `S=${v.S}`));
  p.push(wire([ga.out, [330, ga.out[1]]], v.C), s('text', { x: 336, y: ga.out[1] + 4 }, `C=${v.C}`));
  return s('svg', { class: 'schem', viewBox: '0 0 400 175', width: 400, role: 'img', 'aria-label': 'Half adder: XOR and AND gates' }, p);
}

function fullAdderSvg(a, b, cin, v) {
  const x1 = gate('XOR', 150, 20, 2, { w: 56 });
  const a1 = gate('AND', 150, 110, 2, { w: 56 });
  const x2 = gate('XOR', 320, 30, 2, { w: 56 });
  const a2 = gate('AND', 320, 170, 2, { w: 56 });
  const o1 = gate('OR', 460, 125, 2, { w: 56 });
  const P = [x1.el, a1.el, x2.el, a2.el, o1.el];
  const tap = (busX, g, k, val) => { P.push(wire([[busX, g.ins[k][1]], [g.ins[k][0], g.ins[k][1]]], val), dot(busX, g.ins[k][1], val)); };
  // A and B buses
  P.push(s('text', { x: 8, y: 34 }, `A=${a}`), wire([[56, 30], [90, 30]], a), bus(90, 30, a1.ins[0][1], a));
  tap(90, x1, 0, a); tap(90, a1, 0, a);
  P.push(s('text', { x: 8, y: 174 }, `B=${b}`), wire([[56, 170], [115, 170]], b), bus(115, x1.ins[1][1], 170, b));
  tap(115, x1, 1, b); tap(115, a1, 1, b);
  // propagate p = A xor B
  P.push(wire([x1.out, [270, x1.out[1]]], v.p), bus(270, x1.out[1], a2.ins[0][1], v.p));
  tap(270, x2, 0, v.p); tap(270, a2, 0, v.p);
  P.push(s('text', { x: 230, y: x1.out[1] - 6, class: 'muted' }, `P=${v.p}`));
  // carry in
  P.push(s('text', { x: 8, y: 254 }, `Cin=${cin}`), wire([[64, 250], [295, 250]], cin), bus(295, x2.ins[1][1], 250, cin));
  tap(295, x2, 1, cin); tap(295, a2, 1, cin);
  // generate and the OR
  P.push(wire([a1.out, [420, a1.out[1]], [420, o1.ins[0][1]], [o1.ins[0][0], o1.ins[0][1]]], v.g), s('text', { x: 230, y: a1.out[1] - 6, class: 'muted' }, `G=${v.g}`));
  P.push(wire([a2.out, [430, a2.out[1]], [430, o1.ins[1][1]], [o1.ins[1][0], o1.ins[1][1]]], v.t));
  P.push(wire([x2.out, [560, x2.out[1]]], v.S), s('text', { x: 566, y: x2.out[1] + 4 }, `S=${v.S}`));
  P.push(wire([o1.out, [560, o1.out[1]]], v.Cout), s('text', { x: 566, y: o1.out[1] + 4 }, `Cout=${v.Cout}`));
  return s('svg', { class: 'schem', viewBox: '0 0 640 270', width: 640, role: 'img', 'aria-label': 'Full adder gate diagram' }, P);
}

// ---------- Ripple-carry ----------
function rippleSvg(run, t) {
  const at = n => valueAt(run.history[n], t);
  const fin = n => run.final[n];
  const P = [];
  const bx = i => 470 - i * 140; // bit 0 on the right, like a written number
  for (let i = 0; i < 4; i++) {
    const x = bx(i);
    const settling = at(`S${i}`) !== fin(`S${i}`) || at(`C${i + 1}`) !== fin(`C${i + 1}`);
    P.push(s('rect', { class: settling ? 'box active' : 'box', x, y: 60, width: 90, height: 80, rx: 8 }));
    P.push(s('text', { x: x + 45, y: 105, 'text-anchor': 'middle' }, `FA${i}`));
    P.push(s('text', { x: x + 25, y: 20, 'text-anchor': 'middle' }, `A${i}=${at(`A${i}`)}`), wire([[x + 25, 28], [x + 25, 60]], at(`A${i}`)));
    P.push(s('text', { x: x + 65, y: 20, 'text-anchor': 'middle' }, `B${i}=${at(`B${i}`)}`), wire([[x + 65, 28], [x + 65, 60]], at(`B${i}`)));
    P.push(wire([[x + 45, 140], [x + 45, 175]], at(`S${i}`)), s('text', { x: x + 45, y: 192, 'text-anchor': 'middle' }, `S${i}=${at(`S${i}`)}`));
    // carry out goes left into the next stage
    P.push(wire([[x, 100], [x - 50, 100]], at(`C${i + 1}`)), s('text', { x: x - 25, y: 92, 'text-anchor': 'middle', class: 'muted' }, `C${i + 1}=${at(`C${i + 1}`)}`));
  }
  P.push(wire([[bx(0) + 130, 100], [bx(0) + 90, 100]], at('C0')), s('text', { x: bx(0) + 110, y: 92, 'text-anchor': 'middle', class: 'muted' }, `C0=${at('C0')}`));
  return s('svg', { class: 'schem', viewBox: '0 0 610 205', width: 610, role: 'img', 'aria-label': `Ripple adder at t = ${t}` }, P);
}

function ripplePanel(st, api) {
  const run = rippleRun(st);
  const W = worstCase();
  const t = Math.min(st.tview ?? run.settleTime, Math.max(run.settleTime, 1));
  const tEnd = Math.max(W.time + 2, run.settleTime + 2);
  const change = (patch) => {
    clearInterval(anim);
    const rip = { ...st.rip, ...patch };
    const next = { ...st, prev: st.rip, rip, tview: 0 };
    const r = rippleRun(next);
    api.set({ prev: st.rip, rip, tview: 0, lastSettle: r.settleTime, best: Math.max(st.best || 0, r.settleTime) });
    play(api, r.settleTime + 1);
  };
  const aBits = [0, 1, 2, 3].map(i => (st.rip.a >> i) & 1);
  const bBits = [0, 1, 2, 3].map(i => (st.rip.b >> i) & 1);
  const sum = run.final;
  let total = 0;
  for (let i = 0; i < 4; i++) total |= sum[`S${i}`] << i;
  const signed = v => (v & 8 ? v - 16 : v);
  const overflow = sum.C4 ^ sum.C3;
  const traces = ['C0', 'C1', 'C2', 'C3', 'C4', 'S0', 'S1', 'S2', 'S3'].map(n => ({ name: n, hist: run.history[n] }));
  // Circuit, then the inputs, then the waveforms, in one panel, so an input change and
  // its ripple can be watched together.
  return h('div', { class: 'tab-body' },
    h('div', { class: 'panel' },
      h('h2', null, '4-bit ripple-carry adder'),
      rippleSvg(run, t),
      h('div', { class: 'row', style: { marginTop: '4px' } },
        h('div', null, h('div', { class: 'hint', style: { margin: '0 0 4px' } }, `A = ${st.rip.a}`),
          bitRow(aBits, { onToggle: i => change({ a: st.rip.a ^ (1 << i) }), labelFor: i => `A${i}`, keyPrefix: 'ra' })),
        h('div', null, h('div', { class: 'hint', style: { margin: '0 0 4px' } }, `B = ${st.rip.b}`),
          bitRow(bBits, { onToggle: i => change({ b: st.rip.b ^ (1 << i) }), labelFor: i => `B${i}`, keyPrefix: 'rb' })),
        h('div', { class: 'io' }, switchEl('C0', st.rip.cin, v => change({ cin: v }), 'r-C0'))),
      h('div', { class: 'controls', style: { marginTop: '8px' } },
        h('label', null, 'Time',
          h('input', { type: 'range', min: 0, max: tEnd, step: 0.5, value: t, 'data-key': 'rip-scrub', style: { width: '260px' }, oninput: e => { clearInterval(anim); api.set({ tview: Number(e.target.value) }); } }),
          h('span', { class: 'mono' }, `${t} ns`)),
        h('button', { class: 'btn small', 'data-key': 'rip-play', onclick: () => { api.set({ tview: 0 }); play(api, run.settleTime + 1); } }, 'Replay'),
        h('span', { class: 'hint', style: { margin: 0 } }, st.prev ? `Last change settled in ${run.settleTime} ns; longest found ${st.best || 0} ns.` : 'Toggle an input to start a run.')),
      h('h3', { style: { margin: '14px 0 4px' } }, 'Waveforms for the last change'),
      waveform(traces, -1, tEnd, { marks: [t] }),
      h('dl', { class: 'readout', style: { marginTop: '10px' } },
        h('dt', null, 'Result'), h('dd', null, `${st.rip.a} + ${st.rip.b} + ${st.rip.cin} = ${total + 16 * sum.C4}  (sum bits ${total.toString(2).padStart(4, '0')}, C4 = ${sum.C4})`),
        h('dt', null, 'As signed'), h('dd', null, `${signed(st.rip.a)} + ${signed(st.rip.b)}${st.rip.cin ? ' + 1' : ''} → ${signed(total)}${overflow ? '  (overflow)' : ''}`),
        h('dt', null, 'Last change settled in'), h('dd', null, st.prev ? `${run.settleTime} ns` : '— (toggle an input)'),
        h('dt', null, 'Longest you have found'), h('dd', null, `${st.best || 0} ns`)),
      h('p', { class: 'hint' }, 'Blue boxes are still settling at the time shown, which is the dashed line on the waveforms. Gate delays: XOR 3 ns, AND 2 ns, OR 2 ns (illustrative).')));
}

export default {
  defaults: () => ({ view: 'ripple', ha: { a: 0, b: 0 }, fa: { a: 1, b: 0, cin: 1 }, rip: { a: 7, b: 1, cin: 0 }, prev: null, tview: 0, best: 0 }),

  render(root, st, api) {
    root.append(h('div', { class: 'controls' },
      segmented([['half', 'Half adder'], ['full', 'Full adder'], ['ripple', '4-bit ripple carry']], st.view, v => api.set({ view: v }), 'view')));
    if (st.view === 'half') {
      const nl = B.halfAdder();
      const v = evaluate(nl, { A: st.ha.a, B: st.ha.b });
      const rows = netTable(nl);
      root.append(h('div', { class: 'row' },
        h('div', { class: 'panel grow' }, h('h2', null, 'Half adder'),
          halfAdderSvg(st.ha.a, st.ha.b, v),
          h('div', { class: 'io' }, switchEl('A', st.ha.a, x => api.set({ ha: { ...st.ha, a: x } }), 'ha-A'), switchEl('B', st.ha.b, x => api.set({ ha: { ...st.ha, b: x } }), 'ha-B'), ledEl('S', v.S), ledEl('C', v.C)),
          h('p', { class: 'hint' }, 'S is the 1s digit (A XOR B); C is the 2s digit (A AND B). It cannot accept a carry in, hence "half".')),
        h('div', { class: 'panel' }, h('h2', null, 'Truth table'), truthTable({ inputs: ['A', 'B'], outputs: ['S', 'C'], rows, current: st.ha.a * 2 + st.ha.b }))));
    } else if (st.view === 'full') {
      const nl = B.fullAdder();
      const v = evaluate(nl, { A: st.fa.a, B: st.fa.b, Cin: st.fa.cin });
      const rows = netTable(nl);
      const set = p => api.set({ fa: { ...st.fa, ...p } });
      root.append(h('div', { class: 'row' },
        h('div', { class: 'panel grow' }, h('h2', null, 'Full adder'),
          fullAdderSvg(st.fa.a, st.fa.b, st.fa.cin, v),
          h('div', { class: 'io' }, switchEl('A', st.fa.a, x => set({ a: x }), 'fa-A'), switchEl('B', st.fa.b, x => set({ b: x }), 'fa-B'), switchEl('Cin', st.fa.cin, x => set({ cin: x }), 'fa-Cin'), ledEl('S', v.S), ledEl('Cout', v.Cout)),
          h('p', { class: 'hint' }, `P (propagate) = A ⊕ B = ${v.p}: an incoming carry passes through. G (generate) = A·B = ${v.g}: this stage makes a carry by itself.`)),
        h('div', { class: 'panel' }, h('h2', null, 'Truth table'), truthTable({ inputs: ['A', 'B', 'Cin'], outputs: ['S', 'Cout'], rows, current: st.fa.a * 4 + st.fa.b * 2 + st.fa.cin }))));
    } else {
      root.append(ripplePanel(st, api));
    }
  },

  check(st) {
    const W = worstCase();
    if ((st.best || 0) >= W.time) return { pass: true, msg: `Found the ${W.time} ns worst case. A change on bit 0 must pass an XOR before the carry starts rippling through all four stages.` };
    if ((st.best || 0) >= 16) return { pass: false, msg: `${st.best} ns: you found a full carry ripple. One more trick adds 3 ns. Which gate sits in front of the carry path in stage 0?` };
    return { pass: false, msg: `Longest so far: ${st.best || 0} ns. Make a carry start at bit 0 and travel all the way to C4.` };
  },

  csv(st) {
    if (st.view !== 'ripple') {
      const nl = st.view === 'half' ? B.halfAdder() : B.fullAdder();
      return [nl.inputs.concat(nl.outputs).join(','), ...netTable(nl).map(r => [...r.inputs, ...r.outputs].join(','))].join('\n') + '\n';
    }
    const run = rippleRun(st);
    const nets = ['C0', 'C1', 'C2', 'C3', 'C4', 'S0', 'S1', 'S2', 'S3'];
    const lines = ['t_ns,' + nets.join(',')];
    for (let t = 0; t <= Math.max(run.settleTime, 1); t++) lines.push([t, ...nets.map(n => valueAt(run.history[n], t))].join(','));
    return lines.join('\n') + '\n';
  },
};
