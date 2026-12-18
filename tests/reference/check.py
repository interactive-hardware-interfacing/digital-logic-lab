# SPDX-License-Identifier: GPL-2.0-only
"""Compare the engine with references that share no code with it.

  python3 tests/reference/check.py [seed]

- Half precision: NumPy's float16 conversion (IEEE-754, round to nearest, ties to even).
- Fixed point: Python's round(), which also rounds ties to even, then saturation by hand.
- K-maps: every cover is checked to be correct, and its term and literal counts are compared with
  an exhaustive search over all prime implicants for the smallest cover.

Runs node tests/reference/engine-dump.mjs for the engine's answers. Exits 1 on any mismatch.
"""
import itertools
import json
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
seed = sys.argv[1] if len(sys.argv) > 1 else "20270111"
d = json.loads(subprocess.run(["node", os.path.join(HERE, "engine-dump.mjs"), seed],
                              check=True, capture_output=True, text=True).stdout)
failures = []


def report(name, bad, total, show):
    print(f"{name}: {total - len(bad)} of {total} match")
    for b in bad[:5]:
        failures.append(f"{name}: {show(b)}")


# ---- half precision ----
x = np.array(d["halfIn"], dtype=np.float64)
with np.errstate(over="ignore"):
    ref = x.astype(np.float16).view(np.uint16)
ours = np.array(d["half"], dtype=np.uint16)
bad = list(np.nonzero(ref != ours)[0])
report("half precision vs numpy.float16", bad, len(x),
       lambda i: f"{x[i]!r}: numpy {int(ref[i]):#06x}, engine {int(ours[i]):#06x}")

# ---- fixed point ----
bad = []
for (val, total, frac), (raw, sat) in zip(d["fixedIn"], d["fixed"]):
    q = round(val * 2 ** frac)  # Python rounds ties to even; val * 2**frac is exact here
    lo, hi = -(2 ** (total - 1)), 2 ** (total - 1) - 1
    want = (min(max(q, lo), hi), q < lo or q > hi)
    if (raw, sat) != want:
        bad.append((val, total, frac, raw, sat, want))
report("fixed point vs Python round()", bad, len(d["fixedIn"]),
       lambda b: f"{b[0]!r} in {b[1]} bits with {b[2]} fraction bits: engine {b[3:5]}, reference {b[5]}")

# ---- K-maps ----
def cubes(n):
    """Every product term as (care mask, value): bits outside the mask are don't-cares."""
    for care in range(2 ** n):
        for value in range(2 ** n):
            if value & ~care == 0:
                yield care, value


def covers(term, m):
    care, value = term
    return m & care == value


def best_cover(n, ones, zeros):
    implicants = [(t, frozenset(m for m in range(2 ** n) if covers(t, m))) for t in cubes(n)]
    implicants = [(t, s) for t, s in implicants if not s & zeros]
    primes = [(t, s) for t, s in implicants if s & ones and not any(s < s2 for _, s2 in implicants)]
    for k in range(1, len(primes) + 1):
        best = None
        for combo in itertools.combinations(primes, k):
            if ones <= frozenset().union(*(s for _, s in combo)):
                lits = sum(bin(t[0]).count("1") for t, _ in combo)
                best = lits if best is None else min(best, lits)
        if best is not None:
            return k, best
    return 0, 0


bad = []
for (n, fn), got in zip(d["kmapIn"], d["kmap"]):
    ones = frozenset(m for m in range(2 ** n) if fn[m] == 1)
    zeros = frozenset(m for m in range(2 ** n) if fn[m] == 0)
    full = 2 ** n - 1
    terms = [(full & ~t["mask"], t["value"]) for t in got["cover"]]
    covered = frozenset(m for m in range(2 ** n) if any(covers(t, m) for t in terms))
    if not ones <= covered or covered & zeros:
        bad.append((n, fn, "cover is wrong", got))
        continue
    want = best_cover(n, ones, zeros) if ones else (0, 0)
    if (got["terms"], got["literals"]) != want:
        bad.append((n, fn, f"reference minimum {want}", got))
report("K-map minimal covers vs exhaustive search", bad, len(d["kmapIn"]),
       lambda b: f"{b[0]} variables {b[1]}: {b[2]}, engine {b[3]['terms']} terms / {b[3]['literals']} literals")

if failures:
    print("\nFAILED\n" + "\n".join(failures))
    sys.exit(1)
print("all reference checks pass")
