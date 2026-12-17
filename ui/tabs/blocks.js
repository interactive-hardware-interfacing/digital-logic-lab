// SPDX-License-Identifier: GPL-2.0-only
// Tab 5: 4:1 multiplexer, 2:4 decoder and a hex/BCD 7-segment decoder.
import { h, s } from '../dom.js';
import { switchEl, ledEl, segmented, bitRow } from '../components.js';
import { evaluate } from '../../engine/logic.js';
import * as B from '../../engine/blocks.js';
import { wire } from '../schematic.js';

function muxPanel(st, api) {
  const iv = { S1: st.s1, S0: st.s0, D0: st.d[0], D1: st.d[1], D2: st.d[2], D3: st.d[3] };
  const y = evaluate(B.mux4(), iv).Y;
  const sel = st.s1 * 2 + st.s0;
  const ys = [50, 90, 130, 170];
  const parts = [s('polygon', { class: 'box', points: '150,20 230,50 230,170 150,200' })];
  ys.forEach((yy, i) => {
    parts.push(s('text', { x: 10, y: yy + 4 }, `D${i}=${st.d[i]}`));
    parts.push(wire([[64, yy], [150, yy]], st.d[i]));
    parts.push(s('line', { x1: 150, y1: yy, x2: 230, y2: 110, stroke: i === sel ? (st.d[i] ? 'var(--one)' : 'var(--zero)') : 'var(--line)', 'stroke-width': i === sel ? 3 : 1, 'stroke-dasharray': i === sel ? null : '3 4' }));
  });
  parts.push(wire([[230, 110], [300, 110]], y), s('text', { x: 306, y: 114 }, `Y=${y}`));
  parts.push(wire([[175, 192], [175, 236]], st.s1), s('text', { x: 175, y: 252, 'text-anchor': 'middle' }, `S1=${st.s1}`));
  parts.push(wire([[205, 181], [205, 236]], st.s0), s('text', { x: 215, y: 252, 'text-anchor': 'start' }, `S0=${st.s0}`));
  parts.push(s('text', { x: 190, y: 116, 'text-anchor': 'middle', class: 'muted' }, 'MUX'));
  const setD = (i, v) => { const d = [...st.d]; d[i] = v; api.set({ d }); };
  return h('div', { class: 'panel grow' },
    h('h2', null, '4:1 multiplexer'),
    h('div', { class: 'io' },
      switchEl('S1', st.s1, v => api.set({ s1: v }), 'mux-S1'), switchEl('S0', st.s0, v => api.set({ s0: v }), 'mux-S0'),
      h('span', { style: { width: '12px' } }),
      [0, 1, 2, 3].map(i => switchEl(`D${i}`, st.d[i], v => setD(i, v), `mux-D${i}`)),
      ledEl('Y', y)),
    s('svg', { class: 'schem', viewBox: '0 0 360 260', width: 360, role: 'img', 'aria-label': `Multiplexer passing D${sel} to Y` }, parts),
    h('p', { class: 'hint' }, `Select = ${st.s1}${st.s0}₂ = ${sel}, so Y follows D${sel}.`));
}

function decoderPanel(st, api) {
  const v = evaluate(B.decoder2to4(), { EN: st.en, A1: st.a1, A0: st.a0 });
  const outs = [0, 1, 2, 3].map(i => v[`Y${i}`]);
  const parts = [s('rect', { class: 'box', x: 120, y: 20, width: 90, height: 170, rx: 6 }), s('text', { x: 165, y: 110, 'text-anchor': 'middle', class: 'muted' }, '2:4')];
  [['EN', st.en, 50], ['A1', st.a1, 105], ['A0', st.a0, 160]].forEach(([n, val, yy]) => {
    parts.push(s('text', { x: 10, y: yy + 4 }, `${n}=${val}`), wire([[64, yy], [120, yy]], val));
  });
  outs.forEach((o, i) => {
    const yy = 40 + i * 43;
    parts.push(wire([[210, yy], [270, yy]], o), s('text', { x: 276, y: yy + 4 }, `Y${i}=${o}`));
  });
  return h('div', { class: 'panel grow' },
    h('h2', null, '2:4 decoder'),
    h('div', { class: 'io' },
      switchEl('EN', st.en, x => api.set({ en: x }), 'dec-EN'), switchEl('A1', st.a1, x => api.set({ a1: x }), 'dec-A1'), switchEl('A0', st.a0, x => api.set({ a0: x }), 'dec-A0'),
      outs.map((o, i) => ledEl(`Y${i}`, o))),
    s('svg', { class: 'schem', viewBox: '0 0 340 210', width: 340, role: 'img', 'aria-label': 'Decoder block' }, parts),
    h('p', { class: 'hint' }, st.en ? `Address ${st.a1}${st.a0}₂ = ${st.a1 * 2 + st.a0} turns on Y${st.a1 * 2 + st.a0} only. This is how an address selects one memory chip.` : 'Enable is 0: every output is off.'));
}

