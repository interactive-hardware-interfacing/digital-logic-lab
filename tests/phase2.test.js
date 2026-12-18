// SPDX-License-Identifier: GPL-2.0-only
// Engine tests for tabs 8-15. Run with: node --test tests/*.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { simulate, valueAt, X } from '../engine/logic.js';
import * as SQ from '../engine/sequential.js';
import * as F from '../engine/fsm.js';
import * as RB from '../engine/robot.js';
import * as M from '../engine/mcu.js';
import * as SR from '../engine/serial.js';
import * as A from '../engine/adc.js';

// Drive a netlist with input changes spaced `gap` apart; return final values after each change.
function drive(nl, changes, gap = 20) {
  const stim = changes.map((c, i) => ({ t: i * gap, net: c[0], value: c[1] }));
  const run = simulate(nl, stim, { until: changes.length * gap + gap });
  return { run, at: i => n => valueAt(run.history[n], i * gap + gap - 1) };
}

// ---------- latches and flip-flops ----------
test('SR latch: unknown at power-up, set, hold, reset, hold', () => {
  const { at } = drive(SQ.srLatch(), [['S', 0], ['R', 0], ['S', 1], ['S', 0], ['R', 1], ['R', 0]]);
  assert.equal(at(1)('Q'), X);       // nothing has set it yet
  assert.equal(at(2)('Q'), 1);
  assert.equal(at(3)('Q'), 1);       // holds
  assert.equal(at(4)('Q'), 0);
  assert.equal(at(5)('Q'), 0);       // holds
  assert.equal(at(5)('Qn'), 1);
});

test('SR latch: S = R = 1 forces both outputs to 0; releasing both at once oscillates', () => {
  const nl = SQ.srLatch();
  const stim = [
    { t: 0, net: 'S', value: 1 }, { t: 0, net: 'R', value: 1 },
    { t: 20, net: 'S', value: 0 }, { t: 20, net: 'R', value: 0 },
  ];
  const run = simulate(nl, stim, { until: 60 });
  assert.equal(valueAt(run.history.Q, 19), 0);
  assert.equal(valueAt(run.history.Qn, 19), 0);
  assert.ok(SQ.isOscillating(run.history.Q, 60));
  // Releasing one at a time does not oscillate
  const calm = simulate(nl, [...stim.slice(0, 3), { t: 30, net: 'R', value: 0 }], { until: 60 });
  assert.ok(!SQ.isOscillating(calm.history.Q, 60));
  assert.equal(valueAt(calm.history.Q, 60), 0);
});

test('D latch is transparent while EN = 1 and holds while EN = 0', () => {
  const { at } = drive(SQ.dLatch(), [['D', 1], ['EN', 1], ['D', 0], ['D', 1], ['EN', 0], ['D', 0], ['D', 1], ['D', 0]]);
  assert.equal(at(2)('Q'), 0);
  assert.equal(at(3)('Q'), 1);
  assert.equal(at(5)('Q'), 1); // EN = 0, D = 0: holds 1
  assert.equal(at(7)('Q'), 1);
});

test('D flip-flop matches an edge-triggered model on random input sequences', () => {
  const rand = M.rng(42);
  for (let trial = 0; trial < 30; trial++) {
    const changes = [['D', 0], ['CLK', 0], ['CLK', 1], ['CLK', 0]]; // known starting value 0
    for (let k = 0; k < 40; k++) changes.push(rand() < 0.5 ? ['D', rand() < 0.5 ? 1 : 0] : ['CLK', rand() < 0.5 ? 1 : 0]);
    const { at } = drive(SQ.dFlipFlop(), changes);
    let d = 0, clk = 0, q = 0;
    changes.forEach(([net, v], i) => {
      if (net === 'D') d = v;
      if (net === 'CLK') { if (clk === 0 && v === 1) q = d; clk = v; }
      if (i >= 3) assert.equal(at(i)('Q'), q, `trial ${trial} step ${i}`);
    });
  }
});

// ---------- registers and counters ----------
test('ripple counter passes through wrong values before settling', () => {
  const s = SQ.rippleCountSteps(0b0111, 4, 2);
  assert.deepEqual(s.map(x => x.value), [0b0110, 0b0100, 0b0000, 0b1000]);
  assert.equal(s.at(-1).t, 8);
  for (let v = 0; v < 16; v++) assert.equal(SQ.rippleCountSteps(v, 4).at(-1).value, (v + 1) % 16);
});

