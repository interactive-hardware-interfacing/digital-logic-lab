// SPDX-License-Identifier: GPL-2.0-only
// Tab 8: SR latch, D latch and edge-triggered D flip-flop, simulated at gate level.
// Every action is placed on a running timeline, so the waveform shows the whole session.
import { h, s } from '../dom.js';
import { switchEl, ledEl, segmented, waveform } from '../components.js';
import { simulate, valueAt, X } from '../../engine/logic.js';
import * as SQ from '../../engine/sequential.js';
import { gate, wire, dot } from '../schematic.js';

const STEP = 10;     // time between actions (enough for every circuit here to settle)
const WINDOW = 140;  // time shown in the waveform

const KINDS = {
  sr: { name: 'SR latch (NOR)', nl: SQ.srLatch, inputs: ['S', 'R'], show: ['S', 'R', 'Q', 'Qn'], init: [['S', 0], ['R', 0]] },
  dlatch: { name: 'D latch', nl: SQ.dLatch, inputs: ['D', 'EN'], show: ['D', 'EN', 'Q', 'Qn'], init: [['D', 0], ['EN', 0]] },
  dff: { name: 'D flip-flop', nl: SQ.dFlipFlop, inputs: ['D', 'CLK'], show: ['D', 'CLK', 'M', 'Q'], init: [['D', 0], ['CLK', 0]] },
};

const fresh = kind => ({ kind, events: KINDS[kind].init.map(([n, v]) => [0, n, v]), now: STEP });

function runOf(st) {
  const k = KINDS[st.kind];
  const stim = st.events.map(([t, net, value]) => ({ t, net, value }));
  return simulate(k.nl(), stim, { until: st.now + 4, maxEvents: 20000 });
}

function inputValue(st, net) {
  let v = X;
  for (const [, n, val] of st.events) if (n === net) v = val;
  return v;
}

// Did the flip-flop hold a stored 1 while D went to 0 with no clock edge?
function heldThroughD(st, run) {
  if (st.kind !== 'dff') return false;
  let d = 0, clk = 0, stored = null, dDropped = false;
  for (const [, n, v] of st.events) {
    if (n === 'D') { d = v; if (stored === 1 && v === 0) dDropped = true; }
    if (n === 'CLK') { if (clk === 0 && v === 1) { stored = d; dDropped = false; } clk = v; }
  }
  return stored === 1 && dDropped && valueAt(run.history.Q, st.now) === 1;
}

function srSchematic(v) {
  const g1 = gate('NOR', 200, 40, 2, { w: 60, size: 56 });
  const g2 = gate('NOR', 200, 170, 2, { w: 60, size: 56 });
  const P = [g1.el, g2.el];
  P.push(s('text', { x: 20, y: g1.ins[0][1] + 4 }, `R=${v.R}`), wire([[70, g1.ins[0][1]], g1.ins[0]], v.R));
  P.push(s('text', { x: 20, y: g2.ins[1][1] + 4 }, `S=${v.S}`), wire([[70, g2.ins[1][1]], g2.ins[1]], v.S));
  // cross-coupling: Q feeds the lower gate, Qn feeds the upper gate
  P.push(wire([g1.out, [330, g1.out[1]], [330, 140], [150, 140], [150, g2.ins[0][1]], g2.ins[0]], v.Q), dot(330, g1.out[1], v.Q));
  P.push(wire([g2.out, [350, g2.out[1]], [350, 120], [170, 120], [170, g1.ins[1][1]], g1.ins[1]], v.Qn), dot(350, g2.out[1], v.Qn));
  P.push(wire([[330, g1.out[1]], [400, g1.out[1]]], v.Q), s('text', { x: 406, y: g1.out[1] + 4 }, `Q=${v.Q}`));
  P.push(wire([[350, g2.out[1]], [400, g2.out[1]]], v.Qn), s('text', { x: 406, y: g2.out[1] + 4 }, `Q'=${v.Qn}`));
  return s('svg', { class: 'schem', viewBox: '0 0 470 250', width: 470, role: 'img', 'aria-label': 'Cross-coupled NOR latch' }, P);
}

