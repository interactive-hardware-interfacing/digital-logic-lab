// SPDX-License-Identifier: GPL-2.0-only
// Number representation: unsigned / two's complement / hex, fixed point, IEEE-754.
// Pure functions, no DOM. Bits are arrays of 0/1 with index 0 = LSB.

export function bitsFromInt(value, width) {
  const bits = [];
  let v = BigInt.asUintN(width, BigInt(value));
  for (let i = 0; i < width; i++) { bits.push(Number(v & 1n)); v >>= 1n; }
  return bits;
}

export function toUnsigned(bits) {
  let v = 0n;
  for (let i = bits.length - 1; i >= 0; i--) v = (v << 1n) | BigInt(bits[i]);
  return Number(v);
}

export function toSigned(bits) {
  const u = toUnsigned(bits);
  const w = bits.length;
  return bits[w - 1] ? u - 2 ** w : u;
}

export function toHex(bits) {
  const digits = Math.ceil(bits.length / 4);
  return toUnsigned(bits).toString(16).toUpperCase().padStart(digits, '0');
}

export function toBinaryString(bits, group = 4) {
  let s = '';
  for (let i = bits.length - 1; i >= 0; i--) {
    s += bits[i];
    if (group && i % group === 0 && i !== 0) s += ' ';
  }
  return s;
}

export function signedRange(width) { return [-(2 ** (width - 1)), 2 ** (width - 1) - 1]; }
export function unsignedRange(width) { return [0, 2 ** width - 1]; }

// Two's complement negation, shown as the classroom recipe: invert then add 1.
export function negate(bits) {
  const inv = bits.map(b => 1 - b);
  return addBits(inv, bitsFromInt(1, bits.length)).sum;
}

// Ripple addition with per-bit carries, plus the C (unsigned carry-out) and V (signed overflow) flags.
export function addBits(a, b, cin = 0) {
  const w = a.length;
  const sum = [];
  const carries = [cin];
  let c = cin;
  for (let i = 0; i < w; i++) {
    const s = a[i] ^ b[i] ^ c;
    c = (a[i] & b[i]) | (a[i] & c) | (b[i] & c);
    sum.push(s);
    carries.push(c);
  }
  const carryOut = c;
  const overflow = carries[w] ^ carries[w - 1];
  return { sum, carries, carryOut, overflow };
}

export function shiftLeft(bits) { return [0, ...bits.slice(0, -1)]; }
export function shiftRightLogical(bits) { return [...bits.slice(1), 0]; }
export function shiftRightArithmetic(bits) { return [...bits.slice(1), bits[bits.length - 1]]; }

export function asciiOf(bits) {
  if (bits.length !== 8) return null;
  const u = toUnsigned(bits);
  if (u >= 32 && u < 127) return String.fromCharCode(u);
  return null;
}

// ---------- Fixed point (signed Qm.n, two's complement) ----------
// totalBits includes the sign bit; fracBits = n.
export function fixedQuantize(x, totalBits, fracBits, mode = 'round') {
  const scale = 2 ** fracBits;
  const [lo, hi] = signedRange(totalBits);
  // Round to nearest, ties to even (the IEEE-754 default), so +x and -x round to mirror images.
  // (Math.round sends every tie toward +infinity: 0.5 -> 1 but -0.5 -> -0.) "+ 0" turns -0 into 0.
  let q = (mode === 'truncate' ? Math.floor(x * scale) : roundHalfEven(x * scale)) + 0;
  let saturated = false;
  if (q > hi) { q = hi; saturated = true; }
  if (q < lo) { q = lo; saturated = true; }
  const value = q / scale;
  return { raw: q, bits: bitsFromInt(q, totalBits), value, error: value - x, saturated, step: 1 / scale };
}

export function fixedFromBits(bits, fracBits) { return toSigned(bits) / 2 ** fracBits; }

