// SPDX-License-Identifier: GPL-2.0-only
// Free-build circuits: components, wires, live simulation (with feedback and D flip-flops),
// truth tables, and checks for build tasks.
//
// circuit = { comps: [{ id, type, x, y, label?, value? }], wires: [{ from: [compId, outPin], to: [compId, inPin] }] }
// Values are 0, 1 or X. Simulation is zero-delay and iterates to a fixed point starting from the previous
// values, so latches built from gates keep their state. Gates start at X (a latch is unknown until set or reset);
// D flip-flops power up at 0, as FPGA registers do, so counters and dividers can start.
// A loop that keeps changing is reported as oscillating; a loop of X values stays X.
import { GATES, X } from './logic.js';
import { compareTables } from './checker.js';

export const TYPES = {
  SW: { ins: [], outs: ['out'], title: 'Switch' },
  CLK: { ins: [], outs: ['out'], title: 'Clock button' },
  LED: { ins: ['in'], outs: [], title: 'LED' },
  NOT: { ins: ['a'], outs: ['y'], title: 'NOT' },
  AND: { ins: ['a', 'b'], outs: ['y'], title: 'AND' },
  OR: { ins: ['a', 'b'], outs: ['y'], title: 'OR' },
  NAND: { ins: ['a', 'b'], outs: ['y'], title: 'NAND' },
  NOR: { ins: ['a', 'b'], outs: ['y'], title: 'NOR' },
  XOR: { ins: ['a', 'b'], outs: ['y'], title: 'XOR' },
  XNOR: { ins: ['a', 'b'], outs: ['y'], title: 'XNOR' },
  DFF: { ins: ['D', 'CLK'], outs: ['Q', 'Qn'], title: 'D flip-flop' },
};
export const GATE_TYPES = ['NOT', 'AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'];

const key = (id, pin) => `${id}.${pin}`;

export function validWire(c, w) {
  const a = c.comps.find(x => x.id === w.from[0]), b = c.comps.find(x => x.id === w.to[0]);
  if (!a || !b) return 'missing component';
  if (w.from[1] >= TYPES[a.type].outs.length) return 'not an output';
  if (w.to[1] >= TYPES[b.type].ins.length) return 'not an input';
  if (c.wires.some(x => x !== w && x.to[0] === w.to[0] && x.to[1] === w.to[1])) return 'input already connected';
  return null;
}

function driverMap(c) {
  const m = new Map();
  for (const w of c.wires) m.set(key(w.to[0], w.to[1]), key(w.from[0], w.from[1]));
  return m;
}

// sim = { v: { 'id.pin': value }, dff: { id: { q, clk } }, oscillating }
export function emptySim() { return { v: {}, dff: {}, oscillating: false, race: [] }; }

export function settle(c, prev = emptySim(), maxPasses = 64) {
  const drv = driverMap(c);
  let v = { ...prev.v };
  const dff = JSON.parse(JSON.stringify(prev.dff || {}));
  const inOf = vals => (id, i) => { const d = drv.get(key(id, i)); return d === undefined ? X : (vals[d] ?? X); };
  // drop values of pins that no longer exist
  for (const comp of c.comps) for (let o = 0; o < TYPES[comp.type].outs.length; o++) if (!(key(comp.id, o) in v)) v[key(comp.id, o)] = X;

  // Update every output, one component at a time in the given order, until nothing changes.
  // Returns false if it was still changing after maxPasses (an oscillation).
  const relax = (vals, order) => {
    const inVal = inOf(vals);
    let changed = true, passes = 0;
    while (changed && passes < maxPasses) {
      changed = false; passes++;
      for (const comp of order) {
        const t = comp.type;
        let outs;
        if (t === 'SW' || t === 'CLK') outs = [comp.value ? 1 : 0];
        else if (t === 'LED') outs = [];
        else if (t === 'DFF') { const q = dff[comp.id]?.q ?? 0; outs = [q, q === X ? X : 1 - q]; }
        else outs = [GATES[t].fn(TYPES[t].ins.map((_, i) => inVal(comp.id, i)))];
        outs.forEach((val, o) => { const k = key(comp.id, o); if (vals[k] !== val) { vals[k] = val; changed = true; } });
      }
    }
    return !changed;
  };

  // The sandbox has no gate delays, so the order in which gates update stands in for which one is
  // faster. Settling in two opposite orders exposes a race (such as an SR latch released from
  // S = R = 1): outputs that end up different are set to X and reported, instead of taking
  // whichever answer the list order happens to give.
  const forward = c.comps, backward = [...c.comps].reverse();
  let oscillating = false;
  const race = new Set();
  for (let round = 0; round < 8; round++) {
    const a = { ...v }, b = { ...v };
    const okA = relax(a, forward), okB = relax(b, backward);
    if (!okA || !okB) oscillating = true;
    else {
      const differ = Object.keys(a).filter(k => a[k] !== b[k]);
      if (differ.length) {
        for (const k of differ) { a[k] = X; race.add(k); }
        relax(a, forward); // let the X spread to whatever depends on it
      }
    }
    v = a;
    // clock edges into flip-flops
    const inVal = inOf(v);
    let edge = false;
    for (const comp of c.comps.filter(x => x.type === 'DFF')) {
      const st = dff[comp.id] || (dff[comp.id] = { q: 0, clk: X });
      const clk = inVal(comp.id, 1);
      if (st.clk === 0 && clk === 1) { const d = inVal(comp.id, 0); if (st.q !== d) edge = true; st.q = d; }
      st.clk = clk;
    }
    if (!edge) break;
  }
  const inVal = inOf(v);
  const leds = {};
  for (const comp of c.comps.filter(x => x.type === 'LED')) leds[comp.id] = inVal(comp.id, 0);
  return { v, dff, oscillating, race: [...race], leds, inputOf: inVal };
}

