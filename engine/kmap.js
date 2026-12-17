// SPDX-License-Identifier: GPL-2.0-only
// Boolean functions of 1-4 variables: Quine-McCluskey minimization, K-map layout,
// and a small expression parser so students can type answers.
// A function is an array of length 2^n with entries 0, 1 or 'X' (don't care).
// Minterm index: first variable (A) is the most significant bit.

export const VAR_NAMES = ['A', 'B', 'C', 'D'];

// ---------- Implicants ----------
// { value, mask }: bits set in mask are "don't care" positions (dashes in the table).
function combine(a, b) {
  if (a.mask !== b.mask) return null;
  const diff = a.value ^ b.value;
  if (diff === 0 || (diff & (diff - 1)) !== 0) return null; // must differ in exactly one bit
  return { value: a.value & ~diff, mask: a.mask | diff };
}

export function covers(imp, m) { return (m & ~imp.mask) === (imp.value & ~imp.mask); }

export function mintermsOf(imp, n) {
  const out = [];
  for (let m = 0; m < 2 ** n; m++) if (covers(imp, m)) out.push(m);
  return out;
}

export function literalCount(imp, n) {
  let c = 0;
  for (let i = 0; i < n; i++) if (!((imp.mask >> i) & 1)) c++;
  return c;
}

export function primeImplicants(fn, n) {
  let current = [];
  for (let m = 0; m < 2 ** n; m++) if (fn[m] === 1 || fn[m] === 'X') current.push({ value: m, mask: 0 });
  const primes = [];
  const key = i => `${i.value}/${i.mask}`;
  while (current.length) {
    const used = new Set();
    const next = new Map();
    for (let i = 0; i < current.length; i++) {
      for (let j = i + 1; j < current.length; j++) {
        const c = combine(current[i], current[j]);
        if (c) { used.add(i); used.add(j); next.set(key(c), c); }
      }
    }
    current.forEach((imp, i) => { if (!used.has(i)) primes.push(imp); });
    current = [...next.values()];
  }
  // Drop primes that cover only don't-cares; they never help.
  const seen = new Set();
  return primes.filter(p => {
    const k = key(p);
    if (seen.has(k)) return false;
    seen.add(k);
    return mintermsOf(p, n).some(m => fn[m] === 1);
  });
}

// Minimal sum of products: fewest terms, then fewest literals. Exact (branch and bound).
export function minimizeSOP(fn, n) {
  const ones = [];
  for (let m = 0; m < 2 ** n; m++) if (fn[m] === 1) ones.push(m);
  if (ones.length === 0) return { terms: [], expression: '0' };
  const primes = primeImplicants(fn, n);
  const coverSets = primes.map(p => new Set(mintermsOf(p, n).filter(m => fn[m] === 1)));

  let best = null;
  const cost = sel => [sel.length, sel.reduce((s, i) => s + literalCount(primes[i], n), 0)];
  const better = (a, b) => !b || a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

  const search = (remaining, chosen) => {
    if (best && chosen.length > best.cost[0]) return;
    if (remaining.length === 0) {
      const c = cost(chosen);
      if (better(c, best?.cost)) best = { sel: [...chosen], cost: c };
      return;
    }
    // Branch on the uncovered minterm with the fewest covering primes.
    let pick = remaining[0];
    let options = null;
    for (const m of remaining) {
      const opts = primes.map((_, i) => i).filter(i => coverSets[i].has(m));
      if (!options || opts.length < options.length) { options = opts; pick = m; }
    }
    for (const i of options) {
      chosen.push(i);
      search(remaining.filter(m => !coverSets[i].has(m)), chosen);
      chosen.pop();
    }
  };
  search(ones, []);
  const terms = best.sel.map(i => primes[i]).sort((a, b) => literalCount(a, n) - literalCount(b, n) || a.value - b.value);
  return { terms, expression: sopString(terms, n) };
}

export function termString(imp, n) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const bit = n - 1 - i;
    if ((imp.mask >> bit) & 1) continue;
    s += VAR_NAMES[i] + (((imp.value >> bit) & 1) ? '' : "'");
  }
  return s || '1';
}

export function sopString(terms, n) {
  if (terms.length === 0) return '0';
  return terms.map(t => termString(t, n)).join(' + ');
}

// ---------- K-map layout ----------
const GRAY = { 1: [0, 1], 2: [0, 1, 3, 2] };

// Returns rows/cols of minterm indices in Gray-code order, with axis labels.
export function kmapLayout(n) {
  if (n < 2 || n > 4) throw new Error('K-maps here support 2 to 4 variables');
  const rowVars = Math.floor(n / 2);
  const colVars = n - rowVars;
  const rowCodes = GRAY[rowVars];
  const colCodes = GRAY[colVars];
  const cells = rowCodes.map(r => colCodes.map(c => (r << colVars) | c));
  const fmt = (code, w) => code.toString(2).padStart(w, '0');
  return {
    rowLabel: VAR_NAMES.slice(0, rowVars).join(''),
    colLabel: VAR_NAMES.slice(rowVars, n).join(''),
    rowHeads: rowCodes.map(c => fmt(c, rowVars)),
    colHeads: colCodes.map(c => fmt(c, colVars)),
    cells,
  };
}