// ---------- IEEE-754 ----------
export const FORMATS = {
  half: { total: 16, exp: 5, frac: 10, bias: 15 },
  single: { total: 32, exp: 8, frac: 23, bias: 127 },
};

// Decode any IEEE-754 binary format from its bit array (index 0 = LSB).
export function floatDecode(bits, fmt) {
  const f = typeof fmt === 'string' ? FORMATS[fmt] : fmt;
  const fracBits = bits.slice(0, f.frac);
  const expBits = bits.slice(f.frac, f.frac + f.exp);
  const sign = bits[f.total - 1];
  const e = toUnsigned(expBits);
  const m = toUnsigned(fracBits);
  const maxE = 2 ** f.exp - 1;
  let kind, value;
  if (e === maxE) {
    kind = m === 0 ? 'infinity' : 'nan';
    value = m === 0 ? (sign ? -Infinity : Infinity) : NaN;
  } else if (e === 0) {
    kind = m === 0 ? 'zero' : 'subnormal';
    value = (sign ? -1 : 1) * (m / 2 ** f.frac) * 2 ** (1 - f.bias);
  } else {
    kind = 'normal';
    value = (sign ? -1 : 1) * (1 + m / 2 ** f.frac) * 2 ** (e - f.bias);
  }
  const unbiased = kind === 'normal' ? e - f.bias : kind === 'subnormal' ? 1 - f.bias : null;
  return { sign, exponentField: e, mantissaField: m, unbiased, kind, value };
}

// Encode a JS number to the nearest representable value (round half to even).
export function floatEncode(x, fmt) {
  const f = typeof fmt === 'string' ? FORMATS[fmt] : fmt;
  if (f.total === 32) {
    const dv = new DataView(new ArrayBuffer(4));
    dv.setFloat32(0, x);
    return bitsFromInt(dv.getUint32(0), 32);
  }
  return encodeGeneric(x, f);
}

function encodeGeneric(x, f) {
  const maxE = 2 ** f.exp - 1;
  const pack = (s, e, m) => bitsFromInt((BigInt(s) << BigInt(f.total - 1)) | (BigInt(e) << BigInt(f.frac)) | BigInt(m), f.total);
  if (Number.isNaN(x)) return pack(0, maxE, 1 << (f.frac - 1));
  const s = (x < 0 || Object.is(x, -0)) ? 1 : 0;
  let a = Math.abs(x);
  if (a === Infinity) return pack(s, maxE, 0);
  if (a === 0) return pack(s, 0, 0);
  // Work in units of the smallest subnormal step: q = a / 2^(1-bias-frac)
  const minExp = 1 - f.bias;
  let e = Math.floor(Math.log2(a));
  if (2 ** e > a) e -= 1;
  if (2 ** (e + 1) <= a) e += 1;
  if (e < minExp) {
    const m = roundHalfEven(a / 2 ** (minExp - f.frac));
    if (m >= 2 ** f.frac) return pack(s, 1, 0); // rounded up into the normal range
    return pack(s, 0, m);
  }
  let m = roundHalfEven((a / 2 ** e - 1) * 2 ** f.frac);
  if (m >= 2 ** f.frac) { m = 0; e += 1; }
  const field = e + f.bias;
  if (field >= maxE) return pack(s, maxE, 0); // overflow to infinity
  return pack(s, field, m);
}

function roundHalfEven(v) {
  const fl = Math.floor(v);
  const d = v - fl;
  if (d > 0.5) return fl + 1;
  if (d < 0.5) return fl;
  return fl % 2 === 0 ? fl : fl + 1;
}

export function floatLandmarks(fmt) {
  const f = typeof fmt === 'string' ? FORMATS[fmt] : fmt;
  return {
    maxNormal: (2 - 2 ** -f.frac) * 2 ** (2 ** f.exp - 2 - f.bias),
    minNormal: 2 ** (1 - f.bias),
    minSubnormal: 2 ** (1 - f.bias - f.frac),
    epsilon: 2 ** -f.frac,
  };
}
