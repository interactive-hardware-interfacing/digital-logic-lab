// SPDX-License-Identifier: GPL-2.0-only
// Tab 1: binary, hex and two's complement.
import { h } from '../dom.js';
import { bitRow, segmented } from '../components.js';
import * as N from '../../engine/numbers.js';

const mask = w => 2 ** w - 1;

function register(name, value, width, set, full) {
  const bits = N.bitsFromInt(value, width);
  const put = b => set(N.toUnsigned(b));
  const weight = i => (i === width - 1 ? `−${2 ** i}` : String(2 ** i));
  const gaps = new Set();
  for (let i = 4; i < width; i += 4) gaps.add(i);
  const ascii = N.asciiOf(bits);
  return h('div', { class: 'panel grow' },
    h('h2', null, `Register ${name}`),
    bitRow(bits, {
      onToggle: i => { const b = [...bits]; b[i] ^= 1; put(b); },
      weightFor: weight,
      gapAfter: gaps,
      keyPrefix: `reg${name}`,
      classFor: i => (i === width - 1 ? 'sign' : null),
      small: width > 8,
    }),
    full && h('p', { class: 'hint' }, `Top-row numbers are the two's complement weights; the MSB counts −${2 ** (width - 1)}.`),
    h('div', { class: 'controls', style: { margin: '10px 0' } },
      h('button', { class: 'btn small', 'data-key': `${name}-inv`, onclick: () => put(bits.map(b => 1 - b)) }, 'Invert all'),
      h('button', { class: 'btn small', 'data-key': `${name}-neg`, onclick: () => put(N.negate(bits)) }, 'Negate (invert + 1)'),
      full && h('button', { class: 'btn small', 'data-key': `${name}-shl`, onclick: () => put(N.shiftLeft(bits)) }, 'Shift left'),
      full && h('button', { class: 'btn small', 'data-key': `${name}-shr`, onclick: () => put(N.shiftRightLogical(bits)) }, 'Shift right (logical)'),
      full && h('button', { class: 'btn small', 'data-key': `${name}-sar`, onclick: () => put(N.shiftRightArithmetic(bits)) }, 'Shift right (arithmetic)'),
      h('button', { class: 'btn small ghost', 'data-key': `${name}-clr`, onclick: () => set(0) }, 'Clear'),
      h('label', null, 'Set to',
        h('input', {
          type: 'number', style: { width: '90px' }, 'data-key': `${name}-set`,
          'aria-label': `Set register ${name} to a decimal value`,
          onchange: e => {
            const v = Number(e.target.value);
            if (Number.isInteger(v)) set(((v % 2 ** width) + 2 ** width) % 2 ** width);
          },
        }))),
    h('dl', { class: 'readout' },
      h('dt', null, 'Unsigned'), h('dd', null, String(N.toUnsigned(bits))),
      h('dt', null, "Signed (two's complement)"), h('dd', null, String(N.toSigned(bits))),
      h('dt', null, 'Hex'), h('dd', null, `0x${N.toHex(bits)}`),
      h('dt', null, 'Binary'), h('dd', null, N.toBinaryString(bits)),
      width === 8 && h('dt', null, 'ASCII'), width === 8 && h('dd', null, ascii ? `'${ascii}'` : '(not printable)')));
}

function adder(a, b, width) {
  const A = N.bitsFromInt(a, width), B = N.bitsFromInt(b, width);
  const r = N.addBits(A, B);
  const sa = N.toSigned(A), sb = N.toSigned(B), ss = N.toSigned(r.sum);
  const [lo, hi] = N.signedRange(width);
  const ua = N.toUnsigned(A), ub = N.toUnsigned(B), us = N.toUnsigned(r.sum);
  const flag = (name, on, title) => h('span', { class: ['flag', on && 'on'], title }, `${name}=${on}`);
  const zero = us === 0 ? 1 : 0;
  const neg = r.sum[width - 1];
  return h('div', { class: 'panel' },
    h('h2', null, 'A + B (one adder, two readings)'),
    h('div', { class: 'row' },
      h('div', null,
        h('div', { class: 'hint', style: { margin: '0 0 4px' } }, 'Carries'),
        bitRow(r.carries.slice(1), { small: true, labelFor: i => `c${i + 1}` }),
        h('div', { class: 'hint', style: { margin: '8px 0 4px' } }, 'Sum'),
        bitRow(r.sum, { small: true })),
      h('dl', { class: 'readout', style: { alignSelf: 'center' } },
        h('dt', null, 'Unsigned'), h('dd', null, `${ua} + ${ub} = ${us}${r.carryOut ? `  (true ${ua + ub} needs ${width + 1} bits)` : ''}`),
        h('dt', null, 'Signed'), h('dd', null, `${sa} + ${sb} = ${ss}${r.overflow ? `  (true ${sa + sb} is outside ${lo}…${hi})` : ''}`),
        h('dt', null, 'Flags'), h('dd', null,
          flag('C', r.carryOut, 'Carry out of the top bit: unsigned result too big'),
          flag('V', r.overflow, 'Signed overflow: carry into top bit XOR carry out'),
          flag('N', neg, 'Negative: top bit of the sum'),
          flag('Z', zero, 'Zero: every sum bit is 0')))),
    h('p', { class: 'hint' }, r.overflow
      ? 'Overflow: both inputs have the same sign but the sum does not. The signed answer is wrong.'
      : r.carryOut
        ? 'Carry out without overflow: the unsigned answer wrapped, but the signed answer is correct. Signed code ignores C.'
        : 'No carry and no overflow: both readings are correct.'));
}

export default {
  defaults: () => ({ width: 8, a: 0b00101010, b: 0b00001111 }),

  render(root, st, api) {
    const w = st.width;
    root.append(
      h('div', { class: 'controls' }, h('span', null, 'Register width'),
        segmented([[4, '4 bits'], [8, '8 bits'], [16, '16 bits']], w, nw => api.set({ width: nw, a: st.a & mask(nw), b: st.b & mask(nw) }), 'width')),
      h('div', { class: 'row' },
        register('A', st.a, w, v => api.set({ a: v }), true),
        register('B', st.b, w, v => api.set({ b: v }), false)),
      adder(st.a, st.b, w));
  },

  check(st) {
    if (st.width !== 8) return { pass: false, msg: 'Switch to 8 bits first.' };
    const A = N.bitsFromInt(st.a, 8), B = N.bitsFromInt(st.b, 8);
    const sa = N.toSigned(A), sb = N.toSigned(B);
    if (sa !== -42) return { pass: false, msg: `A reads ${sa} as signed. Hint: start from +42 and use Negate.` };
    const r = N.addBits(A, B);
    if (sb <= 0) return { pass: false, msg: 'A is −42. Now pick a positive B.' };
    if (!r.carryOut) return { pass: false, msg: `C is 0 with B = ${sb}. Try a larger B.` };
    if (r.overflow) return { pass: false, msg: 'V is set, so the signed answer is wrong.' };
    return { pass: true, msg: `−42 + ${sb} = ${sa + sb}. The adder carried out of bit 7, yet the signed result is right: C only matters for unsigned numbers.` };
  },

  csv(st) {
    const rows = [['register', 'binary', 'hex', 'unsigned', 'signed']];
    for (const [n, v] of [['A', st.a], ['B', st.b], ['A+B', (st.a + st.b) & mask(st.width)]]) {
      const b = N.bitsFromInt(v, st.width);
      rows.push([n, N.toBinaryString(b, 0), `0x${N.toHex(b)}`, N.toUnsigned(b), N.toSigned(b)]);
    }
    return rows.map(r => r.join(',')).join('\n') + '\n';
  },
};
