// SPDX-License-Identifier: GPL-2.0-only
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../engine/cpu.js';

const runSrc = (src, max) => {
  const a = C.assemble(src);
  assert.deepEqual(a.errors, [], JSON.stringify(a.errors));
  return C.run(C.reset(a.mem), max);
};

test('assembler: encoding, labels, DB and number formats', () => {
  const a = C.assemble('start: LDA x\nADD 0x0F ; comment\nLDI 0b101\nJMP start\nx: DB 200\n\n  OUT\nHLT');
  assert.deepEqual(a.errors, []);
  assert.deepEqual(a.mem.slice(0, 7), [0x14, 0x2f, 0x55, 0x60, 200, 0xe0, 0xf0]);
  assert.equal(a.labels.x, 4);
  assert.equal(C.disassemble(0x2f), 'ADD 15');
});

test('assembler errors', () => {
  const e = src => C.assemble(src).errors.map(x => x.msg).join(' | ');
  assert.match(e('FOO 1'), /Unknown instruction/);
  assert.match(e('LDA nowhere'), /Unknown label/);
  assert.match(e('LDI 16'), /more than 4 bits/);
  assert.match(e('OUT 3'), /takes no operand/);
  assert.match(e('DB 300'), /does not fit/);
  assert.match(e(Array(17).fill('NOP').join('\n')), /holds 16/);
  assert.match(e('a: NOP\na: NOP'), /defined twice/);
});

test('fetch takes two clocks, and every instruction takes 3 to 5', () => {
  let s = C.reset(C.assemble('LDA 3\nADD 3\nHLT\nDB 9').mem);
  const t = [];
  for (let i = 0; i < 12 && !s.halted; i++) { const r = C.microStep(s); t.push(r.xfer.t); s = r.s; }
  assert.deepEqual(t, [0, 1, 2, 3, 0, 1, 2, 3, 4, 0, 1, 2]);
  assert.equal(s.acc, 18);
  assert.equal(s.cycles, 12);
});

test('examples produce the expected output', () => {
  assert.deepEqual(runSrc(C.EXAMPLES.add.src).outLog, [42]);
  assert.deepEqual(runSrc(C.EXAMPLES.countdown.src).outLog, [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
  assert.deepEqual(runSrc(C.EXAMPLES.doubling.src).outLog, [1, 2, 4, 8, 16, 32, 64, 128]);
  assert.deepEqual(runSrc(C.EXAMPLES.multiply.src).outLog, [42]);
  for (const ex of Object.values(C.EXAMPLES)) assert.ok(runSrc(ex.src).halted, ex.title);
});

test('ALU instructions match JS arithmetic and set flags', () => {
  for (const [op, f] of [['ADD', (a, b) => a + b], ['SUB', (a, b) => a - b], ['AND', (a, b) => a & b], ['OR', (a, b) => a | b], ['XOR', (a, b) => a ^ b]]) {
    for (const [a, b] of [[0, 0], [200, 100], [5, 9], [255, 1], [77, 77]]) {
      const s = runSrc(`LDA x\n${op} y\nHLT\nx: DB ${a}\ny: DB ${b}`);
      const r = f(a, b);
      assert.equal(s.acc, ((r % 256) + 256) % 256, `${op} ${a} ${b}`);
      assert.equal(s.z, s.acc === 0 ? 1 : 0);
      if (op === 'ADD') assert.equal(s.c, r > 255 ? 1 : 0);
      if (op === 'SUB') assert.equal(s.c, r < 0 ? 1 : 0);
    }
  }
});

test('the sum-to-n challenge: the starter fails and a correct program passes', () => {
  assert.equal(C.checkSumToN(C.assemble(C.EXAMPLES.challenge.src).mem).pass, false);
  const solution = `loop: LDA 15
JZ done
ADD sum
STA sum
LDA 15
SUB one
STA 15
JMP loop
done: LDA sum
OUT
HLT
one: DB 1
sum: DB 0`;
  const a = C.assemble(solution);
  assert.deepEqual(a.errors, []);
  assert.ok(C.checkSumToN(a.mem).pass);
  // forgetting the n = 0 case fails with a clear message
  const noZero = C.assemble(solution.replace('JZ done', 'NOP'));
  const r = C.checkSumToN(noZero.mem);
  assert.equal(r.pass, false);
  assert.match(r.msg, /n = 0/);
});

test('loads set the zero flag', () => {
  assert.equal(runSrc('LDI 3\nLDA z\nHLT\nz: DB 0').z, 1);
  assert.equal(runSrc('LDI 0\nLDA n\nHLT\nn: DB 4').z, 0);
  assert.equal(runSrc('LDI 0\nHLT').z, 1);
});

test('a program that never halts is caught', () => {
  assert.equal(C.checkSumToN(C.assemble('loop: JMP loop').mem).pass, false);
});

test('a negative operand gets a clear message, not "unknown label"', () => {
  for (const src of ['DB -1', 'LDI -3']) {
    const msgs = C.assemble(src).errors.map(e => e.msg).join(' ');
    assert.match(msgs, /Negative numbers are not allowed/);
    assert.doesNotMatch(msgs, /Unknown label/);
  }
});
