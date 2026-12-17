// SPDX-License-Identifier: GPL-2.0-only
// Tab 13: a bouncing push button, read by an interrupt, by polling, and through three kinds of debouncing.
import { h } from '../dom.js';
import { segmented, linePlot } from '../components.js';
import * as M from '../../engine/mcu.js';

const METHODS = [
  ['none', 'Interrupt, no debounce'],
  ['lockout', 'Interrupt + lockout'],
  ['stable', 'Stable-for-T (software)'],
  ['polling', 'Polling'],
  ['schmitt', 'RC + Schmitt trigger'],
];
const PARAM = {
  lockout: { key: 'lockout', label: 'Ignore edges for', min: 1, max: 200, unit: 'ms' },
  stable: { key: 'stable', label: 'Must be stable for', min: 0.5, max: 40, step: 0.5, unit: 'ms' },
  polling: { key: 'poll', label: 'Poll every', min: 1, max: 80, unit: 'ms' },
  schmitt: { key: 'tau', label: 'RC time constant', min: 0.2, max: 60, step: 0.2, unit: 'ms' },
};
const TEST = M.testPresses();

const score = times => M.scorePresses(times, TEST.plan);

export default {
  defaults: () => ({ method: 'none', lockout: 30, stable: 30, poll: 40, tau: 40, press: 3 }),

  render(root, st, api) {
    const params = { lockout: st.lockout, stable: st.stable, poll: st.poll, tau: st.tau };
    const times = M.pressTimes(st.method, TEST.edges, params, TEST.tEnd);
    const sc = score(times);
    const counts = sc.counts;
    const [at, hold] = TEST.plan[st.press];
    const t0 = at - 3, t1 = at + hold + 15;
    const inWin = TEST.edges.filter(([t]) => t >= t0 && t <= t1);
    const raw = [[t0, M.levelAt(TEST.edges, t0)], ...inWin, [t1, M.levelAt(TEST.edges, t1)]];
    const counted = times.filter(t => t >= t0 && t <= t1);

    let methodPlot;
    if (st.method === 'schmitt') {
      const { trace } = M.schmitt(TEST.edges, { tau: st.tau, tEnd: TEST.tEnd });
      const win = trace.filter(([t]) => t >= t0 && t <= t1);
      methodPlot = linePlot([
        { pts: win.map(([t, v]) => [t, v]), color: 'var(--accent)', label: 'capacitor voltage (× VDD)' },
        { pts: win.map(([t, , o]) => [t, o * 1.0]), color: 'var(--one)', step: true, dash: '6 3', label: 'Schmitt output' },
      ], { x: [t0, t1], y: [-0.05, 1.1], height: 220, xLabel: 'time (ms)', hlines: [{ y: 0.7, label: 'rising threshold 0.7', color: 'var(--bad)' }, { y: 0.3, label: 'falling threshold 0.3', color: 'var(--bad)' }], vlines: counted.map(t => ({ x: t, label: 'counted' })) });
    } else if (st.method === 'polling') {
      const { samples } = M.countPolling(TEST.edges, st.poll, TEST.tEnd);
      methodPlot = linePlot([
        { pts: raw, color: 'var(--muted)', step: true, label: 'raw pin' },
        { pts: samples.filter(([t]) => t >= t0 && t <= t1), color: 'var(--accent)', dots: true, dotsOnly: true, r: 5, label: 'samples' },
      ], { x: [t0, t1], y: [-0.2, 1.3], height: 200, xLabel: 'time (ms)', vlines: counted.map(t => ({ x: t, label: 'counted' })) });
    } else if (st.method === 'stable') {
      const deb = M.countStable(TEST.edges, st.stable).edges;
      const pts = [[t0, 1]];
      let v = 1;
      for (const [t, lv] of deb) { if (t < t0) { v = lv; pts[0] = [t0, v]; continue; } if (t > t1) break; pts.push([t, lv]); }
      pts.push([t1, pts.at(-1)[1]]);
      methodPlot = linePlot([{ pts, color: 'var(--one)', step: true, label: 'debounced level' }], { x: [t0, t1], y: [-0.2, 1.3], height: 170, xLabel: 'time (ms)', vlines: counted.map(t => ({ x: t, label: 'counted' })) });
    } else {
      const lock = st.method === 'lockout' ? counted.map(t => ({ x: t + st.lockout, label: 'lockout ends', color: 'var(--muted)' })) : [];
      methodPlot = linePlot([{ pts: raw, color: 'var(--zero)', step: true, label: 'raw pin (pressed = 0); dashed = counted' }], { x: [t0, t1], y: [-0.2, 1.3], height: 190, xLabel: 'time (ms)', vlines: [...counted.map(t => ({ x: t, label: '' })), ...lock] });
    }

    const total = times.length;
    const p = PARAM[st.method];
    root.append(
      h('div', { class: 'panel' },
        h('h2', null, 'How the press is read'),
        h('div', { class: 'controls' }, segmented(METHODS, st.method, m => api.set({ method: m }), 'method')),
        p ? h('div', { class: 'controls', style: { marginTop: '10px' } },
          h('label', null, p.label,
            h('input', { type: 'range', min: p.min, max: p.max, step: p.step || 1, value: st[p.key], style: { width: '260px' }, 'data-key': `db-${p.key}`, oninput: e => api.set({ [p.key]: Number(e.target.value) }) }),
            h('span', { class: 'mono' }, `${st[p.key]} ${p.unit}`))) : null,
        h('p', { class: 'hint' }, {
          none: 'The pin interrupt fires on every falling edge, so each bounce looks like another press.',
          lockout: 'After a counted edge, ignore the pin for a while. Watch what happens when the button is released after the lockout has ended.',
          stable: 'Only accept a new level once the pin has held it for T ms. Bounces never last that long; real presses do.',
          polling: 'Read the pin on a timer and look for a 1 → 0 change between readings. Too fast sees bounces; too slow misses short presses.',
          schmitt: 'An RC filter smooths the bounces, and a Schmitt-trigger input switches only when the voltage crosses two separate thresholds.',
        }[st.method])),
      h('div', { class: 'panel' },
        h('h2', null, `Press ${st.press + 1}: held ${hold} ms`),
        h('div', { class: 'controls' }, h('span', null, 'Zoom on press'),
          segmented(TEST.plan.map((_, i) => [i, String(i + 1)]), st.press, i => api.set({ press: i }), 'press')),
        ['none', 'lockout'].includes(st.method) ? null : linePlot([{ pts: raw, color: 'var(--zero)', step: true, label: 'raw pin (pressed = 0)' }], { x: [t0, t1], y: [-0.2, 1.3], height: 150, xLabel: 'time (ms)' }),
        methodPlot,
        h('p', { class: counts[st.press] === 1 && counted.length === 1 ? 'ok' : 'err' }, `Counted ${counts[st.press]} time${counts[st.press] === 1 ? '' : 's'} while the button was held` +
          (counted.length > counts[st.press] ? `, plus ${counted.length - counts[st.press]} after it was released (a release bounce counted as a press).` : '.'))),
      h('div', { class: 'panel' },
        h('h2', null, `Test run: 10 presses, counted ${total}${sc.falseCounts ? `, ${sc.falseCounts} of them while released` : ''}`),
        h('table', { class: 'tt' },
          h('thead', null, h('tr', null, h('th', null, 'Press'), h('th', null, 'Held (ms)'), h('th', null, 'Gap before (ms)'), h('th', null, 'Counted'))),
          h('tbody', null, TEST.plan.map(([a, hl], i) => h('tr', { class: i === st.press ? 'current' : null },
            h('td', null, String(i + 1)), h('td', null, String(hl)),
            h('td', null, i ? String(a - TEST.plan[i - 1][0] - TEST.plan[i - 1][1]) : '—'),
            h('td', { class: counts[i] === 1 ? 'one' : 'bad' }, String(counts[i])))))),
        h('p', { class: 'hint' }, 'The bounce pattern is fixed (seeded), so everyone sees the same test.')));
  },

  check(st) {
    if (st.method === 'none') return { pass: false, msg: `Without debouncing the 10 presses count as ${M.countInterrupt(TEST.edges)}. Pick a method.` };
    const times = M.pressTimes(st.method, TEST.edges, { lockout: st.lockout, stable: st.stable, poll: st.poll, tau: st.tau }, TEST.tEnd);
    const sc = score(times);
    if (sc.perfect) return { pass: true, msg: `${METHODS.find(m => m[0] === st.method)[1]} counts every press exactly once, while it is held.` };
    const extra = sc.counts.filter(c => c > 1).length, missed = sc.counts.filter(c => c === 0).length;
    return { pass: false, msg: `${times.length} counted: ${extra} press${extra === 1 ? '' : 'es'} counted more than once, ${missed} missed, ${sc.falseCounts} counted while the button was up.${st.method === 'lockout' ? ' A lockout long enough to cover the 140 ms press\u2019s release also swallows the next press. Try another method.' : ''}` };
  },

  csv(st) {
    const times = M.pressTimes(st.method, TEST.edges, { lockout: st.lockout, stable: st.stable, poll: st.poll, tau: st.tau }, TEST.tEnd);
    const counts = score(times).counts;
    return ['press,at_ms,held_ms,counted', ...TEST.plan.map(([a, hl], i) => [i + 1, a, hl, counts[i]].join(','))].join('\n') + '\n';
  },
};
