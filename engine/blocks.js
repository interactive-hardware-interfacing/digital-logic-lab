// SPDX-License-Identifier: GPL-2.0-only
// Gate-level netlists for the standard building blocks used in the tabs.
import { evaluate as _evaluate, simulate as _simulate } from './logic.js';

export const DEFAULT_DELAY = { NOT: 1, AND: 2, OR: 2, NAND: 1, NOR: 1, XOR: 3, XNOR: 3, BUF: 1 };

const g = (id, type, ins, out, delays = DEFAULT_DELAY) => ({ id, type, in: ins, out, delay: delays[type] });

export function halfAdder(d = DEFAULT_DELAY) {
  return {
    inputs: ['A', 'B'],
    outputs: ['S', 'C'],
    gates: [g('xor', 'XOR', ['A', 'B'], 'S', d), g('and', 'AND', ['A', 'B'], 'C', d)],
  };
}

// One full adder with nets prefixed so several can be chained.
function fullAdderGates(p, a, b, cin, s, cout, d) {
  return [
    g(`${p}x1`, 'XOR', [a, b], `${p}p`, d),       // propagate
    g(`${p}x2`, 'XOR', [`${p}p`, cin], s, d),
    g(`${p}a1`, 'AND', [a, b], `${p}g`, d),        // generate
    g(`${p}a2`, 'AND', [`${p}p`, cin], `${p}t`, d),
    g(`${p}o1`, 'OR', [`${p}g`, `${p}t`], cout, d),
  ];
}

export function fullAdder(d = DEFAULT_DELAY) {
  return { inputs: ['A', 'B', 'Cin'], outputs: ['S', 'Cout'], gates: fullAdderGates('', 'A', 'B', 'Cin', 'S', 'Cout', d) };
}

export function rippleAdder(width = 4, d = DEFAULT_DELAY) {
  const inputs = [];
  for (let i = width - 1; i >= 0; i--) inputs.push(`A${i}`);
  for (let i = width - 1; i >= 0; i--) inputs.push(`B${i}`);
  inputs.push('C0');
  const gates = [];
  const outputs = [];
  for (let i = 0; i < width; i++) {
    gates.push(...fullAdderGates(`fa${i}_`, `A${i}`, `B${i}`, `C${i}`, `S${i}`, `C${i + 1}`, d));
  }
  for (let i = width - 1; i >= 0; i--) outputs.push(`S${i}`);
  outputs.push(`C${width}`);
  return { inputs, outputs, gates };
}

export function mux4(d = DEFAULT_DELAY) {
  return {
    inputs: ['S1', 'S0', 'D0', 'D1', 'D2', 'D3'],
    outputs: ['Y'],
    gates: [
      g('n1', 'NOT', ['S1'], 'nS1', d),
      g('n0', 'NOT', ['S0'], 'nS0', d),
      g('a0', 'AND', ['D0', 'nS1', 'nS0'], 'y0', d),
      g('a1', 'AND', ['D1', 'nS1', 'S0'], 'y1', d),
      g('a2', 'AND', ['D2', 'S1', 'nS0'], 'y2', d),
      g('a3', 'AND', ['D3', 'S1', 'S0'], 'y3', d),
      g('or', 'OR', ['y0', 'y1', 'y2', 'y3'], 'Y', d),
    ],
  };
}

export function decoder2to4(d = DEFAULT_DELAY) {
  return {
    inputs: ['EN', 'A1', 'A0'],
    outputs: ['Y0', 'Y1', 'Y2', 'Y3'],
    gates: [
      g('n1', 'NOT', ['A1'], 'nA1', d),
      g('n0', 'NOT', ['A0'], 'nA0', d),
      g('a0', 'AND', ['EN', 'nA1', 'nA0'], 'Y0', d),
      g('a1', 'AND', ['EN', 'nA1', 'A0'], 'Y1', d),
      g('a2', 'AND', ['EN', 'A1', 'nA0'], 'Y2', d),
      g('a3', 'AND', ['EN', 'A1', 'A0'], 'Y3', d),
    ],
  };
}

// Segments a-g lit for each hex digit (common-cathode, 1 = on).
export const SEGMENTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const PATTERNS = {
  0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc',
  8: 'abcdefg', 9: 'abcdfg', 10: 'abcefg', 11: 'cdefg', 12: 'adef', 13: 'bcdeg', 14: 'adefg', 15: 'aefg',
};

export function sevenSegment(value) {
  const p = PATTERNS[value & 15];
  const out = {};
  for (const s of SEGMENTS) out[s] = p.includes(s) ? 1 : 0;
  return out;
}

// Truth table (16 entries) of one segment, ready for the K-map tab.
// mode 'hex' uses all 16 digits; 'bcd' marks 10-15 as don't care.
export function segmentFunction(seg, mode = 'hex') {
  const fn = [];
  for (let v = 0; v < 16; v++) fn.push(mode === 'bcd' && v > 9 ? 'X' : sevenSegment(v)[seg]);
  return fn;
}

// Classic static-1 hazard: F = A·B + A'·C. With B = C = 1, F should stay 1 when A falls,
// but the inverter delay opens a gap. The consensus term B·C closes it.
export function hazardCircuit(delays = DEFAULT_DELAY, withConsensus = false) {
  const gates = [
    g('inv', 'NOT', ['A'], 'nA', delays),
    g('and1', 'AND', ['A', 'B'], 'P', delays),
    g('and2', 'AND', ['nA', 'C'], 'Q', delays),
  ];
  if (withConsensus) {
    gates.push(g('and3', 'AND', ['B', 'C'], 'R', delays));
    gates.push(g('or', 'OR', ['P', 'Q', 'R'], 'F', delays));
  } else {
    gates.push(g('or', 'OR', ['P', 'Q'], 'F', delays));
  }
  return { inputs: ['A', 'B', 'C'], outputs: ['F'], gates };
}

// Longest settle time over every steady state and every single-input toggle.
// Returns { time, from: inputValues, net } for one worst case. Exhaustive, so keep circuits small.
export function worstCaseSettle(nl) {
  const n = nl.inputs.length;
  let best = { time: -1 };
  for (let r = 0; r < 2 ** n; r++) {
    const iv = {};
    nl.inputs.forEach((name, i) => { iv[name] = (r >> (n - 1 - i)) & 1; });
    const init = _evaluate(nl, iv);
    for (const net of nl.inputs) {
      const run = _simulate(nl, [{ t: 0, net, value: 1 - iv[net] }], { initial: init });
      if (run.settleTime > best.time) best = { time: run.settleTime, from: { ...iv }, net };
    }
  }
  return best;
}
