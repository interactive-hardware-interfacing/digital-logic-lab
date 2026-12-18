// SPDX-License-Identifier: GPL-2.0-only
// A tiny 8-bit accumulator computer in the spirit of the SAP-1 teaching machine.
// 16 bytes of memory. Each instruction is one byte: a 4-bit opcode and a 4-bit address or value.
// Every instruction runs as register transfers, one per clock (T-state), so fetch and execute can be stepped.
// Unlike the original SAP-1, loads set the Z flag (as on the 6502), so LDA x; JZ ... tests the loaded value.

export const OPS = [
  { code: 0x0, name: 'NOP', arg: false, desc: 'Do nothing.' },
  { code: 0x1, name: 'LDA', arg: 'addr', desc: 'ACC ← RAM[a]; sets Z' },
  { code: 0x2, name: 'ADD', arg: 'addr', desc: 'ACC ← ACC + RAM[a]; sets C (carry) and Z' },
  { code: 0x3, name: 'SUB', arg: 'addr', desc: 'ACC ← ACC − RAM[a]; C = 1 if it borrowed; sets Z' },
  { code: 0x4, name: 'STA', arg: 'addr', desc: 'RAM[a] ← ACC' },
  { code: 0x5, name: 'LDI', arg: 'value', desc: 'ACC ← n (0 to 15); sets Z' },
  { code: 0x6, name: 'JMP', arg: 'addr', desc: 'PC ← a' },
  { code: 0x7, name: 'JC', arg: 'addr', desc: 'PC ← a if C = 1' },
  { code: 0x8, name: 'JZ', arg: 'addr', desc: 'PC ← a if Z = 1' },
  { code: 0x9, name: 'AND', arg: 'addr', desc: 'ACC ← ACC AND RAM[a]; sets Z' },
  { code: 0xa, name: 'OR', arg: 'addr', desc: 'ACC ← ACC OR RAM[a]; sets Z' },
  { code: 0xb, name: 'XOR', arg: 'addr', desc: 'ACC ← ACC XOR RAM[a]; sets Z' },
  { code: 0xc, name: 'SHL', arg: false, desc: 'ACC ← ACC << 1; C ← old bit 7; sets Z' },
  { code: 0xd, name: 'NOP', arg: false, desc: 'Unused: does nothing.', unused: true },
  { code: 0xe, name: 'OUT', arg: false, desc: 'OUT ← ACC (the display)' },
  { code: 0xf, name: 'HLT', arg: false, desc: 'Stop the clock.' },
];
const BY_NAME = Object.fromEntries(OPS.filter(o => !o.unused).map(o => [o.name, o]));
const ALU = new Set(['ADD', 'SUB', 'AND', 'OR', 'XOR']);

export function disassemble(byte) {
  const op = OPS[byte >> 4];
  if (!op.arg) return op.name;
  return `${op.name} ${byte & 15}`;
}

// ---------- Assembler ----------
// Lines: [label:] MNEMONIC [operand] [; comment]   or   [label:] DB value
// Operands: decimal, 0x.., 0b.., or a label. One byte per line, starting at address 0.
export function assemble(src) {
  const lines = src.split('\n');
  const items = [];
  const labels = {};
  const errors = [];
  const num = t => (/^0x[0-9a-f]+$/i.test(t) ? parseInt(t, 16) : /^0b[01]+$/i.test(t) ? parseInt(t.slice(2), 2) : /^\d+$/.test(t) ? parseInt(t, 10) : null);
  lines.forEach((raw, i) => {
    let text = raw.replace(/;.*$/, '').trim();
    if (!text) return;
    const m = text.match(/^([A-Za-z_]\w*)\s*:\s*(.*)$/);
    if (m) {
      const lab = m[1].toLowerCase();
      if (labels[lab] !== undefined) errors.push({ line: i + 1, msg: `Label "${m[1]}" is defined twice` });
      labels[lab] = items.length;
      text = m[2].trim();
      if (!text) return;
    }
    const [mn, ...rest] = text.split(/\s+/);
    items.push({ line: i + 1, mn: mn.toUpperCase(), arg: rest.join(' ') });
  });
  if (items.length > 16) errors.push({ line: items[16].line, msg: `Program is ${items.length} bytes; memory holds 16` });
  const mem = new Array(16).fill(0);
  const lineOf = new Array(16).fill(null);
  items.slice(0, 16).forEach((it, addr) => {
    lineOf[addr] = it.line;
    const resolve = t => {
      if (t === '') return null;
      if (/^-\s*\w/.test(t)) { errors.push({ line: it.line, msg: `Negative numbers are not allowed ("${t}"). Write the byte in two\u2019s complement instead, e.g. 255 for -1.` }); return 0; }
      const n = num(t);
      if (n !== null) return n;
      const l = labels[t.toLowerCase()];
      if (l === undefined) { errors.push({ line: it.line, msg: `Unknown label "${t}"` }); return 0; }
      return l;
    };
    if (it.mn === 'DB') {
      const v = resolve(it.arg);
      if (v === null) errors.push({ line: it.line, msg: 'DB needs a value' });
      else if (v > 255) errors.push({ line: it.line, msg: `${v} does not fit in a byte` });
      mem[addr] = (v ?? 0) & 255;
      return;
    }
    const op = BY_NAME[it.mn];
    if (!op) { errors.push({ line: it.line, msg: `Unknown instruction "${it.mn}"` }); return; }
    let a = 0;
    if (op.arg) {
      const v = resolve(it.arg);
      if (v === null) errors.push({ line: it.line, msg: `${op.name} needs ${op.arg === 'addr' ? 'an address' : 'a value'}` });
      else if (v > 15) errors.push({ line: it.line, msg: `${op.name} operand ${v} is more than 4 bits (0 to 15)` });
      a = (v ?? 0) & 15;
    } else if (it.arg) errors.push({ line: it.line, msg: `${op.name} takes no operand` });
    mem[addr] = (op.code << 4) | a;
  });
  return { mem, errors, labels, lineOf, size: items.length };
}

