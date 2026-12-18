// SPDX-License-Identifier: GPL-2.0-only
// A simulated 8-bit microcontroller port, a C-style register statement evaluator,
// timer/PWM arithmetic, and push-button bounce with three ways to debounce it.
// Register names follow the AVR convention (DDRB, PORTB, PINB); ARM and ESP32 parts use other names for the same ideas.

// ---------- Seeded random numbers (same bounce every time for the same seed) ----------
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a ^= a << 13; a >>>= 0;
    a ^= a >>> 17;
    a ^= a << 5; a >>>= 0;
    return a / 4294967296;
  };
}

// ---------- C-style statements on 8-bit registers ----------
// Supports:  REG = expr;  REG |= expr;  REG &= expr;  REG ^= expr;  and a bare expr to evaluate.
// expr: decimal, 0x.., 0b.. literals, register names, ( ), ~ ! << >> & ^ | and the macro _BV(n).
export const WRITABLE = ['DDRB', 'PORTB'];
export const READABLE = ['DDRB', 'PORTB', 'PINB'];

function tokenize(src) {
  const toks = [];
  const re = /\s*(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+|[A-Za-z_]\w*|<<|>>|\|=|&=|\^=|[~!&|^()=;])/y;
  let m;
  let i = 0;
  re.lastIndex = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i;
    m = re.exec(src);
    if (!m) throw new Error(`Cannot read "${src.slice(i).trim().slice(0, 12)}"`);
    toks.push(m[1]);
    i = re.lastIndex;
  }
  return toks;
}

export function parseStatement(src) {
  const toks = tokenize(src);
  if (toks.at(-1) === ';') toks.pop();
  if (toks.includes(';')) throw new Error('One statement at a time');
  let pos = 0;
  const peek = () => toks[pos];
  const eat = t => { if (toks[pos] !== t) throw new Error(`Expected ${t}`); pos++; };

  const prec = [['|'], ['^'], ['&'], ['<<', '>>']];
  function binary(level) {
    if (level === prec.length) return unary();
    let node = binary(level + 1);
    while (prec[level].includes(peek())) { const op = toks[pos++]; node = { op, a: node, b: binary(level + 1) }; }
    return node;
  }
  function unary() {
    if (peek() === '~' || peek() === '!') { const op = toks[pos++]; return { op, a: unary() }; }
    return atom();
  }
  function atom() {
    const t = peek();
    if (t === undefined) throw new Error('Statement ends too early');
    if (t === '(') { pos++; const e = binary(0); eat(')'); return e; }
    if (/^0[xX]/.test(t)) { pos++; return { num: parseInt(t.slice(2), 16) }; }
    if (/^0[bB]/.test(t)) { pos++; return { num: parseInt(t.slice(2), 2) }; }
    if (/^\d+$/.test(t)) { pos++; return { num: parseInt(t, 10) }; }
    if (t === '_BV') { pos++; eat('('); const e = binary(0); eat(')'); return { op: '<<', a: { num: 1 }, b: e }; }
    if (/^[A-Za-z_]\w*$/.test(t)) {
      if (!READABLE.includes(t)) throw new Error(`Unknown name ${t} (use ${READABLE.join(', ')})`);
      pos++; return { reg: t };
    }
    throw new Error(`Unexpected ${t}`);
  }

  let stmt;
  if (/^[A-Za-z_]\w*$/.test(toks[0]) && ['=', '|=', '&=', '^='].includes(toks[1])) {
    const target = toks[0];
    if (!WRITABLE.includes(target)) throw new Error(target === 'PINB' ? 'PINB is read-only: it shows the pins' : `Cannot write to ${target}`);
    const op = toks[1];
    pos = 2;
    stmt = { target, op, expr: binary(0) };
  } else {
    stmt = { expr: binary(0) };
  }
  if (pos < toks.length) throw new Error(`Unexpected ${toks[pos]}`);
  return stmt;
}

function evalExpr(e, regs) {
  if (e.num !== undefined) return e.num;
  if (e.reg) return regs[e.reg];
  const a = evalExpr(e.a, regs);
  switch (e.op) {
    case '~': return ~a;
    case '!': return a ? 0 : 1;
    case '<<': return a << evalExpr(e.b, regs);
    case '>>': return a >> evalExpr(e.b, regs);
    case '&': return a & evalExpr(e.b, regs);
    case '^': return a ^ evalExpr(e.b, regs);
    case '|': return a | evalExpr(e.b, regs);
    default: throw new Error(`Bad operator ${e.op}`);
  }
}

