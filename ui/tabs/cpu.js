// SPDX-License-Identifier: GPL-2.0-only
// Tab 16: a tiny 8-bit computer. Write a program in assembly, load it into 16 bytes of memory,
// and watch every clock move one value across the bus.
import { h, s } from '../dom.js';
import { bitRow, ticker } from '../components.js';
import * as C from '../../engine/cpu.js';

let timer = null;
const b8 = v => v.toString(2).padStart(8, '0');
const b4 = v => v.toString(2).padStart(4, '0');

function load(ex) {
  const src = C.EXAMPLES[ex].src;
  const image = C.assemble(src).mem;
  if (ex === 'challenge') image[15] = 5;
  return { ex, src, image, cpu: C.reset(image), xfer: null, running: false, loadedSrc: src };
}

// ---------- datapath ----------
function datapath(st) {
  const c = st.cpu;
  const x = st.xfer || { from: [], to: [] };
  const busOn = x.from.length > 0 && x.to.length > 0;
  const role = id => (x.to.includes(id) ? 'to' : x.from.includes(id) ? 'from' : null);
  const BUS = 320;
  const P = [s('defs', null, s('marker', { id: 'cpu-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0L10 5L0 10z', fill: 'var(--one)' })))];
  P.push(s('rect', { x: BUS - 7, y: 20, width: 14, height: 380, rx: 4, fill: busOn ? 'var(--accent)' : 'var(--zero-soft)', 'fill-opacity': busOn ? 0.35 : 1, stroke: 'var(--line)' }));
  P.push(s('text', { x: BUS, y: 414, 'text-anchor': 'middle', class: 'muted' }, 'bus'));
  const block = (id, x0, y0, w, hgt, name, lines, side) => {
    const r = role(id);
    const stroke = r === 'to' ? 'var(--one)' : r === 'from' ? 'var(--accent)' : 'var(--ink)';
    const ex = side === 'left' ? x0 + w : x0;
    const my = y0 + hgt / 2;
    if (side) {
      P.push(s('line', {
        x1: side === 'left' ? ex : BUS + 7, x2: side === 'left' ? BUS - 7 : ex, y1: my, y2: my,
        stroke: r ? stroke : 'var(--line)', 'stroke-width': r ? 3 : 1.5,
        'marker-end': r === 'to' && side === 'right' ? 'url(#cpu-arrow)' : null,
        'marker-start': r === 'to' && side === 'left' ? 'url(#cpu-arrow)' : null,
      }));
    }
    P.push(s('g', { 'data-block': id },
      s('rect', { x: x0, y: y0, width: w, height: hgt, rx: 8, fill: r ? (r === 'to' ? 'var(--one-soft)' : 'var(--accent-soft)') : 'var(--panel)', stroke, 'stroke-width': r ? 2.5 : 1.4 }),
      s('text', { x: x0 + 10, y: y0 + 18, style: 'font-weight:700;font-size:13px' }, name),
      lines.map((l, i) => s('text', { x: x0 + 10, y: y0 + 36 + i * 16, class: i ? 'muted' : null }, l))));
  };
  block('pc', 70, 20, 190, 56, 'PC  program counter', [`${b4(c.pc)}  = ${c.pc}`], 'left');
  block('mar', 70, 96, 190, 56, 'MAR  memory address', [`${b4(c.mar)}  = ${c.mar}`], 'left');
  block('ram', 70, 172, 190, 72, 'RAM  16 × 8', [`[${c.mar}] = ${b8(c.mem[c.mar])}`, `= ${c.mem[c.mar]}  ${C.disassemble(c.mem[c.mar])}`], 'left');
  block('ir', 70, 264, 190, 72, 'IR  instruction', [`${b4(c.ir >> 4)} ${b4(c.ir & 15)}`, C.disassemble(c.ir)], 'left');
  block('acc', 380, 20, 190, 56, 'ACC  accumulator', [`${b8(c.acc)} = ${c.acc}`], 'right');
  block('alu', 380, 96, 190, 56, 'ALU', [x.to.includes('acc') && x.from.includes('alu') ? 'computing…' : '+ − AND OR XOR <<'], 'right');
  block('b', 380, 172, 190, 56, 'B  register', [`${b8(c.b)} = ${c.b}`], 'right');
  block('out', 380, 248, 190, 56, 'OUT  display', [`${b8(c.out)} = ${c.out}`], 'right');
  block('flags', 380, 324, 90, 56, 'Flags', [`C=${c.c} Z=${c.z}`], null);
  // ACC and B feed the ALU directly
  P.push(s('line', { x1: 575, x2: 595, y1: 48, y2: 48, stroke: 'var(--line)', 'stroke-width': 1.5 }), s('line', { x1: 595, x2: 595, y1: 48, y2: 200, stroke: 'var(--line)', 'stroke-width': 1.5 }),
    s('line', { x1: 575, x2: 595, y1: 200, y2: 200, stroke: 'var(--line)', 'stroke-width': 1.5 }), s('line', { x1: 575, x2: 595, y1: 124, y2: 124, stroke: 'var(--line)', 'stroke-width': 1.5 }));
  // Control unit with the T-state ring
  const ctrl = role('ctrl');
  P.push(s('rect', { x: 70, y: 356, width: 190, height: 48, rx: 8, fill: ctrl ? 'var(--x-soft)' : 'var(--panel)', stroke: 'var(--ink)', 'stroke-width': 1.4 }));
  P.push(s('text', { x: 80, y: 374, style: 'font-weight:700;font-size:13px' }, c.halted ? 'Control: halted' : 'Control'));
  const shown = st.xfer && st.xfer.t !== undefined ? st.xfer.t : c.t; // the T-state that just ran
  for (let t = 0; t < 5; t++) {
    const on = !c.halted && shown === t;
    P.push(s('circle', { cx: 92 + t * 34, cy: 390, r: 9, fill: on ? 'var(--accent)' : 'var(--zero-soft)', stroke: 'var(--line)' }));
    P.push(s('text', { x: 92 + t * 34, y: 394, 'text-anchor': 'middle', style: `font-size:10px;fill:${on ? '#fff' : 'var(--muted)'}` }, `T${t}`));
  }
  return s('svg', { class: 'schem', viewBox: '0 0 640 420', width: 640, role: 'img', 'aria-label': `Datapath. ${st.xfer?.text || 'Ready'}` }, P);
}

