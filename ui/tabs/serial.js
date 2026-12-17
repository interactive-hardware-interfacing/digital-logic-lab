// SPDX-License-Identifier: GPL-2.0-only
// Tab 14: serial frames on the wire. Build a UART frame bit by bit and see how a receiver with a
// slightly wrong clock reads it; then the same byte over I2C and SPI.
import { h } from '../dom.js';
import { segmented, bitRow, waveform, switchEl } from '../components.js';
import * as SR from '../../engine/serial.js';

const BAUDS = [1200, 9600, 115200];
const MYSTERY_CHARS = 'ACDEHKMNRSUWXZ3479';
const fmtT = t => (t >= 1e-3 ? `${(t * 1e3).toPrecision(3)} ms` : `${(t * 1e6).toPrecision(3)} µs`);
const charOf = b => (b >= 32 && b < 127 ? `'${String.fromCharCode(b)}'` : '(not printable)');
// The mystery travels in the shareable URL, so it is stored scrambled.
const scramble = c => (c * 37 + 11) % 251;
const unscramble = x => { for (let c = 0; c < 251; c++) if (scramble(c) === x) return c; return 65; };

function uartPanel(st, api) {
  const u = st.uart;
  const cfg = { dataBits: 8, parity: u.parity, stopBits: u.stop };
  const bits = SR.uartFrame(u.byte, cfg);
  const { hist, end } = SR.frameHistory(bits, 1, 1.5);
  const rx = SR.uartReceive(bits, cfg, u.mismatch / 100);
  const samples = rx.samples.map((sm, k) => ({ t: 1 + sm.t, trace: 'TX', ok: sm.slot === k }));
  const bands = bits.map((b, i) => ({ t0: 1 + i, t1: 2 + i, text: b.label === 'parity' ? 'par' : b.label, color: b.label.startsWith('d') ? 'var(--accent)' : 'var(--muted)' }));
  const setU = p => api.set({ uart: { ...u, ...p } });
  const tBit = 1 / u.baud;
  const tol = SR.mismatchTolerance(u.byte, cfg);
  const okRx = rx.byte === u.byte && !rx.framingError && !rx.parityError;
  return [
    h('div', { class: 'panel' },
      h('h2', null, 'UART frame'),
      h('div', { class: 'row', style: { alignItems: 'center' } },
        bitRow([0, 1, 2, 3, 4, 5, 6, 7].map(i => (u.byte >> i) & 1), { onToggle: i => setU({ byte: u.byte ^ (1 << i) }), labelFor: i => `d${i}`, keyPrefix: 'ub' }),
        h('label', null, 'or type a character',
          h('input', { type: 'text', maxlength: 1, value: '', style: { width: '48px', marginLeft: '6px' }, 'data-key': 'u-char', oninput: e => { const c = e.target.value; if (c) setU({ byte: c.charCodeAt(0) & 0xff }); } })),
        h('div', { class: 'mono' }, `0x${u.byte.toString(16).toUpperCase().padStart(2, '0')} = ${u.byte} = ${charOf(u.byte)}`)),
      h('div', { class: 'controls', style: { marginTop: '10px' } },
        h('label', null, 'Baud', h('select', { 'data-key': 'u-baud', onchange: e => setU({ baud: Number(e.target.value) }) }, BAUDS.map(b => h('option', { value: b, selected: b === u.baud ? 'selected' : null }, String(b))))),
        h('span', null, 'Parity'), segmented([['none', 'None'], ['even', 'Even'], ['odd', 'Odd']], u.parity, p => setU({ parity: p }), 'u-par'),
        h('span', null, 'Stop bits'), segmented([[1, '1'], [2, '2']], u.stop, v => setU({ stop: v }), 'u-stop')),
      waveform([{ name: 'TX', hist }], 0, end, { bands, samples, unit: 'bit times' }),
      h('p', { class: 'hint' }, 'The line idles high. A start bit (0) marks the beginning, the data goes least significant bit first, and the stop bit (1) returns the line to idle. Dots are where the receiver samples.'),
      h('dl', { class: 'readout' },
        h('dt', null, 'Bit time'), h('dd', null, `1 / ${u.baud} = ${fmtT(tBit)}`),
        h('dt', null, 'Frame'), h('dd', null, `${bits.length} bits = ${fmtT(bits.length * tBit)}; at most ${Math.floor(u.baud / bits.length)} bytes/s`),
        h('dt', null, 'On the wire, LSB first'), h('dd', null, bits.map(b => b.v).join(' ')))),
    h('div', { class: 'panel' },
      h('h2', null, 'The receiver\u2019s clock'),
      h('div', { class: 'controls' },
        h('label', null, 'Receiver clock error',
          h('input', { type: 'range', min: -10, max: 10, step: 0.5, value: u.mismatch, style: { width: '260px' }, 'data-key': 'u-mis', oninput: e => setU({ mismatch: Number(e.target.value) }) }),
          h('span', { class: 'mono' }, `${u.mismatch > 0 ? '+' : ''}${u.mismatch}%`))),
      h('p', { class: okRx ? 'ok' : 'err' }, okRx
        ? `Received 0x${rx.byte.toString(16).toUpperCase().padStart(2, '0')} correctly.`
        : `Received 0x${rx.byte.toString(16).toUpperCase().padStart(2, '0')}${rx.framingError ? ', framing error (stop bit read as 0)' : ''}${rx.parityError ? ', parity error' : ''}. Red dots landed in the wrong bit.`),
      h('p', { class: 'hint' }, `UART has no shared clock: the receiver times every bit from the start bit's edge. The error adds up across the frame, and the last sample drifts the furthest. This frame tolerates about ±${(tol * 100).toFixed(1)}%.`)),
  ];
}

