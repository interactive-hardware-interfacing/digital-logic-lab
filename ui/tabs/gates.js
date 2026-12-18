// SPDX-License-Identifier: GPL-2.0-only
// Tab 3: the seven gates, CMOS internals, and a mystery gate to identify.
import { h, s } from '../dom.js';
import { switchEl, ledEl, segmented, truthTable } from '../components.js';
import { evalGate, gateTruthTable, X } from '../../engine/logic.js';
import { gate, wire, dot, fet, rail, wireClass } from '../schematic.js';

const TYPES = ['NOT', 'AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'];
const MYSTERY = ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'];
// The mystery gate travels in the shareable URL, so it is stored as a scrambled code, not its name.
const encode = i => (i * 5 + 3) % 6;
const decode = code => MYSTERY.findIndex((_, i) => encode(i) === code);
const randomCode = (except = -1) => {
  const choices = MYSTERY.map((_, i) => i).filter(i => i !== except);
  return encode(choices[Math.floor(Math.random() * choices.length)]);
};

function gateDrawing(type, a, b, out) {
  const one = type === 'NOT';
  const g = gate(type, 120, 20, one ? 1 : 2, { w: 70, size: one ? 50 : 70 });
  const parts = [g.el];
  const ys = one ? [g.ins[0][1]] : [g.ins[0][1], g.ins[1][1]];
  const vals = one ? [a] : [a, b];
  ['A', 'B'].slice(0, vals.length).forEach((n, i) => {
    parts.push(s('text', { x: 18, y: ys[i] + 4 }, n));
    parts.push(wire([[34, ys[i]], [g.ins[i][0], ys[i]]], vals[i]));
  });
  parts.push(wire([g.out, [300, g.out[1]]], out));
  parts.push(s('text', { x: 308, y: g.out[1] + 4 }, `Y=${out}`));
  return s('svg', { class: 'schem', viewBox: '0 0 360 130', width: 360, role: 'img', 'aria-label': `${type} gate symbol` }, parts);
}

// CMOS circuits for NOT, NAND, NOR. Node values: 1, 0, or X (floating).
function cmos(type, a, b) {
  const parts = [];
  const on = (pmos, v) => (pmos ? v === 0 : v === 1);
  let caption;
  if (type === 'NOT') {
    const y = a ? 0 : 1;
    parts.push(rail(110, 230, 40, 'VDD'), rail(110, 230, 280, 'GND'));
    const p = fet({ x: 170, yd: 40, ys: 135, gx: 110, on: on(true, a), pmos: true, label: 'A', dv: 1, sv: y });
    const n = fet({ x: 170, yd: 185, ys: 280, gx: 110, on: on(false, a), pmos: false, label: 'A', dv: y, sv: 0 });
    parts.push(p.el, n.el);
    parts.push(s('line', { class: wireClass(y), x1: 170, y1: 135, x2: 170, y2: 185 }));
    parts.push(wire([[170, 160], [300, 160]], y), dot(170, 160, y), s('text', { x: 306, y: 164 }, `Y=${y}`));
    parts.push(s('line', { class: wireClass(a), x1: 110, y1: p.gateY, x2: 110, y2: n.gateY }));
    parts.push(wire([[50, 160], [110, 160]], a), dot(110, 160, a), s('text', { x: 30, y: 164 }, 'A'));
    caption = y ? 'PMOS is on: Y is pulled up to VDD.' : 'NMOS is on: Y is pulled down to GND.';
  } else if (type === 'NAND') {
    const y = a && b ? 0 : 1;
    const mid = b ? 0 : a ? y : X; // node between the series NMOS
    parts.push(rail(90, 300, 40, 'VDD'), rail(150, 260, 320, 'GND'));
    const pa = fet({ x: 140, yd: 40, ys: 120, gx: 90, on: on(true, a), pmos: true, label: 'A', dv: 1, sv: y });
    const pb = fet({ x: 260, yd: 40, ys: 120, gx: 214, on: on(true, b), pmos: true, label: 'B', dv: 1, sv: y });
    const na = fet({ x: 200, yd: 165, ys: 242, gx: 150, on: on(false, a), pmos: false, label: 'A', dv: y, sv: mid });
    const nb = fet({ x: 200, yd: 242, ys: 320, gx: 150, on: on(false, b), pmos: false, label: 'B', dv: mid, sv: 0 });
    parts.push(pa.el, pb.el, na.el, nb.el);
    parts.push(wire([[140, 120], [260, 120]], y), wire([[200, 120], [200, 165]], y), dot(200, 142, y));
    parts.push(wire([[200, 142], [330, 142]], y), s('text', { x: 336, y: 146 }, `Y=${y}`));
    parts.push(s('text', { x: 78, y: pa.gateY + 4, 'text-anchor': 'end' }, 'A'), s('text', { x: 206, y: pb.gateY - 8, 'text-anchor': 'end' }, 'B'));
    parts.push(s('text', { x: 140, y: na.gateY + 4, 'text-anchor': 'end' }, 'A'), s('text', { x: 140, y: nb.gateY + 4, 'text-anchor': 'end' }, 'B'));
    caption = y ? `Pull-up: PMOS ${!a && !b ? 'A and B are' : !a ? 'A is' : 'B is'} on (parallel), so Y = 1. The NMOS stack is broken.` : 'Both NMOS are on (series), so Y is pulled to GND. Both PMOS are off.';
  } else {
    const y = a || b ? 0 : 1;
    const mid = !a ? 1 : !b ? y : X; // node between the series PMOS
    parts.push(rail(150, 260, 40, 'VDD'), rail(90, 300, 320, 'GND'));
    const pa = fet({ x: 200, yd: 40, ys: 115, gx: 150, on: on(true, a), pmos: true, label: 'A', dv: 1, sv: mid });
    const pb = fet({ x: 200, yd: 115, ys: 190, gx: 150, on: on(true, b), pmos: true, label: 'B', dv: mid, sv: y });
    const na = fet({ x: 140, yd: 240, ys: 320, gx: 90, on: on(false, a), pmos: false, label: 'A', dv: y, sv: 0 });
    const nb = fet({ x: 260, yd: 240, ys: 320, gx: 214, on: on(false, b), pmos: false, label: 'B', dv: y, sv: 0 });
    parts.push(pa.el, pb.el, na.el, nb.el);
    parts.push(wire([[200, 190], [200, 240]], y), wire([[140, 240], [260, 240]], y), dot(200, 215, y));
    parts.push(wire([[200, 215], [330, 215]], y), s('text', { x: 336, y: 219 }, `Y=${y}`));
    parts.push(s('text', { x: 140, y: pa.gateY + 4, 'text-anchor': 'end' }, 'A'), s('text', { x: 140, y: pb.gateY + 4, 'text-anchor': 'end' }, 'B'));
    parts.push(s('text', { x: 78, y: na.gateY + 4, 'text-anchor': 'end' }, 'A'), s('text', { x: 206, y: nb.gateY - 8, 'text-anchor': 'end' }, 'B'));
    caption = y ? 'Both PMOS are on (series), so Y is pulled up to VDD. Both NMOS are off.' : `Pull-down: NMOS ${a && b ? 'A and B are' : a ? 'A is' : 'B is'} on (parallel), so Y = 0. The PMOS stack is broken.`;
  }
  return { svg: s('svg', { class: 'schem', viewBox: '0 0 400 340', width: 400, role: 'img', 'aria-label': `CMOS ${type} transistor schematic` }, parts), caption };
}

