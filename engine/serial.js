// SPDX-License-Identifier: GPL-2.0-only
// Serial frames on the wire: UART (with a receiver that samples mid-bit), I2C and SPI.
// Waveforms are histories [{ t, v }] in "bit time" units, the same format the waveform viewer draws.

// ---------- UART ----------
export function parityBit(byte, dataBits, parity) {
  let ones = 0;
  for (let i = 0; i < dataBits; i++) ones += (byte >> i) & 1;
  if (parity === 'even') return ones % 2;
  if (parity === 'odd') return 1 - (ones % 2);
  return null;
}

// Bits in the order they go on the wire: start (0), data LSB first, optional parity, stop bit(s) (1).
export function uartFrame(byte, { dataBits = 8, parity = 'none', stopBits = 1 } = {}) {
  const bits = [{ v: 0, label: 'start' }];
  for (let i = 0; i < dataBits; i++) bits.push({ v: (byte >> i) & 1, label: `d${i}` });
  const p = parityBit(byte, dataBits, parity);
  if (p !== null) bits.push({ v: p, label: 'parity' });
  for (let i = 0; i < stopBits; i++) bits.push({ v: 1, label: 'stop' });
  return bits;
}

// Line history with `idleBefore` bit times of idle (high) first.
export function frameHistory(bits, idleBefore = 1, idleAfter = 1) {
  const hist = [{ t: 0, v: 1 }];
  bits.forEach((b, i) => hist.push({ t: idleBefore + i, v: b.v }));
  hist.push({ t: idleBefore + bits.length, v: 1 });
  return { hist, end: idleBefore + bits.length + idleAfter };
}

// A receiver whose clock is off by `mismatch` (0.03 = 3% fast). It starts timing at the start bit's
// falling edge and samples each bit at its middle, by its own clock.
export function uartReceive(bits, cfg = {}, mismatch = 0) {
  const { dataBits = 8, parity = 'none', stopBits = 1 } = cfg;
  const n = 1 + dataBits + (parity === 'none' ? 0 : 1) + stopBits;
  const rxBit = 1 / (1 + mismatch); // receiver's bit time, in transmitter bit times
  const samples = [];
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) * rxBit;
    const idx = Math.floor(t);
    const v = idx < bits.length ? bits[idx].v : 1;
    samples.push({ t, v, slot: idx });
  }
  let byte = 0;
  for (let i = 0; i < dataBits; i++) byte |= samples[1 + i].v << i;
  const startOk = samples[0].v === 0;
  const pIdx = 1 + dataBits;
  const parityError = parity !== 'none' && samples[pIdx].v !== parityBit(byte, dataBits, parity);
  const stopStart = pIdx + (parity === 'none' ? 0 : 1);
  const framingError = samples.slice(stopStart).some(s => s.v !== 1);
  return { samples, byte, startOk, parityError, framingError };
}

// Largest clock mismatch (fraction) that still receives this frame correctly, found by search.
export function mismatchTolerance(byte, cfg, step = 0.001) {
  const bits = uartFrame(byte, cfg);
  const ok = m => {
    const r = uartReceive(bits, cfg, m);
    return r.byte === byte && !r.parityError && !r.framingError;
  };
  let m = 0;
  while (m < 0.5 && ok(m + step) && ok(-(m + step))) m += step;
  return m;
}

// ---------- I2C (write: START, address + R/W, ACK, data, ACK, STOP) ----------
// Each bit takes 4 time units: SDA changes while SCL is low, SCL is high for units 1..3.
export function i2cWrite(addr7, data, { rw = 0, addrAck = true, dataAck = true } = {}) {
  const scl = [{ t: 0, v: 1 }], sda = [{ t: 0, v: 1 }], fields = [];
  const set = (h, t, v) => { if (h[h.length - 1].v !== v) h.push({ t, v }); };
  let t = 1;
  set(sda, t, 0); // START: SDA falls while SCL is high
  fields.push({ t0: t - 0.5, t1: t + 1, text: 'START' });
  t += 1;
  set(scl, t, 0);
  const bit = (v, by) => {
    set(sda, t + 0.5, v);
    set(scl, t + 1, 1);
    set(scl, t + 3, 0);
    t += 4;
    return { v, by };
  };
  const sent = [];
  const a0 = t;
  for (let i = 6; i >= 0; i--) sent.push(bit((addr7 >> i) & 1, 'controller'));
  fields.push({ t0: a0, t1: t, text: `address 0x${addr7.toString(16).toUpperCase().padStart(2, '0')}` });
  const r0 = t;
  sent.push(bit(rw, 'controller'));
  fields.push({ t0: r0, t1: t, text: rw ? 'R' : 'W' });
  const k0 = t;
  sent.push(bit(addrAck ? 0 : 1, 'target'));
  fields.push({ t0: k0, t1: t, text: addrAck ? 'ACK' : 'NACK' });
  if (addrAck) {
    const d0 = t;
    for (let i = 7; i >= 0; i--) sent.push(bit((data >> i) & 1, 'controller'));
    fields.push({ t0: d0, t1: t, text: `data 0x${data.toString(16).toUpperCase().padStart(2, '0')}` });
    const k1 = t;
    sent.push(bit(dataAck ? 0 : 1, 'target'));
    fields.push({ t0: k1, t1: t, text: dataAck ? 'ACK' : 'NACK' });
  }
  // STOP: SDA low, SCL rises, then SDA rises while SCL is high
  set(sda, t + 0.5, 0);
  set(scl, t + 1, 1);
  set(sda, t + 2, 1);
  fields.push({ t0: t + 1, t1: t + 2.5, text: 'STOP' });
  t += 3;
  return { SCL: scl, SDA: sda, fields, end: t, bits: sent };
}

// ---------- SPI ----------
// One byte each way, MSB first. CPOL = idle clock level, CPHA = 0: sample on the first (leading) edge.
export function spiTransfer(mosi, miso, mode = 0) {
  const cpol = (mode >> 1) & 1, cpha = mode & 1;
  const cs = [{ t: 0, v: 1 }, { t: 1, v: 0 }];
  const sck = [{ t: 0, v: cpol }];
  const dO = [{ t: 0, v: 'X' }], dI = [{ t: 0, v: 'X' }];
  const set = (h, t, v) => { if (h[h.length - 1].v !== v) h.push({ t, v }); };
  const samples = [];
  const t0 = 2; // first clock edge
  for (let i = 0; i < 8; i++) {
    const lead = t0 + i * 2, trail = lead + 1;
    const bo = (mosi >> (7 - i)) & 1, bi = (miso >> (7 - i)) & 1;
    // data is put out half a bit before the sampling edge
    const sampleT = cpha ? trail : lead;
    const changeT = sampleT - 0.5;
    set(dO, changeT, bo); set(dI, changeT, bi);
    set(sck, lead, 1 - cpol); set(sck, trail, cpol);
    samples.push({ t: sampleT, mosi: bo, miso: bi });
  }
  const end = t0 + 16 + 0.5;
  set(dO, end, 'X'); set(dI, end, 'X');
  cs.push({ t: end + 0.5, v: 1 });
  return { CS: cs, SCK: sck, MOSI: dO, MISO: dI, samples, end: end + 1.5, cpol, cpha };
}
