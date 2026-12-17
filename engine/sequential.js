// SPDX-License-Identifier: GPL-2.0-only
// Storage elements and clocked building blocks.
// Latches and the master-slave flip-flop are gate-level netlists, run on the event simulator in logic.js,
// so feedback, unknown power-up states and oscillation all come out of the gates themselves.
// Registers and counters are modelled at register level with a clock-to-Q delay.

const gate = (id, type, ins, out, delay = 1) => ({ id, type, in: ins, out, delay });

// Cross-coupled NOR latch. S sets Q, R resets it.
export function srLatch(delay = 1) {
  return {
    inputs: ['S', 'R'],
    outputs: ['Q', 'Qn'],
    gates: [gate('nor1', 'NOR', ['R', 'Qn'], 'Q', delay), gate('nor2', 'NOR', ['S', 'Q'], 'Qn', delay)],
  };
}

// Gated D latch from NAND gates: transparent while EN = 1, holds while EN = 0.
function dLatchGates(p, d, en, q, qn, delay) {
  return [
    gate(`${p}inv`, 'NOT', [d], `${p}nD`, delay),
    gate(`${p}s`, 'NAND', [d, en], `${p}Sn`, delay),
    gate(`${p}r`, 'NAND', [`${p}nD`, en], `${p}Rn`, delay),
    gate(`${p}q`, 'NAND', [`${p}Sn`, qn], q, delay),
    gate(`${p}qn`, 'NAND', [`${p}Rn`, q], qn, delay),
  ];
}

export function dLatch(delay = 1) {
  return { inputs: ['D', 'EN'], outputs: ['Q', 'Qn'], gates: dLatchGates('', 'D', 'EN', 'Q', 'Qn', delay) };
}

// Positive-edge D flip-flop: a master latch open while CLK = 0 feeds a slave latch open while CLK = 1.
export function dFlipFlop(delay = 1) {
  return {
    inputs: ['D', 'CLK'],
    outputs: ['Q', 'Qn'],
    gates: [
      gate('clkinv', 'NOT', ['CLK'], 'nCLK', delay),
      ...dLatchGates('m_', 'D', 'nCLK', 'M', 'Mn', delay),
      ...dLatchGates('s_', 'M', 'CLK', 'Q', 'Qn', delay),
    ],
  };
}

// Does a net oscillate at the end of a run? (It toggles at least `n` times in the last `window` time units.)
export function isOscillating(hist, until, window = 12, n = 4) {
  return hist.filter(p => p.t > until - window && p.t <= until).length >= n;
}

// ---------- Register-level blocks ----------
const mask = w => (1 << w) - 1;

// One clock edge of a synchronous counter. mode: 'up' | 'down'; modulus: counts 0..modulus-1.
export function syncCount(value, width, mode = 'up', modulus = 1 << width) {
  const m = Math.min(modulus, 1 << width);
  return mode === 'down' ? (value - 1 + m) % m : (value + 1) % m;
}

// One clock edge of a ripple (asynchronous) up counter made of toggle flip-flops.
// Bit 0 toggles tcq after the clock; each later bit toggles tcq after the bit before it falls.
// Returns the sequence of values the outputs pass through, with times.
export function rippleCountSteps(value, width, tcq = 2) {
  const steps = [];
  let v = value;
  let t = 0;
  for (let i = 0; i < width; i++) {
    t += tcq;
    const was = (v >> i) & 1;
    v = (v ^ (1 << i)) & mask(width);
    steps.push({ t, value: v, bit: i });
    if (was === 0) break; // this bit rose: no falling edge, the ripple stops here
  }
  return steps;
}

// Shift register: shift right (toward bit 0) or left, bringing `serialIn` into the vacated end.
export function shift(value, width, dir = 'left', serialIn = 0) {
  if (dir === 'left') return ((value << 1) | serialIn) & mask(width);
  return (value >> 1) | (serialIn << (width - 1));
}

// Ring counter: the bit shifted out comes back in at the other end.
export function rotate(value, width, dir = 'left') {
  const out = dir === 'left' ? (value >> (width - 1)) & 1 : value & 1;
  return shift(value, width, dir, out);
}

// Johnson (twisted ring) counter: the inverted bit shifted out comes back in.
export function johnson(value, width) {
  const out = (value >> (width - 1)) & 1;
  return shift(value, width, 'left', 1 - out);
}