const hbar = (x, y, len) => `${x},${y} ${x + 8},${y - 8} ${x + len - 8},${y - 8} ${x + len},${y} ${x + len - 8},${y + 8} ${x + 8},${y + 8}`;
const vbar = (x, y, len) => `${x},${y} ${x + 8},${y + 8} ${x + 8},${y + len - 8} ${x},${y + len} ${x - 8},${y + len - 8} ${x - 8},${y + 8}`;
const SEG_SHAPES = { a: hbar(24, 16, 72), g: hbar(24, 100, 72), d: hbar(24, 184, 72), f: vbar(18, 22, 72), b: vbar(102, 22, 72), e: vbar(18, 106, 72), c: vbar(102, 106, 72) };

function sevenPanel(st, api) {
  const bits = [0, 1, 2, 3].map(i => (st.v >> i) & 1);
  const segs = B.sevenSegment(st.v);
  const invalid = st.mode === 'bcd' && st.v > 9;
  const display = s('svg', { class: 'seven', viewBox: '0 0 120 200', role: 'img', 'aria-label': invalid ? 'Not a BCD digit' : `Display shows ${st.v.toString(16).toUpperCase()}` },
    B.SEGMENTS.map(k => s('polygon', { class: segs[k] && !invalid ? 'seg-on' : 'seg-off', points: SEG_SHAPES[k] })),
    B.SEGMENTS.map(k => {
      const pts = SEG_SHAPES[k].split(' ').map(p => p.split(',').map(Number));
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      return s('text', { x: cx, y: cy + 4, 'text-anchor': 'middle', style: 'font-size:11px;font-family:var(--mono);fill:var(--muted)' }, k);
    }));
  const send = () => api.go('kmap', {
    n: 4, fn: B.segmentFunction(st.seg, st.mode).map(v => (v === 'X' ? 'X' : String(v))).join(''), expr: '', reveal: false,
    source: `segment ${st.seg} of the 7-segment decoder (${st.mode === 'bcd' ? 'BCD: inputs 10–15 are don\u2019t cares' : 'hex: all 16 digits'})`,
  });
  return h('div', { class: 'panel' },
    h('h2', null, '7-segment decoder'),
    h('div', { class: 'row' },
      h('div', null,
        h('div', { class: 'controls', style: { marginBottom: '10px' } }, segmented([['hex', 'Hex 0–F'], ['bcd', 'BCD 0–9']], st.mode, m => api.set({ mode: m }), 'mode')),
        bitRow(bits, { onToggle: i => api.set({ v: st.v ^ (1 << i) }), labelFor: i => `b${i}`, weightFor: i => String(2 ** i), keyPrefix: 'seg' }),
        h('p', { class: 'mono' }, `Input = ${st.v} (0x${st.v.toString(16).toUpperCase()})`),
        invalid ? h('p', { class: 'err' }, 'Not a BCD digit. In BCD mode these inputs never happen, so the decoder may show anything.') : null),
      h('div', null, display),
      h('div', { class: 'grow' },
        h('div', { class: 'io' }, B.SEGMENTS.map(k => ledEl(k, invalid ? 0 : segs[k]))),
        h('p', { class: 'hint' }, 'Each segment is its own function of b3 b2 b1 b0.'),
        h('div', { class: 'controls' },
          h('label', null, 'Segment',
            h('select', { 'data-key': 'segpick', onchange: e => api.set({ seg: e.target.value }) },
              B.SEGMENTS.map(k => h('option', { value: k, selected: k === st.seg ? 'selected' : null }, k)))),
          h('button', { class: 'btn primary', 'data-key': 'to-kmap', onclick: send }, `Minimize segment ${st.seg} in the K-map tab →`)))));
}

export default {
  defaults: () => ({ s1: 0, s0: 0, d: [1, 0, 0, 1], en: 1, a1: 0, a0: 0, v: 8, mode: 'hex', seg: 'e' }),

  render(root, st, api) {
    root.append(h('div', { class: 'row' }, muxPanel(st, api), decoderPanel(st, api)), sevenPanel(st, api));
  },

  check(st) {
    const digit = st.v === 5;
    const mux = st.s1 === 1 && st.s0 === 0 && st.d.join('') === '0010';
    if (digit && mux) return { pass: true, msg: 'Digit 5 lights a, c, d, f, g. The mux passes D2 because the select lines read 10₂ = 2.' };
    if (digit) return { pass: false, msg: 'The display shows 5. Now set the mux so Y follows D2, with only D2 = 1.' };
    if (mux) return { pass: false, msg: 'Mux is set. Now show the digit 5 on the display.' };
    return { pass: false, msg: '5 in binary is 0101.' };
  },

  csv() {
    const rows = ['value,b3,b2,b1,b0,' + B.SEGMENTS.join(',')];
    for (let v = 0; v < 16; v++) {
      const sg = B.sevenSegment(v);
      rows.push([v, (v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1, ...B.SEGMENTS.map(k => sg[k])].join(','));
    }
    return rows.join('\n') + '\n';
  },
};