// Pin model for port B. Input pins read the button (pressed pulls to 0); with no pull-up an
// unpressed input floats and reads unknown. Output pins read back what is driven.
// buttons: array of 8 (1 = pressed). Returns { pin: [0|1|'X'] x8, value (X counted as 0), floating: mask }
export function readPins(regs, buttons) {
  const pin = [];
  let value = 0, floating = 0;
  for (let i = 0; i < 8; i++) {
    const out = (regs.DDRB >> i) & 1;
    const port = (regs.PORTB >> i) & 1;
    let v;
    if (out) v = port;
    else if (buttons[i]) v = 0;
    else if (port) v = 1; // internal pull-up enabled
    else { v = 'X'; floating |= 1 << i; }
    pin.push(v);
    if (v === 1) value |= 1 << i;
  }
  return { pin, value, floating };
}

// Execute one statement. Returns { regs, value, changed: [register names] }.
export function execute(src, regs, buttons) {
  const stmt = parseStatement(src);
  const view = { ...regs, PINB: readPins(regs, buttons).value };
  const v = evalExpr(stmt.expr, view) & 0xff;
  if (!stmt.target) return { regs, value: v, changed: [] };
  const old = regs[stmt.target];
  const next = stmt.op === '=' ? v : stmt.op === '|=' ? old | v : stmt.op === '&=' ? old & v : old ^ v;
  const out = { ...regs, [stmt.target]: next & 0xff };
  return { regs: out, value: out[stmt.target], changed: old === out[stmt.target] ? [] : [stmt.target], op: stmt.op };
}

// ---------- Timer / PWM ----------
// Fast PWM, non-inverting, as on AVR (ATmega328P and relatives): the counter runs 0..TOP and wraps.
// The pin is set at BOTTOM (count 0) and cleared on the compare match with OCR, so it is high for
// counts 0..OCR: OCR + 1 of the TOP + 1 ticks. OCR = TOP gives a constant high; OCR = 0 still gives a
// one-tick pulse, so 0% needs the pin disconnected or inverting mode. (Some other families, such as
// STM32, use duty = CCR / (ARR + 1) instead.)
export function pwm({ fclk, prescaler, top, ocr }) {
  const tick = prescaler / fclk;
  const period = (top + 1) * tick;
  const o = Math.min(top, Math.max(0, ocr));
  const duty = (o + 1) / (top + 1);
  return { tick, period, freq: 1 / period, duty, resolutionBits: Math.log2(top + 1) };
}

// Average speed of a DC motor (first-order lag, time constant tau) driven by PWM, sampled over time.
// Returns points [t, speedFraction] after it reaches steady ripple, for plotting.
export function motorUnderPwm({ period, duty, tau, cycles = 4, perCycle = 80 }) {
  const dt = period / perCycle;
  let w = duty; // start at the average so we see the steady ripple
  const settle = Math.min(60, Math.ceil((5 * tau) / period)); // starts at the average, so a long settle is not needed
  const pts = [];
  for (let c = 0; c < settle + cycles; c++) {
    for (let k = 0; k < perCycle; k++) {
      const u = k / perCycle < duty ? 1 : 0;
      w += ((u - w) * dt) / tau;
      if (c >= settle) pts.push([(c - settle) * period + k * dt, w]);
    }
  }
  const vals = pts.map(p => p[1]);
  return { pts, ripple: Math.max(...vals) - Math.min(...vals), mean: vals.reduce((a, b) => a + b, 0) / vals.length };
}

// ---------- Button bounce and debouncing ----------
// A press at time `at` (ms) held for `hold` ms. Contacts bounce for a few ms at press and release.
// Returns a list of [t, level] edges of the raw signal (active low: pressed = 0), idle = 1.
export function bouncyPress(at, hold, rand, severity = 1) {
  const edges = [];
  const burst = (t0, finalLevel) => {
    const n = Math.round((2 + rand() * 5) * severity);
    let t = t0;
    for (let i = 0; i < n; i++) {
      edges.push([t, finalLevel]);
      t += 0.05 + rand() * 0.6 * severity;
      edges.push([t, 1 - finalLevel]);
      t += 0.05 + rand() * 0.5 * severity;
    }
    edges.push([t, finalLevel]);
    return t;
  };
  burst(at, 0);
  burst(at + hold, 1);
  return edges;
}

export function levelAt(edges, t, idle = 1) {
  let v = idle;
  for (const [te, lv] of edges) { if (te <= t) v = lv; else break; }
  return v;
}

// Count presses (falling edges of the raw signal) as an edge-triggered interrupt would.
export function countInterrupt(edges) {
  let v = 1, n = 0;
  for (const [, lv] of edges) { if (v === 1 && lv === 0) n++; v = lv; }
  return n;
}

