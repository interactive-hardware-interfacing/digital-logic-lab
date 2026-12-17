// SPDX-License-Identifier: GPL-2.0-only
// Compare a candidate truth table with a target and explain the difference.
// Tables are arrays of rows: { inputs: [0|1], outputs: [0|1|'X'] }.

export function compareTables(target, candidate, inputNames = [], outputNames = []) {
  if (target.length !== candidate.length) return { pass: false, failures: [], message: 'Tables have different sizes.' };
  const failures = [];
  target.forEach((row, r) => {
    row.outputs.forEach((want, k) => {
      if (want === 'X') return;
      const got = candidate[r].outputs[k];
      if (got !== want) failures.push({ row: r, inputs: row.inputs, output: outputNames[k] ?? `out${k}`, want, got });
    });
  });
  const describe = f => `${inputNames.length ? inputNames.map((n, i) => `${n}=${f.inputs[i]}`).join(' ') : f.inputs.join('')}: ${f.output} should be ${f.want}, got ${f.got}`;
  return {
    pass: failures.length === 0,
    failures,
    message: failures.length === 0 ? 'All rows match.' : `${failures.length} row(s) differ. ${failures.slice(0, 3).map(describe).join('; ')}${failures.length > 3 ? '; …' : ''}`,
  };
}

// Build a table from a plain function f(inputsArray) -> outputsArray.
export function tableFromFunction(n, f) {
  const rows = [];
  for (let r = 0; r < 2 ** n; r++) {
    const ins = [];
    for (let i = n - 1; i >= 0; i--) ins.push((r >> i) & 1);
    rows.push({ inputs: ins, outputs: f(ins) });
  }
  return rows;
}