function memoryTable(st, api) {
  const c = st.cpu;
  const asm = C.assemble(st.loadedSrc || '');
  const labelAt = Object.fromEntries(Object.entries(asm.labels).map(([k, v]) => [v, k]));
  const setByte = (i, v) => {
    const image = [...st.image]; image[i] = v;
    const cpu = { ...c, mem: [...c.mem] }; cpu.mem[i] = v;
    api.set({ image, cpu });
  };
  return h('table', { class: 'tt' },
    h('thead', null, h('tr', null, ['', 'Addr', 'Bits (click to toggle)', 'Value', 'As an instruction', 'Label'].map(x => h('th', null, x)))),
    h('tbody', null, c.mem.map((v, i) => h('tr', { class: i === c.pc && !c.halted ? 'current' : null },
      h('td', null, i === c.pc ? 'PC▶' : i === c.mar ? 'MAR' : ''),
      h('td', null, `${b4(i)} (${i})`),
      h('td', null, bitRow([0, 1, 2, 3, 4, 5, 6, 7].map(k => (v >> k) & 1), { small: true, onToggle: k => setByte(i, v ^ (1 << k)), keyPrefix: `m${i}`, gapAfter: new Set([4]), labelFor: () => '' })),
      h('td', null, `${v} (0x${v.toString(16).toUpperCase().padStart(2, '0')})`),
      h('td', { style: { textAlign: 'left' } }, C.disassemble(v)),
      h('td', null, labelAt[i] || '')))));
}