function cmosPanel(type, a, b) {
  const map = { NOT: 'NOT', NAND: 'NAND', NOR: 'NOR', AND: 'NAND', OR: 'NOR' };
  const base = map[type];
  if (!base) {
    return h('div', { class: 'panel grow' }, h('h2', null, 'Inside the gate'),
      h('p', null, `${type} has no simple one-stage CMOS form. It is usually built from about 8 to 12 transistors, for example from NAND gates or a transmission-gate design.`),
      h('p', { class: 'hint' }, 'Pick NOT, NAND or NOR to see the transistors switch.'));
  }
  const { svg, caption } = cmos(base, a, base === 'NOT' ? 0 : b);
  return h('div', { class: 'panel grow' },
    h('h2', null, `Inside the gate: CMOS ${base}`),
    type !== base ? h('p', { class: 'hint', style: { marginTop: 0 } }, `CMOS gates invert naturally, so ${type} = ${base} followed by NOT (6 transistors in all). The ${base} stage is shown.`) : null,
    svg,
    h('p', null, caption),
    h('div', { class: 'legend' },
      h('span', null, h('i', { style: { background: 'var(--one)' } }), 'on / logic 1'),
      h('span', null, h('i', { style: { background: 'var(--zero)' } }), 'off / logic 0'),
      h('span', null, h('i', { style: { background: 'var(--x)' } }), 'floating node')));
}

// Gates (other than `except`) that agree with the mystery gate on every row tried so far.
function stillPossible(m, seen, except) {
  return MYSTERY.filter(g => g !== except && [0, 1, 2, 3].every(r => !seen[r] || evalGate(g, [r >> 1, r & 1]) === evalGate(m, [r >> 1, r & 1])));
}

// A guess passes only when it is right AND the rows tried rule out every other gate, so clicking
// through the six names does not work. Any other guess swaps in a new mystery gate.
function judge(st, m, t) {
  const fresh = { mk: randomCode(decode(st.mk)), ma: 0, mb: 0, seen: [true, false, false, false], guess: null, solved: false };
  if (t === m) {
    const others = stillPossible(m, st.seen, m);
    if (!others.length) return { guess: t, solved: true, miss: null };
    return { ...fresh, miss: `It was ${m}, but the rows you tried also fit ${others.join(' and ')}, so that was a lucky guess. Here is a new mystery gate: try rows until only one gate fits.` };
  }
  const row = [0, 1, 2, 3].find(r => evalGate(t, [r >> 1, r & 1]) !== evalGate(m, [r >> 1, r & 1]));
  const a = row >> 1, b = row & 1;
  return { ...fresh, miss: `Not ${t}: it was ${m}. Row A=${a} B=${b} tells them apart (${t} gives ${evalGate(t, [a, b])}, ${m} gives ${evalGate(m, [a, b])})${st.seen[row] ? ', and you had tried it' : ''}. Here is a new mystery gate.` };
}