function blockSchematic(kind, v) {
  const P = [];
  if (kind === 'dlatch') {
    P.push(s('rect', { class: 'box', x: 150, y: 30, width: 120, height: 130, rx: 6 }), s('text', { x: 210, y: 100, 'text-anchor': 'middle', class: 'muted' }, 'D latch'));
    P.push(s('text', { x: 20, y: 64 }, `D=${v.D}`), wire([[80, 60], [150, 60]], v.D));
    P.push(s('text', { x: 20, y: 134 }, `EN=${v.EN}`), wire([[80, 130], [150, 130]], v.EN));
    P.push(wire([[270, 60], [340, 60]], v.Q), s('text', { x: 346, y: 64 }, `Q=${v.Q}`));
    P.push(wire([[270, 130], [340, 130]], v.Qn), s('text', { x: 346, y: 134 }, `Q'=${v.Qn}`));
    P.push(s('text', { x: 210, y: 185, 'text-anchor': 'middle', class: 'muted' }, v.EN === 1 ? 'transparent: Q follows D' : 'closed: Q holds'));
    return s('svg', { class: 'schem', viewBox: '0 0 420 200', width: 420, role: 'img', 'aria-label': 'D latch block' }, P);
  }
  const box = (x, label, open) => [
    s('rect', { class: open ? 'box active' : 'box', x, y: 30, width: 110, height: 120, rx: 6 }),
    s('text', { x: x + 55, y: 80, 'text-anchor': 'middle' }, label),
    s('text', { x: x + 55, y: 100, 'text-anchor': 'middle', class: 'muted' }, open ? 'open' : 'holding'),
  ];
  P.push(...box(120, 'master', v.CLK === 0), ...box(300, 'slave', v.CLK === 1));
  P.push(s('text', { x: 10, y: 64 }, `D=${v.D}`), wire([[60, 60], [120, 60]], v.D));
  P.push(wire([[230, 60], [300, 60]], v.M), s('text', { x: 265, y: 52, 'text-anchor': 'middle', class: 'muted' }, `M=${v.M}`));
  P.push(wire([[410, 60], [470, 60]], v.Q), s('text', { x: 476, y: 64 }, `Q=${v.Q}`));
  P.push(s('text', { x: 10, y: 194 }, `CLK=${v.CLK}`), wire([[70, 190], [355, 190], [355, 150]], v.CLK), wire([[175, 190], [175, 150]], v.CLK), dot(175, 190, v.CLK));
  P.push(s('circle', { class: 'bubble', cx: 175, cy: 156, r: 5 }));
  return s('svg', { class: 'schem', viewBox: '0 0 560 205', width: 560, role: 'img', 'aria-label': 'Master-slave flip-flop' }, P);
}

