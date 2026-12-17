// SPDX-License-Identifier: GPL-2.0-only
// Tab 9: a parallel register, counters (synchronous and ripple) and shift registers, clocked by hand or by a timer.
import { h } from '../dom.js';
import { switchEl, ledEl, segmented, waveform, bitRow, ticker } from '../components.js';
import * as SQ from '../../engine/sequential.js';

const W = 4;
const HIST = 16;
let timer = null;

const bitsOf = v => [0, 1, 2, 3].map(i => (v >> i) & 1);
const b4 = v => v.toString(2).padStart(W, '0');

// Waveforms for the last clock edges: CLK and each Q bit, one clock per 2 time units.
function clockWave(history) {
  const vals = history.slice(-HIST);
  const clk = [{ t: 0, v: 0 }];
  const q = [0, 1, 2, 3].map(() => []);
  vals.forEach((v, k) => {
    const t = k * 2;
    if (k > 0) { clk.push({ t, v: 1 }); clk.push({ t: t + 1, v: 0 }); }
    for (let i = 0; i < W; i++) q[i].push({ t, v: (v >> i) & 1 });
  });
  return { traces: [{ name: 'CLK', hist: clk }, ...[3, 2, 1, 0].map(i => ({ name: `Q${i}`, hist: q[i].length ? q[i] : [{ t: 0, v: 0 }] }))], end: Math.max(2, vals.length * 2) };
}

function rippleZoom(steps, from) {
  const q = [0, 1, 2, 3].map(i => [{ t: 0, v: (from >> i) & 1 }]);
  for (const st of steps) q[st.bit].push({ t: st.t, v: (st.value >> st.bit) & 1 });
  const clk = [{ t: -1, v: 0 }, { t: 0, v: 1 }];
  return waveform([{ name: 'CLK', hist: clk }, ...[3, 2, 1, 0].map(i => ({ name: `Q${i}`, hist: q[i] }))], -1, steps.at(-1).t + 3,
    { marks: steps.map(x => x.t), unit: 'ns' });
}

function edge(st) {
  if (st.view === 'register') {
    const value = st.load ? st.d : st.value;
    return { value, history: [...st.history, value].slice(-64), ripple: null };
  }
  if (st.view === 'counter') {
    if (st.ctype === 'ripple') {
      const steps = SQ.rippleCountSteps(st.value, W, 2);
      const value = steps.at(-1).value;
      const wrong = steps.length - 1;
      return { value, history: [...st.history, value].slice(-64), ripple: { from: st.value, steps }, maxWrong: Math.max(st.maxWrong || 0, wrong) };
    }
    const value = SQ.syncCount(st.value, W, st.dir, st.modulus);
    return { value, history: [...st.history, value].slice(-64), ripple: null };
  }
  let value;
  if (st.smode === 'ring') value = SQ.rotate(st.value, W, st.sdir);
  else if (st.smode === 'johnson') value = SQ.johnson(st.value, W);
  else value = SQ.shift(st.value, W, st.sdir, st.sin);
  return { value, history: [...st.history, value].slice(-64), ripple: null };
}

