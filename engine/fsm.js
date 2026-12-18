// SPDX-License-Identifier: GPL-2.0-only
// Finite state machines (Moore and Mealy), validation, examples, and a sequence-detector checker.
//
// A machine:
// { type: 'moore' | 'mealy', inputs: ['X'], outputs: ['Z'], start: 'S0',
//   states: [{ id, out: { Z: 0|1 } (Moore only), x, y }],
//   transitions: [{ from, to, cond: "X'" , out: { Z: 0|1 } (Mealy only) }] }
// Inputs are single letters so conditions can be typed as Boolean expressions (X, X', L + R, N D', 1).
// If no transition matches, the machine stays where it is (and a Mealy machine outputs 0s).
import { parseExpression, evalAst } from './kmap.js';

const astCache = new Map();
function condAst(cond, inputs) {
  const key = `${inputs.join('')}|${cond}`;
  if (!astCache.has(key)) {
    let v;
    try { v = { ast: parseExpression(cond.trim() === '' ? '1' : cond, inputs) }; } catch (e) { v = { error: e.message }; }
    astCache.set(key, v);
  }
  return astCache.get(key);
}

export function condError(fsm, cond) { return condAst(cond, fsm.inputs).error || null; }

export function evalCond(fsm, cond, inputVals) {
  const c = condAst(cond, fsm.inputs);
  if (c.error) return false;
  return evalAst(c.ast, inputVals) === 1;
}

const zeros = names => Object.fromEntries(names.map(n => [n, 0]));

// One clock cycle: which transition fires, the next state, and the outputs during this cycle.
export function step(fsm, stateId, inputVals) {
  const matches = fsm.transitions.filter(t => t.from === stateId && evalCond(fsm, t.cond, inputVals));
  const tr = matches[0] || null;
  const next = tr ? tr.to : stateId;
  let outputs;
  if (fsm.type === 'moore') outputs = { ...zeros(fsm.outputs), ...(fsm.states.find(s => s.id === stateId)?.out || {}) };
  else outputs = { ...zeros(fsm.outputs), ...(tr?.out || {}) };
  return { next, outputs, transition: tr, conflict: matches.length > 1 };
}

export function inputCombos(inputs) {
  const out = [];
  for (let r = 0; r < 2 ** inputs.length; r++) {
    const v = {};
    inputs.forEach((n, i) => { v[n] = (r >> (inputs.length - 1 - i)) & 1; });
    out.push(v);
  }
  return out;
}

// Problems a designer should see: bad conditions, unknown states, overlapping conditions, uncovered inputs.
export function validate(fsm) {
  const problems = [];
  const ids = new Set(fsm.states.map(s => s.id));
  if (!ids.has(fsm.start)) problems.push({ kind: 'start', msg: `Start state ${fsm.start} does not exist.` });
  fsm.transitions.forEach((t, i) => {
    const e = condError(fsm, t.cond);
    if (e) problems.push({ kind: 'cond', index: i, msg: `Transition ${i + 1} (${t.from} → ${t.to}): ${e}` });
    if (!ids.has(t.from) || !ids.has(t.to)) problems.push({ kind: 'state', index: i, msg: `Transition ${i + 1} uses a state that does not exist.` });
  });
  for (const s of fsm.states) {
    for (const iv of inputCombos(fsm.inputs)) {
      const m = fsm.transitions.filter(t => t.from === s.id && !condError(fsm, t.cond) && evalCond(fsm, t.cond, iv));
      const label = fsm.inputs.map(n => `${n}=${iv[n]}`).join(' ') || 'always';
      if (m.length > 1) problems.push({ kind: 'conflict', state: s.id, msg: `${s.id}, ${label}: ${m.length} transitions match (${m.map(t => t.to).join(', ')}). Only the first is used.` });
      else if (m.length === 0) problems.push({ kind: 'gap', state: s.id, msg: `${s.id}, ${label}: no transition, so it stays in ${s.id}${fsm.type === 'mealy' && fsm.outputs.length ? ' and every output is 0' : ''}.` });
    }
  }
  return problems;
}

// Run a sequence of input vectors from the start state. Returns one record per clock cycle.
export function run(fsm, inputSeq) {
  let state = fsm.start;
  return inputSeq.map(iv => {
    const r = step(fsm, state, iv);
    const rec = { state, inputs: iv, outputs: r.outputs, next: r.next };
    state = r.next;
    return rec;
  });
}

