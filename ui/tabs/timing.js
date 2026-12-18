// SPDX-License-Identifier: GPL-2.0-only
// Tab 7: propagation delay and the static-1 hazard in F = AB + A'C.
import { h, s } from '../dom.js';
import { switchEl, ledEl, waveform, glitchSpans } from '../components.js';
import { evaluate, simulate, valueAt, countGlitches } from '../../engine/logic.js';
import { hazardCircuit } from '../../engine/blocks.js';
import { gate, wire, dot } from '../schematic.js';

let anim = null;
const T0 = 2; // the input change happens at t = 2 so the waveform shows the "before" state

function circuitOf(st) {
  return hazardCircuit({ NOT: st.d.NOT, AND: st.d.AND, OR: st.d.OR }, st.consensus);
}

function run(st) {
  const nl = circuitOf(st);
  const now = { A: st.a, B: st.b, C: st.c };
  if (!st.prev) {
    const v = evaluate(nl, now);
    const history = {};
    for (const k of Object.keys(v)) history[k] = [{ t: 0, v: v[k] }];
    return { history, settleTime: 0, final: v, nl };
  }
  const init = evaluate(nl, st.prev);
  const stim = ['A', 'B', 'C'].filter(n => st.prev[n] !== now[n]).map(n => ({ t: T0, net: n, value: now[n] }));
  return { ...simulate(nl, stim, { initial: init, delay: st.inertial ? 'inertial' : 'transport' }), nl };
}

function play(api, until) {
  clearInterval(anim);
  anim = setInterval(() => {
    if (!document.querySelector('[data-key="tm-scrub"]')) { clearInterval(anim); return; }
    const t = (api.state.tview ?? 0) + 0.25;
    if (t > until) { clearInterval(anim); api.set({ tview: until }); return; }
    api.set({ tview: t });
  }, 60);
}

function schematic(r, t, consensus) {
  const at = n => (r.history[n] ? valueAt(r.history[n], t) : 0);
  const P = [];
  const inv = gate('NOT', 120, 145, 1, { w: 50 });
  const g1 = gate('AND', 240, 30, 2, { w: 56 });
  const g2 = gate('AND', 240, 150, 2, { w: 56 });
  const g3 = gate('AND', 240, 262, 2, { w: 56 });
  const og = gate('OR', 420, 110, consensus ? 3 : 2, { w: 60, size: consensus ? 66 : 52 });
  P.push(inv.el, g1.el, g2.el, og.el);
  const g3el = g3.el;
  if (!consensus) g3el.setAttribute('opacity', '0.25');
  P.push(g3el);
  const tap = (x, g, k, v) => P.push(wire([[x, g.ins[k][1]], [g.ins[k][0], g.ins[k][1]]], v), dot(x, g.ins[k][1], v));
  // A
  P.push(s('text', { x: 8, y: 47 }, `A=${at('A')}`), wire([[52, g1.ins[0][1]], [70, g1.ins[0][1]]], at('A')));
  P.push(wire([[70, g1.ins[0][1]], [70, inv.ins[0][1]]], at('A')));
  tap(70, g1, 0, at('A'));
  P.push(wire([[70, inv.ins[0][1]], inv.ins[0]], at('A')));
  // B
  P.push(s('text', { x: 8, y: 79 }, `B=${at('B')}`), wire([[52, 75], [95, 75]], at('B')));
  P.push(wire([[95, 75], [95, consensus ? g3.ins[0][1] : g1.ins[1][1]]], at('B')));
  tap(95, g1, 1, at('B'));
  if (consensus) tap(95, g3, 0, at('B'));
  // nA
  P.push(wire([inv.out, [205, inv.out[1]], [205, g2.ins[0][1]], g2.ins[0]], at('nA')));
  P.push(s('text', { x: 172, y: inv.out[1] - 8, class: 'muted' }, `A'=${at('nA')}`));
  // C
  P.push(s('text', { x: 8, y: 334 }, `C=${at('C')}`), wire([[52, 330], [222, 330]], at('C')));
  P.push(wire([[222, 330], [222, g2.ins[1][1]]], at('C')));
  tap(222, g2, 1, at('C'));
  if (consensus) tap(222, g3, 1, at('C'));
  // terms into the OR
  const route = (g, k, net, bend, label) => {
    P.push(wire([g.out, [bend, g.out[1]], [bend, og.ins[k][1]], og.ins[k]], at(net)));
    P.push(s('text', { x: g.out[0] + 6, y: g.out[1] - 6, class: 'muted' }, `${label}=${at(net)}`));
  };
  route(g1, 0, 'P', 380, 'AB');
  route(g2, 1, 'Q', 392, "A'C");
  if (consensus) route(g3, 2, 'R', 404, 'BC');
  P.push(wire([og.out, [560, og.out[1]]], at('F')), s('text', { x: 566, y: og.out[1] + 5, style: 'font-weight:700' }, `F=${at('F')}`));
  return s('svg', { class: 'schem', viewBox: '0 0 620 350', width: 620, role: 'img', 'aria-label': `Circuit F = AB + A'C${consensus ? ' + BC' : ''} at t = ${t}` }, P);
}

