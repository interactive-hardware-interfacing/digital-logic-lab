// SPDX-License-Identifier: GPL-2.0-only
// Tab 2: IEEE-754 half/single and signed fixed point.
import { h, s } from '../dom.js';
import { bitRow, segmented } from '../components.js';
import * as N from '../../engine/numbers.js';

// Exact decimal expansion of a double (every IEEE-754 value is a finite binary fraction).
export function exactDecimal(x) {
  if (Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  if (x === 0) return Object.is(x, -0) ? '−0' : '0';
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, x);
  const hi = dv.getUint32(0), lo = dv.getUint32(4);
  const sign = hi >>> 31 ? '−' : '';
  const ef = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let e;
  if (ef === 0) e = -1074; else { mant |= 1n << 52n; e = ef - 1075; }
  if (e >= 0) return sign + (mant << BigInt(e)).toString();
  const k = -e;
  const digits = (mant * 5n ** BigInt(k)).toString().padStart(k + 1, '0');
  const int = digits.slice(0, digits.length - k);
  const frac = digits.slice(digits.length - k).replace(/0+$/, '');
  return sign + int + (frac ? `.${frac}` : '');
}

const short = v => (Number.isNaN(v) ? 'NaN' : !Number.isFinite(v) ? (v > 0 ? '∞' : '−∞') : Number(v.toPrecision(8)).toString().replace('-', '−'));
const sci = v => (v === 0 || !Number.isFinite(v) ? short(v) : v.toExponential(4).replace('-', '−'));

function floatPanel(st, api) {
  const fmtName = st.mode;
  const f = N.FORMATS[fmtName];
  const raw = fmtName === 'half' ? st.half : st.single;
  const bits = N.bitsFromInt(raw, f.total);
  const d = N.floatDecode(bits, f);
  const setRaw = (v, extra = {}, viaJump = false) => {
    const patch = fmtName === 'half' ? { half: v } : { single: v };
    if (fmtName === 'half' && v === 0x0400 && !viaJump) patch.seenMinNormal = true;
    api.set({ ...patch, ...extra });
  };
  const cls = i => (i === f.total - 1 ? 'sign' : i >= f.frac ? 'exp' : 'frac');
  const label = i => (i === f.total - 1 ? 's' : i >= f.frac ? `e${i - f.frac}` : `m${i}`);

  // Neighbours: step the magnitude pattern by one.
  const magMask = 2 ** (f.total - 1) - 1;
  const mag = raw % 2 ** (f.total - 1);
  let spacing = null;
  if (d.kind !== 'nan' && d.kind !== 'infinity' && mag < magMask) {
    const up = N.floatDecode(N.bitsFromInt(mag + 1, f.total), f).value;
    const here = N.floatDecode(N.bitsFromInt(mag, f.total), f).value;
    spacing = up - here;
  }
  const eBits = bits.slice(f.frac, f.frac + f.exp).reverse().join('');
  const mBits = bits.slice(0, f.frac).reverse().join('');
  const lead = d.kind === 'subnormal' || d.kind === 'zero' ? '0' : '1';
  const formula = d.kind === 'normal' || d.kind === 'subnormal'
    ? `(−1)^${d.sign} × ${lead}.${mBits}₂ × 2^(${d.kind === 'normal' ? `${d.exponentField} − ${f.bias}` : `1 − ${f.bias}`})`
    : d.kind === 'zero' ? 'exponent and mantissa fields are all 0' : d.kind === 'infinity' ? 'exponent all 1s, mantissa 0' : 'exponent all 1s, mantissa ≠ 0';

  const L = N.floatLandmarks(f);
  const land = [
    ['0', 0], ['1', 1], ['−2', -2], ['0.1', 0.1], ['max normal', L.maxNormal], ['min normal', L.minNormal],
    ['min subnormal', L.minSubnormal], ['∞', Infinity], ['NaN', NaN],
  ];
  const entryVal = st.entry.trim() === '' ? null : Number(st.entry.replace('−', '-'));
  let entryInfo = null;
  if (entryVal !== null && !Number.isNaN(entryVal)) {
    const stored = N.floatDecode(N.floatEncode(entryVal, f), f).value;
    const err = stored - entryVal;
    entryInfo = h('dl', { class: 'readout', style: { marginTop: '8px' } },
      h('dt', null, 'You typed'), h('dd', null, st.entry),
      h('dt', null, 'Stored as'), h('dd', null, exactDecimal(stored)),
      h('dt', null, 'Error'), h('dd', null, Number.isFinite(err) ? `${sci(err)}  (relative ${entryVal ? sci(Math.abs(err / entryVal)) : '—'})` : 'overflowed to ∞'));
  } else if (entryVal !== null) {
    entryInfo = h('p', { class: 'err' }, 'Not a number.');
  }

  return [
    h('div', { class: 'panel' },
      h('h2', null, `${fmtName === 'half' ? 'Half' : 'Single'} precision: ${f.total} bits`),
      bitRow(bits, {
        onToggle: i => { const b = [...bits]; b[i] ^= 1; setRaw(N.toUnsigned(b)); },
        classFor: cls, labelFor: label, gapAfter: new Set([f.total - 1, f.frac]), small: f.total > 16, keyPrefix: 'fb',
      }),
      h('div', { class: 'legend' },
        h('span', null, h('i', { style: { background: 'var(--sign)' } }), 'sign (1 bit)'),
        h('span', null, h('i', { style: { background: 'var(--exp)' } }), `exponent (${f.exp} bits, bias ${f.bias})`),
        h('span', null, h('i', { style: { background: 'var(--frac)' } }), `mantissa (${f.frac} bits)`)),
      h('div', { class: 'controls', style: { marginTop: '10px' } },
        h('span', { class: 'hint', style: { margin: 0 } }, 'Jump to:'),
        land.map(([name, v]) => h('button', {
          class: 'btn small', 'data-key': `land-${name}`,
          onclick: () => setRaw(N.toUnsigned(N.floatEncode(v, f)), {}, true),
        }, name))),
      h('dl', { class: 'readout', style: { marginTop: '12px' } },
        h('dt', null, 'Kind'), h('dd', null, d.kind),
        h('dt', null, 'Sign'), h('dd', null, `${d.sign} (${d.sign ? 'negative' : 'positive'})`),
        h('dt', null, 'Exponent field'), h('dd', null, `${eBits}₂ = ${d.exponentField}${d.unbiased !== null ? `  →  2^${d.unbiased}` : ''}`),
        h('dt', null, 'Mantissa field'), h('dd', null, `${mBits}₂ = ${d.mantissaField} / 2^${f.frac}`),
        h('dt', null, 'Formula'), h('dd', null, formula),
        h('dt', null, 'Value'), h('dd', null, short(d.value)),
        h('dt', null, 'Exact'), h('dd', { style: { wordBreak: 'break-all' } }, exactDecimal(d.value)),
        h('dt', null, 'Gap to next value'), h('dd', null, spacing === null ? '—' : sci(spacing)))),
    h('div', { class: 'panel' },
      h('h2', null, 'Type a decimal number'),
      h('div', { class: 'controls' },
        h('input', {
          type: 'text', class: 'expr', value: st.entry, placeholder: 'e.g. 0.1 or 3.14159', 'data-key': 'entry',
          'aria-label': 'Decimal number to store',
          oninput: e => api.set({ entry: e.target.value }),
          onkeydown: e => { if (e.key === 'Enter') e.target.blur(); },
        }),
        h('button', {
          class: 'btn primary', 'data-key': 'store',
          disabled: entryVal === null || Number.isNaN(entryVal),
          onclick: () => setRaw(N.toUnsigned(N.floatEncode(entryVal, f)), fmtName === 'half' && entryVal === 0.1 ? { seenTenth: true } : {}),
        }, 'Store in the bits above')),
      entryInfo,
      h('p', { class: 'hint' }, 'Rounding is to the nearest representable value, ties to even, as in real hardware.')),
  ];
}

