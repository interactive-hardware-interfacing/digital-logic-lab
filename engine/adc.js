// SPDX-License-Identifier: GPL-2.0-only
// Analog-to-digital and digital-to-analog conversion: quantization and a successive-approximation ADC.

export const lsb = (bits, vref) => vref / 2 ** bits;

// Ideal ADC transfer: code = floor(Vin / LSB), clamped to 0 .. 2^N - 1.
export function quantize(v, bits, vref) {
  const max = 2 ** bits - 1;
  const code = Math.max(0, Math.min(max, Math.floor(v / lsb(bits, vref))));
  return { code, vOut: dac(code, bits, vref), error: dac(code, bits, vref) - v, clipped: v < 0 || v >= vref };
}

export function dac(code, bits, vref) { return code * lsb(bits, vref); }

// Theoretical signal-to-quantization-noise ratio of a full-scale sine.
export function sqnrDb(bits) { return 6.02 * bits + 1.76; }

// Successive approximation: try each bit from the MSB, keep it if Vin >= the DAC output for the trial code.
export function sarSteps(vin, bits, vref) {
  const steps = [];
  let code = 0;
  for (let b = bits - 1; b >= 0; b--) {
    const trial = code | (1 << b);
    const vdac = dac(trial, bits, vref);
    const keep = vin >= vdac;
    steps.push({ bit: b, trial, vdac, keep });
    if (keep) code = trial;
  }
  return { code, steps };
}

// Apply a student's keep/clear decisions; reports the first wrong one.
export function sarWithDecisions(vin, bits, vref, decisions) {
  let code = 0;
  const steps = [];
  let firstWrong = -1;
  decisions.forEach((keep, i) => {
    const b = bits - 1 - i;
    const trial = code | (1 << b);
    const vdac = dac(trial, bits, vref);
    const right = vin >= vdac;
    if (keep !== right && firstWrong < 0) firstWrong = i;
    steps.push({ bit: b, trial, vdac, keep, right });
    if (keep) code = trial;
  });
  return { code, steps, firstWrong, done: decisions.length === bits };
}
