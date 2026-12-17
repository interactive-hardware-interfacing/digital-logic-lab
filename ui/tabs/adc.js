// SPDX-License-Identifier: GPL-2.0-only
// Tab 15: quantization, sampling a sine wave, and a successive-approximation ADC stepped by hand.
import { h, s } from '../dom.js';
import { segmented, linePlot, bitRow } from '../components.js';
import * as A from '../../engine/adc.js';

const SAR_BITS = 8, SAR_VREF = 5;
const fmtV = v => `${v.toFixed(4)} V`;

function quantPanel(st, api) {
  const { bits, vref, vin } = st;
  const q = A.quantize(vin, bits, vref);
  const L = A.lsb(bits, vref);
  const stair = [];
  const steps = Math.min(2 ** bits, 512);
  for (let k = 0; k < steps; k++) { const c = Math.round((k * (2 ** bits - 1)) / Math.max(1, steps - 1)); stair.push([c * L, c], [(c + 1) * L, c]); }
  return h('div', { class: 'panel' },
    h('h2', null, 'Quantization'),
    h('div', { class: 'controls' },
      h('label', null, 'Resolution', h('input', { type: 'range', min: 1, max: 12, value: bits, 'data-key': 'q-bits', oninput: e => api.set({ bits: Number(e.target.value) }) }), h('span', { class: 'mono' }, `${bits} bits`)),
      h('label', null, 'Vref', h('select', { 'data-key': 'q-vref', onchange: e => api.set({ vref: Number(e.target.value), vin: Math.min(st.vin, Number(e.target.value)) }) },
        [1.1, 3.3, 5].map(v => h('option', { value: v, selected: v === vref ? 'selected' : null }, `${v} V`)))),
      h('label', null, 'Vin', h('input', { type: 'range', min: 0, max: vref, step: vref / 1000, value: vin, style: { width: '220px' }, 'data-key': 'q-vin', oninput: e => api.set({ vin: Number(e.target.value) }) }), h('span', { class: 'mono' }, fmtV(vin)))),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('dl', { class: 'readout' },
        h('dt', null, '1 LSB'), h('dd', null, `Vref / 2^${bits} = ${(L * 1000).toPrecision(4)} mV`),
        h('dt', null, 'Code'), h('dd', null, `floor(Vin / LSB) = ${q.code}`),
        h('dt', null, 'In binary'), h('dd', null, q.code.toString(2).padStart(bits, '0')),
        h('dt', null, 'Code means'), h('dd', null, `${fmtV(q.vOut)} to ${fmtV(q.vOut + L)}`),
        h('dt', null, 'Error'), h('dd', null, `${(q.error * 1000).toFixed(2)} mV (always between −1 LSB and 0)`),
        h('dt', null, 'Ideal SQNR'), h('dd', null, `6.02 × ${bits} + 1.76 = ${A.sqnrDb(bits).toFixed(1)} dB`)),
      h('div', { class: 'grow' },
        linePlot([{ pts: stair, color: 'var(--accent)', width: 1.5 }, { pts: [[vin, 0], [vin, q.code]], color: 'var(--bad)', dash: '4 3' }, { pts: [[vin, q.code]], color: 'var(--bad)', dots: true, dotsOnly: true, r: 5 }],
          { x: [0, vref], y: [0, 2 ** bits - 1], height: 220, xLabel: 'Vin (V)', yLabel: 'code' }))),
    h('p', { class: 'hint' }, 'Every extra bit halves the step and adds about 6 dB of signal-to-noise ratio. A microcontroller ADC is usually 10 or 12 bits.'));
}