export default {
  defaults: () => ({ a: 1, b: 1, c: 1, consensus: false, d: { NOT: 2, AND: 2, OR: 2 }, prev: null, tview: 0, glitchKey: null, fixed: false, inertial: false }),

  render(root, st, api) {
    const r = run(st);
    const tEnd = T0 + st.d.NOT + 2 * st.d.AND + st.d.OR + 3;
    const t = Math.min(st.tview ?? tEnd, tEnd);
    const glitches = st.prev ? countGlitches(r.history.F, T0) : 0;
    const change = (net, value) => {
      clearInterval(anim);
      const prev = { A: st.a, B: st.b, C: st.c };
      const next = { ...st, [net.toLowerCase()]: value, prev, tview: 0 };
      const rr = run(next);
      const g = countGlitches(rr.history.F, T0);
      const key = `${net}:${prev[net]}->${value}|B${next.b}C${next.c}`;
      const patch = { [net.toLowerCase()]: value, prev, tview: 0 };
      if (!st.consensus && g > 0) patch.glitchKey = key;
      if (st.consensus && g === 0 && st.glitchKey === key) patch.fixed = true;
      api.set(patch);
      play(api, tEnd);
    };
    const setDelay = (k, v) => api.set({ d: { ...st.d, [k]: v }, prev: null, tview: tEnd });
    const traces = ['A', 'B', 'C', 'nA', 'P', 'Q', ...(st.consensus ? ['R'] : []), 'F'].map(n => ({
      name: { nA: "A'", P: 'AB', Q: "A'C", R: 'BC' }[n] || n, hist: r.history[n],
    }));
    const spans = st.prev ? glitchSpans(r.history.F, T0) : [];
    const expr = st.consensus ? "F = AB + A'C + BC" : "F = AB + A'C";

    let explain;
    if (!st.prev) explain = 'Toggle an input to start a run. Try A from 1 to 0 with B = C = 1.';
    else if (glitches > 0) {
      const [ta, tb] = spans[0];
      explain = `F glitched to 0 from t = ${ta} to ${tb} ns (${tb - ta} ns wide). AB turned off before A'C turned on, because A' waits ${st.d.NOT} ns for the inverter.`;
    } else if (st.consensus && st.prev.A !== st.a && st.b && st.c) explain = 'No glitch: BC stays 1 the whole time A changes, so F holds at 1.';
    else explain = `Settled in ${r.settleTime - T0} ns with no glitch on F.`;

    // Circuit, then the inputs, then the waveforms, in one panel, so a switch flip and the
    // glitch it causes can be seen together.
    root.append(
      h('div', { class: 'panel' },
        h('h2', null, expr),
        schematic(r, t, st.consensus),
        h('div', { class: 'row', style: { alignItems: 'center', marginTop: '4px' } },
          h('div', { class: 'io' },
            switchEl('A', st.a, v => change('A', v), 'tm-A'), switchEl('B', st.b, v => change('B', v), 'tm-B'), switchEl('C', st.c, v => change('C', v), 'tm-C'),
            ledEl('F', r.final.F)),
          h('div', null,
            h('label', { style: { display: 'block', marginBottom: '8px' } },
              h('input', { type: 'checkbox', checked: st.consensus, 'data-key': 'tm-cons', onchange: e => api.set({ consensus: e.target.checked, prev: null, tview: tEnd }) }),
              ' Add consensus term BC'),
            h('label', { style: { display: 'block', marginBottom: '8px' } },
              h('input', { type: 'checkbox', checked: st.inertial, 'data-key': 'tm-inertial', onchange: e => api.set({ inertial: e.target.checked, prev: null, tview: tEnd }) }),
              ' Inertial delay (gates swallow pulses shorter than their delay)'),
            h('div', { class: 'controls' }, h('span', { class: 'hint', style: { margin: 0 } }, 'Gate delays (ns):'),
              ['NOT', 'AND', 'OR'].map(k => h('label', null, h('span', { class: 'mono' }, k),
                h('input', { type: 'range', min: 1, max: 6, step: 1, value: st.d[k], style: { width: '90px' }, 'data-key': `tm-d-${k}`, 'aria-label': `${k} delay`, oninput: e => setDelay(k, Number(e.target.value)) }),
                h('span', { class: 'mono' }, String(st.d[k]))))))),
        h('div', { class: 'controls', style: { marginTop: '8px' } },
          h('label', null, 'Time',
            h('input', { type: 'range', min: 0, max: tEnd, step: 0.25, value: t, 'data-key': 'tm-scrub', style: { width: '260px' }, oninput: e => { clearInterval(anim); api.set({ tview: Number(e.target.value) }); } }),
            h('span', { class: 'mono' }, `${t} ns`)),
          h('button', { class: 'btn small', 'data-key': 'tm-play', disabled: !st.prev, onclick: () => { api.set({ tview: 0 }); play(api, tEnd); } }, 'Replay')),
        h('p', { class: glitches ? 'err' : 'hint' }, explain),
        h('h3', { style: { margin: '14px 0 4px' } }, 'Waveforms'),
        waveform(traces, 0, tEnd, { marks: [t], glitches: { F: spans } }),
        h('p', { class: 'hint' }, st.inertial
          ? 'Inertial delay: a gate ignores an input pulse shorter than its own delay, as real gates roughly do. The gap is as wide as the inverter delay, so it reaches F only if NOT is at least as slow as OR: try NOT = 1 with OR = 3.'
          : 'The shaded band on F is the glitch, and the dashed line is the time shown in the circuit. With transport delay every pulse gets through, so the glitch is exactly as wide as the inverter delay: try NOT = 1 and NOT = 6. Real gates also filter very short pulses: tick Inertial delay to see that.')));
  },

  check(st) {
    if (st.fixed) return { pass: true, msg: 'Same input change, no glitch. The consensus term is logically redundant but removes the hazard.' };
    if (st.glitchKey) return { pass: false, msg: 'Glitch seen. Now tick "Add consensus term BC" and make the same change again.' };
    return { pass: false, msg: 'Hint: the glitch needs B = C = 1 and a falling A.' };
  },

  csv(st) {
    const r = run(st);
    const nets = ['A', 'B', 'C', 'nA', 'P', 'Q', ...(st.consensus ? ['R'] : []), 'F'];
    const end = T0 + st.d.NOT + 2 * st.d.AND + st.d.OR + 3;
    const lines = ['t_ns,' + nets.join(',')];
    for (let t = 0; t <= end; t += 0.5) lines.push([t, ...nets.map(n => valueAt(r.history[n], t))].join(','));
    return lines.join('\n') + '\n';
  },
};