// Interrupt with a software lockout: after an accepted falling edge, ignore edges for `lockout` ms.
export function countLockout(edges, lockout) {
  let v = 1, n = 0, until = -Infinity;
  for (const [t, lv] of edges) {
    if (v === 1 && lv === 0 && t >= until) { n++; until = t + lockout; }
    v = lv;
  }
  return n;
}

// Software debounce by stability: accept a new level only after the raw signal has held it for `stable` ms.
// Returns the count of accepted presses and the debounced edges.
export function countStable(edges, stable) {
  let accepted = 1, n = 0;
  const out = [];
  for (let i = 0; i < edges.length; i++) {
    const [t, lv] = edges[i];
    const nextT = i + 1 < edges.length ? edges[i + 1][0] : Infinity;
    if (nextT - t >= stable && lv !== accepted) {
      accepted = lv;
      out.push([t + stable, lv]);
      if (lv === 0) n++;
    }
  }
  return { count: n, edges: out };
}

// Polling every `period` ms from t = phase: count 1 -> 0 changes between samples.
export function countPolling(edges, period, tEnd, phase = 0) {
  let last = 1, n = 0;
  const samples = [];
  for (let t = phase; t <= tEnd; t += period) {
    const v = levelAt(edges, t);
    samples.push([t, v]);
    if (last === 1 && v === 0) n++;
    last = v;
  }
  return { count: n, samples };
}

// RC low-pass into a Schmitt-trigger input. Returns the capacitor voltage trace (0..1 of VDD) and the
// digital output, and counts falling edges of the output.
export function schmitt(edges, { tau, vLow = 0.3, vHigh = 0.7, tEnd, dt = 0.02 }) {
  let vc = 1, out = 1, n = 0;
  const trace = [];
  for (let t = 0; t <= tEnd; t += dt) {
    const u = levelAt(edges, t);
    vc += ((u - vc) * dt) / tau;
    if (out === 1 && vc < vLow) { out = 0; n++; }
    else if (out === 0 && vc > vHigh) out = 1;
    trace.push([t, vc, out]);
  }
  return { count: n, trace };
}

// A fixed test: presses of different lengths and spacings, seeded so every student sees the same bounce.
export function testPresses(seed = 7) {
  const rand = rng(seed);
  const plan = [[5, 60], [110, 25], [175, 140], [370, 18], [430, 70], [560, 45], [650, 90], [800, 30], [870, 120], [1050, 40]];
  const edges = [];
  for (const [at, hold] of plan) edges.push(...bouncyPress(at, hold, rand, 1));
  edges.sort((a, b) => a[0] - b[0]);
  return { edges, presses: plan.length, tEnd: 1150, plan };
}

// Times at which each method registers a press. params: { lockout, stable, poll, tau }.
export function pressTimes(method, edges, params, tEnd) {
  if (method === 'none') {
    let v = 1; const out = [];
    for (const [t, lv] of edges) { if (v === 1 && lv === 0) out.push(t); v = lv; }
    return out;
  }
  if (method === 'lockout') {
    let v = 1, until = -Infinity; const out = [];
    for (const [t, lv] of edges) { if (v === 1 && lv === 0 && t >= until) { out.push(t); until = t + params.lockout; } v = lv; }
    return out;
  }
  if (method === 'stable') return countStable(edges, params.stable).edges.filter(e => e[1] === 0).map(e => e[0]);
  if (method === 'polling') {
    const { samples } = countPolling(edges, params.poll, tEnd);
    const out = [];
    for (let i = 1; i < samples.length; i++) if (samples[i - 1][1] === 1 && samples[i][1] === 0) out.push(samples[i][0]);
    if (samples.length && samples[0][1] === 0) out.unshift(samples[0][0]);
    return out;
  }
  if (method === 'schmitt') {
    const { trace } = schmitt(edges, { tau: params.tau, tEnd });
    const out = [];
    for (let i = 1; i < trace.length; i++) if (trace[i - 1][2] === 1 && trace[i][2] === 0) out.push(trace[i][0]);
    return out;
  }
  throw new Error(`Unknown method ${method}`);
}

// Score registered press times against the test plan. A count is credited to a press only if it
// happens while that button is held; anything else (such as a release bounce) is a false count.
export function scorePresses(times, plan) {
  const counts = plan.map(() => 0);
  let falseCounts = 0;
  for (const t of times) {
    const k = plan.findIndex(([at, hold]) => t >= at && t < at + hold);
    if (k >= 0) counts[k]++; else falseCounts++;
  }
  return { counts, falseCounts, perfect: falseCounts === 0 && counts.every(c => c === 1) };
}
