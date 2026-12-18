// SPDX-License-Identifier: GPL-2.0-only
// Prints the engine's answers for a fixed, seeded set of inputs as JSON, for check.py to compare
// with independent references (NumPy and brute-force search in Python).
//   node tests/reference/engine-dump.mjs [seed]
import * as N from '../../engine/numbers.js';
import * as K from '../../engine/kmap.js';

let seed = Number(process.argv[2] ?? 20270111) >>> 0;
const rand = () => { // mulberry32: small, seeded, the same on every machine
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---- half precision: random magnitudes across the whole range, plus ties and edges ----
const halfIn = [];
for (let i = 0; i < 100000; i++) halfIn.push((rand() < 0.5 ? -1 : 1) * rand() * 2 ** (Math.floor(rand() * 44) - 26));
for (let k = -25; k <= 16; k++) {
  for (const f of [1, 1.5, 1 + 2 ** -11, 1 + 3 * 2 ** -11, 2 - 2 ** -11, 2 - 2 ** -12]) halfIn.push(f * 2 ** k, -f * 2 ** k);
}
halfIn.push(0, 65504, 65519.99, 65520, 65536, 2 ** -24, 2 ** -25, 1.5 * 2 ** -25, 0.1, 1e-9, 1e9);
const half = halfIn.map(x => N.toUnsigned(N.floatEncode(x, 'half')));

// ---- fixed point: random values and exact ties, several formats ----
const fixedIn = [];
for (let i = 0; i < 20000; i++) {
  const total = 4 + Math.floor(rand() * 13), frac = Math.floor(rand() * total);
  const step = 2 ** -frac;
  const x = rand() < 0.5
    ? (rand() * 2 - 1) * 2 ** (total - frac)
    : (Math.floor((rand() * 2 - 1) * 2 ** (total - 1)) + 0.5) * step; // an exact tie
  fixedIn.push([x, total, frac]);
}
const fixed = fixedIn.map(([x, t, f]) => { const q = N.fixedQuantize(x, t, f); return [q.raw, q.saturated]; });

// ---- K-maps: random 2- to 4-variable functions, with and without don't-cares ----
const kmapIn = [];
for (let i = 0; i < 2000; i++) {
  const n = 2 + Math.floor(rand() * 3), p1 = 0.2 + 0.6 * rand(), px = rand() < 0.5 ? 0 : 0.3 * rand();
  kmapIn.push([n, Array.from({ length: 2 ** n }, () => { const u = rand(); return u < px ? 'X' : u < px + (1 - px) * p1 ? 1 : 0; })]);
}
const kmap = kmapIn.map(([n, fn]) => {
  const m = K.minimizeSOP(fn, n);
  return { terms: m.terms.length, literals: m.terms.reduce((s, t) => s + K.literalCount(t, n), 0), cover: m.terms };
});

process.stdout.write(JSON.stringify({ halfIn, half, fixedIn, fixed, kmapIn, kmap }));
