// SPDX-License-Identifier: GPL-2.0-only
// Shared widgets: bit toggles, switches, LEDs, segmented buttons, truth tables, waveforms.
import { h, s } from './dom.js';
import { X, valueAt } from '../engine/logic.js';

const lvl = v => (v === X ? 'x' : v ? 'on' : '');

// bits: array, index 0 = LSB; drawn MSB first.
// opts: { onToggle(i), classFor(i), labelFor(i), weightFor(i), gapAfter: Set of indices (gap drawn left of that bit), small, keyPrefix }
export function bitRow(bits, opts = {}) {
  const cols = [];
  for (let i = bits.length - 1; i >= 0; i--) {
    const btn = h('button', {
      class: ['bit', lvl(bits[i]), opts.classFor?.(i)],
      'aria-label': `${opts.labelFor ? opts.labelFor(i) : `bit ${i}`} is ${bits[i]}`,
      'aria-pressed': bits[i] === 1 ? 'true' : 'false',
      'data-key': `${opts.keyPrefix || 'bit'}-${i}`,
      disabled: !opts.onToggle,
      onclick: () => opts.onToggle?.(i),
    }, String(bits[i]));
    cols.push(h('div', { class: 'bit-col', style: opts.gapAfter?.has(i) ? { marginRight: '10px' } : null },
      opts.weightFor ? h('span', { class: 'weight' }, opts.weightFor(i)) : null,
      btn,
      h('span', { class: 'pos' }, opts.labelFor ? opts.labelFor(i) : String(i))));
  }
  return h('div', { class: ['bits', opts.small && 'small'] }, cols);
}

export function switchEl(label, value, onChange, key) {
  return h('button', {
    class: ['switch', value ? 'on' : ''],
    role: 'switch',
    'aria-checked': value ? 'true' : 'false',
    'aria-label': `${label} = ${value}`,
    'data-key': key || `sw-${label}`,
    onclick: () => onChange(value ? 0 : 1),
  }, h('span', { class: 'lbl' }, label), h('span', { class: 'knob' }), h('span', { class: 'val' }, String(value)));
}

export function ledEl(label, value) {
  return h('div', { class: ['led', lvl(value)], role: 'img', 'aria-label': `${label} = ${value}` },
    h('span', { class: 'lamp' }), h('span', { class: 'lbl' }, `${label}=${value}`));
}

export function segmented(options, value, onChange, key) {
  return h('div', { class: 'seg', role: 'group' },
    options.map(o => {
      const [val, label] = Array.isArray(o) ? o : [o, o];
      return h('button', { 'aria-pressed': String(val === value), 'data-key': `${key}-${val}`, onclick: () => onChange(val) }, label);
    }));
}

// rows: [{ inputs:[], outputs:[] }]
export function truthTable({ inputs, outputs, rows, current = -1, onOutputClick = null, cellClass = null }) {
  return h('table', { class: 'tt' },
    h('thead', null, h('tr', null,
      inputs.map(n => h('th', null, n)),
      outputs.map((n, k) => h('th', { class: k === 0 ? 'sep' : null }, n)))),
    h('tbody', null, rows.map((r, i) => h('tr', { class: i === current ? 'current' : null },
      r.inputs.map(v => h('td', null, String(v))),
      r.outputs.map((v, k) => h('td', {
        class: [k === 0 && 'sep', v === 1 && 'one', v === X && 'x', onOutputClick && 'click', cellClass?.(i, k)],
        tabindex: onOutputClick ? 0 : null,
        role: onOutputClick ? 'button' : null,
        'data-key': onOutputClick ? `tt-${i}-${k}` : null,
        'aria-label': onOutputClick ? `row ${i} output ${v}, click to change` : null,
        onclick: onOutputClick ? () => onOutputClick(i, k) : null,
        onkeydown: onOutputClick ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOutputClick(i, k); } } : null,
      }, String(v)))))));
}

