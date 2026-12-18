// SPDX-License-Identifier: GPL-2.0-only
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../engine/circuit.js';
import { X } from '../engine/logic.js';

// Build a circuit from a task's starter plus extra parts and wires given by label/id.
function build(taskId, parts, wires) {
  const s = K.taskStarter(taskId);
  const comps = [...s.comps];
  parts.forEach(([id, type]) => comps.push({ id, type, x: 0, y: 0 }));
  const idOf = name => (comps.find(c => c.id === name) || comps.find(c => c.label === name)).id;
  return { comps, wires: wires.map(([a, ao, b, bi]) => ({ from: [idOf(a), ao], to: [idOf(b), bi] })) };
}

test('XOR from four NANDs passes; using a real XOR is refused', () => {
  const c = build('xorNand', [['n1', 'NAND'], ['n2', 'NAND'], ['n3', 'NAND'], ['n4', 'NAND']], [
    ['A', 0, 'n1', 0], ['B', 0, 'n1', 1],
    ['A', 0, 'n2', 0], ['n1', 0, 'n2', 1],
    ['B', 0, 'n3', 0], ['n1', 0, 'n3', 1],
    ['n2', 0, 'n4', 0], ['n3', 0, 'n4', 1],
    ['n4', 0, 'Y', 0],
  ]);
  const r = K.checkTask('xorNand', c);
  assert.ok(r.pass, r.msg);
  assert.match(r.msg, /the minimum/);
  const cheat = build('xorNand', [['x', 'XOR']], [['A', 0, 'x', 0], ['B', 0, 'x', 1], ['x', 0, 'Y', 0]]);
  assert.match(K.checkTask('xorNand', cheat).msg, /only NAND/);
});

test('half adder, mux and majority: right and wrong circuits', () => {
  const ha = build('halfAdder', [['x', 'XOR'], ['a', 'AND']], [['A', 0, 'x', 0], ['B', 0, 'x', 1], ['A', 0, 'a', 0], ['B', 0, 'a', 1], ['x', 0, 'S', 0], ['a', 0, 'C', 0]]);
  assert.ok(K.checkTask('halfAdder', ha).pass);
  const swapped = build('halfAdder', [['x', 'XOR'], ['a', 'AND']], [['A', 0, 'x', 0], ['B', 0, 'x', 1], ['A', 0, 'a', 0], ['B', 0, 'a', 1], ['x', 0, 'C', 0], ['a', 0, 'S', 0]]);
  const r = K.checkTask('halfAdder', swapped);
  assert.equal(r.pass, false);
  assert.match(r.msg, /row\(s\) differ/);

  const mux = build('mux2', [['n', 'NOT'], ['a1', 'AND'], ['a2', 'AND'], ['o', 'OR']], [
    ['S', 0, 'n', 0], ['A', 0, 'a1', 0], ['n', 0, 'a1', 1], ['B', 0, 'a2', 0], ['S', 0, 'a2', 1], ['a1', 0, 'o', 0], ['a2', 0, 'o', 1], ['o', 0, 'Y', 0],
  ]);
  assert.ok(K.checkTask('mux2', mux).pass, K.checkTask('mux2', mux).msg);

  const maj = build('majority', [['g1', 'AND'], ['g2', 'AND'], ['g3', 'AND'], ['o1', 'OR'], ['o2', 'OR']], [
    ['A', 0, 'g1', 0], ['B', 0, 'g1', 1], ['A', 0, 'g2', 0], ['C', 0, 'g2', 1], ['B', 0, 'g3', 0], ['C', 0, 'g3', 1],
    ['g1', 0, 'o1', 0], ['g2', 0, 'o1', 1], ['o1', 0, 'o2', 0], ['g3', 0, 'o2', 1], ['o2', 0, 'Y', 0],
  ]);
  assert.ok(K.checkTask('majority', maj).pass);
});

test('SR latch from two NORs remembers; a single NOR does not', () => {
  const latch = build('srLatch', [['n1', 'NOR'], ['n2', 'NOR']], [
    ['R', 0, 'n1', 0], ['n2', 0, 'n1', 1], ['S', 0, 'n2', 0], ['n1', 0, 'n2', 1], ['n1', 0, 'Q', 0],
  ]);
  const r = K.checkTask('srLatch', latch);
  assert.ok(r.pass, r.msg);
  const noMemory = build('srLatch', [['n1', 'NOR'], ['inv', 'NOR']], [['R', 0, 'n1', 0], ['S', 0, 'inv', 0], ['S', 0, 'inv', 1], ['inv', 0, 'n1', 1], ['n1', 0, 'Q', 0]]);
  assert.equal(K.checkTask('srLatch', noMemory).pass, false);
});