// Is any LED unknown even though every input is connected? (A feedback loop that was never set.)
export function stuckUnknown(c, sim) {
  return floatingInputs(c).length === 0 && Object.values(sim.leds).some(v => v === X);
}

// Inputs that nothing drives.
export function floatingInputs(c) {
  const drv = driverMap(c);
  const out = [];
  for (const comp of c.comps) TYPES[comp.type].ins.forEach((name, i) => { if (!drv.has(key(comp.id, i))) out.push({ id: comp.id, pin: i, name }); });
  return out;
}

// Does the circuit contain a feedback loop through gates (or any flip-flop)?
export function hasFeedback(c) {
  if (c.comps.some(x => x.type === 'DFF')) return true;
  const next = new Map(c.comps.map(x => [x.id, []]));
  for (const w of c.wires) next.get(w.from[0])?.push(w.to[0]);
  const state = new Map();
  const dfs = id => {
    state.set(id, 1);
    for (const n of next.get(id) || []) {
      if (state.get(n) === 1) return true;
      if (!state.has(n) && dfs(n)) return true;
    }
    state.set(id, 2);
    return false;
  };
  return c.comps.some(x => !state.has(x.id) && dfs(x.id));
}

const byLabel = (a, b) => String(a.label).localeCompare(String(b.label));
export const inputsOf = c => c.comps.filter(x => x.type === 'SW').sort(byLabel);
export const outputsOf = c => c.comps.filter(x => x.type === 'LED').sort(byLabel);

// Truth table of a combinational circuit, switches in label order (first = MSB).
export function truthTable(c) {
  const ins = inputsOf(c), outs = outputsOf(c);
  const rows = [];
  for (let r = 0; r < 2 ** ins.length; r++) {
    const vals = ins.map((_, i) => (r >> (ins.length - 1 - i)) & 1);
    const c2 = { ...c, comps: c.comps.map(x => (x.type === 'SW' ? { ...x, value: vals[ins.indexOf(ins.find(y => y.id === x.id))] } : x)) };
    const res = settle(c2);
    rows.push({ inputs: vals, outputs: outs.map(o => res.leds[o.id]) });
  }
  return { inputs: ins.map(x => x.label), outputs: outs.map(x => x.label), rows };
}

// ---------- build tasks ----------
const tt = (n, f) => {
  const rows = [];
  for (let r = 0; r < 2 ** n; r++) { const ins = []; for (let i = n - 1; i >= 0; i--) ins.push((r >> i) & 1); rows.push({ inputs: ins, outputs: f(ins) }); }
  return rows;
};

export const TASKS = {
  free: { title: 'Free build', desc: 'Build anything. Nothing is checked.' },
  xorNand: {
    title: 'XOR from NAND gates only', inputs: ['A', 'B'], outputs: ['Y'], allowed: ['NAND'], best: 4,
    desc: 'NAND is universal: build Y = A XOR B using nothing but 2-input NAND gates.',
    table: () => tt(2, ([a, b]) => [a ^ b]),
  },
  halfAdder: {
    title: 'Half adder', inputs: ['A', 'B'], outputs: ['C', 'S'], allowed: GATE_TYPES, best: 2,
    desc: 'S is the sum bit and C the carry of A + B.',
    table: () => tt(2, ([a, b]) => [a & b, a ^ b]),
  },
  mux2: {
    title: '2:1 multiplexer from AND, OR, NOT', inputs: ['A', 'B', 'S'], outputs: ['Y'], allowed: ['AND', 'OR', 'NOT'], best: 4,
    desc: 'Y = A when S = 0, and Y = B when S = 1.',
    table: () => tt(3, ([a, b, sel]) => [sel ? b : a]),
  },
  majority: {
    title: 'Majority of three', inputs: ['A', 'B', 'C'], outputs: ['Y'], allowed: GATE_TYPES, best: 5,
    desc: 'Y = 1 when at least two of A, B, C are 1. (A voting circuit, as used in fault-tolerant systems.)',
    table: () => tt(3, ([a, b, c]) => [(a & b) | (a & c) | (b & c)]),
  },
  srLatch: {
    title: 'SR latch from NOR gates', inputs: ['R', 'S'], outputs: ['Q'], allowed: ['NOR'], best: 2, sequential: true,
    desc: 'Q must go to 1 when S = 1, go to 0 when R = 1, and remember its value when both are 0.',
    // [R, S] then the Q that must follow
    sequence: [[0, 1, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]],
  },
  divider: {
    title: 'Divide the clock by 2', inputs: [], clock: true, outputs: ['Q'], allowed: ['NOT', 'DFF'], best: 1, sequential: true,
    desc: 'With the clock button and a D flip-flop (and a NOT gate if you need one), make Q change on every clock pulse: half the clock frequency.',
  },
};

