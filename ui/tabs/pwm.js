// SPDX-License-Identifier: GPL-2.0-only
// Tab 12: a timer counting 0..TOP and a compare register make PWM. See its frequency, duty cycle,
// what an LED looks like at that frequency, and how smoothly a DC motor turns.
import { h } from '../dom.js';
import { segmented, linePlot } from '../components.js';
import * as M from '../../engine/mcu.js';

const PRESCALERS = [1, 8, 64, 256, 1024];
const fmtF = f => (f >= 1e6 ? `${(f / 1e6).toPrecision(4)} MHz` : f >= 1e3 ? `${(f / 1e3).toPrecision(4)} kHz` : `${f.toPrecision(4)} Hz`);
const fmtT = t => (t >= 1 ? `${t.toPrecision(4)} s` : t >= 1e-3 ? `${(t * 1e3).toPrecision(4)} ms` : t >= 1e-6 ? `${(t * 1e6).toPrecision(4)} µs` : `${(t * 1e9).toPrecision(4)} ns`);

export default {
  defaults: () => ({ bits: 8, prescaler: 1024, top: 255, ocr: 63, tau: 0.04 }),

  render(root, st, api) {
    const fclk = 16e6;
    const maxTop = 2 ** st.bits - 1;
    const top = Math.min(st.top, maxTop), ocr = Math.min(st.ocr, top);
    const p = M.pwm({ fclk, prescaler: st.prescaler, top, ocr });

    // Counter and output over 3 periods, time in units of the period
    const cycles = 3;
    const saw = [], out = [];
    for (let c = 0; c < cycles; c++) {
      saw.push([c, 0], [c + 1 - 1e-6, top]);
      out.push([c, 1], [c + p.duty, 1], [c + p.duty, p.duty >= 1 ? 1 : 0], [c + 1, p.duty >= 1 ? 1 : 0]);
    }
    const sawPts = []; for (let c = 0; c < cycles; c++) sawPts.push([c, 0], [c + 1, top], [c + 1, 0]);
    const motor = M.motorUnderPwm({ period: p.period, duty: p.duty, tau: st.tau, cycles });
    const mPts = motor.pts.map(([t, w]) => [t / p.period, w]);

    const blink = p.freq < 75;
    const css = blink ? `@keyframes pwmblink{0%{opacity:1}${(p.duty * 100).toFixed(2)}%{opacity:1}${(p.duty * 100 + 0.01).toFixed(2)}%{opacity:.08}100%{opacity:.08}}` : '';
    const led = h('div', { style: { display: 'flex', alignItems: 'center', gap: '16px' } },
      h('style', null, css),
      h('div', {
        role: 'img', 'aria-label': `LED at ${Math.round(p.duty * 100)}% duty`,
        style: {
          width: '56px', height: '56px', borderRadius: '50%', background: '#ef4444',
          opacity: blink ? 1 : String(0.08 + 0.92 * p.duty),
          boxShadow: p.duty > 0 ? '0 0 18px #ef4444' : 'none',
          animation: blink && p.duty > 0 && p.duty < 1 ? `pwmblink ${p.period}s linear infinite` : 'none',
        },
      }),
      h('p', { class: blink ? 'err' : 'hint', style: { margin: 0, maxWidth: '40ch' } }, blink
        ? `At ${fmtF(p.freq)} your eye sees the LED flash on and off. Above about 75 Hz it blurs into steady brightness.`
        : `At ${fmtF(p.freq)} the flashing is too fast to see: the LED looks ${Math.round(p.duty * 100)}% bright.`));

    root.append(
      h('div', { class: 'panel' },
        h('h2', null, 'Timer settings (16 MHz clock)'),
        h('div', { class: 'controls' },
          h('span', null, 'Timer'), segmented([[8, '8-bit'], [16, '16-bit']], st.bits, b => api.set({ bits: b, top: Math.min(st.top, 2 ** b - 1), ocr: Math.min(st.ocr, 2 ** b - 1) }), 'bits'),
          h('label', null, 'Prescaler ÷',
            h('select', { 'data-key': 'pw-pre', onchange: e => api.set({ prescaler: Number(e.target.value) }) },
              PRESCALERS.map(v => h('option', { value: v, selected: v === st.prescaler ? 'selected' : null }, String(v))))),
          h('label', null, 'TOP',
            h('input', { type: 'number', min: 1, max: maxTop, value: top, style: { width: '90px' }, 'data-key': 'pw-top', onchange: e => { const v = Math.max(1, Math.min(maxTop, Math.round(Number(e.target.value)) || 1)); api.set({ top: v, ocr: Math.min(st.ocr, v) }); } })),
          h('label', null, 'OCR (compare)',
            h('input', { type: 'range', min: 0, max: top, value: ocr, style: { width: '200px' }, 'data-key': 'pw-ocr-slider', oninput: e => api.set({ ocr: Number(e.target.value) }) }),
            h('input', { type: 'number', min: 0, max: top, value: ocr, style: { width: '80px' }, 'data-key': 'pw-ocr', onchange: e => api.set({ ocr: Math.max(0, Math.min(top, Math.round(Number(e.target.value)) || 0)) }) }))),
        h('dl', { class: 'readout', style: { marginTop: '12px' } },
          h('dt', null, 'Timer tick'), h('dd', null, `${st.prescaler} / 16 MHz = ${fmtT(p.tick)}`),
          h('dt', null, 'PWM period'), h('dd', null, `(TOP + 1) × tick = ${top + 1} × ${fmtT(p.tick)} = ${fmtT(p.period)}`),
          h('dt', null, 'PWM frequency'), h('dd', null, fmtF(p.freq)),
          h('dt', null, 'Duty cycle'), h('dd', null, `(OCR + 1) / (TOP + 1) = ${ocr + 1} / ${top + 1} = ${(p.duty * 100).toFixed(2)}%`),
          h('dt', null, 'Duty resolution'), h('dd', null, `${top + 1} steps (${p.resolutionBits.toFixed(1)} bits)`)),
        h('p', { class: 'hint' }, 'The trade-off: a larger TOP gives finer duty-cycle steps but a lower frequency. The prescaler moves the whole range.'),
        h('p', { class: 'hint' }, 'The duty formula is the AVR one (ATmega328P fast PWM, non-inverting): the pin is high for counts 0 to OCR. OCR = TOP keeps it high, and OCR = 0 still gives a one-tick pulse. Other microcontroller families count differently; STM32 timers, for example, use CCR / (ARR + 1).')),
      h('div', { class: 'panel' },
        h('h2', null, 'Counter and output'),
        linePlot([
          { pts: sawPts, color: 'var(--accent)', label: 'counter (TCNT)' },
          { pts: [[0, ocr], [cycles, ocr]], color: 'var(--bad)', dash: '6 4', label: 'OCR' },
        ], { x: [0, cycles], y: [0, Math.max(top, ocr) * 1.08 + 1], height: 200, xLabel: 'time (PWM periods)', yLabel: 'count' }),
        linePlot([{ pts: out, color: 'var(--one)', label: 'PWM output pin' }], { x: [0, cycles], y: [-0.15, 1.3], height: 130, xLabel: 'time (PWM periods)', yFmt: v => (v === 0 || v === 1 ? String(v) : '') }),
        h('p', { class: 'hint' }, 'The pin goes high when the counter wraps to 0, and goes low on the tick after the counter matches OCR. So it is high for OCR + 1 ticks out of TOP + 1.')),
      h('div', { class: 'panel' }, h('h2', null, 'An LED on this pin'), led),
      h('div', { class: 'panel' },
          h('h2', null, 'A DC motor on this pin'),
          h('div', { class: 'controls' },
            h('label', null, 'Motor time constant',
              h('select', { 'data-key': 'pw-tau', onchange: e => api.set({ tau: Number(e.target.value) }) },
                [[0.005, '5 ms (small, fast)'], [0.04, '40 ms (hobby gearmotor)'], [0.2, '200 ms (large)']].map(([v, l]) => h('option', { value: v, selected: v === st.tau ? 'selected' : null }, l))))),
          linePlot([
            { pts: mPts, color: 'var(--accent)', label: 'speed' },
            { pts: [[0, p.duty], [cycles, p.duty]], color: 'var(--muted)', dash: '5 4', label: 'average = duty' },
          ], { x: [0, cycles], y: [0, 1.05], height: 200, xLabel: 'time (PWM periods)', yLabel: 'speed (fraction of full)' }),
          h('p', { class: motor.ripple > 0.1 ? 'err' : 'hint' }, `Speed ripple: ${(motor.ripple * 100).toFixed(1)}% of full speed. ` +
            (motor.ripple > 0.1 ? 'The PWM period is too long compared with the motor\u2019s time constant, so it speeds up and slows down every cycle. Raise the frequency.' : 'The motor\u2019s inertia smooths the pulses into a steady average speed.'))));
  },

  check(st) {
    const top = Math.min(st.top, 2 ** st.bits - 1);
    const p = M.pwm({ fclk: 16e6, prescaler: st.prescaler, top, ocr: Math.min(st.ocr, top) });
    const fOk = Math.abs(p.freq - 1000) / 1000 <= 0.01;
    const dOk = Math.abs(p.duty - 0.25) <= 0.01;
    if (fOk && dOk) return { pass: true, msg: `${p.freq.toFixed(1)} Hz at ${(p.duty * 100).toFixed(2)}%: prescaler ${st.prescaler}, TOP ${top}, OCR ${Math.min(st.ocr, top)}.` };
    if (fOk) return { pass: false, msg: `Frequency is right (${p.freq.toFixed(1)} Hz). Now set OCR for 25% duty.` };
    return { pass: false, msg: `Now ${fmtF(p.freq)}. You need 16 MHz / (prescaler × (TOP + 1)) = 1 kHz, so prescaler × (TOP + 1) = 16,000.` };
  },

  csv(st) {
    const top = Math.min(st.top, 2 ** st.bits - 1);
    const p = M.pwm({ fclk: 16e6, prescaler: st.prescaler, top, ocr: Math.min(st.ocr, top) });
    return `fclk_Hz,prescaler,TOP,OCR,tick_s,period_s,freq_Hz,duty\n16000000,${st.prescaler},${top},${Math.min(st.ocr, top)},${p.tick},${p.period},${p.freq},${p.duty}\n`;
  },
};