// ---------- Machine ----------
export function reset(mem) {
  return { mem: [...mem], pc: 0, mar: 0, ir: 0, acc: 0, b: 0, out: 0, c: 0, z: 0, t: 0, halted: false, cycles: 0, instructions: 0, outLog: [] };
}

// One clock: performs the register transfer for this T-state.
// Returns { s: next state, xfer: { t, text, from: [blocks], to: [blocks], done: instruction finished } }.
export function microStep(st) {
  if (st.halted) return { s: st, xfer: { t: st.t, text: 'Halted', from: [], to: [], done: true } };
  const s = { ...st, mem: [...st.mem], cycles: st.cycles + 1 };
  const op = OPS[s.ir >> 4];
  const a = s.ir & 15;
  let x;
  const finish = () => { s.t = 0; s.instructions = st.instructions + 1; x.done = true; };
  if (st.t === 0) {
    s.mar = s.pc;
    x = { text: 'T0 fetch: MAR ← PC', from: ['pc'], to: ['mar'] };
    s.t = 1;
  } else if (st.t === 1) {
    s.ir = s.mem[s.mar];
    s.pc = (s.pc + 1) & 15;
    x = { text: 'T1 fetch: IR ← RAM[MAR], PC ← PC + 1', from: ['ram'], to: ['ir', 'pc'] };
    s.t = 2;
  } else if (st.t === 2) {
    const name = op.name;
    if (name === 'LDA' || name === 'STA' || ALU.has(name)) {
      s.mar = a;
      x = { text: `T2 ${name}: MAR ← ${a} (the address in IR)`, from: ['ir'], to: ['mar'] };
      s.t = 3;
    } else {
      x = { text: '', from: [], to: [] };
      if (name === 'LDI') { s.acc = a; s.z = a === 0 ? 1 : 0; x = { text: `T2 LDI: ACC ← ${a}, Z ← ${a === 0 ? 1 : 0}`, from: ['ir'], to: ['acc', 'flags'] }; }
      else if (name === 'JMP') { s.pc = a; x = { text: `T2 JMP: PC ← ${a}`, from: ['ir'], to: ['pc'] }; }
      else if (name === 'JC') { if (s.c) s.pc = a; x = { text: s.c ? `T2 JC: C = 1, so PC ← ${a}` : 'T2 JC: C = 0, no jump', from: s.c ? ['ir', 'flags'] : ['flags'], to: s.c ? ['pc'] : [] }; }
      else if (name === 'JZ') { if (s.z) s.pc = a; x = { text: s.z ? `T2 JZ: Z = 1, so PC ← ${a}` : 'T2 JZ: Z = 0, no jump', from: s.z ? ['ir', 'flags'] : ['flags'], to: s.z ? ['pc'] : [] }; }
      else if (name === 'SHL') {
        s.c = (s.acc >> 7) & 1; s.acc = (s.acc << 1) & 255; s.z = s.acc === 0 ? 1 : 0;
        x = { text: 'T2 SHL: ACC ← ACC << 1, C ← old bit 7', from: ['acc', 'alu'], to: ['acc', 'flags'] };
      } else if (name === 'OUT') { s.out = s.acc; s.outLog = [...st.outLog, s.acc].slice(-32); x = { text: 'T2 OUT: OUT ← ACC', from: ['acc'], to: ['out'] }; }
      else if (name === 'HLT') { s.halted = true; x = { text: 'T2 HLT: clock stopped', from: [], to: ['ctrl'] }; }
      else x = { text: 'T2 NOP: nothing to do', from: [], to: [] };
      finish();
    }
  } else if (st.t === 3) {
    const name = op.name;
    if (name === 'LDA') { s.acc = s.mem[s.mar]; s.z = s.acc === 0 ? 1 : 0; x = { text: 'T3 LDA: ACC ← RAM[MAR], Z set if it is 0', from: ['ram'], to: ['acc', 'flags'] }; finish(); }
    else if (name === 'STA') { s.mem[s.mar] = s.acc; x = { text: 'T3 STA: RAM[MAR] ← ACC', from: ['acc'], to: ['ram'] }; finish(); }
    else { s.b = s.mem[s.mar]; x = { text: `T3 ${name}: B ← RAM[MAR]`, from: ['ram'], to: ['b'] }; s.t = 4; }
  } else {
    const name = op.name;
    let r;
    if (name === 'ADD') { r = s.acc + s.b; s.c = r > 255 ? 1 : 0; }
    else if (name === 'SUB') { r = s.acc - s.b; s.c = r < 0 ? 1 : 0; }
    else if (name === 'AND') r = s.acc & s.b;
    else if (name === 'OR') r = s.acc | s.b;
    else r = s.acc ^ s.b;
    s.acc = r & 255;
    s.z = s.acc === 0 ? 1 : 0;
    x = { text: `T4 ${name}: ACC ← ACC ${{ ADD: '+', SUB: '−', AND: 'AND', OR: 'OR', XOR: 'XOR' }[name]} B`, from: ['acc', 'b', 'alu'], to: ['acc', 'flags'] };
    finish();
  }
  x.t = st.t;
  x.done = !!x.done;
  return { s, xfer: x };
}