// Components a task starts with (its inputs and outputs, already labelled).
export function taskStarter(id) {
  const t = TASKS[id];
  const comps = [];
  let n = 1;
  (t.inputs || []).forEach((lab, i) => comps.push({ id: `c${n++}`, type: 'SW', label: lab, value: 0, x: 40, y: 60 + i * 110 }));
  if (t.clock) comps.push({ id: `c${n++}`, type: 'CLK', label: 'CLK', value: 0, x: 40, y: 140 });
  (t.outputs || []).forEach((lab, i) => comps.push({ id: `c${n++}`, type: 'LED', label: lab, x: 780, y: 80 + i * 140 }));
  return { comps, wires: [], next: n };
}

export function checkTask(id, c) {
  const t = TASKS[id];
  if (!t || id === 'free') return { pass: false, msg: '' };
  const parts = c.comps.filter(x => !['SW', 'LED', 'CLK'].includes(x.type));
  const bad = [...new Set(parts.filter(x => !t.allowed.includes(x.type)).map(x => x.type))];
  if (bad.length) return { pass: false, msg: `This task allows only ${t.allowed.join(', ')}. Remove: ${bad.join(', ')}.` };
  const find = (type, lab) => c.comps.find(x => x.type === type && String(x.label) === lab);
  for (const lab of t.inputs || []) if (!find('SW', lab)) return { pass: false, msg: `Needs a switch labelled ${lab}.` };
  for (const lab of t.outputs) if (!find('LED', lab)) return { pass: false, msg: `Needs an LED labelled ${lab}.` };
  const count = parts.length;
  const done = msg => ({ pass: true, msg: `${msg} ${count} part${count === 1 ? '' : 's'}${t.best && count > t.best ? `; it can be done with ${t.best}.` : t.best && count === t.best ? ', the minimum.' : '.'}` });

  if (id === 'srLatch') {
    let sim = emptySim();
    const comps = c.comps.map(x => ({ ...x }));
    const sw = lab => comps.find(x => x.type === 'SW' && x.label === lab);
    const q = find('LED', 'Q');
    for (const [r, s, want] of t.sequence) {
      sw('R').value = r; sw('S').value = s;
      sim = settle({ ...c, comps }, sim);
      if (sim.leds[q.id] !== want) return { pass: false, msg: `With R = ${r}, S = ${s} (after the steps before it), Q should be ${want} but is ${sim.leds[q.id]}.` };
    }
    return done('It sets, resets and remembers.');
  }
  if (id === 'divider') {
    const comps = c.comps.map(x => ({ ...x }));
    const clk = comps.find(x => x.type === 'CLK');
    if (!clk) return { pass: false, msg: 'Needs the clock button.' };
    const q = find('LED', 'Q');
    let sim = settle({ ...c, comps });
    const seen = [];
    for (let i = 0; i < 6; i++) {
      clk.value = 1; sim = settle({ ...c, comps }, sim);
      seen.push(sim.leds[q.id]);
      clk.value = 0; sim = settle({ ...c, comps }, sim);
    }
    if (seen.includes(X)) return { pass: false, msg: `Q is unknown after some clock pulses (${seen.join(' ')}). Is every flip-flop input connected?` };
    const toggles = seen.every((v, i) => i === 0 || v !== seen[i - 1]);
    if (!toggles) return { pass: false, msg: `After 6 clock pulses Q read ${seen.join(' ')}. It should change on every pulse.` };
    return done('Q toggles on every rising edge.');
  }
  if (hasFeedback(c)) return { pass: false, msg: 'This task needs a combinational circuit, but yours has a feedback loop.' };
  const got = truthTable(c);
  const ins = t.inputs.map(lab => got.inputs.indexOf(lab));
  const outs = t.outputs.map(lab => got.outputs.indexOf(lab));
  const target = t.table();
  // reorder the circuit's table to the task's input and output order
  const cand = target.map(row => {
    const idx = row.inputs.reduce((acc, v, i) => acc | (v << (got.inputs.length - 1 - ins[i])), 0);
    return { inputs: row.inputs, outputs: outs.map(o => got.rows[idx].outputs[o]) };
  });
  const r = compareTables(target, cand, t.inputs, t.outputs);
  if (!r.pass) return { pass: false, msg: r.message };
  return done('Correct for every input.');
}
