// SPDX-License-Identifier: GPL-2.0-only
// Tab 11: GPIO registers. Type C statements to set direction and output bits on a simulated port.
import { h, s } from '../dom.js';
import { bitRow } from '../components.js';
import * as M from '../../engine/mcu.js';

const START = { DDRB: 0x80, PORTB: 0x80 }; // pin 7 already drives a buzzer elsewhere in the program
const hex = v => `0x${v.toString(16).toUpperCase().padStart(2, '0')}`;
const bin = v => `0b${v.toString(2).padStart(8, '0')}`;
const EXAMPLES = ['DDRB |= (1 << 0);', 'PORTB |= (1 << 0);', 'PORTB &= ~(1 << 0);', 'PORTB ^= 0x01;', 'PINB & (1 << 6)', 'DDRB = 0xFF;'];

function portDiagram(regs, buttons, setButton) {
  const pins = M.readPins(regs, buttons);
  const P = [s('rect', { class: 'box', x: 20, y: 20, width: 140, height: 330, rx: 8 }), s('text', { x: 90, y: 190, 'text-anchor': 'middle' }, 'MCU'),
    s('text', { x: 90, y: 208, 'text-anchor': 'middle', class: 'muted' }, 'port B')];
  for (let i = 7; i >= 0; i--) {
    const y = 40 + (7 - i) * 40;
    const out = (regs.DDRB >> i) & 1;
    const v = pins.pin[i];
    const col = v === 'X' ? 'var(--x)' : v ? 'var(--one)' : 'var(--zero)';
    P.push(s('text', { x: 150, y: y + 4, 'text-anchor': 'end', class: 'muted' }, `PB${i}`));
    P.push(s('line', { x1: 160, x2: 250, y1: y, y2: y, stroke: col, 'stroke-width': 2.5, 'stroke-dasharray': v === 'X' ? '4 3' : null }));
    P.push(s('text', { x: 205, y: y - 6, 'text-anchor': 'middle', class: 'muted' }, out ? 'out' : (regs.PORTB >> i) & 1 ? 'in + pull-up' : 'in'));
    if (out) {
      // LED to ground through a resistor
      P.push(s('rect', { x: 250, y: y - 5, width: 26, height: 10, fill: 'none', stroke: 'var(--ink)' }));
      P.push(s('line', { x1: 276, x2: 300, y1: y, y2: y, stroke: col, 'stroke-width': 2 }));
      P.push(s('circle', { cx: 314, cy: y, r: 12, fill: v ? '#ef4444' : 'var(--zero-soft)', stroke: v ? '#b91c1c' : 'var(--line)', style: v ? 'filter: drop-shadow(0 0 6px #ef4444)' : null }));
      P.push(s('text', { x: 334, y: y + 4, class: 'muted' }, i === 7 ? 'buzzer (in use)' : `LED ${i}`));
    } else {
      // push button to ground
      const pressed = buttons[i];
      P.push(s('g', {
        role: 'button', tabindex: 0, 'data-key': `btn-${i}`, 'aria-label': `Button on PB${i}, ${pressed ? 'pressed' : 'released'}`, style: 'cursor:pointer',
        onclick: () => setButton(i), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setButton(i); } },
      },
      s('rect', { x: 252, y: y - 13, width: 86, height: 26, rx: 13, fill: pressed ? 'var(--accent-soft)' : 'var(--panel)', stroke: pressed ? 'var(--accent)' : 'var(--line)' }),
      s('text', { x: 295, y: y + 4, 'text-anchor': 'middle' }, pressed ? 'pressed' : 'button')));
      P.push(s('text', { x: 346, y: y + 4, class: 'muted' }, v === 'X' ? 'floating: reads X' : `reads ${v}`));
    }
  }
  return s('svg', { class: 'schem', viewBox: '0 0 470 370', width: 470, role: 'img', 'aria-label': 'Port B pins with LEDs and buttons' }, P);
}