function i2cPanel(st, api) {
  const c = st.i2c;
  const setC = p => api.set({ i2c: { ...c, ...p } });
  const w = SR.i2cWrite(c.addr, c.data, { rw: c.rw, addrAck: c.ack });
  return h('div', { class: 'panel' },
    h('h2', null, 'I\u00b2C write'),
    h('div', { class: 'controls' },
      h('label', null, 'Address (7-bit hex) 0x', h('input', { type: 'text', value: c.addr.toString(16).toUpperCase(), style: { width: '60px' }, 'data-key': 'i-addr', onchange: e => { const v = parseInt(e.target.value, 16); if (v >= 0 && v < 128) setC({ addr: v }); } })),
      h('label', null, 'Data (hex) 0x', h('input', { type: 'text', value: c.data.toString(16).toUpperCase(), style: { width: '60px' }, 'data-key': 'i-data', onchange: e => { const v = parseInt(e.target.value, 16); if (v >= 0 && v < 256) setC({ data: v }); } })),
      switchEl('Device answers (ACK)', c.ack ? 1 : 0, v => setC({ ack: !!v }), 'i-ack')),
    waveform([{ name: 'SCL', hist: w.SCL }, { name: 'SDA', hist: w.SDA }], 0, w.end, { bands: w.fields.map(f => ({ ...f, color: f.text.startsWith('NACK') ? 'var(--bad)' : f.text === 'ACK' ? 'var(--good)' : 'var(--accent)' })), unit: 'time' }),
    h('p', { class: 'hint' }, 'Two wires shared by many devices. SDA may only change while SCL is low, except for START (SDA falls while SCL is high) and STOP (SDA rises while SCL is high). After each byte the receiver pulls SDA low to acknowledge. With no device at that address, nobody pulls it low: NACK, and the controller stops.'));
}