// Waveform viewer. traces: [{ name, hist: [{t, v}] }]. t0..t1 window.
// opts: { marks: [t], glitches: { name: [[ta, tb]] }, unit }
export function waveform(traces, t0, t1, opts = {}) {
  const left = 64, right = 16, rowH = 34, top = opts.bands ? 40 : 22;
  const W = 720, H = top + traces.length * rowH + 22;
  const X0 = t => left + ((t - t0) / (t1 - t0)) * (W - left - right);
  const els = [];
  // grid every integer time unit (or step to keep ~20 lines)
  const step = Math.max(1, Math.ceil((t1 - t0) / 24));
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) {
    els.push(s('line', { class: 'grid', x1: X0(t), x2: X0(t), y1: top - 6, y2: H - 18 }));
    els.push(s('text', { x: X0(t), y: H - 4, 'text-anchor': 'middle' }, String(t)));
  }
  els.push(s('text', { x: 4, y: 12, style: 'font-size:11px' }, opts.unit || 'ns'));
  traces.forEach((tr, k) => {
    const yHi = top + k * rowH + 4, yLo = top + k * rowH + rowH - 10;
    els.push(s('text', { class: 'name', x: 8, y: (yHi + yLo) / 2 + 4 }, tr.name));
    for (const [ta, tb] of opts.glitches?.[tr.name] || []) {
      els.push(s('rect', { class: 'glitch', x: X0(ta), y: yHi - 3, width: Math.max(2, X0(tb) - X0(ta)), height: yLo - yHi + 6, rx: 3 }));
    }
    // build points
    const pts = [];
    let v = valueAt(tr.hist, t0);
    let t = t0;
    const changes = tr.hist.filter(p => p.t > t0 && p.t <= t1);
    const yOf = val => (val === 1 ? yHi : yLo);
    const segs = [];
    for (const p of changes) { segs.push([t, p.t, v]); t = p.t; v = p.v; }
    segs.push([t, t1, v]);
    let d = '';
    segs.forEach(([ta, tb, val], i) => {
      if (val === X) {
        els.push(s('rect', { class: 'xfill', x: X0(ta), y: yHi, width: X0(tb) - X0(ta), height: yLo - yHi }));
        d += ` M${X0(tb)} ${yLo}`;
        return;
      }
      const y = yOf(val);
      d += i === 0 || segs[i - 1][2] === X ? ` M${X0(ta)} ${y}` : ` V${y}`;
      d += ` H${X0(tb)}`;
    });
    els.push(s('path', { class: 'trace', d }));
    void pts;
  });
  for (const m of opts.marks || []) els.push(s('line', { class: 'mark', x1: X0(m), x2: X0(m), y1: top - 8, y2: H - 18 }));
  for (const b of opts.bands || []) {
    const xa = X0(Math.max(t0, b.t0)), xb = X0(Math.min(t1, b.t1));
    els.push(s('line', { x1: xa + 1, x2: xb - 1, y1: 26, y2: 26, stroke: b.color || 'var(--accent)', 'stroke-width': 2 }));
    els.push(s('text', { x: (xa + xb) / 2, y: 20, 'text-anchor': 'middle', style: `fill:${b.color || 'var(--accent)'};font-size:11px` }, b.text));
  }
  for (const sm of opts.samples || []) {
    const row = traces.findIndex(tr => tr.name === sm.trace);
    const y0 = top + Math.max(0, row) * rowH;
    els.push(s('line', { x1: X0(sm.t), x2: X0(sm.t), y1: y0, y2: y0 + rowH - 6, stroke: sm.ok === false ? 'var(--bad)' : 'var(--accent)', 'stroke-width': 1.5, 'stroke-dasharray': '2 2' }));
    els.push(s('circle', { cx: X0(sm.t), cy: y0 + rowH - 6, r: 3.5, fill: sm.ok === false ? 'var(--bad)' : 'var(--accent)' }));
  }
  return s('svg', { class: 'wave', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Waveform of ' + traces.map(t => t.name).join(', ') }, els);
}

// Time spans where a net leaves its start value and comes back (a glitch), after time `from`.
export function glitchSpans(hist, from) {
  const spans = [];
  const start = valueAt(hist, from - 1e-9);
  const pts = hist.filter(p => p.t >= from);
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].v !== start && pts[i].v !== X) {
      const back = pts.slice(i + 1).find(p => p.v === start);
      if (back) { spans.push([pts[i].t, back.t]); i = pts.indexOf(back); }
    }
  }
  return spans;
}