function samplingPanel(st, api) {
  const { f, fs, sbits } = st;
  const vref = 5, dur = 0.05;
  const sig = t => vref / 2 + (vref / 2 - 0.05) * Math.sin(2 * Math.PI * f * t);
  const cont = [];
  for (let i = 0; i <= 800; i++) { const t = (i / 800) * dur; cont.push([t * 1000, sig(t)]); }
  const samp = [], zoh = [];
  for (let t = 0; t <= dur + 1e-12; t += 1 / fs) {
    const v = A.quantize(sig(t), sbits, vref).vOut;
    samp.push([t * 1000, v]);
    zoh.push([t * 1000, v], [Math.min(dur, t + 1 / fs) * 1000, v]);
  }
  const nyq = fs / 2;
  let alias = Math.abs(f - Math.round(f / fs) * fs);
  const aliased = f > nyq;
  return h('div', { class: 'panel' },
    h('h2', null, 'Sampling a sine wave'),
    h('div', { class: 'controls' },
      h('label', null, 'Signal', h('input', { type: 'range', min: 10, max: 1000, step: 10, value: f, 'data-key': 's-f', oninput: e => api.set({ f: Number(e.target.value) }) }), h('span', { class: 'mono' }, `${f} Hz`)),
      h('label', null, 'Sample rate', h('input', { type: 'range', min: 100, max: 4000, step: 50, value: fs, 'data-key': 's-fs', oninput: e => api.set({ fs: Number(e.target.value) }) }), h('span', { class: 'mono' }, `${fs} Hz`)),
      h('label', null, 'ADC bits', h('input', { type: 'range', min: 2, max: 10, value: sbits, 'data-key': 's-bits', oninput: e => api.set({ sbits: Number(e.target.value) }) }), h('span', { class: 'mono' }, String(sbits)))),
    linePlot([
      { pts: cont, color: 'var(--muted)', width: 1.5, label: 'input' },
      { pts: zoh, color: 'var(--accent)', label: 'samples held (DAC out)' },
      { pts: samp, color: 'var(--accent)', dots: true, dotsOnly: true },
    ], { x: [0, dur * 1000], y: [0, vref], height: 240, xLabel: 'time (ms)', yLabel: 'V' }),
    h('p', { class: aliased ? 'err' : 'hint' }, aliased
      ? `Aliasing: ${f} Hz is above half the sample rate (${nyq} Hz). The samples trace out a ${alias} Hz wave instead, and no later processing can tell the difference.`
      : `${f} Hz is below half the sample rate (${nyq} Hz, the Nyquist frequency), so the samples capture it. Fewer bits make the held steps coarser.`));
}

function sarPanel(st, api) {
  const vin = st.sarVin;
  const res = A.sarWithDecisions(vin, SAR_BITS, SAR_VREF, st.decisions);
  const k = st.decisions.length;
  const done = k === SAR_BITS;
  const trial = done ? null : res.code | (1 << (SAR_BITS - 1 - k));
  const vdac = trial === null ? null : A.dac(trial, SAR_BITS, SAR_VREF);
  const bitsNow = [...Array(SAR_BITS)].map((_, i) => (trial ?? res.code) >> i & 1);
  const W = 520, Hh = 150;
  const X = v => 20 + (v / SAR_VREF) * (W - 40);
  const bars = s('svg', { class: 'schem', viewBox: `0 0 ${W} ${Hh}`, width: W, role: 'img', 'aria-label': 'Input voltage and DAC trial voltage' },
    s('line', { x1: X(0), x2: X(SAR_VREF), y1: 120, y2: 120, stroke: 'var(--line)' }),
    [0, 1, 2, 3, 4, 5].map(v => s('text', { x: X(v), y: 138, 'text-anchor': 'middle', class: 'muted' }, `${v} V`)),
    s('rect', { x: X(0), y: 30, width: X(vin) - X(0), height: 26, fill: 'var(--one)', 'fill-opacity': 0.5 }),
    s('text', { x: X(0) + 4, y: 48 }, `Vin = ${vin.toFixed(2)} V`),
    vdac !== null ? s('rect', { x: X(0), y: 70, width: X(vdac) - X(0), height: 26, fill: 'var(--accent)', 'fill-opacity': 0.5 }) : null,
    vdac !== null ? s('text', { x: X(0) + 4, y: 88 }, `DAC trial = ${vdac.toFixed(4)} V`) : s('text', { x: X(0) + 4, y: 88 }, `Result: code ${res.code} = ${A.dac(res.code, SAR_BITS, SAR_VREF).toFixed(4)} V`));
  const decide = keep => api.set({ decisions: [...st.decisions, keep] });
  return h('div', { class: 'panel' },
    h('h2', null, 'Successive-approximation ADC (8 bits, Vref = 5 V)'),
    h('div', { class: 'controls' },
      h('label', null, 'Vin', h('input', { type: 'number', min: 0, max: 4.99, step: 0.01, value: vin, style: { width: '80px' }, 'data-key': 'sar-vin', onchange: e => { const v = Math.max(0, Math.min(4.99, Number(e.target.value) || 0)); api.set({ sarVin: v, decisions: [] }); } }), ' V'),
      h('button', { class: 'btn ghost', 'data-key': 'sar-reset', onclick: () => api.set({ decisions: [] }) }, 'Start over')),
    bitRow(bitsNow, { labelFor: i => `b${i}`, weightFor: i => String(2 ** i), keyPrefix: 'sar', classFor: i => (i === SAR_BITS - 1 - k && !done ? 'exp' : null) }),
    bars,
    done
      ? h('p', { class: res.firstWrong < 0 ? 'ok' : 'err' }, res.firstWrong < 0
        ? `Done in 8 steps: code ${res.code} = 0b${res.code.toString(2).padStart(8, '0')}. ${vin.toFixed(2)} V is between ${A.dac(res.code, 8, 5).toFixed(4)} V and ${A.dac(res.code + 1, 8, 5).toFixed(4)} V.`
        : `Finished with code ${res.code}, but step ${res.firstWrong + 1} (bit ${SAR_BITS - 1 - res.firstWrong}) was the wrong call. Start over and compare the two bars at each step.`)
      : h('div', { class: 'controls' },
        h('span', null, `Step ${k + 1} of 8: trying bit ${SAR_BITS - 1 - k}. Is Vin at least the DAC trial voltage?`),
        h('button', { class: 'btn primary', 'data-key': 'sar-keep', onclick: () => decide(true) }, 'Yes: keep the bit'),
        h('button', { class: 'btn', 'data-key': 'sar-clear', onclick: () => decide(false) }, 'No: clear it')),
    st.decisions.length ? h('table', { class: 'tt', style: { marginTop: '10px' } },
      h('thead', null, h('tr', null, ['Step', 'Bit', 'Trial code', 'DAC (V)', 'You chose', 'Comparator says'].map(x => h('th', null, x)))),
      h('tbody', null, res.steps.map((x, i) => h('tr', null,
        h('td', null, String(i + 1)), h('td', null, String(x.bit)), h('td', null, x.trial.toString(2).padStart(8, '0')),
        h('td', null, x.vdac.toFixed(4)), h('td', { class: x.keep === x.right ? 'one' : 'bad' }, x.keep ? 'keep' : 'clear'), h('td', null, x.right ? 'keep' : 'clear'))))) : null,
    h('p', { class: 'hint' }, 'A SAR ADC is a binary search: a DAC proposes a voltage, one comparator says higher or lower, and each step fixes one bit. N bits take N steps.'));
}