export function stepInstruction(st) {
  let s = st, xfer;
  for (let i = 0; i < 6; i++) {
    ({ s, xfer } = microStep(s));
    if (xfer.done) break;
  }
  return { s, xfer };
}

export function run(st, maxInstructions = 5000) {
  let s = st;
  while (!s.halted && s.instructions < maxInstructions) s = stepInstruction(s).s;
  return s;
}

// ---------- Examples ----------
export const EXAMPLES = {
  add: {
    title: 'Add two numbers',
    src: `; Add the bytes at x and y, show the sum, stop.
        LDA x
        ADD y
        OUT
        HLT
x:      DB 28
y:      DB 14`,
  },
  countdown: {
    title: 'Count down from 9',
    src: `; Show 9, 8, ... 1, 0 on the display, then stop.
        LDI 9
loop:   OUT
        JZ done
        SUB one
        JMP loop
done:   HLT
one:    DB 1`,
  },
  doubling: {
    title: 'Doubling until carry',
    src: `; Start at 1 and shift left until the bit falls off the end (C = 1).
        LDI 1
loop:   OUT
        SHL
        JC done
        JMP loop
done:   HLT`,
  },
  multiply: {
    title: 'Multiply 6 × 7',
    src: `; Repeated addition: add a to the product, b times.
loop:   LDA b
        JZ done
        SUB one
        STA b
        LDA prod
        ADD a
        STA prod
        JMP loop
done:   LDA prod
        OUT
        HLT
one:    DB 1
prod:   DB 0
a:      DB 6
b:      DB 7`,
  },
  challenge: {
    title: 'Challenge: sum 1 + 2 + … + n',
    src: `; n is in the last byte of memory, address 15 (set it with "Test n").
; Show 1 + 2 + ... + n on the display, then halt.
; Your program and its variables must fit in addresses 0 to 14.
; Read n with an address:  LDA 15

        HLT`,
  },
};

// Run a memory image with RAM[15] = n; return the last value shown and whether it halted.
export function runWithN(mem, n, maxInstructions = 5000) {
  const m = [...mem];
  m[15] = n;
  const end = run(reset(m), maxInstructions);
  return { halted: end.halted, out: end.outLog.length ? end.outLog.at(-1) : null, instructions: end.instructions };
}

export function checkSumToN(mem) {
  for (const n of [0, 1, 2, 3, 5, 7, 10, 15, 22]) {
    const want = (n * (n + 1)) / 2;
    const r = runWithN(mem, n);
    if (!r.halted) return { pass: false, msg: `With n = ${n} the program did not halt within 5,000 instructions.` };
    if (r.out !== want) return { pass: false, msg: `With n = ${n} it showed ${r.out ?? 'nothing'}; 1 + … + ${n} = ${want}.` };
  }
  return { pass: true, msg: 'Correct for n = 0, 1, 2, 3, 5, 7, 10, 15 and 22.' };
}