export default {
  defaults: () => ({
    view: 'counter', value: 0, history: [0], d: 0b1010, load: 1,
    ctype: 'sync', dir: 'up', modulus: 16, ripple: null, maxWrong: 0,
    smode: 'shift', sdir: 'left', sin: 1, running: false, rate: 2,
  }),

  render(root, st, api) {
    const clock = () => api.set(edge(api.state));
    const setView = v => {
      const start = v === 'shift' ? 0b0001 : 0;
      api.set({ view: v, value: start, history: [start], ripple: null, running: false });
    };
    if (st.running) {
      clearInterval(timer);
      timer = ticker('rg-clock', 1000 / st.rate, () => { if (api.state.running) clock(); });
    } else clearInterval(timer);

    const bits = bitsOf(st.value);
    const top = h('div', { class: 'controls' },
      segmented([['register', 'Register'], ['counter', 'Counter'], ['shift', 'Shift register']], st.view, setView, 'view'));

    let config;
    if (st.view === 'register') {
      config = h('div', { class: 'controls' },
        h('span', null, 'D inputs'),
        bitRow(bitsOf(st.d), { onToggle: i => api.set({ d: st.d ^ (1 << i) }), labelFor: i => `D${i}`, keyPrefix: 'rd', small: true }),
        switchEl('LOAD', st.load, x => api.set({ load: x }), 'rg-load'));
    } else if (st.view === 'counter') {
      config = h('div', { class: 'controls' },
        segmented([['sync', 'Synchronous'], ['ripple', 'Ripple']], st.ctype, t => api.set({ ctype: t, dir: t === 'ripple' ? 'up' : st.dir, modulus: t === 'ripple' ? 16 : st.modulus, ripple: null }), 'ctype'),
        st.ctype === 'sync' ? segmented([['up', 'Up'], ['down', 'Down']], st.dir, d => api.set({ dir: d }), 'dir') : null,
        st.ctype === 'sync' ? h('label', null, 'Count modulo',
          h('select', { 'data-key': 'rg-mod', onchange: e => api.set({ modulus: Number(e.target.value), value: st.value % Number(e.target.value) }) },
            [16, 10, 12, 6].map(m => h('option', { value: m, selected: m === st.modulus ? 'selected' : null }, m === 10 ? '10 (BCD)' : String(m))))) : null);
    } else {
      config = h('div', { class: 'controls' },
        segmented([['shift', 'Shift'], ['ring', 'Ring counter'], ['johnson', 'Johnson counter']], st.smode, m => api.set({ smode: m }), 'smode'),
        st.smode !== 'johnson' ? segmented([['left', 'Left'], ['right', 'Right']], st.sdir, d => api.set({ sdir: d }), 'sdir') : null,
        st.smode === 'shift' ? switchEl('Serial in', st.sin, x => api.set({ sin: x }), 'rg-sin') : null,
        h('button', { class: 'btn small ghost', 'data-key': 'rg-seed', onclick: () => api.set({ value: 0b0001, history: [0b0001] }) }, 'Load 0001'));
    }

    const desc = {
      register: 'On a rising clock edge with LOAD = 1, the register copies D. With LOAD = 0 it keeps its value, whatever D does.',
      counter: st.ctype === 'ripple'
        ? 'Each flip-flop is clocked by the one before it, so the bits change one after another. Watch the zoomed view after each edge.'
        : 'Every flip-flop shares the clock, so all the bits change together.',
      shift: st.smode === 'ring' ? 'The bit that falls off one end comes back in at the other: a single 1 chases round (an LED chaser).'
        : st.smode === 'johnson' ? 'The inverted end bit comes back in: 4 flip-flops give 8 states.'
          : 'Each edge moves every bit one place and brings the serial input in at the end. This is how serial data becomes parallel.',
    }[st.view];

    const wave = clockWave(st.history);
    root.append(
      top,
      h('div', { class: 'panel' },
        config,
        h('div', { class: 'row', style: { marginTop: '12px', alignItems: 'center' } },
          h('div', { class: 'io' }, [3, 2, 1, 0].map(i => ledEl(`Q${i}`, bits[i]))),
          h('div', { class: 'mono', style: { fontSize: '20px' } }, `${b4(st.value)}₂ = ${st.value}`),
          h('div', { class: 'controls' },
            h('button', { class: 'btn primary', 'data-key': 'rg-clock', onclick: clock }, 'Clock ↑'),
            h('button', { class: 'btn', 'aria-pressed': String(st.running), 'data-key': 'rg-run', onclick: () => api.set({ running: !st.running }) }, st.running ? 'Stop' : 'Run'),
            h('label', null, 'Rate',
              h('input', { type: 'range', min: 1, max: 8, value: st.rate, 'data-key': 'rg-rate', oninput: e => api.set({ rate: Number(e.target.value) }) }),
              h('span', { class: 'mono' }, `${st.rate} Hz`)),
            h('button', { class: 'btn ghost', 'data-key': 'rg-clear', onclick: () => api.set({ value: 0, history: [0], ripple: null }) }, 'Clear'))),
        h('p', { class: 'hint' }, desc)),
      h('div', { class: 'panel' },
        h('h2', null, `Last ${Math.min(HIST, st.history.length)} clock edges`),
        waveform(wave.traces, 0, wave.end, { unit: 'clock edges ×2' })),
      st.view === 'counter' && st.ctype === 'ripple' && st.ripple
        ? h('div', { class: 'panel' },
          h('h2', null, 'Zoom: the last clock edge, in nanoseconds'),
          rippleZoom(st.ripple.steps, st.ripple.from),
          h('p', { class: st.ripple.steps.length > 2 ? 'err' : 'hint' },
            `${b4(st.ripple.from)} → ${st.ripple.steps.map(x => b4(x.value)).join(' → ')}. ` +
            (st.ripple.steps.length > 1
              ? `For ${(st.ripple.steps.length - 1) * 2} ns the outputs showed ${st.ripple.steps.length - 1} wrong value${st.ripple.steps.length > 2 ? 's' : ''}. A decoder watching these outputs would see them.`
              : 'Only bit 0 changed, so there was no ripple.')),
          h('p', { class: 'hint' }, 'Each flip-flop takes 2 ns from its clock to its output (clock-to-Q).'))
        : null);
  },

  check(st) {
    if ((st.maxWrong || 0) >= 3) return { pass: true, msg: 'Found it: on 0111 → 1000 or 1111 → 0000 the ripple counter shows three wrong values before settling. A synchronous counter never does.' };
    if ((st.maxWrong || 0) > 0) return { pass: false, msg: `The longest ripple so far passed through ${st.maxWrong} wrong value${st.maxWrong > 1 ? 's' : ''}. Which counts make every bit change?` };
    return { pass: false, msg: 'Switch the counter to Ripple and clock it.' };
  },

  csv(st) {
    return ['edge,value,Q3,Q2,Q1,Q0', ...st.history.map((v, k) => [k, v, ...[3, 2, 1, 0].map(i => (v >> i) & 1)].join(','))].join('\n') + '\n';
  },
};
