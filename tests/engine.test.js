// SPDX-License-Identifier: GPL-2.0-only
// Run with: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as num from '../engine/numbers.js';
import { GATES, evalGate, evaluate, truthTable, simulate, countGlitches, validateNetlist, X } from '../engine/logic.js';
import * as km from '../engine/kmap.js';
import * as blk from '../engine/blocks.js';
import { compareTables, tableFromFunction } from '../engine/checker.js';

// ---------- numbers ----------
test('bits round-trip for every 8-bit pattern, signed and unsigned', () => {
  for (let v = -128; v < 256; v++) {
    const bits = num.bitsFromInt(v, 8);
    assert.equal(num.toUnsigned(bits), ((v % 256) + 256) % 256);
    assert.equal(num.toSigned(bits), (v << 24) >> 24);
  }
});

test('two\'s complement negation matches arithmetic negation (except -128)', () => {
  for (let v = -127; v <= 127; v++) assert.equal(num.toSigned(num.negate(num.bitsFromInt(v, 8))), v === 0 ? 0 : -v);
  assert.equal(num.toSigned(num.negate(num.bitsFromInt(-128, 8))), -128);
});

test('addBits sum and flags match integer arithmetic for all 8-bit pairs', () => {
  for (let a = 0; a < 256; a++) for (let b = 0; b < 256; b += 7) {
    const r = num.addBits(num.bitsFromInt(a, 8), num.bitsFromInt(b, 8));
    assert.equal(num.toUnsigned(r.sum), (a + b) & 255);
    assert.equal(r.carryOut, a + b > 255 ? 1 : 0);
    const sa = (a << 24) >> 24, sb = (b << 24) >> 24;
    assert.equal(r.overflow, sa + sb > 127 || sa + sb < -128 ? 1 : 0);
  }
});

test('hex and binary strings', () => {
  const bits = num.bitsFromInt(0xa5, 8);
  assert.equal(num.toHex(bits), 'A5');
  assert.equal(num.toBinaryString(bits), '1010 0101');
});

test('shifts', () => {
  const b = num.bitsFromInt(0b10010110, 8);
  assert.equal(num.toUnsigned(num.shiftLeft(b)), 0b00101100);
  assert.equal(num.toUnsigned(num.shiftRightLogical(b)), 0b01001011);
  assert.equal(num.toUnsigned(num.shiftRightArithmetic(b)), 0b11001011);
});

test('single precision decode matches DataView for sampled bit patterns', () => {
  const dv = new DataView(new ArrayBuffer(4));
  const patterns = [0, 0x80000000, 1, 0x007fffff, 0x00800000, 0x3f800000, 0x7f7fffff, 0x7f800000, 0xff800000];
  for (let i = 0; i < 20000; i++) patterns.push((Math.random() * 2 ** 32) >>> 0);
  for (const p of patterns) {
    dv.setUint32(0, p);
    const want = dv.getFloat32(0);
    const got = num.floatDecode(num.bitsFromInt(p, 32), 'single').value;
    if (Number.isNaN(want)) assert.ok(Number.isNaN(got)); else assert.ok(Object.is(got, want) || got === want, `pattern ${p.toString(16)}`);
  }
});

test('half precision: every non-NaN pattern decodes and re-encodes to itself', () => {
  for (let p = 0; p < 65536; p++) {
    const bits = num.bitsFromInt(p, 16);
    const d = num.floatDecode(bits, 'half');
    if (d.kind === 'nan') continue;
    assert.equal(num.toUnsigned(num.floatEncode(d.value, 'half')), p, `pattern ${p.toString(16)}`);
  }
});

test('half precision landmarks and rounding', () => {
  const L = num.floatLandmarks('half');
  assert.equal(L.maxNormal, 65504);
  assert.equal(L.minNormal, 2 ** -14);
  assert.equal(L.minSubnormal, 2 ** -24);
  assert.equal(num.floatDecode(num.floatEncode(0.1, 'half'), 'half').value, 0.0999755859375);
  assert.equal(num.floatDecode(num.floatEncode(70000, 'half'), 'half').kind, 'infinity');
  // 2049 is halfway between 2048 and 2050: ties go to even mantissa (2048)
  assert.equal(num.floatDecode(num.floatEncode(2049, 'half'), 'half').value, 2048);
});

