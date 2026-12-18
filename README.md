# Digital Logic Lab

Browser-only labs for an introduction to digital logic. Students toggle bits, switches and clock edges on their own laptop or Chromebook. No boards, accounts or installs are needed; the microcontroller unit runs on a simulated port, timer, serial line and ADC.

It follows the same pattern as the other labs in this organization (intro-emf-lab, led-iv-lab): one topic per tab, plain HTML and JavaScript, hosted on GitHub Pages.

## Tabs

| # | Unit | Tab | Status |
|---|------|-----|--------|
| 1 | A. Representation | Binary, hex and two's complement | Ready |
| 2 | A | Fixed and floating point (IEEE-754 half/single, Qm.n) | Ready |
| 3 | B. Combinational | Gates and CMOS (with a mystery gate) | Ready |
| 4 | B | Boolean algebra and K-maps (exact minimizer, answer checker) | Ready |
| 5 | B | Mux, decoder and 7-segment (sends any segment to the K-map tab) | Ready |
| 6 | B | Adders: half, full, 4-bit ripple carry with gate delays | Ready |
| 7 | B | Timing and hazards (static-1 hazard and the consensus fix) | Ready |
| 8 | C. Sequential | Latches and flip-flops, gate-level (SR latch metastability, master-slave D flip-flop) | Ready |
| 9 | C | Registers, synchronous and ripple counters, shift/ring/Johnson | Ready |
| 10 | C | Finite state machines: Moore/Mealy editor, traffic light, vending machine, bump-and-turn robot | Ready |
| 11 | D. Microcontroller (simulated) | GPIO registers, typed as C statements | Ready |
| 12 | D | Timers and PWM (frequency, duty, LED flicker, motor ripple) | Ready |
| 13 | D | Polling, interrupts and debouncing (seeded bouncing button, 10-press test) | Ready |
| 14 | D | Serial: UART frames and clock mismatch, I²C, SPI modes | Ready |
| 15 | D | ADC and DAC: quantization, sampling and aliasing, SAR stepped by hand | Ready |
| 16 | Stretch | Tiny CPU: an 8-bit, 16-byte SAP-1-style computer with an assembler, stepped one T-state at a time | Ready |
| 17 | Stretch | Sandbox: free-build circuits with live simulation and checked build tasks | Ready |

Every ready tab has the same four parts: controls, a live circuit or plot, a Challenge box with an automatic check, and a Theory drawer.

