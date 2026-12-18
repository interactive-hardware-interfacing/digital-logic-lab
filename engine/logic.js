// SPDX-License-Identifier: GPL-2.0-only
// Three-valued logic (0, 1, X) and an event-driven gate-level simulator.

export const X = 'X';

export const GATES = {
  BUF: { arity: 1, fn: ([a]) => a },
  NOT: { arity: 1, fn: ([a]) => (a === X ? X : 1 - a) },
  AND: { arity: 2, fn: ins => (ins.includes(0) ? 0 : ins.includes(X) ? X : 1) },
  OR: { arity: 2, fn: ins => (ins.includes(1) ? 1 : ins.includes(X) ? X : 0) },
  NAND: { arity: 2, fn: ins => inv(GATES.AND.fn(ins)) },
  NOR: { arity: 2, fn: ins => inv(GATES.OR.fn(ins)) },
  XOR: { arity: 2, fn: ins => (ins.includes(X) ? X : ins.reduce((p, q) => p ^ q, 0)) },
  XNOR: { arity: 2, fn: ins => inv(GATES.XOR.fn(ins)) },
};

function inv(v) { return v === X ? X : 1 - v; }

export function evalGate(type, inputs) {
  const g = GATES[type];
  if (!g) throw new Error(`Unknown gate type ${type}`);
  return g.fn(inputs);
}

// Full truth table for a gate type, rows ordered 00, 01, 10, 11 (first input = MSB).
export function gateTruthTable(type, n = GATES[type].arity) {
  const rows = [];
  for (let r = 0; r < 2 ** n; r++) {
    const ins = [];
    for (let i = n - 1; i >= 0; i--) ins.push((r >> i) & 1);
    rows.push({ inputs: ins, output: evalGate(type, ins) });
  }
  return rows;
}

// ---------- Netlists ----------
// A netlist: { inputs: [name], outputs: [name], gates: [{ id, type, in: [net], out: net, delay }] }
// Nets are named by strings. Every gate output drives exactly one net.

export function validateNetlist(nl) {
  const drivers = new Map();
  for (const n of nl.inputs) drivers.set(n, 'input');
  for (const g of nl.gates) {
    if (!GATES[g.type]) throw new Error(`Gate ${g.id}: unknown type ${g.type}`);
    if (drivers.has(g.out)) throw new Error(`Net ${g.out} has two drivers`);
    drivers.set(g.out, g.id);
  }
  for (const g of nl.gates) for (const n of g.in) if (!drivers.has(n)) throw new Error(`Gate ${g.id}: input net ${n} is not driven`);
  for (const o of nl.outputs) if (!drivers.has(o)) throw new Error(`Output ${o} is not driven`);
  return true;
}

// Zero-delay steady-state evaluation by iterating to a fixed point (handles any gate order).
export function evaluate(nl, inputValues, maxIter = 200) {
  const v = {};
  for (const g of nl.gates) v[g.out] = X;
  for (const n of nl.inputs) v[n] = inputValues[n] ?? X;
  for (let it = 0; it < maxIter; it++) {
    let changed = false;
    for (const g of nl.gates) {
      const out = evalGate(g.type, g.in.map(n => v[n]));
      if (out !== v[g.out]) { v[g.out] = out; changed = true; }
    }
    if (!changed) return v;
  }
  return v; // oscillating circuits leave whatever the last pass produced
}

export function truthTable(nl) {
  const n = nl.inputs.length;
  const rows = [];
  for (let r = 0; r < 2 ** n; r++) {
    const iv = {};
    nl.inputs.forEach((name, i) => { iv[name] = (r >> (n - 1 - i)) & 1; });
    const v = evaluate(nl, iv);
    rows.push({ inputs: nl.inputs.map(k => iv[k]), outputs: nl.outputs.map(k => v[k]) });
  }
  return rows;
}

// ---------- Event-driven simulation with transport delay ----------
// stimulus: [{ t, net, value }]. Starts from `initial` (a steady state) or all-X.
// Returns { history: { net: [{t, v}] }, settleTime, final }.
// delay: 'transport' (default) passes every pulse, however short, after the gate's delay.
// 'inertial' is closer to a real gate: a new result cancels any change still on its way to the
// output, so a pulse narrower than the gate's own delay never appears there.
export function simulate(nl, stimulus, { initial = null, until = Infinity, maxEvents = 100000, delay = 'transport' } = {}) {
  const fanout = new Map();
  for (const g of nl.gates) for (const n of g.in) {
    if (!fanout.has(n)) fanout.set(n, []);
    fanout.get(n).push(g);
  }
  const v = {};
  for (const g of nl.gates) v[g.out] = initial ? initial[g.out] ?? X : X;
  for (const n of nl.inputs) v[n] = initial ? initial[n] ?? X : X;

  const history = {};
  const nets = [...nl.inputs, ...nl.gates.map(g => g.out)];
  for (const n of nets) history[n] = [{ t: 0, v: v[n] }];

  // Event queue kept sorted by time, then insertion order.
  const queue = [];
  let seq = 0;
  const push = ev => {
    ev.seq = seq++;
    let i = queue.length;
    while (i > 0 && (queue[i - 1].t > ev.t || (queue[i - 1].t === ev.t && queue[i - 1].seq > ev.seq))) i--;
    queue.splice(i, 0, ev);
  };
  for (const s of stimulus) push({ t: s.t, net: s.net, value: s.value });
  if (!initial) for (const g of nl.gates) push({ t: 0, gate: g });

  let settleTime = 0;
  let count = 0;
  while (queue.length && count++ < maxEvents) {
    const ev = queue.shift();
    if (ev.t > until) break;
    if (ev.gate) {
      const g = ev.gate;
      const out = evalGate(g.type, g.in.map(n => v[n]));
      if (delay === 'inertial') {
        for (let i = queue.length - 1; i >= 0; i--) if (!queue[i].gate && queue[i].net === g.out && queue[i].t > ev.t) queue.splice(i, 1);
        if (out === v[g.out]) continue;
      }
      push({ t: ev.t + (g.delay ?? 1), net: g.out, value: out });
      continue;
    }
    if (v[ev.net] === ev.value) continue;
    v[ev.net] = ev.value;
    const h = history[ev.net];
    if (h[h.length - 1].t === ev.t) h[h.length - 1].v = ev.value; else h.push({ t: ev.t, v: ev.value });
    settleTime = Math.max(settleTime, ev.t);
    for (const g of fanout.get(ev.net) || []) push({ t: ev.t, gate: g });
  }
  return { history, settleTime, final: { ...v } };
}

// Value of a net at time t from a history list.
export function valueAt(hist, t) {
  let val = hist[0].v;
  for (const p of hist) { if (p.t <= t) val = p.v; else break; }
  return val;
}

// Extra transitions after one input change: a net that should change once (or not at all)
// but toggles more is glitching. Returns the number of extra pulses.
export function countGlitches(hist, fromT = 0) {
  const start = valueAt(hist, fromT - 1e-9);
  const pts = hist.filter(p => p.t >= fromT && p.v !== X);
  let transitions = 0;
  let prev = start;
  for (const p of pts) { if (p.v !== prev) { transitions++; prev = p.v; } }
  const needed = prev !== start ? 1 : 0;
  return Math.floor((transitions - needed) / 2);
}