function fixedPanel(st, api) {
  const { total, frac, x } = st.fx;
  const setFx = p => api.set({ fx: { ...st.fx, ...p } });
  const q = N.fixedQuantize(x, total, frac);
  const intBits = total - 1 - frac;
  const [lo, hi] = N.signedRange(total).map(v => v / 2 ** frac);

  // Staircase plot, zoomed to about 8 steps either side of x so the steps are visible.
  const W = 520, H = 260, pad = 34;
  const span = 8 * q.step;
  const cx = Math.min(hi, Math.max(lo, x));
  const vlo = Math.max(lo - q.step, cx - span), vhi = Math.min(hi + q.step, cx + span);
  const X0 = v => pad + ((v - vlo) / (vhi - vlo)) * (W - 2 * pad);
  const Y0 = v => H - pad - ((v - vlo) / (vhi - vlo)) * (H - 2 * pad);
  let d = '';
  const samples = 800;
  for (let i = 0; i <= samples; i++) {
    const xv = vlo + ((vhi - vlo) * i) / samples;
    const yv = Math.min(vhi, Math.max(vlo, N.fixedQuantize(xv, total, frac).value));
    d += `${i ? 'L' : 'M'}${X0(xv).toFixed(1)} ${Y0(yv).toFixed(1)}`;
  }
  const plot = s('svg', { class: 'schem', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Quantization staircase near x' },
    s('rect', { x: pad, y: pad, width: W - 2 * pad, height: H - 2 * pad, fill: 'none', stroke: 'var(--line)' }),
    s('line', { x1: X0(vlo), y1: Y0(vlo), x2: X0(vhi), y2: Y0(vhi), stroke: 'var(--muted)', 'stroke-dasharray': '4 4' }),
    s('path', { d, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }),
    s('line', { x1: X0(cx), x2: X0(cx), y1: Y0(cx), y2: Y0(q.value), stroke: 'var(--bad)', 'stroke-width': 2 }),
    s('circle', { cx: X0(cx), cy: Y0(q.value), r: 5, fill: 'var(--bad)' }),
    s('text', { x: W / 2, y: H - 8, 'text-anchor': 'middle', class: 'muted' }, 'input x (zoomed to ±8 steps)'),
    s('text', { x: 8, y: pad - 10, class: 'muted' }, 'stored value: staircase · ideal: dashed · error: red'),
    s('text', { x: pad, y: H - 20, class: 'muted' }, short(vlo)),
    s('text', { x: W - pad, y: H - 20, 'text-anchor': 'end', class: 'muted' }, short(vhi)));

  return h('div', { class: 'panel' },
    h('h2', null, `Signed fixed point Q${intBits}.${frac} (${total} bits)`),
    h('div', { class: 'controls' },
      h('label', null, 'Total bits',
        h('input', { type: 'range', min: 4, max: 16, value: total, 'data-key': 'fx-total', oninput: e => { const t = Number(e.target.value); setFx({ total: t, frac: Math.min(frac, t - 1) }); } }),
        h('span', { class: 'mono' }, String(total))),
      h('label', null, 'Fraction bits',
        h('input', { type: 'range', min: 0, max: total - 1, value: frac, 'data-key': 'fx-frac', oninput: e => setFx({ frac: Number(e.target.value) }) }),
        h('span', { class: 'mono' }, String(frac))),
      h('label', null, 'x =',
        h('input', { type: 'number', step: 'any', value: x, style: { width: '110px' }, 'data-key': 'fx-x', onchange: e => { const v = Number(e.target.value); if (!Number.isNaN(v)) setFx({ x: v }); } }))),
    h('div', { style: { margin: '12px 0' } },
      bitRow(q.bits, {
        classFor: i => (i === total - 1 ? 'sign' : null),
        weightFor: i => { const p = i - frac; const w = i === total - 1 ? `−2^${p}` : `2^${p}`; return w; },
        gapAfter: frac > 0 ? new Set([frac]) : new Set(),
        small: total > 10,
      })),
    h('p', { class: 'hint' }, 'The gap marks the binary point. Bits are read-only here: change x and watch them update.'),
    h('div', { class: 'row' },
      h('dl', { class: 'readout' },
        h('dt', null, 'Step (resolution)'), h('dd', null, `2^−${frac} = ${short(q.step)}`),
        h('dt', null, 'Range'), h('dd', null, `${short(lo)} … ${short(hi)}`),
        h('dt', null, 'Stored integer'), h('dd', null, String(q.raw)),
        h('dt', null, 'Stored value'), h('dd', null, `${q.raw} / 2^${frac} = ${exactDecimal(q.value)}`),
        h('dt', null, 'Error'), h('dd', null, `${sci(q.error)}${q.saturated ? '  (saturated: x is out of range)' : ''}`),
        h('dt', null, 'Worst-case error'), h('dd', null, `±${short(q.step / 2)} (half a step)`)),
      h('div', { class: 'grow' }, plot)));
}

export default {
  defaults: () => ({ mode: 'half', half: 0x3c00, single: 0x3f800000, entry: '', fx: { total: 8, frac: 4, x: 0.3 }, seenMinNormal: false, seenTenth: false }),

  render(root, st, api) {
    root.append(
      h('div', { class: 'controls' },
        segmented([['half', 'Half (16-bit)'], ['single', 'Single (32-bit)'], ['fixed', 'Fixed point']], st.mode, m => api.set({ mode: m }), 'mode')),
      ...(st.mode === 'fixed' ? [fixedPanel(st, api)] : floatPanel(st, api)));
  },

  check(st) {
    if (st.seenMinNormal && st.seenTenth) return { pass: true, msg: `Smallest normal half = 2^−14 ≈ 6.1e−5. 0.1 is stored as 0.0999755859375, an error of about 2.4e−5 (0.024%).` };
    if (st.seenMinNormal) return { pass: false, msg: 'Found the smallest normal number. Now type 0.1 in half precision and store it.' };
    if (st.seenTenth) return { pass: false, msg: 'Stored 0.1. Now toggle the bits to make the smallest positive normal half-precision number (the jump buttons do not count).' };
    return { pass: false, msg: 'Hint: a normal number needs an exponent field of at least 1.' };
  },

  csv(st) {
    if (st.mode === 'fixed') {
      const { total, frac } = st.fx;
      const [lo, hi] = N.signedRange(total);
      const rows = ['stored_integer,bits,value'];
      for (let r = lo; r <= hi && rows.length < 4097; r++) rows.push(`${r},${N.toBinaryString(N.bitsFromInt(r, total), 0)},${r / 2 ** frac}`);
      return rows.join('\n') + '\n';
    }
    const f = N.FORMATS[st.mode];
    const raw = st.mode === 'half' ? st.half : st.single;
    const d = N.floatDecode(N.bitsFromInt(raw, f.total), f);
    return `format,bits_hex,sign,exponent_field,mantissa_field,kind,value\n${st.mode},0x${raw.toString(16).padStart(f.total / 4, '0')},${d.sign},${d.exponentField},${d.mantissaField},${d.kind},${exactDecimal(d.value)}\n`;
  },
};