The **About** button opens a page describing each tab, how it is simulated, how the numbers are checked, and what is deliberately simplified. Its text lives in `ui/about.js`, next to the per-tab notes on how each simulation works; update them together when a tab changes. **Source** links to this repository. **Report** opens a menu of issue forms (typo or wording, something broken, a result that looks wrong, a challenge that won't pass, an idea); each opens on GitHub with the tab and the page's link filled in. The forms are in `.github/ISSUE_TEMPLATE/` and use GitHub's default labels (`documentation`, `bug`, `question`, `enhancement`). If you rename a form file, update `REPORTS` in `ui/app.js`.

## Run it locally

The page loads ES modules and `topics.json`, so it must be served over HTTP. Opening `index.html` straight from disk will not work.

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deployment

The site is deployed to GitHub Pages by the `deploy` job in `.github/workflows/test.yml`, at
https://interactive-hardware-interfacing.github.io/digital-logic-lab/

- It runs on every push to `main`, after the engine, reference and browser tests pass. A failing test blocks the deploy, and the live site keeps the last good version.
- `scripts/build-site.mjs` builds the upload: only `index.html`, `topics.json`, `LICENSE`, `ui/` and `engine/`. It then runs `scripts/stamp-version.mjs`, which adds `?v=<commit>` to every module import, the stylesheet and the `topics.json` fetch in that copy, so a browser never mixes files from two deploys. The source itself is unchanged and needs no build step. Tests, package files and `docs/` (the instructor notes, which include challenge answers) are not put on the site. They are still public in the repository.
- After deploying, `scripts/smoke-live.mjs` checks the live site: it waits until Pages serves this commit's `index.html`, then fetches every module the page can load (each import, and every tab in `topics.json`) at its stamped URL, and confirms that `docs/` and the tests are not published. If any of that fails, the run is marked failed even though the deploy went through.
- Repository setting needed once: Settings → Pages → Build and deployment → Source: **GitHub Actions**.
- To redeploy without a code change, run the workflow from the Actions tab (Run workflow).

## Sharing a setup

Every change is saved in the URL hash (`#/kmap?s=…`). **Copy link** in the top bar copies a link that reopens the exact setup. Use it to post homework starting points, or to ask students to send you their state.

**Export JSON** downloads the tab's state and whether the challenge was passed. **Export CSV** downloads the truth table or waveform data for lab reports.

Passed challenges are ticked in the sidebar. The ticks are kept in the browser's local storage, so they belong to that student and that browser only. A challenge counts only when it goes from not passed to passed on the page: a link that opens with the answer already in it shows "Solved in link" and earns no tick until the tab is reset and solved. Everything runs in the browser, so ticks and exported JSON can still be edited by a determined student; treat them as a self-check, not proof.

## Tests

There are three suites, and GitHub Actions runs them all on every push and pull request (`.github/workflows/test.yml`).

**Engine tests.** The simulation and math live in `engine/` with no DOM access, so they run in Node 18 or later with no dependencies:

```sh
npm test                 # node --test tests/*.test.js
```

**Browser tests.** Playwright opens every tab, fails on any console error, solves each challenge by clicking as a student would (including building a 101 detector in the FSM editor), and checks the layout at phone width:

```sh
npm ci
npx playwright install chromium   # once
npm run test:browser
# or, with a Chrome you already have:
CHROME_PATH=/path/to/chrome npm run test:browser
```

CI runs the browser tests twice: on the source, and on the copy that is deployed (built and stamped by `scripts/build-site.mjs`). To do the second locally:

```sh
node scripts/build-site.mjs _site test && SITE_DIR=_site npm run test:browser
```

If a browser test fails in CI, the HTML report is attached to the run as an artifact.

**Reference checks.** `tests/reference/check.py` compares the engine with code it shares nothing with, on a fixed seeded set of inputs: half-precision encoding against NumPy's `float16` (about 100,000 values, including ties, subnormals and overflow), fixed-point rounding and saturation against Python's `round()` (20,000 values, half of them exact ties), and K-map covers for 2,000 random 2- to 4-variable functions against an exhaustive search (each cover must be correct and as small as the true minimum). It needs Python 3 and NumPy:

```sh
python3 -m venv .venv && .venv/bin/pip install -r tests/reference/requirements.txt
.venv/bin/python tests/reference/check.py          # or pass another seed: check.py 12345
```

The engine tests check results against independent references, not against themselves:

- Every 8-bit two's complement pattern, and the sum and flags of thousands of 8-bit additions, against JavaScript integer arithmetic.
- Single precision decoding against `DataView.getFloat32` (20,000 bit patterns).
- Every half precision bit pattern: decode then re-encode returns the same bits.
- Every gate and building block against its full truth table, and the 4-bit adder against integer addition (512 cases).
- The K-map minimizer against a brute-force search for **all 256** three-variable functions (correct and minimal), plus random 4-variable functions with don't cares.
- The ripple adder's worst-case delay and the static-1 hazard against hand-derived values.
- The gate-level D flip-flop against an edge-triggered model on 30 random input sequences; the SR latch's unknown power-up state and its oscillation.
- FSM sequence detectors (Moore and Mealy) on every input string up to 9 bits; the example robot keeps moving for 400 ticks.
- UART: every byte decodes; clock-mismatch tolerance is about 5% for 8N1. I²C bit order and START/STOP rules; SPI in all four modes.
- The SAR ADC against direct quantization for 2,000 random inputs.
- The debounce challenge: no lockout time from 0.5 to 400 ms passes, while the other methods each have a working range.
- The sandbox: a reference circuit for each build task passes and common wrong ones fail; latches hold state; flip-flops capture only on rising edges.
- The CPU: assembler encoding and errors, T-state timing of fetch and execute, every ALU instruction against JS arithmetic, the examples' outputs, and the sum-to-n challenge against a reference solution.


## Layout

```
index.html          tab shell
topics.json         tab list, summaries, challenge text, theory notes
engine/             pure JS: numbers, logic (gate simulator), kmap, blocks, checker,
                    sequential, fsm, robot, mcu, serial, adc, cpu, circuit
ui/                 app.js (router, URL state), components, schematic drawing, styles
ui/tabs/<id>.js     one module per tab
tests/              node:test unit tests for engine/
tests/browser/      Playwright tests for every tab
tests/reference/    Python checks against NumPy and exhaustive search
scripts/            build, cache-busting stamp and live-site check used by CI
docs/instructor.md  learning goals, demos and assignments per tab
```

## Adding a tab

1. Add or update its entry in `topics.json` and set `"status": "ready"`.
2. Create `ui/tabs/<id>.js` that exports `defaults()`, `render(root, state, api)`, `check(state)` and, optionally, `csv(state)`.
3. Call `api.set(patch)` to change state. The shell re-renders the tab, updates the URL and re-runs the check.
4. Put any new simulation logic in `engine/` and add tests for it.

## License

GPL-2.0-only. See [LICENSE](LICENSE).