function mysteryPanel(st, api) {
  const m = MYSTERY[decode(st.mk)] || 'AND';
  const out = evalGate(m, [st.ma, st.mb]);
  const row = st.ma * 2 + st.mb;
  const toggle = (key, v) => {
    const next = { ...st, [key]: v };
    const seen = [...st.seen];
    seen[next.ma * 2 + next.mb] = true;
    api.set({ [key]: v, seen });
  };
  const rows = gateTruthTable(m).map((r, i) => ({ inputs: r.inputs, outputs: [st.seen[i] ? r.output : '?'] }));
  const box = s('svg', { class: 'schem', viewBox: '0 0 300 110', width: 300, role: 'img', 'aria-label': 'Mystery gate box' },
    s('text', { x: 16, y: 39 }, 'A'), wire([[32, 35], [110, 35]], st.ma),
    s('text', { x: 16, y: 79 }, 'B'), wire([[32, 75], [110, 75]], st.mb),
    s('rect', { class: 'box', x: 110, y: 15, width: 80, height: 80, rx: 8 }),
    s('text', { x: 150, y: 63, 'text-anchor': 'middle', style: 'font-size:28px' }, st.solved ? m : '?'),
    wire([[190, 55], [250, 55]], out), s('text', { x: 256, y: 59 }, `Y=${out}`));
  return h('div', { class: 'panel' },
    h('h2', null, 'Mystery gate'),
    h('div', { class: 'row' },
      h('div', null,
        h('div', { class: 'io' }, switchEl('A', st.ma, v => toggle('ma', v), 'm-A'), switchEl('B', st.mb, v => toggle('mb', v), 'm-B'), ledEl('Y', out)),
        box),
      h('div', null, h('p', { class: 'hint', style: { marginTop: 0 } }, 'Rows you have tried'),
        truthTable({ inputs: ['A', 'B'], outputs: ['Y'], rows, current: row })),
      h('div', { class: 'grow' },
        h('p', { style: { marginTop: 0 } }, 'Which gate is it?'),
        h('div', { class: 'controls' }, MYSTERY.map(t => h('button', {
          class: 'btn', 'data-key': `guess-${t}`, 'aria-pressed': String(st.guess === t),
          onclick: () => api.set(judge(st, m, t)),
        }, t))),
        st.miss ? h('p', { class: 'err' }, st.miss) : null,
        !st.solved ? h('p', { class: 'hint' }, 'A guess counts only when the rows you have tried rule out every other gate. A wrong or lucky guess brings a new mystery gate.') : null,
        st.solved ? h('p', { class: 'ok' }, `Yes, it is ${m}.`) : null,
        h('button', {
          class: 'btn ghost small', 'data-key': 'new-mystery', style: { marginTop: '8px' },
          onclick: () => {
            api.set({ mk: randomCode(decode(st.mk)), ma: 0, mb: 0, guess: null, solved: false, miss: null, seen: [true, false, false, false] });
          },
        }, 'New mystery gate'))));
}

export default {
  defaults: () => ({
    type: 'NAND', a: 0, b: 0,
    mk: randomCode(), ma: 0, mb: 0, seen: [true, false, false, false], guess: null, solved: false, miss: null,
  }),

  render(root, st, api) {
    const one = st.type === 'NOT';
    const out = evalGate(st.type, one ? [st.a] : [st.a, st.b]);
    const rows = gateTruthTable(st.type).map(r => ({ inputs: r.inputs, outputs: [r.output] }));
    const current = one ? st.a : st.a * 2 + st.b;
    root.append(
      h('div', { class: 'controls' }, h('span', null, 'Gate'), segmented(TYPES, st.type, t => api.set({ type: t }), 'type')),
      h('div', { class: 'row' },
        h('div', { class: 'panel grow' },
          h('h2', null, `${st.type} gate`),
          h('div', { class: 'io' },
            switchEl('A', st.a, v => api.set({ a: v }), 'g-A'),
            one ? null : switchEl('B', st.b, v => api.set({ b: v }), 'g-B'),
            ledEl('Y', out)),
          gateDrawing(st.type, st.a, st.b, out),
          truthTable({ inputs: one ? ['A'] : ['A', 'B'], outputs: ['Y'], rows, current })),
        cmosPanel(st.type, st.a, st.b)),
      mysteryPanel(st, api));
  },

  check(st) {
    if (st.solved) return { pass: true, msg: `Identified ${MYSTERY[decode(st.mk)]}. Use "New mystery gate" to try again.` };
    const tried = st.seen.filter(Boolean).length;
    return { pass: false, msg: `You have tried ${tried} of 4 input rows on the mystery gate.` };
  },

  csv(st) {
    const rows = gateTruthTable(st.type);
    const head = st.type === 'NOT' ? 'A,Y' : 'A,B,Y';
    return `${head}\n${rows.map(r => [...r.inputs, r.output].join(',')).join('\n')}\n`;
  },
};