// x-y line plot with axes. series: [{ pts: [[x, y]], color, step (draw as steps), dash, width, label, dots }]
// opts: { x: [min, max], y: [min, max], xLabel, yLabel, height, hlines: [{ y, label, color }], vlines: [{ x, label }], ticks }
export function linePlot(series, opts) {
  const W = 720, H = opts.height || 260, L = 56, R = 16, B = 40;
  const T = series.some(se => se.label) ? 30 : 16;
  const [x0, x1] = opts.x, [y0, y1] = opts.y;
  const X = x => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const els = [];
  const nice = (a, b, n) => {
    const span = (b - a) / n, mag = 10 ** Math.floor(Math.log10(span));
    const step = [1, 2, 5, 10].map(m => m * mag).find(st => st >= span) || mag * 10;
    const out = [];
    for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
    return out;
  };
  const fmt = v => (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(0) : String(Number(v.toPrecision(4))));
  for (const v of nice(x0, x1, 8)) {
    els.push(s('line', { x1: X(v), x2: X(v), y1: T, y2: H - B, stroke: 'var(--line)' }));
    els.push(s('text', { x: X(v), y: H - B + 16, 'text-anchor': 'middle', class: 'muted' }, (opts.xFmt || fmt)(v)));
  }
  for (const v of nice(y0, y1, 5)) {
    els.push(s('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: 'var(--line)' }));
    els.push(s('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'muted' }, (opts.yFmt || fmt)(v)));
  }
  if (opts.xLabel) els.push(s('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle', class: 'muted' }, opts.xLabel));
  if (opts.yLabel) els.push(s('text', { x: 14, y: T + (H - T - B) / 2, 'text-anchor': 'middle', class: 'muted', transform: `rotate(-90 14 ${T + (H - T - B) / 2})` }, opts.yLabel));
  for (const hl of opts.hlines || []) {
    els.push(s('line', { x1: L, x2: W - R, y1: Y(hl.y), y2: Y(hl.y), stroke: hl.color || 'var(--muted)', 'stroke-dasharray': '5 4' }));
    if (hl.label) els.push(s('text', { x: W - R - 4, y: Y(hl.y) - 5, 'text-anchor': 'end', style: `fill:${hl.color || 'var(--muted)'};font-size:12px` }, hl.label));
  }
  for (const vl of opts.vlines || []) {
    els.push(s('line', { x1: X(vl.x), x2: X(vl.x), y1: T, y2: H - B, stroke: vl.color || 'var(--accent)', 'stroke-dasharray': '4 3' }));
    if (vl.label) els.push(s('text', { x: X(vl.x) + 4, y: T + 12, style: `fill:${vl.color || 'var(--accent)'};font-size:12px` }, vl.label));
  }
  const clipId = `clip${Math.random().toString(36).slice(2, 8)}`;
  els.push(s('defs', null, s('clipPath', { id: clipId }, s('rect', { x: L, y: T, width: W - L - R, height: H - T - B }))));
  const g = s('g', { 'clip-path': `url(#${clipId})` });
  for (const se of series) {
    if (!se.pts.length) continue;
    if (!se.dotsOnly) {
      let d = '';
      se.pts.forEach(([x, y], i) => {
        if (i === 0) d += `M${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
        else if (se.step) d += `H${X(x).toFixed(1)}V${Y(y).toFixed(1)}`;
        else d += `L${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
      });
      g.appendChild(s('path', { d, fill: 'none', stroke: se.color || 'var(--accent)', 'stroke-width': se.width || 2, 'stroke-dasharray': se.dash || null }));
    }
    if (se.dots) for (const [x, y] of se.pts) g.appendChild(s('circle', { cx: X(x), cy: Y(y), r: se.r || 3.5, fill: se.color || 'var(--accent)' }));
  }
  els.push(g);
  els.push(s('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'none', stroke: 'var(--line)' }));
  const legend = series.filter(se => se.label);
  let lx = L + 10;
  legend.forEach(se => {
    els.push(s('line', { x1: lx, x2: lx + 18, y1: 12, y2: 12, stroke: se.color || 'var(--accent)', 'stroke-width': 3, 'stroke-dasharray': se.dash || null }));
    els.push(s('text', { x: lx + 24, y: 16, style: 'font-size:12px;fill:var(--ink)' }, se.label));
    lx += 24 + se.label.length * 7.3 + 22;
  });
  return s('svg', { class: 'wave', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.aria || 'plot' }, els);
}

// A clock that calls tick() every `ms` while the element with data-key `alive` is on the page.
export function ticker(alive, ms, tick) {
  const id = setInterval(() => {
    if (!document.querySelector(`[data-key="${alive}"]`)) { clearInterval(id); return; }
    tick();
  }, ms);
  return id;
}