test('clock divider: Q\' (or NOT Q) fed back to D toggles; Q fed straight back does not', () => {
  const div = build('divider', [['f', 'DFF']], [['CLK', 0, 'f', 1], ['f', 1, 'f', 0], ['f', 0, 'Q', 0]]);
  const r = K.checkTask('divider', div);
  assert.ok(r.pass, r.msg);
  assert.match(r.msg, /the minimum/);
  const withNot = build('divider', [['f', 'DFF'], ['n', 'NOT']], [['CLK', 0, 'f', 1], ['f', 0, 'n', 0], ['n', 0, 'f', 0], ['f', 0, 'Q', 0]]);
  assert.ok(K.checkTask('divider', withNot).pass);
  const stuck = build('divider', [['f', 'DFF']], [['CLK', 0, 'f', 1], ['f', 0, 'f', 0], ['f', 0, 'Q', 0]]);
  assert.match(K.checkTask('divider', stuck).msg, /change on every pulse/);
});

test('a loop that is never set stays X; floating inputs read X', () => {
  const ring = { comps: [{ id: 'n', type: 'NOT' }, { id: 'l', type: 'LED' }], wires: [{ from: ['n', 0], to: ['n', 0] }, { from: ['n', 0], to: ['l', 0] }] };
  const sim = K.settle(ring);
  assert.equal(sim.leds.l, X);
  assert.ok(K.stuckUnknown(ring, sim));
  const led = { comps: [{ id: 'l', type: 'LED' }], wires: [] };
  assert.equal(K.settle(led).leds.l, X);
  assert.deepEqual(K.floatingInputs(led).map(f => f.id), ['l']);
  assert.ok(K.hasFeedback(ring));
  assert.equal(K.hasFeedback({ comps: [{ id: 's', type: 'SW' }, { id: 'l', type: 'LED' }], wires: [{ from: ['s', 0], to: ['l', 0] }] }), false);
});

test('flip-flop captures D only on a rising clock edge', () => {
  const comps = [{ id: 'd', type: 'SW', value: 1 }, { id: 'k', type: 'CLK', value: 0 }, { id: 'f', type: 'DFF' }, { id: 'q', type: 'LED' }];
  const c = { comps, wires: [{ from: ['d', 0], to: ['f', 0] }, { from: ['k', 0], to: ['f', 1] }, { from: ['f', 0], to: ['q', 0] }] };
  let sim = K.settle(c);
  assert.equal(sim.leds.q, 0, 'flip-flops power up at 0');
  comps[1].value = 1; sim = K.settle(c, sim);
  assert.equal(sim.leds.q, 1);
  comps[0].value = 0; sim = K.settle(c, sim);
  assert.equal(sim.leds.q, 1, 'D changed while CLK high: Q holds');
  comps[1].value = 0; sim = K.settle(c, sim);
  comps[1].value = 1; sim = K.settle(c, sim);
  assert.equal(sim.leds.q, 0);
});

test('validWire rejects a second driver on an input', () => {
  const c = build('halfAdder', [['x', 'XOR']], [['A', 0, 'x', 0]]);
  const w = { from: [c.comps[1].id, 0], to: ['x', 0] };
  assert.match(K.validWire({ ...c, wires: [...c.wires, w] }, w), /already connected/);
});

// A NOR SR latch. `order` sets which NOR gate the sandbox lists first.
function norLatch(order) {
  const g = { n1: { id: 'n1', type: 'NOR' }, n2: { id: 'n2', type: 'NOR' } };
  const comps = [{ id: 'r', type: 'SW', value: 0 }, { id: 's', type: 'SW', value: 1 }, g[order[0]], g[order[1]], { id: 'q', type: 'LED' }];
  const wires = [
    { from: ['r', 0], to: ['n1', 0] }, { from: ['n2', 0], to: ['n1', 1] },
    { from: ['s', 0], to: ['n2', 0] }, { from: ['n1', 0], to: ['n2', 1] }, { from: ['n1', 0], to: ['q', 0] },
  ];
  return { comps, wires };
}

test('a latch released from S = R = 1 is a race: X, whatever the gate order', () => {
  for (const order of [['n1', 'n2'], ['n2', 'n1']]) {
    const c = norLatch(order);
    let sim = K.settle(c);
    assert.equal(sim.leds.q, 1, 'set');
    assert.deepEqual(sim.race, []);
    c.comps[0].value = 1; sim = K.settle(c, sim); // S = R = 1: both outputs 0
    assert.equal(sim.leds.q, 0);
    c.comps[0].value = 0; c.comps[1].value = 0; sim = K.settle(c, sim); // release both at once
    assert.equal(sim.leds.q, X, `order ${order}`);
    assert.ok(sim.race.length > 0);
    assert.equal(sim.oscillating, false);
  }
});

test('an ordinary set, hold and reset of the latch is not a race', () => {
  for (const order of [['n1', 'n2'], ['n2', 'n1']]) {
    const c = norLatch(order);
    let sim = K.settle(c);
    c.comps[1].value = 0; sim = K.settle(c, sim);
    assert.equal(sim.leds.q, 1, 'holds after S is released');
    c.comps[0].value = 1; sim = K.settle(c, sim);
    assert.equal(sim.leds.q, 0, 'reset');
    c.comps[0].value = 0; sim = K.settle(c, sim);
    assert.equal(sim.leds.q, 0, 'holds after R is released');
    assert.deepEqual(sim.race, []);
  }
});