test('fixed point rounds ties to even, symmetrically, with no -0', () => {
  // Q3.4 steps are 1/16; these inputs sit exactly halfway between two steps.
  const cases = [[0.03125, 0], [-0.03125, 0], [0.09375, 0.125], [-0.09375, -0.125], [0.15625, 0.125], [-0.15625, -0.125]];
  for (const [x, want] of cases) {
    const q = num.fixedQuantize(x, 8, 4);
    assert.ok(Object.is(q.value, want), `${x} -> ${q.value}, expected ${want}`);
    assert.ok(!Object.is(q.raw, -0));
  }
});

test('fixed point quantization', () => {
  const q = num.fixedQuantize(0.3, 8, 4); // Q3.4
  assert.equal(q.value, 0.3125);
  assert.equal(q.step, 1 / 16);
  assert.ok(Math.abs(q.error - 0.0125) < 1e-12);
  const sat = num.fixedQuantize(100, 8, 4);
  assert.ok(sat.saturated);
  assert.equal(sat.value, 127 / 16);
  assert.equal(num.fixedFromBits(q.bits, 4), 0.3125);
});

// ---------- logic ----------
test('gates match JS bitwise operators on 0/1', () => {
  for (const a of [0, 1]) for (const b of [0, 1]) {
    assert.equal(evalGate('AND', [a, b]), a & b);
    assert.equal(evalGate('OR', [a, b]), a | b);
    assert.equal(evalGate('XOR', [a, b]), a ^ b);
    assert.equal(evalGate('NAND', [a, b]), 1 - (a & b));
    assert.equal(evalGate('NOR', [a, b]), 1 - (a | b));
    assert.equal(evalGate('XNOR', [a, b]), 1 - (a ^ b));
  }
  assert.equal(evalGate('NOT', [0]), 1);
});

test('X propagates only when the output is truly unknown', () => {
  assert.equal(evalGate('AND', [0, X]), 0);
  assert.equal(evalGate('AND', [1, X]), X);
  assert.equal(evalGate('OR', [1, X]), 1);
  assert.equal(evalGate('OR', [0, X]), X);
  assert.equal(evalGate('XOR', [1, X]), X);
  assert.equal(evalGate('NOT', [X]), X);
});

test('three-input gates', () => {
  assert.equal(evalGate('AND', [1, 1, 1]), 1);
  assert.equal(evalGate('AND', [1, 0, 1]), 0);
  assert.equal(evalGate('OR', [0, 0, 1]), 1);
});

test('half and full adder truth tables', () => {
  const ha = truthTable(blk.halfAdder());
  assert.deepEqual(ha.map(r => r.outputs), [[0, 0], [1, 0], [1, 0], [0, 1]]);
  const fa = truthTable(blk.fullAdder());
  fa.forEach(({ inputs, outputs }) => {
    const s = inputs[0] + inputs[1] + inputs[2];
    assert.deepEqual(outputs, [s & 1, s >> 1]);
  });
});

test('4-bit ripple adder equals integer addition for all 512 inputs', () => {
  const nl = blk.rippleAdder(4);
  validateNetlist(nl);
  for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) for (const c of [0, 1]) {
    const iv = { C0: c };
    for (let i = 0; i < 4; i++) { iv[`A${i}`] = (a >> i) & 1; iv[`B${i}`] = (b >> i) & 1; }
    const v = evaluate(nl, iv);
    let sum = 0;
    for (let i = 0; i < 4; i++) sum |= v[`S${i}`] << i;
    sum |= v.C4 << 4;
    assert.equal(sum, a + b + c);
  }
});

test('ripple adder worst-case delay is the full carry chain', () => {
  const nl = blk.rippleAdder(4);
  const zero = {};
  for (const n of nl.inputs) zero[n] = 0;
  const start = evaluate(nl, zero);
  // A = 1111, B = 0000, then C0 rises: the carry ripples through every stage.
  const init = { ...zero, A0: 1, A1: 1, A2: 1, A3: 1 };
  const s0 = evaluate(nl, init);
  const long = simulate(nl, [{ t: 0, net: 'C0', value: 1 }], { initial: s0 });
  const short = simulate(nl, [{ t: 0, net: 'B0', value: 1 }], { initial: start });
  assert.ok(long.settleTime > short.settleTime);
  // Each stage adds an AND (2) and an OR (2) to the carry path; the last sum adds an XOR (3).
  assert.equal(long.settleTime, 4 * (2 + 2));
});