export default {
  defaults: () => ({ ...load('add'), rate: 4 }),

  render(root, st, api) {
    const c = st.cpu;
    const asm = C.assemble(st.src);
    const dirty = st.src !== st.loadedSrc;
    const tick = () => {
      const cur = api.state;
      if (cur.cpu.halted) { api.set({ running: false }); return; }
      let s2 = cur.cpu, x;
      const n = Math.max(1, Math.round(cur.rate / 20));
      for (let i = 0; i < n && !s2.halted; i++) ({ s: s2, xfer: x } = C.microStep(s2));
      api.set({ cpu: s2, xfer: x });
    };
    if (st.running) {
      clearInterval(timer);
      timer = ticker('cpu-clock', 1000 / Math.min(st.rate, 20), () => { if (api.state.running) tick(); });
    } else clearInterval(timer);

    const doLoad = () => {
      if (asm.errors.length) return;
      const image = [...asm.mem];
      if (st.ex === 'challenge' && asm.size <= 15) image[15] = st.image[15] ?? 5;
      api.set({ image, cpu: C.reset(image), xfer: null, running: false, loadedSrc: st.src });
    };

    root.append(
      h('div', { class: 'panel' },
        h('div', { class: 'controls' },
          h('button', { class: 'btn primary', 'data-key': 'cpu-clock', disabled: c.halted, onclick: () => { const r = C.microStep(c); api.set({ cpu: r.s, xfer: r.xfer }); } }, 'Clock ↑ (one T-state)'),
          h('button', { class: 'btn', 'data-key': 'cpu-step', disabled: c.halted, onclick: () => { const r = C.stepInstruction(c); api.set({ cpu: r.s, xfer: r.xfer }); } }, 'Step one instruction'),
          h('button', { class: 'btn', 'aria-pressed': String(st.running), 'data-key': 'cpu-run', disabled: c.halted, onclick: () => api.set({ running: !st.running }) }, st.running ? 'Stop' : 'Run'),
          h('label', null, h('input', { type: 'range', min: 1, max: 200, value: st.rate, 'data-key': 'cpu-rate', 'aria-label': 'Clock rate', oninput: e => api.set({ rate: Number(e.target.value) }) }), h('span', { class: 'mono' }, `${st.rate} Hz`)),
          h('button', { class: 'btn', 'data-key': 'cpu-finish', disabled: c.halted, onclick: () => api.set({ cpu: C.run(c), xfer: { text: 'Ran to the end', from: [], to: [] }, running: false }) }, 'Run to HLT'),
          h('button', { class: 'btn ghost', 'data-key': 'cpu-reset', onclick: () => api.set({ cpu: C.reset(st.image), xfer: null, running: false }) }, 'Reset')),
        h('p', { class: 'mono', style: { fontSize: '16px', margin: '10px 0 0', minHeight: '1.4em' } }, st.xfer ? st.xfer.text : 'Press Clock to begin: T0 copies the program counter into the memory address register.'),
        h('div', { class: 'row', style: { alignItems: 'flex-start' } },
          h('div', { class: 'grow' }, datapath(st)),
          h('div', { style: { minWidth: '170px' } },
            h('div', { class: 'hint', style: { margin: 0 } }, 'Display'),
            h('div', { class: 'mono', style: { fontSize: '44px', fontWeight: 700, color: '#ef4444', background: '#1b0d0d', borderRadius: '8px', padding: '4px 14px', textAlign: 'right' } }, String(c.out).padStart(3, '\u2007')),
            h('p', { class: 'hint' }, `Shown so far: ${c.outLog.length ? c.outLog.join(', ') : '—'}`),
            h('dl', { class: 'readout' },
              h('dt', null, 'Clocks'), h('dd', null, String(c.cycles)),
              h('dt', null, 'Instructions'), h('dd', null, String(c.instructions)),
              h('dt', null, 'State'), h('dd', null, c.halted ? 'halted' : st.running ? 'running' : 'stopped')))),
        h('p', { class: 'hint' }, 'Blue: the register putting its value on the bus. Green: the register loading it. Fetch is always T0 and T1; execute takes 1 to 3 more clocks.')),
      h('div', { class: 'row' },
        h('div', { class: 'panel grow' },
          h('h2', null, 'Program'),
          h('div', { class: 'controls' },
            h('label', null, 'Example',
              h('select', { 'data-key': 'cpu-ex', onchange: e => api.set({ ...load(e.target.value) }) },
                Object.entries(C.EXAMPLES).map(([id, ex]) => h('option', { value: id, selected: id === st.ex ? 'selected' : null }, ex.title))))),
          h('textarea', {
            'data-key': 'cpu-src', spellcheck: 'false', rows: 18, 'aria-label': 'Assembly program',
            style: { width: '100%', fontFamily: 'var(--mono)', fontSize: '14px', marginTop: '8px', padding: '8px', border: '1px solid var(--line)', borderRadius: '6px', background: 'var(--panel)', color: 'var(--ink)' },
            oninput: e => api.set({ src: e.target.value }),
          }, st.src),
          h('div', { class: 'controls', style: { marginTop: '6px' } },
            h('button', { class: 'btn primary', 'data-key': 'cpu-load', disabled: asm.errors.length > 0, onclick: doLoad }, 'Assemble and load'),
            h('span', { class: asm.errors.length ? 'err' : dirty ? 'hint' : 'ok', style: { margin: 0 } },
              asm.errors.length ? `${asm.errors.length} error${asm.errors.length > 1 ? 's' : ''}` : dirty ? `${asm.size} bytes; not loaded yet` : `${asm.size} bytes loaded`)),
          asm.errors.map(e => h('p', { class: 'err', style: { margin: '2px 0' } }, `Line ${e.line}: ${e.msg}`)),
          h('div', { class: 'controls', style: { marginTop: '8px' } },
            h('label', null, 'Test n (address 15) =',
              h('input', {
                type: 'number', min: 0, max: 255, value: st.image[15], style: { width: '70px' }, 'data-key': 'cpu-n',
                onchange: e => { const v = Math.max(0, Math.min(255, Math.round(Number(e.target.value)) || 0)); const image = [...st.image]; image[15] = v; api.set({ image, cpu: C.reset(image), xfer: null, running: false }); },
              })),
            h('span', { class: 'hint', style: { margin: 0 } }, 'Sets the last byte and resets.')),
          h('p', { class: 'hint' }, 'Syntax: label: MNEMONIC operand ; comment. DB 42 stores a data byte. Numbers can be decimal, 0x.. or 0b...')),
        h('div', { class: 'panel' }, h('h2', null, 'Memory'), memoryTable(st, api))),
      h('details', { class: 'panel' },
        h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Instruction set'),
        h('table', { class: 'tt', style: { marginTop: '8px' } },
          h('thead', null, h('tr', null, ['Opcode', 'Mnemonic', 'Effect', 'Clocks'].map(x => h('th', null, x)))),
          h('tbody', null, C.OPS.filter(o => !o.unused).map(o => h('tr', null,
            h('td', null, b4(o.code)), h('td', null, o.arg ? `${o.name} ${o.arg === 'addr' ? 'a' : 'n'}` : o.name),
            h('td', { style: { textAlign: 'left' } }, o.desc),
            h('td', null, ['ADD', 'SUB', 'AND', 'OR', 'XOR'].includes(o.name) ? '5' : ['LDA', 'STA'].includes(o.name) ? '4' : '3')))))));
  },

  check(st) {
    const r = C.checkSumToN(st.image);
    if (r.pass) return { pass: true, msg: r.msg };
    if (st.ex !== 'challenge') return { pass: false, msg: 'Choose "Challenge: sum 1 + 2 + … + n" from the Example menu, write your program, and press Assemble and load.' };
    return { pass: false, msg: `${r.msg} (The check runs whatever is loaded in memory.)` };
  },

  csv(st) {
    return ['address,value,binary,instruction', ...st.cpu.mem.map((v, i) => [i, v, b8(v), C.disassemble(v)].join(','))].join('\n') + '\n';
  },
};
