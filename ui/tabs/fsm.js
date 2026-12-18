// SPDX-License-Identifier: GPL-2.0-only
// Tab 10: finite state machines. Edit a Moore or Mealy machine as tables, see it as a diagram,
// clock it by hand or on a timer, and drive a bump-and-turn robot with it.
import { h, s } from '../dom.js';
import { switchEl, ledEl, segmented, ticker } from '../components.js';
import * as F from '../../engine/fsm.js';
import * as RB from '../../engine/robot.js';

const R = 34;
let timer = null;

function freshRun(machine, ex) {
  return {
    cur: machine.start, trace: [], last: null,
    inp: Object.fromEntries(machine.inputs.map(n => [n, 0])),
    robot: ex === 'robot' ? { pose: RB.startPose(), ticks: 0, hits: 0, trail: [] } : null,
    running: false,
  };
}

function load(ex) {
  const m = F.clone(F.EXAMPLES[ex].machine);
  return { ex, m, ...freshRun(m, ex) };
}

// ---------- one clock edge ----------
function clockEdge(st) {
  const inputs = st.ex === 'robot' && st.robot ? RB.bumpers(st.robot.pose) : st.inp;
  const r = F.step(st.m, st.cur, inputs);
  const rec = { state: st.cur, inputs: { ...inputs }, outputs: r.outputs, next: r.next };
  const patch = { cur: r.next, trace: [...st.trace, rec].slice(-40), last: r.transition ? `${r.transition.from}>${r.transition.to}` : null };
  if (st.robot) {
    const mv = RB.move(st.robot.pose, r.outputs);
    patch.robot = {
      pose: mv.pose, ticks: st.robot.ticks + 1, hits: st.robot.hits + (mv.collided ? 1 : 0),
      trail: [...st.robot.trail, [Math.round(mv.pose.x), Math.round(mv.pose.y)]].slice(-80),
    };
  }
  return patch;
}