test('worst single-toggle delay of the 4-bit ripple adder starts at A0, not C0', () => {
  const w = blk.worstCaseSettle(blk.rippleAdder(4));
  // XOR (3) + AND (2) + OR (2) in stage 0, then AND + OR (4) for each of the 3 remaining stages.
  assert.equal(w.time, 3 + 2 + 2 + 3 * 4);
  assert.match(w.net, /^[AB]0$/);
});

test('mux and decoder', () => {
  const m = blk.mux4();
  for (let s = 0; s < 4; s++) for (let d = 0; d < 16; d++) {
    const iv = { S1: s >> 1, S0: s & 1 };
    for (let i = 0; i < 4; i++) iv[`D${i}`] = (d >> i) & 1;
    assert.equal(evaluate(m, iv).Y, (d >> s) & 1);
  }
  const dec = blk.decoder2to4();
  for (let a = 0; a < 4; a++) {
    const v = evaluate(dec, { EN: 1, A1: a >> 1, A0: a & 1 });
    for (let i = 0; i < 4; i++) assert.equal(v[`Y${i}`], i === a ? 1 : 0);
    const off = evaluate(dec, { EN: 0, A1: a >> 1, A0: a & 1 });
    for (let i = 0; i < 4; i++) assert.equal(off[`Y${i}`], 0);
  }
});

test('seven segment patterns', () => {
  const lit = v => blk.SEGMENTS.filter(s => blk.sevenSegment(v)[s]).join('');
  assert.equal(lit(8), 'abcdefg');
  assert.equal(lit(1), 'bc');
  assert.equal(lit(0), 'abcdef');
  assert.equal(blk.segmentFunction('a', 'bcd')[12], 'X');
});

test('static-1 hazard appears without the consensus term and disappears with it', () => {
  for (const consensus of [false, true]) {
    const nl = blk.hazardCircuit(blk.DEFAULT_DELAY, consensus);
    const init = evaluate(nl, { A: 1, B: 1, C: 1 });
    assert.equal(init.F, 1);
    const run = simulate(nl, [{ t: 10, net: 'A', value: 0 }], { initial: init });
    assert.equal(run.final.F, 1);
    assert.equal(countGlitches(run.history.F, 10), consensus ? 0 : 1);
  }
});

test('simulation from all-X settles to the steady state', () => {
  const nl = blk.fullAdder();
  const run = simulate(nl, [{ t: 0, net: 'A', value: 1 }, { t: 0, net: 'B', value: 1 }, { t: 0, net: 'Cin', value: 0 }]);
  assert.equal(run.final.S, 0);
  assert.equal(run.final.Cout, 1);
});

test('validateNetlist catches undriven and doubly driven nets', () => {
  assert.throws(() => validateNetlist({ inputs: ['A'], outputs: ['Y'], gates: [{ id: 'g', type: 'AND', in: ['A', 'Z'], out: 'Y' }] }));
  assert.throws(() => validateNetlist({ inputs: ['A'], outputs: ['Y'], gates: [{ id: 'g', type: 'NOT', in: ['A'], out: 'A' }] }));
});

// ---------- K-maps ----------
function bruteMinimum(fn, n) {
  // Smallest (terms, literals) over all subsets of all implicants, for checking the minimizer on 3 variables.
  const imps = [];
  for (let mask = 0; mask < 2 ** n; mask++) for (let value = 0; value < 2 ** n; value++) {
    if (value & mask) continue;
    const ms = km.mintermsOf({ value, mask }, n);
    if (ms.every(m => fn[m] !== 0)) imps.push({ value, mask });
  }
  const ones = fn.map((v, i) => (v === 1 ? i : -1)).filter(i => i >= 0);
  let best = [Infinity, Infinity];
  const total = imps.length;
  const rec = (i, chosen, covered) => {
    if (chosen.length > best[0]) return;
    if (ones.every(m => covered.has(m))) {
      const lit = chosen.reduce((s, imp) => s + km.literalCount(imp, n), 0);
      if (chosen.length < best[0] || (chosen.length === best[0] && lit < best[1])) best = [chosen.length, lit];
      return;
    }
    if (i >= total) return;
    const c2 = new Set(covered);
    km.mintermsOf(imps[i], n).forEach(m => c2.add(m));
    rec(i + 1, [...chosen, imps[i]], c2);
    rec(i + 1, chosen, covered);
  };
  if (ones.length === 0) return [0, 0];
  rec(0, [], new Set());
  return best;
}

