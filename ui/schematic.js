// SPDX-License-Identifier: GPL-2.0-only
// SVG gate symbols, wires and CMOS transistor drawings.
import { s } from './dom.js';
import { X } from '../engine/logic.js';

export const wireClass = v => (v === X ? 'wire x' : v === 1 ? 'wire hi' : 'wire');

export function wire(points, v, extra = {}) {
  return s('polyline', { class: wireClass(v), points: points.map(p => p.join(',')).join(' '), ...extra });
}

export function dot(x, y, v) { return s('circle', { class: v === 1 ? 'dot hi' : 'dot', cx: x, cy: y, r: 3.2 }); }

const INVERTING = new Set(['NOT', 'NAND', 'NOR', 'XNOR']);

// Draws a gate with its left edge at x, top at y. Returns { el, ins: [[x,y]], out: [x,y] }.
export function gate(type, x, y, n = 2, { w = 50, label = null, size = null } = {}) {
  const single = type === 'NOT' || type === 'BUF';
  const hgt = size ?? (single ? 34 : Math.max(40, n * 14));
  const parts = [];
  let xe;
  let inset = () => 0;
  if (type === 'AND' || type === 'NAND') {
    const r = hgt / 2;
    parts.push(s('path', { class: 'gate', d: `M${x} ${y} H${x + w / 2} A${r} ${r} 0 0 1 ${x + w / 2} ${y + hgt} H${x} Z` }));
    xe = x + w / 2 + r;
  } else if (single) {
    parts.push(s('path', { class: 'gate', d: `M${x} ${y} L${x + w * 0.7} ${y + hgt / 2} L${x} ${y + hgt} Z` }));
    xe = x + w * 0.7;
  } else {
    parts.push(s('path', { class: 'gate', d: `M${x} ${y} Q${x + w * 0.35} ${y + hgt / 2} ${x} ${y + hgt} Q${x + w * 0.7} ${y + hgt} ${x + w} ${y + hgt / 2} Q${x + w * 0.7} ${y} ${x} ${y} Z` }));
    inset = t => 0.7 * w * t * (1 - t);
    xe = x + w;
    if (type === 'XOR' || type === 'XNOR') {
      parts.push(s('path', { class: 'gate', fill: 'none', d: `M${x - 8} ${y} Q${x - 8 + w * 0.35} ${y + hgt / 2} ${x - 8} ${y + hgt}` }));
    }
  }
  let outX = xe;
  if (INVERTING.has(type)) { parts.push(s('circle', { class: 'bubble', cx: xe + 5, cy: y + hgt / 2, r: 5 })); outX = xe + 10; }
  const ins = [];
  for (let k = 0; k < n; k++) {
    const t = single ? 0.5 : (k + 1) / (n + 1);
    ins.push([x + inset(t) - (type === 'XOR' || type === 'XNOR' ? 8 : 0), y + t * hgt]);
  }
  if (label) parts.push(s('text', { x: x + (xe - x) / 2 - 4, y: y + hgt / 2 + 4, 'text-anchor': 'middle', class: 'muted' }, label));
  return { el: s('g', null, parts), ins, out: [outX, y + hgt / 2], h: hgt };
}

// A MOSFET drawn vertically between (x, yd) and (x, ys). Gate lead runs left to gx.
export function fet({ x, yd, ys, gx, on, pmos, label, dv, sv }) {
  const mid = (yd + ys) / 2;
  const half = Math.min(22, (ys - yd) / 2 - 8);
  const parts = [
    s('line', { class: wireClass(dv), x1: x, y1: yd, x2: x, y2: mid - half }),
    s('line', { class: wireClass(sv), x1: x, y1: mid + half, x2: x, y2: ys }),
    s('line', { class: on ? 'fet on' : 'fet', x1: x, y1: mid - half, x2: x, y2: mid + half, 'stroke-dasharray': on ? null : '5 4' }),
    s('line', { class: 'gate', x1: x - 9, y1: mid - half + 3, x2: x - 9, y2: mid + half - 3 }),
  ];
  const leadEnd = pmos ? x - 19 : x - 9;
  if (pmos) parts.push(s('circle', { class: 'bubble', cx: x - 14, cy: mid, r: 4.5 }));
  parts.push(s('line', { class: 'gate', x1: gx, y1: mid, x2: leadEnd, y2: mid }));
  parts.push(s('text', { x: x + 8, y: mid + 4, class: 'muted' }, `${pmos ? 'P' : 'N'}${label}${on ? ' on' : ' off'}`));
  return { el: s('g', null, parts), gateY: mid };
}

export function rail(x1, x2, y, name) {
  return s('g', null,
    s('line', { class: 'rail', x1, x2, y1: y, y2: y }),
    s('text', { x: x2 + 6, y: y + 4, class: 'muted' }, name));
}