test('sync counter, shift, ring and Johnson counters', () => {
  assert.equal(SQ.syncCount(9, 4, 'up', 10), 0);
  assert.equal(SQ.syncCount(0, 4, 'down', 10), 9);
  assert.equal(SQ.shift(0b1011, 4, 'left', 0), 0b0110);
  assert.equal(SQ.shift(0b1011, 4, 'right', 1), 0b1101);
  let v = 0b0001;
  for (let i = 0; i < 4; i++) v = SQ.rotate(v, 4);
  assert.equal(v, 0b0001);
  const seen = new Set();
  v = 0;
  for (let i = 0; i < 8; i++) { seen.add(v); v = SQ.johnson(v, 4); }
  assert.equal(seen.size, 8);
  assert.equal(v, 0);
});

// ---------- FSMs ----------
const moore101 = {
  type: 'moore', inputs: ['X'], outputs: ['Z'], start: 'A',
  states: [{ id: 'A', out: { Z: 0 } }, { id: 'B', out: { Z: 0 } }, { id: 'C', out: { Z: 0 } }, { id: 'D', out: { Z: 1 } }],
  transitions: [
    { from: 'A', to: 'B', cond: 'X' }, { from: 'A', to: 'A', cond: "X'" },
    { from: 'B', to: 'B', cond: 'X' }, { from: 'B', to: 'C', cond: "X'" },
    { from: 'C', to: 'D', cond: 'X' }, { from: 'C', to: 'A', cond: "X'" },
    { from: 'D', to: 'B', cond: 'X' }, { from: 'D', to: 'C', cond: "X'" },
  ],
};
const mealy101 = {
  type: 'mealy', inputs: ['X'], outputs: ['Z'], start: 'A',
  states: [{ id: 'A' }, { id: 'B' }, { id: 'C' }],
  transitions: [
    { from: 'A', to: 'B', cond: 'X' }, { from: 'A', to: 'A', cond: "X'" },
    { from: 'B', to: 'B', cond: 'X' }, { from: 'B', to: 'C', cond: "X'" },
    { from: 'C', to: 'B', cond: 'X', out: { Z: 1 } }, { from: 'C', to: 'A', cond: "X'" },
  ],
};

test('sequence detector checker accepts correct Moore and Mealy machines', () => {
  assert.ok(F.checkDetector(moore101).pass);
  assert.ok(F.checkDetector(mealy101).pass);
});

test('sequence detector checker rejects a non-overlapping machine with a counterexample', () => {
  const m = F.clone(moore101);
  m.transitions.find(t => t.from === 'D' && t.to === 'C').to = 'A'; // forgets the overlap
  const r = F.checkDetector(m);
  assert.equal(r.pass, false);
  assert.ok(r.counterexample.endsWith('101'));
  assert.equal(F.checkDetector(F.EXAMPLES.detector.machine).pass, false);
});

test('validate finds conflicts, gaps and bad conditions', () => {
  const m = F.clone(moore101);
  m.transitions.push({ from: 'A', to: 'C', cond: '1' });
  m.transitions.push({ from: 'B', to: 'A', cond: 'Q' });
  const p = F.validate(m);
  assert.ok(p.some(x => x.kind === 'conflict' && x.state === 'A'));
  assert.ok(p.some(x => x.kind === 'cond'));
  assert.ok(F.validate(F.EXAMPLES.traffic.machine).some(x => x.kind === 'gap'));
  for (const ex of Object.values(F.EXAMPLES)) assert.ok(!F.validate(ex.machine).some(x => x.kind !== 'gap'), ex.title);
});

test('vending machine vends at 15 cents and gives change', () => {
  const vm = F.EXAMPLES.vending.machine;
  const coins = s => [...s].map(c => ({ N: c === 'N' ? 1 : 0, D: c === 'D' ? 1 : 0 }));
  assert.deepEqual(F.run(vm, coins('NNN')).map(r => r.outputs.V), [0, 0, 1]);
  assert.deepEqual(F.run(vm, coins('DD')).map(r => [r.outputs.V, r.outputs.C]), [[0, 0], [1, 1]]);
  assert.equal(F.run(vm, coins('ND')).at(-1).outputs.V, 1);
});

test('bump-and-turn robot keeps moving around the arena for 400 ticks', () => {
  const fsm = F.EXAMPLES.robot.machine;
  let pose = RB.startPose(), state = fsm.start, stuck = 0, maxStuck = 0, bumps = 0;
  const visited = new Set();
  for (let k = 0; k < 400; k++) {
    const b = RB.bumpers(pose);
    if (b.L || b.R) bumps++;
    const r = F.step(fsm, state, b);
    const m = RB.move(pose, r.outputs);
    stuck = Math.hypot(m.pose.x - pose.x, m.pose.y - pose.y) < 0.5 && r.outputs.LF + r.outputs.RF === 2 ? stuck + 1 : 0;
    maxStuck = Math.max(maxStuck, stuck);
    pose = m.pose; state = r.next;
    visited.add(`${Math.floor(pose.x / 60)},${Math.floor(pose.y / 60)}`);
  }
  assert.ok(bumps > 3, 'it should hit things');
  assert.ok(maxStuck < 5, `pushed against a wall for ${maxStuck} ticks`);
  assert.ok(visited.size >= 8, `only visited ${visited.size} regions`);
});