// ---------- Expression parser ----------
// Grammar (lowest to highest precedence): OR (+ |), XOR (^), AND (* & . or juxtaposition), NOT (prefix ! ~, postfix ').
// `n` is the number of K-map variables (A, B, C, D), or an array of single-letter names to allow instead.
export function parseExpression(src, n = 4) {
  const allowed = Array.isArray(n) ? n.map(v => v.toUpperCase()) : VAR_NAMES.slice(0, n);
  const tokens = [];
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (/\s/.test(ch)) continue;
    const up = ch.toUpperCase();
    if (allowed.includes(up)) tokens.push({ t: 'var', v: up });
    else if (ch === '0' || ch === '1') tokens.push({ t: 'const', v: Number(ch) });
    else if ('+|'.includes(ch)) tokens.push({ t: 'or' });
    else if (ch === '^' || ch === '⊕') tokens.push({ t: 'xor' });
    else if ('*&.·'.includes(ch)) tokens.push({ t: 'and' });
    else if ('!~¬'.includes(ch)) tokens.push({ t: 'not' });
    else if (ch === "'" || ch === '’') tokens.push({ t: 'prime' });
    else if (ch === '(') tokens.push({ t: '(' });
    else if (ch === ')') tokens.push({ t: ')' });
    else if (/[A-Za-z]/.test(ch)) throw new Error(allowed.length ? `${up} is not an input here (use ${allowed.join(', ')})` : 'This machine has no inputs: use 1 or 0');
    else throw new Error(`Unexpected character "${ch}"`);
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const eat = t => {
    if (peek()?.t !== t) throw new Error(t === ')' ? 'Missing )' : `Expected ${t}`);
    return tokens[pos++];
  };
  const startsFactor = tok => tok && (tok.t === 'var' || tok.t === 'const' || tok.t === 'not' || tok.t === '(');

  function parseOr() {
    let node = parseXor();
    while (peek()?.t === 'or') { pos++; node = { op: 'or', a: node, b: parseXor() }; }
    return node;
  }
  function parseXor() {
    let node = parseAnd();
    while (peek()?.t === 'xor') { pos++; node = { op: 'xor', a: node, b: parseAnd() }; }
    return node;
  }
  function parseAnd() {
    let node = parseUnary();
    for (;;) {
      if (peek()?.t === 'and') { pos++; node = { op: 'and', a: node, b: parseUnary() }; }
      else if (startsFactor(peek())) node = { op: 'and', a: node, b: parseUnary() };
      else return node;
    }
  }
  function parseUnary() {
    if (peek()?.t === 'not') { pos++; return { op: 'not', a: parseUnary() }; }
    let node = parseAtom();
    while (peek()?.t === 'prime') { pos++; node = { op: 'not', a: node }; }
    return node;
  }
  function parseAtom() {
    const tok = peek();
    if (!tok) throw new Error('Expression ends too early');
    if (tok.t === 'var') { pos++; return { op: 'var', name: tok.v }; }
    if (tok.t === 'const') { pos++; return { op: 'const', v: tok.v }; }
    if (tok.t === '(') { pos++; const e = parseOr(); eat(')'); return e; }
    throw new Error('Expected a variable, 0, 1 or (');
  }
  if (tokens.length === 0) throw new Error('Type an expression');
  const ast = parseOr();
  if (pos < tokens.length) throw new Error('Could not read the whole expression');
  return ast;
}

export function evalAst(ast, env) {
  switch (ast.op) {
    case 'var': return env[ast.name];
    case 'const': return ast.v;
    case 'not': return 1 - evalAst(ast.a, env);
    case 'and': return evalAst(ast.a, env) & evalAst(ast.b, env);
    case 'or': return evalAst(ast.a, env) | evalAst(ast.b, env);
    case 'xor': return evalAst(ast.a, env) ^ evalAst(ast.b, env);
    default: throw new Error(`Bad node ${ast.op}`);
  }
}

export function astToTable(ast, n) {
  const out = [];
  for (let m = 0; m < 2 ** n; m++) {
    const env = {};
    for (let i = 0; i < n; i++) env[VAR_NAMES[i]] = (m >> (n - 1 - i)) & 1;
    out.push(evalAst(ast, env));
  }
  return out;
}

// Is `ast` a plain sum of products? If so return its term and literal counts.
export function sopCost(ast) {
  const terms = [];
  const flattenOr = node => (node.op === 'or' ? [...flattenOr(node.a), ...flattenOr(node.b)] : [node]);
  const literalsOf = node => {
    if (node.op === 'and') { const a = literalsOf(node.a), b = literalsOf(node.b); return a && b ? a + b : null; }
    if (node.op === 'var') return 1;
    if (node.op === 'not' && node.a.op === 'var') return 1;
    if (node.op === 'const') return 0;
    return null;
  };
  for (const t of flattenOr(ast)) {
    const l = literalsOf(t);
    if (l === null) return null;
    terms.push(l);
  }
  return { terms: terms.length, literals: terms.reduce((a, b) => a + b, 0) };
}

// Compare a student's answer to a target function (don't cares accept anything).
export function checkAgainst(fn, ast, n) {
  const table = astToTable(ast, n);
  const wrong = [];
  for (let m = 0; m < 2 ** n; m++) if (fn[m] !== 'X' && fn[m] !== table[m]) wrong.push(m);
  return { equivalent: wrong.length === 0, wrongMinterms: wrong, table };
}