export default {
  defaults: () => ({ view: 'quant', bits: 8, vref: 5, vin: 2.3, f: 50, fs: 1000, sbits: 4, sarVin: 2.3, decisions: [] }),

  render(root, st, api) {
    root.append(
      h('div', { class: 'controls' }, segmented([['quant', 'Quantization'], ['sampling', 'Sampling'], ['sar', 'SAR stepper']], st.view, v => api.set({ view: v }), 'view')),
      st.view === 'quant' ? quantPanel(st, api) : st.view === 'sampling' ? samplingPanel(st, api) : sarPanel(st, api));
  },

  check(st) {
    const res = A.sarWithDecisions(st.sarVin, SAR_BITS, SAR_VREF, st.decisions);
    if (Math.abs(st.sarVin - 2.3) > 1e-9) return { pass: false, msg: 'Set the SAR stepper\u2019s Vin to 2.30 V for the challenge.' };
    if (res.done && res.firstWrong < 0) return { pass: true, msg: `Code ${res.code} (0b${res.code.toString(2).padStart(8, '0')}) in 8 comparisons, every call right.` };
    if (res.firstWrong >= 0) return { pass: false, msg: `Step ${res.firstWrong + 1} was the wrong call. Start over.` };
    return { pass: false, msg: `${st.decisions.length} of 8 bits decided.` };
  },

  csv(st) {
    if (st.view === 'sar') return ['step,bit,trial,vdac,keep', ...A.sarWithDecisions(st.sarVin, 8, 5, st.decisions).steps.map((x, i) => [i + 1, x.bit, x.trial, x.vdac, x.keep ? 1 : 0].join(','))].join('\n') + '\n';
    const lines = ['vin,code,vout,error'];
    for (let i = 0; i <= 200; i++) { const v = (i / 200) * st.vref; const q = A.quantize(v, st.bits, st.vref); lines.push([v, q.code, q.vOut, q.error].join(',')); }
    return lines.join('\n') + '\n';
  },
};
