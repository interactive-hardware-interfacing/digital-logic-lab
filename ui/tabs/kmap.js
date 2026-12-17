// SPDX-License-Identifier: GPL-2.0-only
// Tab 4: truth tables, K-maps, minimal sum of products, and checking a typed answer.
import { h, s } from '../dom.js';
import { segmented, truthTable } from '../components.js';
import * as K from '../../engine/kmap.js';
import { gate, wire } from '../schematic.js';
import { X } from '../../engine/logic.js';

const CHALLENGE_MINTERMS = [0, 2, 5, 7, 8, 10, 13, 15];
const challengeFn = () => Array.from({ length: 16 }, (_, m) => (CHALLENGE_MINTERMS.includes(m) ? '1' : '0')).join('');
const COLORS = ['#2563eb', '#d97706', '#0f9d58', '#9333ea', '#dc2626', '#0891b2', '#be185d', '#65a30d'];

const toArr = str => [...str].map(c => (c === '1' ? 1 : c === 'X' ? 'X' : 0));
const toStr = arr => arr.map(v => (v === 1 ? '1' : v === 'X' ? 'X' : '0')).join('');
const cycle = c => (c === '0' ? '1' : c === '1' ? 'X' : '0');

// Split a set of row/column positions into contiguous runs, allowing wrap-around.
function runs(idx, size) {
  const sorted = [...new Set(idx)].sort((a, b) => a - b);
  if (sorted.length === size) return [[0, size - 1]];
  const gaps = [];
  for (let i = 1; i < sorted.length; i++) if (sorted[i] !== sorted[i - 1] + 1) gaps.push(i);
  if (gaps.length === 0) return [[sorted[0], sorted[sorted.length - 1]]];
  const g = gaps[0];
  return [[sorted[0], sorted[g - 1]], [sorted[g], sorted[sorted.length - 1]]];
}

function kmapSvg(fn, n, { terms, wrong, onCell }) {
  const L = K.kmapLayout(n);
  const C = 56, left = 76, top = 64;
  const rows = L.cells.length, cols = L.cells[0].length;
  const W = left + cols * C + 20, H = top + rows * C + 16;
  const parts = [];
  parts.push(s('text', { x: left - 10, y: top - 14, 'text-anchor': 'end', class: 'muted' }, `${L.rowLabel} \\ ${L.colLabel}`));
  L.colHeads.forEach((t, c) => parts.push(s('text', { x: left + c * C + C / 2, y: top - 12, 'text-anchor': 'middle' }, t)));
  L.rowHeads.forEach((t, r) => parts.push(s('text', { x: left - 12, y: top + r * C + C / 2 + 5, 'text-anchor': 'end' }, t)));
  const labels = [];
  L.cells.forEach((row, r) => row.forEach((m, c) => {
    const v = fn[m];
    const bad = wrong?.includes(m);
    parts.push(s('rect', {
      x: left + c * C, y: top + r * C, width: C, height: C, tabindex: 0, role: 'button', 'data-key': `kc-${m}`,
      style: 'cursor:pointer', 'aria-label': `minterm ${m}, value ${v}. Click to change.`,
      fill: bad ? 'var(--x-soft)' : 'var(--panel)', stroke: bad ? 'var(--bad)' : 'var(--line)', 'stroke-width': bad ? 2 : 1,
      onclick: () => onCell(m),
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCell(m); } },
    }));
    labels.push(s('text', { x: left + c * C + C - 5, y: top + C * r + C - 5, 'text-anchor': 'end', class: 'muted', style: 'font-size:10px;pointer-events:none' }, String(m)));
    labels.push(s('text', {
      x: left + c * C + C / 2, y: top + r * C + C / 2 + 7, 'text-anchor': 'middle',
      style: `pointer-events:none;font-size:20px;font-weight:700;fill:${v === 1 ? 'var(--one)' : v === 'X' ? 'var(--x)' : 'var(--muted)'}`,
    }, String(v)));
  }));
  // Group outlines
  (terms || []).forEach((t, i) => {
    const ms = K.mintermsOf(t, n);
    const rs = [], cs = [];
    L.cells.forEach((row, r) => row.forEach((m, c) => { if (ms.includes(m)) { rs.push(r); cs.push(c); } }));
    const inset = 4 + (i % 4) * 4;
    for (const [r0, r1] of runs(rs, rows)) for (const [c0, c1] of runs(cs, cols)) {
      parts.push(s('rect', {
        x: left + c0 * C + inset, y: top + r0 * C + inset,
        width: (c1 - c0 + 1) * C - 2 * inset, height: (r1 - r0 + 1) * C - 2 * inset,
        rx: 12, fill: COLORS[i % COLORS.length], 'fill-opacity': 0.08, stroke: COLORS[i % COLORS.length], 'stroke-width': 2.5,
        'pointer-events': 'none',
      }));
    }
  });
  parts.push(...labels);
  return s('svg', { class: 'schem', viewBox: `0 0 ${W} ${H}`, width: W, role: 'group', 'aria-label': 'Karnaugh map' }, parts);
}