test('minimizer is optimal and correct for every 3-variable function', () => {
  for (let f = 0; f < 256; f++) {
    const fn = [];
    for (let m = 0; m < 8; m++) fn.push((f >> m) & 1);
    const { terms, expression } = km.minimizeSOP(fn, 3);
    const lits = terms.reduce((s, t) => s + km.literalCount(t, 3), 0);
    assert.deepEqual([terms.length, lits], bruteMinimum(fn, 3), `f=${f}`);
    const ast = km.parseExpression(expression, 3);
    assert.deepEqual(km.astToTable(ast, 3), fn, `f=${f} ${expression}`);
  }
});

test('minimizer handles 4 variables with don\'t cares', () => {
  for (let trial = 0; trial < 300; trial++) {
    const fn = Array.from({ length: 16 }, () => { const r = Math.random(); return r < 0.4 ? 0 : r < 0.85 ? 1 : 'X'; });
    const { expression } = km.minimizeSOP(fn, 4);
    const res = km.checkAgainst(fn, km.parseExpression(expression, 4), 4);
    assert.ok(res.equivalent, `${JSON.stringify(fn)} -> ${expression}`);
  }
  // Classic: BCD segment 'a' with don't cares
  const segA = blk.segmentFunction('a', 'bcd');
  const r = km.minimizeSOP(segA, 4);
  assert.ok(km.checkAgainst(segA, km.parseExpression(r.expression, 4), 4).equivalent);
});

test('known minimal forms', () => {
  assert.equal(km.minimizeSOP([0, 1, 1, 0], 2).expression.split(' + ').sort().join(' + '), "A'B + AB'");
  assert.equal(km.minimizeSOP([1, 1, 1, 1], 2).expression, '1');
  assert.equal(km.minimizeSOP([0, 0, 0, 0], 2).expression, '0');
  // F = sum m(0,2,8,10) = B'D'
  const fn = Array(16).fill(0); [0, 2, 8, 10].forEach(m => { fn[m] = 1; });
  assert.equal(km.minimizeSOP(fn, 4).expression, "B'D'");
});

test('expression parser accepts the usual notations', () => {
  const same = ["A'B + AB'", '!A&B | A&!B', '~A*B + A*~B', 'A ^ B', "(A + B)(A' + B')"];
  for (const s of same) assert.deepEqual(km.astToTable(km.parseExpression(s, 2), 2), [0, 1, 1, 0], s);
  assert.throws(() => km.parseExpression('A + ', 2));
  assert.throws(() => km.parseExpression('A + E', 4));
  assert.throws(() => km.parseExpression('(A + B', 2));
  assert.deepEqual(km.sopCost(km.parseExpression("A'B + AB'C", 3)), { terms: 2, literals: 5 });
  assert.equal(km.sopCost(km.parseExpression('(A + B)C', 3)), null);
});

test('K-map layout uses Gray code order', () => {
  const L = km.kmapLayout(4);
  assert.deepEqual(L.rowHeads, ['00', '01', '11', '10']);
  assert.deepEqual(L.cells[2], [12, 13, 15, 14]);
  assert.deepEqual(km.kmapLayout(3).cells, [[0, 1, 3, 2], [4, 5, 7, 6]]);
});

// ---------- checker ----------
test('checker reports differing rows', () => {
  const target = tableFromFunction(2, ([a, b]) => [a & b]);
  const cand = tableFromFunction(2, ([a, b]) => [a | b]);
  const r = compareTables(target, cand, ['A', 'B'], ['Y']);
  assert.equal(r.pass, false);
  assert.equal(r.failures.length, 2);
  assert.ok(compareTables(target, target).pass);
});

test('inertial delay swallows a pulse narrower than the gate delay; transport passes it', () => {
  // The hazard's gap on F is as wide as the inverter delay (1 ns here); the OR gate takes 6 ns.
  const nl = blk.hazardCircuit({ NOT: 1, AND: 2, OR: 6 }, false);
  const init = evaluate(nl, { A: 1, B: 1, C: 1 });
  const stim = [{ t: 2, net: 'A', value: 0 }];
  assert.equal(countGlitches(simulate(nl, stim, { initial: init }).history.F, 2), 1);
  assert.equal(countGlitches(simulate(nl, stim, { initial: init, delay: 'inertial' }).history.F, 2), 0);
  // A gap at least as wide as the OR delay still gets through.
  const nl2 = blk.hazardCircuit({ NOT: 3, AND: 2, OR: 3 }, false);
  const init2 = evaluate(nl2, { A: 1, B: 1, C: 1 });
  assert.equal(countGlitches(simulate(nl2, stim, { initial: init2, delay: 'inertial' }).history.F, 2), 1);
});