// Check a one-input (X), one-output (Z) machine against an overlapping sequence detector.
// Moore: after the clock edge that reads the last bit of the pattern, the new state's Z is 1.
// Mealy: Z is 1 during the cycle in which the last bit of the pattern is on X.
export function checkDetector(fsm, pattern = '101', maxLen = 9) {
  if (fsm.inputs.length !== 1 || fsm.inputs[0] !== 'X') return { pass: false, msg: 'The machine needs exactly one input, named X.' };
  if (!fsm.outputs.includes('Z')) return { pass: false, msg: 'The machine needs an output named Z.' };
  const bad = validate(fsm).filter(p => p.kind === 'cond' || p.kind === 'state' || p.kind === 'start' || p.kind === 'conflict');
  if (bad.length) return { pass: false, msg: `Fix the machine first: ${bad[0].msg}` };
  for (let len = 1; len <= maxLen; len++) {
    for (let r = 0; r < 2 ** len; r++) {
      const bits = r.toString(2).padStart(len, '0');
      const seq = [...bits].map(b => ({ X: Number(b) }));
      const recs = run(fsm, seq);
      const k = len - 1;
      const want = bits.endsWith(pattern) ? 1 : 0;
      let got;
      if (fsm.type === 'moore') {
        const s = fsm.states.find(x => x.id === recs[k].next);
        got = s?.out?.Z ? 1 : 0;
      } else got = recs[k].outputs.Z ? 1 : 0;
      if (got !== want) {
        return { pass: false, counterexample: bits, msg: `Input ${bits}: Z should be ${want} after the last bit, but your machine gives ${got}.` };
      }
    }
  }
  return { pass: true, msg: `Correct on every input sequence up to ${maxLen} bits, overlaps included.` };
}

// ---------- Examples ----------
export const EXAMPLES = {
  robot: {
    title: 'Bump-and-turn robot (Moore)',
    machine: {
      type: 'moore', inputs: ['L', 'R'], outputs: ['LF', 'LB', 'RF', 'RB'], start: 'FWD',
      states: [
        { id: 'FWD', out: { LF: 1, RF: 1 }, x: 300, y: 60 },
        { id: 'BACK_L', out: { LB: 1, RB: 1 }, x: 130, y: 150 },
        { id: 'SPIN_R1', out: { LF: 1, RB: 1 }, x: 130, y: 290 },
        { id: 'SPIN_R2', out: { LF: 1, RB: 1 }, x: 260, y: 360 },
        { id: 'BACK_R', out: { LB: 1, RB: 1 }, x: 470, y: 150 },
        { id: 'SPIN_L1', out: { LB: 1, RF: 1 }, x: 470, y: 290 },
        { id: 'SPIN_L2', out: { LB: 1, RF: 1 }, x: 340, y: 360 },
      ],
      transitions: [
        { from: 'FWD', to: 'BACK_L', cond: 'L' },
        { from: 'FWD', to: 'BACK_R', cond: "L'R" },
        { from: 'BACK_L', to: 'SPIN_R1', cond: '1' },
        { from: 'SPIN_R1', to: 'SPIN_R2', cond: '1' },
        { from: 'SPIN_R2', to: 'FWD', cond: '1' },
        { from: 'BACK_R', to: 'SPIN_L1', cond: '1' },
        { from: 'SPIN_L1', to: 'SPIN_L2', cond: '1' },
        { from: 'SPIN_L2', to: 'FWD', cond: '1' },
      ],
    },
  },
  traffic: {
    title: 'Traffic light (Moore)',
    machine: {
      type: 'moore', inputs: ['C', 'T'], outputs: ['MG', 'MY', 'SG', 'SY'], start: 'MAIN_GO',
      states: [
        { id: 'MAIN_GO', out: { MG: 1 }, x: 130, y: 90 },
        { id: 'MAIN_SLOW', out: { MY: 1 }, x: 470, y: 90 },
        { id: 'SIDE_GO', out: { SG: 1 }, x: 470, y: 320 },
        { id: 'SIDE_SLOW', out: { SY: 1 }, x: 130, y: 320 },
      ],
      transitions: [
        { from: 'MAIN_GO', to: 'MAIN_SLOW', cond: 'C T' },
        { from: 'MAIN_SLOW', to: 'SIDE_GO', cond: 'T' },
        { from: 'SIDE_GO', to: 'SIDE_SLOW', cond: 'T' },
        { from: 'SIDE_SLOW', to: 'MAIN_GO', cond: 'T' },
      ],
    },
  },
  vending: {
    title: 'Vending machine, 15¢ (Mealy)',
    machine: {
      type: 'mealy', inputs: ['N', 'D'], outputs: ['V', 'C'], start: 'S0',
      states: [{ id: 'S0', x: 130, y: 200 }, { id: 'S5', x: 300, y: 70 }, { id: 'S10', x: 470, y: 200 }],
      transitions: [
        { from: 'S0', to: 'S5', cond: "N D'", out: {} },
        { from: 'S0', to: 'S10', cond: "D N'", out: {} },
        { from: 'S5', to: 'S10', cond: "N D'", out: {} },
        { from: 'S5', to: 'S0', cond: "D N'", out: { V: 1 } },
        { from: 'S10', to: 'S0', cond: "N D'", out: { V: 1 } },
        { from: 'S10', to: 'S0', cond: "D N'", out: { V: 1, C: 1 } },
      ],
    },
  },
  detector: {
    title: 'Challenge: 101 detector (start here)',
    machine: {
      type: 'moore', inputs: ['X'], outputs: ['Z'], start: 'S0',
      states: [{ id: 'S0', out: { Z: 0 }, x: 140, y: 200 }],
      transitions: [],
    },
  },
};

export const clone = m => JSON.parse(JSON.stringify(m));