// ---------- microcontroller ----------
test('register statements', () => {
  let regs = { DDRB: 0, PORTB: 0 };
  const btn = Array(8).fill(0);
  regs = M.execute('DDRB |= 0x0F;', regs, btn).regs;
  assert.equal(regs.DDRB, 0x0f);
  regs = M.execute('PORTB = (1 << 1) | _BV(3)', regs, btn).regs;
  assert.equal(regs.PORTB, 0b1010);
  regs = M.execute('PORTB &= ~(1<<1);', regs, btn).regs;
  assert.equal(regs.PORTB, 0b1000);
  regs = M.execute('PORTB ^= 0b1001', regs, btn).regs;
  assert.equal(regs.PORTB, 0b0001);
  assert.equal(M.execute('PINB & 0x01', regs, btn).value, 1);
  assert.throws(() => M.execute('PINB = 3', regs, btn), /read-only/);
  assert.throws(() => M.execute('PORTC = 3', regs, btn));
  assert.throws(() => M.execute('PORTB = (1 << 2', regs, btn));
});

test('pins: outputs read back, inputs float without a pull-up, buttons pull low', () => {
  const regs = { DDRB: 0b00000001, PORTB: 0b01000001 };
  const btn = Array(8).fill(0);
  let p = M.readPins(regs, btn);
  assert.equal(p.pin[0], 1);      // output driven high
  assert.equal(p.pin[6], 1);      // input with pull-up
  assert.equal(p.pin[5], 'X');    // input, no pull-up, nothing pressed
  btn[6] = 1;
  p = M.readPins(regs, btn);
  assert.equal(p.pin[6], 0);
});

test('PWM frequency and duty cycle', () => {
  const r = M.pwm({ fclk: 16e6, prescaler: 64, top: 249, ocr: 62 });
  assert.ok(Math.abs(r.freq - 1000) < 1e-9);
  assert.ok(Math.abs(r.duty - 0.252) < 1e-12); // AVR fast PWM: (OCR + 1) / (TOP + 1) = 63 / 250
  assert.equal(M.pwm({ fclk: 16e6, prescaler: 1, top: 255, ocr: 255 }).duty, 1); // OCR = TOP: always high
  assert.equal(M.pwm({ fclk: 16e6, prescaler: 1, top: 255, ocr: 0 }).duty, 1 / 256); // OCR = 0: one-tick pulse
  const slow = M.motorUnderPwm({ period: 0.02, duty: 0.25, tau: 0.05 });
  const fast = M.motorUnderPwm({ period: 0.001, duty: 0.25, tau: 0.05 });
  assert.ok(Math.abs(fast.mean - 0.25) < 0.01);
  assert.ok(fast.ripple < slow.ripple / 5);
});

test('debouncing the fixed test presses: which methods count exactly 10', () => {
  const { edges, presses, tEnd } = M.testPresses();
  assert.equal(presses, 10);
  assert.ok(M.countInterrupt(edges) > 20, 'raw interrupts see every bounce');
  assert.equal(M.countStable(edges, 3).count, 10);
  assert.ok(M.countStable(edges, 30).count < 10, 'a long stability window misses the short presses');
  assert.notEqual(M.countLockout(edges, 30).count, 10, 'lockout counts release bounce on long presses');
  assert.equal(M.countPolling(edges, 10, tEnd).count, 10);
  assert.ok(M.countPolling(edges, 40, tEnd).count < 10, 'slow polling misses short presses');
  assert.equal(M.schmitt(edges, { tau: 2, tEnd }).count, 10);
  assert.ok(M.schmitt(edges, { tau: 40, tEnd }).count < 10);
  // pressTimes agrees with the counters
  const params = { lockout: 30, stable: 3, poll: 10, tau: 2 };
  assert.equal(M.pressTimes('none', edges, params, tEnd).length, M.countInterrupt(edges));
  assert.equal(M.pressTimes('lockout', edges, params, tEnd).length, M.countLockout(edges, 30));
  for (const m of ['stable', 'polling', 'schmitt']) assert.ok(M.scorePresses(M.pressTimes(m, edges, params, tEnd), M.testPresses().plan).perfect, m);
});

test('no lockout time counts every press once, while it is held (the challenge relies on this)', () => {
  const { edges, plan, tEnd } = M.testPresses();
  for (let L = 0.5; L <= 400; L += 0.5) {
    assert.ok(!M.scorePresses(M.pressTimes('lockout', edges, { lockout: L }, tEnd), plan).perfect, `lockout ${L} ms passed`);
  }
  // ...while each of the other methods has a working range
  const works = (m, v) => M.scorePresses(M.pressTimes(m, edges, { stable: v, poll: v, tau: v }, tEnd), plan).perfect;
  assert.ok(works('stable', 5) && works('polling', 20) && works('schmitt', 5));
  assert.ok(!works('stable', 20) && !works('polling', 50) && !works('schmitt', 20));
});