// ---------- diagram ----------
function diagram(st, api) {
  const m = st.m;
  const pos = Object.fromEntries(m.states.map(x => [x.id, x]));
  const P = [s('defs', null,
    s('marker', { id: 'fsm-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0L10 5L0 10z', fill: 'var(--muted)' })),
    s('marker', { id: 'fsm-arrow-hot', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0L10 5L0 10z', fill: 'var(--accent)' })))];

  // group transitions by (from, to)
  const groups = new Map();
  for (const t of m.transitions) {
    if (!pos[t.from] || !pos[t.to]) continue;
    const k = `${t.from}>${t.to}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const label = t => {
    const c = t.cond.trim() || '1';
    if (m.type !== 'mealy') return c;
    const on = m.outputs.filter(o => t.out?.[o]);
    return `${c} / ${on.length ? on.join(',') : '–'}`;
  };
  for (const [k, ts] of groups) {
    const a = pos[ts[0].from], b = pos[ts[0].to];
    const hot = st.last === k;
    const cls = { fill: 'none', stroke: hot ? 'var(--accent)' : 'var(--muted)', 'stroke-width': hot ? 2.5 : 1.5, 'marker-end': `url(#${hot ? 'fsm-arrow-hot' : 'fsm-arrow'})` };
    const text = ts.map(label);
    let lx, ly;
    if (a === b) {
      P.push(s('path', { ...cls, d: `M${a.x - 14} ${a.y - R + 3} C${a.x - 50} ${a.y - R - 58} ${a.x + 50} ${a.y - R - 58} ${a.x + 14} ${a.y - R + 3}` }));
      lx = a.x; ly = a.y - R - 50;
    } else {
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const bend = groups.has(`${ts[0].to}>${ts[0].from}`) ? 28 : 0;
      const nx = -uy, ny = ux;
      const sx = a.x + ux * R + nx * bend * 0.35, sy = a.y + uy * R + ny * bend * 0.35;
      const ex = b.x - ux * R + nx * bend * 0.35, ey = b.y - uy * R + ny * bend * 0.35;
      const cx = (a.x + b.x) / 2 + nx * bend, cy = (a.y + b.y) / 2 + ny * bend;
      P.push(s('path', { ...cls, d: `M${sx} ${sy} Q${cx} ${cy} ${ex} ${ey}` }));
      lx = cx + nx * 10; ly = cy + ny * 10;
    }
    text.forEach((t, i) => P.push(s('text', {
      x: lx, y: ly + i * 14 - (text.length - 1) * 7, 'text-anchor': 'middle',
      style: `font-size:12px;paint-order:stroke;stroke:var(--panel);stroke-width:4px;fill:${hot ? 'var(--accent)' : 'var(--ink)'}`,
    }, t)));
  }
  // start arrow
  const s0 = pos[m.start];
  if (s0) P.push(s('path', { d: `M${s0.x - R - 34} ${s0.y} H${s0.x - R - 2}`, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5, 'marker-end': 'url(#fsm-arrow)' }));
  // states (drawn last so they sit on top)
  for (const x of m.states) {
    const cur = x.id === st.cur;
    const on = m.type === 'moore' ? m.outputs.filter(o => x.out?.[o]) : [];
    P.push(s('g', { 'data-state': x.id, style: 'cursor:grab', tabindex: 0, role: 'img', 'aria-label': `state ${x.id}${cur ? ', current' : ''}` },
      s('circle', { cx: x.x, cy: x.y, r: R, fill: cur ? 'var(--accent-soft)' : 'var(--panel)', stroke: cur ? 'var(--accent)' : 'var(--ink)', 'stroke-width': cur ? 3 : 1.5 }),
      s('text', { x: x.x, y: x.y + (on.length ? -2 : 4), 'text-anchor': 'middle', style: `font-size:${x.id.length > 7 ? 10 : 12}px;font-weight:600;pointer-events:none` }, x.id),
      on.length ? s('text', { x: x.x, y: x.y + 14, 'text-anchor': 'middle', class: 'muted', style: 'pointer-events:none' }, on.join(' ')) : null));
  }
  const svg = s('svg', { class: 'schem', 'data-fresh': '', viewBox: '0 0 600 420', width: 600, role: 'group', 'aria-label': 'State diagram. Drag states to rearrange.' }, P);

  // dragging
  let drag = null;
  svg.addEventListener('pointerdown', e => {
    const g = e.target.closest('[data-state]');
    if (!g) return;
    const pt = svg.createSVGPoint();
    const toSvg = ev => { pt.x = ev.clientX; pt.y = ev.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
    const stObj = st.m.states.find(x => x.id === g.dataset.state);
    const p0 = toSvg(e);
    drag = { g, stObj, toSvg, dx: stObj.x - p0.x, dy: stObj.y - p0.y };
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    const p = drag.toSvg(e);
    const nx = Math.max(R + 4, Math.min(600 - R - 4, p.x + drag.dx));
    const ny = Math.max(R + 4, Math.min(420 - R - 4, p.y + drag.dy));
    drag.g.setAttribute('transform', `translate(${nx - drag.stObj.x} ${ny - drag.stObj.y})`);
    drag.nx = nx; drag.ny = ny;
  });
  svg.addEventListener('pointerup', () => {
    if (!drag) return;
    if (drag.nx !== undefined) {
      const m2 = F.clone(st.m);
      const t = m2.states.find(x => x.id === drag.stObj.id);
      t.x = Math.round(drag.nx); t.y = Math.round(drag.ny);
      api.set({ m: m2 });
    }
    drag = null;
  });
  return svg;
}

// ---------- robot arena and traffic lights ----------
function arena(st) {
  const A = RB.ARENA;
  const p = st.robot.pose;
  const b = RB.bumpers(p);
  const sp = RB.sensorPoints(p);
  const P = [s('rect', { x: 0, y: 0, width: A.w, height: A.h, fill: 'var(--zero-soft)', stroke: 'var(--ink)', 'stroke-width': 3 })];
  for (const o of A.obstacles) P.push(s('rect', { x: o.x, y: o.y, width: o.w, height: o.h, fill: 'var(--muted)', rx: 3 }));
  if (st.robot.trail.length > 1) P.push(s('polyline', { points: st.robot.trail.map(q => q.join(',')).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-opacity': 0.35, 'stroke-width': 2 }));
  P.push(s('circle', { cx: p.x, cy: p.y, r: RB.ROBOT.r, fill: 'var(--panel)', stroke: 'var(--ink)', 'stroke-width': 2 }));
  P.push(s('line', { x1: p.x, y1: p.y, x2: p.x + RB.ROBOT.r * Math.cos(p.th), y2: p.y + RB.ROBOT.r * Math.sin(p.th), stroke: 'var(--ink)', 'stroke-width': 2 }));
  for (const side of ['L', 'R']) {
    const pts = sp[side];
    P.push(s('polyline', { points: pts.map(q => q.map(v => v.toFixed(1)).join(',')).join(' '), fill: 'none', stroke: b[side] ? 'var(--bad)' : 'var(--one)', 'stroke-width': 4, 'stroke-linecap': 'round' }));
  }
  return s('svg', { class: 'schem', viewBox: `-4 -4 ${A.w + 8} ${A.h + 8}`, width: 420, role: 'img', 'aria-label': 'Robot arena' }, P);
}

function trafficLights(out) {
  const light = (x, title, g, y, r) => s('g', null,
    s('rect', { x, y: 10, width: 60, height: 150, rx: 10, fill: '#222' }),
    s('circle', { cx: x + 30, cy: 40, r: 18, fill: r ? '#ef4444' : '#3b1d1d' }),
    s('circle', { cx: x + 30, cy: 85, r: 18, fill: y ? '#f59e0b' : '#3b2e14' }),
    s('circle', { cx: x + 30, cy: 130, r: 18, fill: g ? '#22c55e' : '#173320' }),
    s('text', { x: x + 30, y: 180, 'text-anchor': 'middle' }, title));
  const mainRed = !out.MG && !out.MY, sideRed = !out.SG && !out.SY;
  return s('svg', { class: 'schem', viewBox: '0 0 220 190', width: 220, role: 'img', 'aria-label': 'Traffic lights' },
    light(20, 'Main', out.MG, out.MY, mainRed), light(140, 'Side', out.SG, out.SY, sideRed));
}

// ---------- editor ----------
function editor(st, api) {
  const m = st.m;
  const setM = (fn, keepRun = true) => {
    const m2 = F.clone(m);
    fn(m2);
    api.set(keepRun ? { m: m2 } : { m: m2, ...freshRun(m2, st.ex) });
  };
  const problems = F.validate(m);
  const serious = problems.filter(p => p.kind !== 'gap');
  const gaps = problems.filter(p => p.kind === 'gap');
  const outCheck = (obj, o, key, onChange) => h('label', { style: { marginRight: '8px' } },
    h('input', { type: 'checkbox', checked: !!obj?.[o], 'data-key': key, onchange: e => onChange(e.target.checked) }), ` ${o}`);

  return h('div', { class: 'panel' },
    h('h2', null, 'Edit the machine'),
    h('div', { class: 'controls' },
      segmented([['moore', 'Moore (outputs on states)'], ['mealy', 'Mealy (outputs on transitions)']], m.type, t => setM(x => { x.type = t; }), 'type'),
      h('label', null, 'Inputs',
        h('input', {
          type: 'text', value: m.inputs.join(', '), style: { width: '110px' }, 'data-key': 'fsm-inputs', title: 'Single letters, separated by commas',
          onchange: e => {
            const ins = e.target.value.split(/[\s,]+/).map(x => x.trim().toUpperCase()).filter(Boolean);
            if (ins.some(x => !/^[A-Z]$/.test(x))) { api.toast('Inputs must be single letters'); return; }
            setM(x => { x.inputs = [...new Set(ins)]; }, false);
          },
        })),
      h('label', null, 'Outputs',
        h('input', {
          type: 'text', value: m.outputs.join(', '), style: { width: '150px' }, 'data-key': 'fsm-outputs',
          onchange: e => {
            const outs = e.target.value.split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
            if (outs.some(x => !/^[A-Za-z_]\w*$/.test(x))) { api.toast('Output names: letters, digits and _'); return; }
            setM(x => { x.outputs = [...new Set(outs)]; });
          },
        }))),
    h('h3', { style: { marginTop: '14px' } }, 'States'),
    h('table', { class: 'tt' },
      h('thead', null, h('tr', null, h('th', null, 'Start'), h('th', null, 'Name'), m.type === 'moore' ? h('th', null, 'Outputs that are 1') : null, h('th', null, ''))),
      h('tbody', null, m.states.map((x, i) => h('tr', null,
        h('td', null, h('input', { type: 'radio', name: 'fsm-start', checked: m.start === x.id, 'data-key': `st-start-${i}`, 'aria-label': `Start in ${x.id}`, onchange: () => setM(y => { y.start = x.id; }, false) })),
        h('td', null, h('input', {
          type: 'text', value: x.id, style: { width: '110px' }, 'data-key': `st-id-${i}`, 'aria-label': `Name of state ${i + 1}`,
          onchange: e => {
            const nid = e.target.value.trim().replace(/\s+/g, '_');
            if (!nid || m.states.some((y, j) => j !== i && y.id === nid)) { api.toast('State names must be unique and not empty'); api.set({}); return; }
            setM(y => {
              const old = y.states[i].id;
              y.states[i].id = nid;
              y.transitions.forEach(t => { if (t.from === old) t.from = nid; if (t.to === old) t.to = nid; });
              if (y.start === old) y.start = nid;
            });
            if (st.cur === x.id) api.set({ cur: nid });
          },
        })),
        m.type === 'moore' ? h('td', { style: { textAlign: 'left' } }, m.outputs.map(o => outCheck(x.out, o, `st-out-${i}-${o}`, on => setM(y => { y.states[i].out = { ...(y.states[i].out || {}), [o]: on ? 1 : 0 }; })))) : null,
        h('td', null, h('button', {
          class: 'btn small ghost', 'data-key': `st-del-${i}`, disabled: m.states.length < 2,
          onclick: () => setM(y => {
            const id = y.states[i].id;
            y.states.splice(i, 1);
            y.transitions = y.transitions.filter(t => t.from !== id && t.to !== id);
            if (y.start === id) y.start = y.states[0].id;
          }, false),
        }, 'Delete')))))),
    h('button', {
      class: 'btn small', 'data-key': 'st-add', style: { marginTop: '6px' },
      onclick: () => setM(y => {
        let n = y.states.length;
        while (y.states.some(x => x.id === `S${n}`)) n++;
        const k = y.states.length;
        y.states.push({ id: `S${n}`, out: {}, x: 300 + 180 * Math.cos(k * 1.3), y: 210 + 140 * Math.sin(k * 1.3) });
      }),
    }, 'Add state'),
    h('h3', { style: { marginTop: '14px' } }, 'Transitions'),
    h('p', { class: 'hint', style: { marginTop: 0 } }, `Conditions are Boolean expressions of the inputs (${m.inputs.join(', ') || 'none'}): for example X, X', L + R, N D', or 1 for "always". If nothing matches, the machine stays put.`),
    h('table', { class: 'tt' },
      h('thead', null, h('tr', null, h('th', null, 'From'), h('th', null, 'Condition'), h('th', null, 'To'), m.type === 'mealy' ? h('th', null, 'Outputs that are 1') : null, h('th', null, ''))),
      h('tbody', null, m.transitions.map((t, i) => {
        const err = F.condError(m, t.cond);
        const sel = (val, key, onChange) => h('select', { 'data-key': key, onchange: e => onChange(e.target.value) },
          m.states.map(x => h('option', { value: x.id, selected: x.id === val ? 'selected' : null }, x.id)));
        return h('tr', null,
          h('td', null, sel(t.from, `tr-from-${i}`, v => setM(y => { y.transitions[i].from = v; }))),
          h('td', null, h('input', {
            type: 'text', class: 'expr', value: t.cond, style: { minWidth: '120px', width: '140px', borderColor: err ? 'var(--bad)' : null },
            'data-key': `tr-cond-${i}`, 'aria-label': `Condition of transition ${i + 1}`, title: err || '',
            oninput: e => setM(y => { y.transitions[i].cond = e.target.value; }),
          })),
          h('td', null, sel(t.to, `tr-to-${i}`, v => setM(y => { y.transitions[i].to = v; }))),
          m.type === 'mealy' ? h('td', { style: { textAlign: 'left' } }, m.outputs.map(o => outCheck(t.out, o, `tr-out-${i}-${o}`, on => setM(y => { y.transitions[i].out = { ...(y.transitions[i].out || {}), [o]: on ? 1 : 0 }; })))) : null,
          h('td', null, h('button', { class: 'btn small ghost', 'data-key': `tr-del-${i}`, onclick: () => setM(y => { y.transitions.splice(i, 1); }) }, 'Delete')));
      }))),
    h('button', {
      class: 'btn small', 'data-key': 'tr-add', style: { marginTop: '6px' },
      onclick: () => setM(y => { y.transitions.push({ from: st.cur, to: y.states[0].id, cond: y.inputs[0] || '1', out: {} }); }),
    }, 'Add transition'),
    serious.length ? h('div', { style: { marginTop: '10px' } }, serious.map(p => h('p', { class: 'err', style: { margin: '2px 0' } }, p.msg))) : h('p', { class: 'ok' }, 'No conflicts: in every state, each input combination matches at most one transition.'),
    gaps.length ? h('details', null, h('summary', { class: 'hint' }, `${gaps.length} input combination${gaps.length > 1 ? 's' : ''} with no transition (the machine stays put)`),
      gaps.map(p => h('p', { class: 'hint', style: { margin: '2px 0' } }, p.msg))) : null);
}

export default {
  defaults: () => ({ ...load('robot'), rate: 6, bits: '' }),

  render(root, st, api) {
    const m = st.m;
    const isRobot = st.ex === 'robot' && st.robot;
    const liveInputs = isRobot ? RB.bumpers(st.robot.pose) : st.inp;
    const live = F.step(m, st.cur, liveInputs);
    const clock = () => api.set(clockEdge(api.state));

    if (st.running) {
      clearInterval(timer);
      timer = ticker('fsm-clock', 1000 / st.rate, () => { if (api.state.running) clock(); });
    } else clearInterval(timer);

    const runBits = () => {
      const bits = st.bits.replace(/[^01]/g, '');
      if (!bits || m.inputs.length !== 1) return;
      const seq = [...bits].map(b => ({ [m.inputs[0]]: Number(b) }));
      const recs = F.run(m, seq);
      api.set({ cur: recs.length ? recs.at(-1).next : m.start, trace: recs.slice(-40), last: null });
    };

    const traceRows = st.trace.slice(-12).map((r, i, arr) => h('tr', null,
      h('td', null, String(st.trace.length - arr.length + i + 1)),
      h('td', null, r.state),
      h('td', null, m.inputs.map(n => `${n}=${r.inputs[n] ?? 0}`).join(' ')),
      h('td', null, m.outputs.filter(o => r.outputs[o]).join(' ') || '–'),
      h('td', null, r.next)));

    root.append(...[
      h('div', { class: 'controls' },
        h('label', null, 'Machine',
          h('select', { 'data-key': 'fsm-ex', onchange: e => api.set({ ...load(e.target.value) }) },
            Object.entries(F.EXAMPLES).map(([id, ex]) => h('option', { value: id, selected: id === st.ex ? 'selected' : null }, ex.title)))),
        h('button', { class: 'btn ghost small', 'data-key': 'fsm-reload', onclick: () => api.set({ ...load(st.ex) }) }, 'Reload this example')),
      h('div', { class: 'row' },
        h('div', { class: 'panel grow' },
          h('h2', null, `${m.type === 'moore' ? 'Moore' : 'Mealy'} machine · state ${st.cur}`),
          diagram(st, api),
          h('p', { class: 'hint' }, 'Drag states to rearrange. The highlighted state is the current one; the highlighted arrow is the last transition taken.')),
        h('div', { class: 'panel' },
          h('h2', null, 'Run it'),
          isRobot
            ? h('div', { class: 'io' }, ledEl('L bump', liveInputs.L), ledEl('R bump', liveInputs.R))
            : h('div', { class: 'io' }, m.inputs.map(n => switchEl(n, st.inp[n] ?? 0, v => api.set({ inp: { ...st.inp, [n]: v } }), `fsm-in-${n}`))),
          h('div', { class: 'io', style: { marginTop: '8px' } }, m.outputs.map(o => ledEl(o, live.outputs[o] ? 1 : 0))),
          h('p', { class: 'hint' }, m.type === 'mealy' ? 'Mealy outputs depend on the current state and the inputs right now.' : 'Moore outputs depend only on the current state.'),
          m.type === 'mealy' && !isRobot && !live.transition && m.inputs.some(n => st.inp[n])
            ? h('p', { class: 'err' }, `No transition matches ${m.inputs.map(n => `${n}=${st.inp[n] ?? 0}`).join(' ')} in ${st.cur}: the next clock keeps it in ${st.cur} with every output 0.` +
              (st.ex === 'vending' && m.inputs.every(n => st.inp[n]) ? ' This design assumes one coin per clock, so both coins at once are lost. Add a transition for N D if you want to handle it.' : ''))
            : null,
          h('div', { class: 'controls' },
            h('button', { class: 'btn primary', 'data-key': 'fsm-clock', onclick: clock }, 'Clock ↑'),
            h('button', { class: 'btn', 'aria-pressed': String(st.running), 'data-key': 'fsm-run', onclick: () => api.set({ running: !st.running }) }, st.running ? 'Stop' : 'Run'),
            h('label', null, h('input', { type: 'range', min: 1, max: 15, value: st.rate, 'data-key': 'fsm-rate', 'aria-label': 'Clock rate', oninput: e => api.set({ rate: Number(e.target.value) }) }), h('span', { class: 'mono' }, `${st.rate} Hz`)),
            h('button', { class: 'btn ghost', 'data-key': 'fsm-reset', onclick: () => api.set({ ...freshRun(m, st.ex), inp: st.inp }) }, 'Reset')),
          m.inputs.length === 1 && !isRobot ? h('div', { class: 'controls', style: { marginTop: '8px' } },
            h('label', null, `Feed ${m.inputs[0]} =`,
              h('input', { type: 'text', class: 'expr', value: st.bits, placeholder: 'e.g. 1101011', style: { minWidth: '120px', width: '140px' }, 'data-key': 'fsm-bits', oninput: e => api.set({ bits: e.target.value }), onkeydown: e => { if (e.key === 'Enter') runBits(); } })),
            h('button', { class: 'btn small', 'data-key': 'fsm-bits-run', onclick: runBits }, 'Run from start')) : null,
          isRobot ? h('div', { style: { marginTop: '10px' } }, arena(st),
            h('p', { class: 'hint' }, `Tick ${st.robot.ticks} · ${st.robot.hits} collisions. Each clock reads the bumpers, then the outputs drive the wheels for one tick.`)) : null,
          st.ex === 'traffic' ? h('div', { style: { marginTop: '10px' } }, trafficLights(live.outputs), h('p', { class: 'hint' }, 'C = a car is waiting on the side street. T = the timer has expired.')) : null,
          st.ex === 'vending' ? h('p', { class: 'hint' }, 'N = nickel inserted this cycle, D = dime. V = vend, C = return 5¢ change. Set one coin, clock once, then clear it. The design assumes at most one coin per clock.') : null)),
      h('div', { class: 'panel' },
        h('h2', null, 'Trace'),
        st.trace.length
          ? h('table', { class: 'tt' }, h('thead', null, h('tr', null, ['Cycle', 'State', 'Inputs', 'Outputs at 1', 'Next'].map(x => h('th', null, x)))), h('tbody', null, traceRows))
          : h('p', { class: 'hint' }, 'Clock the machine to fill the trace.')),
      editor(st, api),
    ].filter(Boolean));
  },

  check(st) {
    const r = F.checkDetector(st.m);
    if (r.pass) return { pass: true, msg: `Your ${st.m.type === 'moore' ? 'Moore' : 'Mealy'} machine with ${st.m.states.length} states detects 101. ${r.msg}` };
    if (st.ex !== 'detector' && !(st.m.inputs.length === 1 && st.m.inputs[0] === 'X')) return { pass: false, msg: 'Choose "Challenge: 101 detector" from the Machine menu to start.' };
    return { pass: false, msg: r.msg };
  },

  csv(st) {
    const m = st.m;
    return [['cycle', 'state', ...m.inputs, ...m.outputs, 'next'].join(','),
      ...st.trace.map((r, i) => [i + 1, r.state, ...m.inputs.map(n => r.inputs[n] ?? 0), ...m.outputs.map(o => r.outputs[o] ? 1 : 0), r.next].join(','))].join('\n') + '\n';
  },
};