function spiPanel(st, api) {
  const c = st.spi;
  const setC = p => api.set({ spi: { ...c, ...p } });
  const w = SR.spiTransfer(c.mosi, c.miso, c.mode);
  return h('div', { class: 'panel' },
    h('h2', null, 'SPI transfer (one byte each way)'),
    h('div', { class: 'controls' },
      h('span', null, 'Mode'), segmented([0, 1, 2, 3].map(m => [m, String(m)]), c.mode, m => setC({ mode: m }), 's-mode'),
      h('label', null, 'MOSI 0x', h('input', { type: 'text', value: c.mosi.toString(16).toUpperCase(), style: { width: '50px' }, 'data-key': 's-mosi', onchange: e => { const v = parseInt(e.target.value, 16); if (v >= 0 && v < 256) setC({ mosi: v }); } })),
      h('label', null, 'MISO 0x', h('input', { type: 'text', value: c.miso.toString(16).toUpperCase(), style: { width: '50px' }, 'data-key': 's-miso', onchange: e => { const v = parseInt(e.target.value, 16); if (v >= 0 && v < 256) setC({ miso: v }); } }))),
    waveform([{ name: 'CS', hist: w.CS }, { name: 'SCK', hist: w.SCK }, { name: 'MOSI', hist: w.MOSI }, { name: 'MISO', hist: w.MISO }], 0, w.end,
      { marks: w.samples.map(x => x.t), unit: 'time' }),
    h('p', { class: 'hint' }, `Mode ${c.mode}: clock idles ${w.cpol ? 'high' : 'low'} (CPOL = ${w.cpol}), data is sampled on the ${w.cpha ? 'second' : 'first'} edge of each pulse (CPHA = ${w.cpha}), which is a ${(c.mode === 0 || c.mode === 3) ? 'rising' : 'falling'} edge. Dashed lines mark the samples. Both devices must use the same mode, or every bit is read half a clock off.`),
    h('p', { class: 'hint' }, 'SPI has a separate wire each way, so a byte goes out on MOSI while another comes back on MISO, and a chip-select line per device instead of addresses.'));
}

export default {
  defaults: () => ({
    proto: 'uart',
    uart: { byte: 0x41, baud: 9600, parity: 'none', stop: 1, mismatch: 0 },
    i2c: { addr: 0x3c, data: 0xa5, rw: 0, ack: true },
    spi: { mode: 0, mosi: 0xa7, miso: 0x3c },
    mk: scramble(MYSTERY_CHARS.charCodeAt(Math.floor(Math.random() * MYSTERY_CHARS.length))),
    answer: '',
  }),

  render(root, st, api) {
    const mystery = unscramble(st.mk);
    const mbits = SR.uartFrame(mystery, { parity: 'even' });
    const mh = SR.frameHistory(mbits, 1, 1.5);
    root.append(
      h('div', { class: 'controls' }, segmented([['uart', 'UART'], ['i2c', 'I\u00b2C'], ['spi', 'SPI']], st.proto, p => api.set({ proto: p }), 'proto')),
      ...(st.proto === 'uart' ? uartPanel(st, api) : st.proto === 'i2c' ? [i2cPanel(st, api)] : [spiPanel(st, api)]),
      h('div', { class: 'panel' },
        h('h2', null, 'Mystery frame (UART, 8 data bits, even parity, 1 stop bit)'),
        waveform([{ name: 'RX', hist: mh.hist }], 0, mh.end, { unit: 'bit times' }),
        h('div', { class: 'controls' },
          h('label', null, 'Which character is it?', h('input', { type: 'text', maxlength: 1, value: st.answer, style: { width: '48px', marginLeft: '6px' }, 'data-key': 'mys-answer', oninput: e => api.set({ answer: e.target.value }) })),
          h('button', { class: 'btn ghost small', 'data-key': 'mys-new', onclick: () => api.set({ mk: scramble(MYSTERY_CHARS.charCodeAt(Math.floor(Math.random() * MYSTERY_CHARS.length))), answer: '' }) }, 'New mystery'))));
  },

  check(st) {
    const m = String.fromCharCode(unscramble(st.mk));
    if (!st.answer) return { pass: false, msg: 'Read the mystery frame: find the start bit, then the 8 data bits, least significant first.' };
    if (st.answer === m) return { pass: true, msg: `Yes, '${m}' = 0x${m.charCodeAt(0).toString(16).toUpperCase()}. Its parity bit is ${SR.parityBit(m.charCodeAt(0), 8, 'even')}, which makes the number of 1s even.` };
    const got = st.answer.charCodeAt(0);
    const rev = parseInt(got.toString(2).padStart(8, '0').split('').reverse().join(''), 2);
    if (rev === m.charCodeAt(0)) return { pass: false, msg: 'Close: your bits are in reverse order. UART sends the least significant bit first.' };
    return { pass: false, msg: `Not '${st.answer}'. Skip the start bit and read the next 8 bits as d0 to d7.` };
  },

  csv(st) {
    const u = st.uart;
    const bits = SR.uartFrame(u.byte, { dataBits: 8, parity: u.parity, stopBits: u.stop });
    return ['bit_index,field,level', ...bits.map((b, i) => [i, b.label, b.v].join(','))].join('\n') + '\n';
  },
};