function circuitSvg(terms, n) {
  if (terms.length === 0) return h('p', { class: 'hint' }, 'F = 0: tie the output to ground. No gates needed.');
  if (terms.length === 1 && terms[0].mask === 2 ** n - 1) return h('p', { class: 'hint' }, 'F = 1: tie the output to VDD. No gates needed.');
  const parts = [];
  let y = 12;
  const outs = [];
  const lits = t => K.termString(t, n).match(/[A-D]'?/g);
  terms.forEach((t, i) => {
    const ls = lits(t);
    const color = COLORS[i % COLORS.length];
    if (ls.length === 1) {
      parts.push(s('text', { x: 18, y: y + 14 }, ls[0]));
      parts.push(s('line', { x1: 40, y1: y + 10, x2: 150, y2: y + 10, stroke: color, 'stroke-width': 2 }));
      outs.push([150, y + 10, color]);
      y += 34;
      return;
    }
    const g = gate('AND', 80, y, ls.length, { w: 50 });
    parts.push(g.el);
    ls.forEach((l, k) => {
      parts.push(s('text', { x: 18, y: g.ins[k][1] + 4 }, l));
      parts.push(s('line', { x1: 40, y1: g.ins[k][1], x2: g.ins[k][0], y2: g.ins[k][1], stroke: 'var(--muted)', 'stroke-width': 1.5 }));
    });
    parts.push(s('line', { x1: g.out[0], y1: g.out[1], x2: 150, y2: g.out[1], stroke: color, 'stroke-width': 2 }));
    outs.push([150, g.out[1], color]);
    y += g.h + 14;
  });
  const total = y;
  const orH = Math.max(44, terms.length * 16);
  const oy = Math.max(10, total / 2 - orH / 2 - 6);
  const og = gate('OR', 220, oy, terms.length, { w: 56, size: orH });
  parts.push(og.el);
  outs.forEach(([x, yy, color], k) => {
    const [ix, iy] = og.ins[k];
    const bend = 170 + k * 6;
    parts.push(s('polyline', { points: `${x},${yy} ${bend},${yy} ${bend},${iy} ${ix},${iy}`, fill: 'none', stroke: color, 'stroke-width': 2 }));
  });
  parts.push(s('line', { x1: og.out[0], y1: og.out[1], x2: og.out[0] + 40, y2: og.out[1], class: 'wire hi' }));
  parts.push(s('text', { x: og.out[0] + 46, y: og.out[1] + 4 }, 'F'));
  return s('svg', { class: 'schem', viewBox: `0 0 340 ${Math.max(total, oy + orH + 10)}`, width: 340, role: 'img', 'aria-label': 'Two-level AND-OR circuit' }, parts);
}

function sigma(fn) {
  const ones = [], dc = [];
  fn.forEach((v, m) => { if (v === 1) ones.push(m); else if (v === 'X') dc.push(m); });
  return `F = Σm(${ones.join(', ')})${dc.length ? ` + d(${dc.join(', ')})` : ''}`;
}

function answerResult(st, fn, n, min) {
  if (!st.expr.trim()) return { node: h('p', { class: 'hint' }, 'Type a sum of products, for example A\'B + CD.'), wrong: null };
  let ast;
  try { ast = K.parseExpression(st.expr, n); } catch (e) { return { node: h('p', { class: 'err' }, e.message), wrong: null }; }
  const res = K.checkAgainst(fn, ast, n);
  const cost = K.sopCost(ast);
  const minLits = min.terms.reduce((a, t) => a + K.literalCount(t, n), 0);
  if (!res.equivalent) {
    return { node: h('p', { class: 'err' }, `Not equal to F. It differs at minterm${res.wrongMinterms.length > 1 ? 's' : ''} ${res.wrongMinterms.join(', ')} (outlined in red on the map).`), wrong: res.wrongMinterms, ast };
  }
  if (!cost) return { node: h('p', { class: 'ok' }, 'Equal to F, but it is not written as a sum of products.'), wrong: null, ast };
  const minimal = cost.terms === min.terms.length && cost.literals === minLits;
  return {
    node: h('p', { class: minimal ? 'ok' : 'hint' },
      `Equal to F. Yours: ${cost.terms} term${cost.terms === 1 ? '' : 's'}, ${cost.literals} literal${cost.literals === 1 ? '' : 's'}. ` +
      (minimal ? 'That is minimal.' : `Minimal: ${min.terms.length} terms, ${minLits} literals. Look for bigger groups.`)),
    wrong: null, ast, minimal,
  };
}

export default {
  defaults: () => ({ n: 4, fn: challengeFn(), expr: '', reveal: false, source: null }),

  render(root, st, api) {
    const n = st.n;
    const fn = toArr(st.fn);
    const min = K.minimizeSOP(fn, n);
    const ans = answerResult(st, fn, n, min);
    const names = K.VAR_NAMES.slice(0, n);
    const setCell = m => {
      const arr = [...st.fn];
      arr[m] = cycle(arr[m]);
      api.set({ fn: arr.join(''), source: null });
    };
    const rows = fn.map((v, m) => ({ inputs: names.map((_, i) => (m >> (n - 1 - i)) & 1), outputs: [v === 'X' ? X : v] }));

    root.append(...[
      h('div', { class: 'controls' },
        h('span', null, 'Variables'),
        segmented([[2, '2'], [3, '3'], [4, '4']], n, nn => api.set({ n: nn, fn: '0'.repeat(2 ** nn), expr: '', source: null }), 'n'),
        h('button', { class: 'btn', 'data-key': 'clear', onclick: () => api.set({ fn: '0'.repeat(2 ** n), source: null }) }, 'Clear'),
        h('button', {
          class: 'btn', 'data-key': 'random',
          onclick: () => api.set({ fn: Array.from({ length: 2 ** n }, () => { const r = Math.random(); return r < 0.45 ? '0' : r < 0.9 ? '1' : 'X'; }).join(''), source: null }),
        }, 'Random'),
        h('button', { class: 'btn', 'data-key': 'load-ch', onclick: () => api.set({ n: 4, fn: challengeFn(), source: null, reveal: false }) }, 'Load challenge F'),
        h('button', { class: 'btn', 'aria-pressed': String(st.reveal), 'data-key': 'reveal', onclick: () => api.set({ reveal: !st.reveal }) }, st.reveal ? 'Hide minimal solution' : 'Show minimal solution')),
      st.source ? h('p', { class: 'hint' }, `Loaded from tab 5: ${st.source}.`) : null,
      h('p', { class: 'mono', style: { margin: 0 } }, sigma(fn)),
      h('div', { class: 'row' },
        h('div', { class: 'panel' }, h('h2', null, 'Truth table'),
          truthTable({ inputs: names, outputs: ['F'], rows, onOutputClick: m => setCell(m) }),
          h('p', { class: 'hint' }, 'Click an output: 0 → 1 → X → 0.')),
        h('div', { class: 'panel grow' }, h('h2', null, 'K-map'),
          kmapSvg(fn, n, { terms: st.reveal ? min.terms : [], wrong: ans.wrong, onCell: setCell }),
          h('p', { class: 'hint' }, 'Cells are in Gray-code order, so neighbours (including across the edges) differ in one variable. Small numbers (bottom right) are minterm indices.'))),
      h('div', { class: 'row' },
        h('div', { class: 'panel grow' }, h('h2', null, 'Your answer'),
          h('div', { class: 'controls' },
            h('label', null, 'F =',
              h('input', {
                type: 'text', class: 'expr', value: st.expr, 'data-key': 'expr', placeholder: "e.g. B'D' + BD",
                'aria-label': 'Your expression for F', spellcheck: 'false', autocomplete: 'off',
                oninput: e => api.set({ expr: e.target.value }),
              })),
            h('button', {
              class: 'btn small ghost', 'data-key': 'load-expr', disabled: !ans.ast,
              title: 'Replace F with the truth table of your expression',
              onclick: () => api.set({ fn: toStr(K.astToTable(ans.ast, n)), source: null }),
            }, 'Set F from my expression')),
          ans.node),
        st.reveal
          ? h('div', { class: 'panel grow' }, h('h2', null, 'Minimal sum of products'),
            h('p', { class: 'mono', style: { fontSize: '17px', margin: '0 0 6px' } }, `F = ${min.expression}`),
            h('div', { class: 'terms' }, min.terms.map((t, i) => h('span', { class: 'term', style: { borderColor: COLORS[i % COLORS.length], color: COLORS[i % COLORS.length] } },
              `${K.termString(t, n)}  ·  m(${K.mintermsOf(t, n).join(',')})`))),
            circuitSvg(min.terms, n))
          : h('div', { class: 'panel grow' }, h('h2', null, 'Minimal sum of products'),
            h('p', { class: 'hint' }, 'Hidden. Work it out on the map first, then use "Show minimal solution" to compare.')))].filter(Boolean));
  },

  check(st) {
    if (st.n !== 4 || st.fn !== challengeFn()) return { pass: false, msg: 'Load the challenge function (button above) to attempt it.' };
    if (!st.expr.trim()) return { pass: false, msg: 'Type your minimized expression in "Your answer".' };
    const fn = toArr(st.fn);
    let ast;
    try { ast = K.parseExpression(st.expr, 4); } catch { return { pass: false, msg: 'Your expression has a syntax error.' }; }
    const res = K.checkAgainst(fn, ast, 4);
    if (!res.equivalent) return { pass: false, msg: 'Your expression does not match F yet.' };
    const cost = K.sopCost(ast);
    const min = K.minimizeSOP(fn, 4);
    const minLits = min.terms.reduce((a, t) => a + K.literalCount(t, 4), 0);
    if (!cost) return { pass: false, msg: 'Correct function, but write it as a sum of products.' };
    if (cost.terms !== min.terms.length || cost.literals !== minLits) return { pass: false, msg: `Correct, with ${cost.literals} literals. It can be done with fewer.` };
    return { pass: true, msg: `Minimal: ${st.expr.trim()}. Notice the corner group: the four corners are neighbours because the map wraps.` };
  },

  csv(st) {
    const n = st.n;
    const fn = toArr(st.fn);
    const names = K.VAR_NAMES.slice(0, n);
    const lines = [[...names, 'F'].join(',')];
    fn.forEach((v, m) => lines.push([...names.map((_, i) => (m >> (n - 1 - i)) & 1), v].join(',')));
    return lines.join('\n') + '\n';
  },
};