// ---------- serial ----------
test('UART frame for "A" (0x41), 8N1 and 8E1', () => {
  assert.deepEqual(SR.uartFrame(0x41).map(b => b.v), [0, 1, 0, 0, 0, 0, 0, 1, 0, 1]);
  const e = SR.uartFrame(0x41, { parity: 'even' });
  assert.equal(e.find(b => b.label === 'parity').v, 0); // two 1s: even already
  assert.equal(SR.uartFrame(0x43, { parity: 'odd' }).find(b => b.label === 'parity').v, 0); // three 1s
});

test('UART receiver decodes every byte and tolerates about 5% clock mismatch for 8N1', () => {
  for (let b = 0; b < 256; b++) {
    const r = SR.uartReceive(SR.uartFrame(b), {}, 0);
    assert.equal(r.byte, b);
    assert.ok(!r.framingError);
  }
  const tol = SR.mismatchTolerance(0x55, {});
  assert.ok(tol > 0.045 && tol < 0.056, `tolerance ${tol}`);
  const bad = SR.uartReceive(SR.uartFrame(0x55), {}, 0.08);
  assert.ok(bad.framingError || bad.byte !== 0x55);
});

test('I2C: data on SDA is stable while SCL is high, except START and STOP', () => {
  const w = SR.i2cWrite(0x3c, 0xa5);
  // read SDA at each SCL rising edge
  const rises = w.SCL.filter((p, i) => i > 0 && p.v === 1).map(p => p.t);
  const bits = rises.slice(0, -1).map(t => valueAt(w.SDA, t + 0.5));
  assert.deepEqual(bits, w.bits.map(b => b.v));
  const addr = bits.slice(0, 7).reduce((a, b) => (a << 1) | b, 0);
  const data = bits.slice(9, 17).reduce((a, b) => (a << 1) | b, 0);
  assert.equal(addr, 0x3c); assert.equal(data, 0xa5);
  // SDA changes while SCL is high are exactly START (falling) and STOP (rising)
  const highChanges = w.SDA.slice(1).filter(p => valueAt(w.SCL, p.t) === 1 && valueAt(w.SCL, p.t - 0.01) === 1);
  assert.deepEqual(highChanges.map(p => p.v), [0, 1]);
});

test('SPI: every mode delivers the byte when sampled on its own edge', () => {
  for (let mode = 0; mode < 4; mode++) {
    const w = SR.spiTransfer(0xa7, 0x3c, mode);
    let mo = 0, mi = 0;
    for (const s of w.samples) { mo = (mo << 1) | valueAt(w.MOSI, s.t); mi = (mi << 1) | valueAt(w.MISO, s.t); }
    assert.equal(mo, 0xa7, `mode ${mode}`);
    assert.equal(mi, 0x3c, `mode ${mode}`);
    const rising = valueAt(w.SCK, w.samples[0].t) === 1;
    assert.equal(rising, mode === 0 || mode === 3, `mode ${mode} samples on the ${rising ? 'rising' : 'falling'} edge`);
    assert.equal(valueAt(w.SCK, 0), w.cpol);
  }
});

// ---------- ADC ----------
test('ADC quantization and SAR agree for random inputs', () => {
  const rand = M.rng(3);
  for (let i = 0; i < 2000; i++) {
    const v = rand() * 5;
    const q = A.quantize(v, 8, 5);
    assert.equal(A.sarSteps(v, 8, 5).code, q.code);
    assert.ok(q.error <= 0 && q.error > -A.lsb(8, 5));
  }
  assert.equal(A.quantize(2.3, 8, 5).code, 117);
  const wrong = A.sarWithDecisions(2.3, 8, 5, [true, false]); // MSB trial is 2.5 V > 2.3 V, so keeping it is wrong
  assert.equal(wrong.firstWrong, 0);
  assert.equal(A.sarWithDecisions(2.3, 8, 5, A.sarSteps(2.3, 8, 5).steps.map(s => s.keep)).code, 117);
  assert.ok(Math.abs(A.sqnrDb(8) - 49.92) < 1e-9);
});

test('a Mealy gap is reported with its outputs, and both coins at once are flagged', () => {
  const vm = F.EXAMPLES.vending.machine;
  const r = F.step(vm, 'S5', { N: 1, D: 1 });
  assert.equal(r.transition, null);
  assert.deepEqual(r.outputs, { V: 0, C: 0 });
  const gap = F.validate(vm).find(p => p.kind === 'gap' && p.msg.startsWith('S5, N=1 D=1'));
  assert.match(gap.msg, /every output is 0/);
});