export default {
  defaults: () => ({ ...fresh('sr'), oscillated: false, held: false }),

  render(root, st, api) {
    const k = KINDS[st.kind];
    const run = runOf(st);
    const now = st.now;
    const at = n => valueAt(run.history[n], now);
    const v = Object.fromEntries([...k.inputs, ...k.show, 'Qn', 'M'].map(n => [n, run.history[n] ? at(n) : X]));
    const osc = st.kind === 'sr' && SQ.isOscillating(run.history.Q, now + 4);

    const act = (changes, advance = STEP) => {
      const events = [...st.events, ...changes.map(([dt, n, val]) => [now + dt, n, val])];
      const next = { ...st, events, now: now + advance };
      const r = runOf(next);
      const patch = { events, now: next.now };
      if (next.kind === 'sr' && SQ.isOscillating(r.history.Q, next.now + 4)) patch.oscillated = true;
      if (heldThroughD(next, r)) patch.held = true;
      api.set(patch);
    };
    const toggle = (net, val) => act([[0, net, val]]);

    const controls = [
      ...k.inputs.map(n => switchEl(n, inputValue(st, n), val => toggle(n, val), `ff-${n}`)),
      ledEl('Q', v.Q),
      ledEl("Q'", v.Qn),
    ];
    const extra = [];
    if (st.kind === 'sr') {
      extra.push(h('button', {
        class: 'btn', 'data-key': 'ff-both', disabled: !(inputValue(st, 'S') === 1 && inputValue(st, 'R') === 1),
        onclick: () => act([[0, 'S', 0], [0, 'R', 0]], STEP * 3),
      }, 'Release S and R together'));
    }
    if (st.kind === 'dff') {
      extra.push(h('button', { class: 'btn primary', 'data-key': 'ff-pulse', onclick: () => act([[0, 'CLK', 1], [STEP, 'CLK', 0]], STEP * 2) }, 'Clock pulse ⎍'));
    }
    extra.push(h('button', { class: 'btn ghost', 'data-key': 'ff-wait', onclick: () => act([], STEP) }, `Wait ${STEP} ns`));

    let note;
    if (osc) note = h('p', { class: 'err' }, 'Q and Q\u2032 are oscillating: both NOR gates flip together, forever, because they are perfectly matched. Real gates are never identical, so a real latch falls to 0 or 1 at random after a short, unpredictable time. That is metastability.');
    else if (v.Q === X) note = h('p', { class: 'hint' }, 'Q is unknown (X): nothing has set or reset this storage element since power-up.');
    else if (st.kind === 'sr' && inputValue(st, 'S') === 1 && inputValue(st, 'R') === 1) note = h('p', { class: 'hint' }, 'S = R = 1 drives both outputs to 0, so Q\u2032 is no longer the opposite of Q. Try releasing both at once.');
    else note = h('p', { class: 'hint' }, st.kind === 'sr' ? 'With S = R = 0 the two gates hold each other in place: that loop is one bit of memory.' : st.kind === 'dlatch' ? 'While EN = 1, Q follows D. When EN falls, Q keeps the last value.' : 'The master is open while CLK = 0 and the slave while CLK = 1, so Q only takes D at a rising edge of CLK. Change D as often as you like in between.');

    const t0 = Math.max(0, now - WINDOW);
    root.append(
      h('div', { class: 'controls' },
        segmented(Object.entries(KINDS).map(([id, x]) => [id, x.name]), st.kind, kind => api.set({ ...fresh(kind) }), 'kind'),
        h('button', { class: 'btn ghost small', 'data-key': 'ff-restart', onclick: () => api.set(fresh(st.kind)) }, 'Restart timeline')),
      // Circuit, then the switches, then the timeline, in one panel, so the inputs sit
      // between what they drive and the record of what happened.
      h('div', { class: 'panel' },
        h('h2', null, k.name),
        st.kind === 'sr' ? srSchematic(v) : blockSchematic(st.kind, v),
        h('div', { class: 'io', style: { marginTop: '4px' } }, controls, extra),
        note,
        h('h3', { style: { margin: '14px 0 4px' } }, 'Timeline'),
        waveform(k.show.map(n => ({ name: n === 'Qn' ? "Q'" : n === 'M' ? 'M' : n, hist: run.history[n] })), t0, Math.max(now, t0 + 40), { marks: [now] }),
        h('p', { class: 'hint' }, `Each action happens at the dashed line and the timeline moves on ${STEP} ns. Gate delays are 1 ns. Hatched bands are unknown (X).${st.kind === 'dff' ? ' M is the master latch\u2019s output.' : ''}`)));
  },

  check(st) {
    if (st.oscillated && st.held) return { pass: true, msg: 'Both done. The latch showed why S = R = 1 is forbidden, and the flip-flop held its bit while D changed.' };
    if (st.oscillated) return { pass: false, msg: 'Oscillation seen. Now switch to the D flip-flop: store a 1 with a clock pulse, then set D = 0 without clocking.' };
    if (st.held) return { pass: false, msg: 'Flip-flop part done. Now make the SR latch oscillate: S = R = 1, then release both together.' };
    return { pass: false, msg: 'Start with the SR latch: set S = 1 and R = 1, then press "Release S and R together".' };
  },

  csv(st) {
    const run = runOf(st);
    const k = KINDS[st.kind];
    const lines = ['t_ns,' + k.show.join(',')];
    for (let t = 0; t <= st.now; t++) lines.push([t, ...k.show.map(n => valueAt(run.history[n], t))].join(','));
    return lines.join('\n') + '\n';
  },
};