export default {
  defaults: () => ({ regs: { ...START }, buttons: [0, 0, 0, 0, 0, 0, 0, 0], log: [], input: '', ops: [] }),

  render(root, st, api) {
    const pins = M.readPins(st.regs, st.buttons);
    const runLine = src => {
      if (!src.trim()) return;
      try {
        const r = M.execute(src, st.regs, st.buttons);
        const target = src.match(/^\s*(\w+)\s*[|&^]?=/)?.[1];
        const msg = r.op
          ? `${target} = ${bin(r.value)} (${hex(r.value)})${r.changed.length ? '' : ', unchanged'}`
          : `= ${r.value} (${bin(r.value)}), ${r.value ? 'true' : 'false'}`;
        api.set({ regs: r.regs, log: [...st.log, { src, msg }].slice(-30), input: '', ops: r.op ? [...st.ops, r.op] : st.ops });
      } catch (e) {
        api.set({ log: [...st.log, { src, err: e.message }].slice(-30) });
      }
    };
    const regRow = (name, v, note) => h('div', { style: { marginBottom: '10px' } },
      h('div', { class: 'mono', style: { marginBottom: '2px' } }, `${name} = ${bin(v)} = ${hex(v)}`),
      bitRow([0, 1, 2, 3, 4, 5, 6, 7].map(i => (v >> i) & 1), { small: true, labelFor: i => String(i), keyPrefix: name }),
      h('div', { class: 'hint', style: { margin: '2px 0 0' } }, note));

    root.append(
      h('div', { class: 'row' },
        h('div', { class: 'panel' }, h('h2', null, 'Port B'), portDiagram(st.regs, st.buttons, i => { const b = [...st.buttons]; b[i] ^= 1; api.set({ buttons: b }); }),
          h('p', { class: 'hint' }, 'Buttons connect a pin to ground when pressed. An input with no pull-up and nothing pressed floats: it reads whatever noise it picks up.')),
        h('div', { class: 'panel grow' },
          h('h2', null, 'Registers'),
          regRow('DDRB', st.regs.DDRB, 'Data direction: 1 = output, 0 = input.'),
          regRow('PORTB', st.regs.PORTB, 'Output pins: the level to drive. Input pins: 1 turns on the internal pull-up.'),
          regRow('PINB', pins.value, `What the pins read now.${pins.floating ? ` Floating pins (${[0, 1, 2, 3, 4, 5, 6, 7].filter(i => (pins.floating >> i) & 1).join(', ')}) are shown as 0 here, but could read either way.` : ''}`))),
      h('div', { class: 'panel' },
        h('h2', null, 'Program console'),
        h('div', { class: 'controls' },
          h('input', {
            type: 'text', class: 'expr', value: st.input, style: { minWidth: '320px', flex: '1' }, placeholder: 'DDRB |= (1 << 3);', 'data-key': 'gp-input',
            'aria-label': 'C statement', spellcheck: 'false', autocomplete: 'off',
            oninput: e => api.set({ input: e.target.value }),
            onkeydown: e => { if (e.key === 'Enter') runLine(e.target.value); },
          }),
          h('button', { class: 'btn primary', 'data-key': 'gp-run', onclick: () => runLine(st.input) }, 'Run'),
          h('button', { class: 'btn ghost', 'data-key': 'gp-reset', onclick: () => api.set({ regs: { ...START }, log: [], ops: [] }) }, 'Reset port')),
        h('div', { class: 'controls', style: { marginTop: '8px' } }, h('span', { class: 'hint', style: { margin: 0 } }, 'Examples:'),
          EXAMPLES.map((ex, i) => h('button', { class: 'btn small', 'data-key': `gp-ex-${i}`, onclick: () => api.set({ input: ex }) }, h('code', null, ex)))),
        h('div', { class: 'mono', style: { marginTop: '10px', fontSize: '14px' } },
          st.log.length ? st.log.slice(-10).map(l => h('div', null, h('span', { style: { color: 'var(--muted)' } }, '> '), l.src, '  ',
            l.err ? h('span', { class: 'err' }, `error: ${l.err}`) : h('span', { style: { color: 'var(--good)' } }, l.msg)))
            : h('p', { class: 'hint' }, 'Statements run one at a time, like single lines of firmware. Names: DDRB, PORTB, PINB; operators ~ << >> & | ^ and _BV(n).')),
        h('p', { class: 'hint' }, 'Read-modify-write: x |= mask sets the mask bits, x &= ~mask clears them, x ^= mask flips them. Every other bit is left alone.')));
  },

  check(st) {
    const { DDRB, PORTB } = st.regs;
    if (DDRB === 0x8f && PORTB === 0xca) return { pass: true, msg: 'DDRB = 0x8F, PORTB = 0xCA. Pins 0–3 are outputs, LEDs 1 and 3 are on, pin 6 has its pull-up, and pin 7 still drives the buzzer.' };
    if (!(DDRB & 0x80) || !(PORTB & 0x80)) return { pass: false, msg: 'Pin 7 changed: the buzzer stopped. Use |= and &= so you only touch the bits you mean to.' };
    const want = [];
    if ((DDRB & 0x0f) !== 0x0f) want.push('pins 0–3 as outputs');
    if ((PORTB & 0x0f) !== 0x0a) want.push('only LEDs 1 and 3 on');
    if ((DDRB & 0x40) || !(PORTB & 0x40)) want.push('pin 6 as an input with its pull-up');
    if (DDRB & 0x30) want.push('pins 4 and 5 left as inputs');
    return { pass: false, msg: `Still needed: ${want.join(', ') || 'nothing else should change'}.` };
  },

  csv(st) {
    const p = M.readPins(st.regs, st.buttons);
    return ['pin,DDRB,PORTB,PINB', ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [i, (st.regs.DDRB >> i) & 1, (st.regs.PORTB >> i) & 1, p.pin[i]].join(','))].join('\n') + '\n';
  },
};
