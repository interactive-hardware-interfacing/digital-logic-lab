// SPDX-License-Identifier: GPL-2.0-only
// The About page: what each tab shows, how it is simulated, how the numbers are checked,
// what is simplified, and where the source is.
import { h } from './dom.js';

/** The repository: the Source button and the About page both point here. */
export const REPO = 'https://github.com/interactive-hardware-interfacing/digital-logic-lab';

// How each tab computes what it shows. Kept next to the code it describes: update both together.
const HOW = {
  binary: 'Exact integer arithmetic. The sum comes from a bit-by-bit ripple adder, and the C and V flags are read from its carries, as an ALU does.',
  float: 'Fixed point rounds to the nearest step, ties to even, and saturates at the ends of its range. Values are decoded from the bit fields with the IEEE-754 formula. Single precision is encoded by the browser\u2019s own 32-bit float; half precision is encoded in the page, rounding to nearest with ties to even. "Exact" expands the stored binary fraction to every decimal digit.',
  gates: 'Three-valued logic: 0, 1 and X (unknown). The CMOS view treats each transistor as an ideal switch, so a node connected to neither supply rail shows as floating.',
  kmap: 'The minimal sum of products comes from the Quine\u2013McCluskey method: every prime implicant is found, then an exact search picks the cover with the fewest terms, then the fewest literals. A typed answer is checked by comparing its whole truth table with the function.',
  blocks: 'The mux and decoder are gate-level circuits evaluated until they settle. The 7-segment decoder uses the standard segment patterns for 0\u20139 and A\u2013F.',
  adders: 'An event-driven gate simulator with fixed delays (XOR 3 ns, AND 2 ns, OR 2 ns). The worst case is found by trying every input state and every single-input change.',
  timing: 'The same event-driven simulator, with the gate delays you set. A glitch is an output that changes more times than the input change requires.',
  flipflops: 'Gate-level simulation with 1 ns per gate, feedback included. Every gate output starts unknown (X). The latch is reported as oscillating when its output keeps toggling at the end of the run.',
  registers: 'Register-level: each clock edge computes the next value. The ripple counter is modelled as toggle flip-flops in a chain, each changing 2 ns after the one that clocks it.',
  fsm: 'One transition per clock. Conditions are Boolean expressions of the inputs; if none matches, the machine stays put. The robot is a round body with a position and heading in a 2D arena, with each bump switch tested at four points along its arc.',
  gpio: 'A model of one 8-bit port with direction, output and input registers (AVR names). Statements are parsed by a small C-expression evaluator. An input with no pull-up and nothing pressed reads X.',
  pwm: 'The timer\u2019s frequency and duty cycle come from the AVR fast-PWM formulas, duty = (OCR + 1) / (TOP + 1). The motor is a first-order lag stepped 80 times per PWM period, starting from its average speed.',
  interrupts: 'The bounce is random but seeded, so every student gets the same ten presses. Each method runs on the same list of edges; the RC filter is stepped every 0.02 ms with Schmitt thresholds at 0.3 and 0.7 of VDD. A count only scores if it happens while that button is held.',
  serial: 'Frames are built bit by bit. The UART receiver times every bit from the start edge using its own, possibly mistuned, clock and samples mid-bit. The I\u00b2C and SPI waveforms are drawn in clock steps, not real time.',
  adc: 'An ideal ADC (code = floor(Vin / LSB)) and an ideal DAC. The SAR stepper runs the binary search with an ideal comparator. Sampling takes instantaneous samples, quantizes them to the chosen number of bits, and holds each one until the next.',
  cpu: 'A register-transfer model: each clock moves one value across the bus (fetch takes two clocks, execute one to three). A two-pass assembler turns the program into 16 bytes.',
  sandbox: 'Zero-delay simulation repeated until nothing changes, starting from the previous values, so latches keep their state. It settles twice, updating gates in opposite orders; an output that comes out differently is a race and is shown as X. Gate outputs start at X; D flip-flops power up at 0, as FPGA registers do.',
};

const GENERAL = [
  {
    id: 'conventions', title: 'Conventions used throughout',
    items: [
      'Logic 1 is green, logic 0 is grey, and unknown (X) is orange and hatched.',
      'Bit 0 is the least significant bit and is drawn on the right, as numbers are written.',
      'Times are in nanoseconds unless a tab says otherwise. Gate delays are round, illustrative numbers, not those of any logic family.',
      'Every setting is kept in the page\u2019s link, so a copied link reopens exactly that setup. A \u2713 in the sidebar marks a challenge passed in this browser. Ticks are kept only in this browser\u2019s storage, and a link that already holds the answer does not earn one. They are a self-check, not proof of work: anyone can edit their own browser storage.',
    ],
  },
  {
    id: 'checks', title: 'How the numbers are checked',
    items: [
      'Engine tests (npm test) check results against independent references: JavaScript integer arithmetic for every 8-bit pattern and thousands of additions, the browser\u2019s own 32-bit floats, a brute-force search for every three-variable K-map, an edge-triggered model for the gate-level flip-flop, and hand-derived timing for the adder and the hazard.',
      'Browser tests (Playwright) open every tab, fail on any console error, solve each challenge by clicking as a student would, and check the layout at phone width. They run on the source and on the exact copy that is published.',
      'Reference checks in Python compare half-precision encoding with NumPy, fixed-point rounding with Python\u2019s own rounding, and K-map answers with an exhaustive search, on thousands of seeded cases.',
      'Both run on every change to the repository, and the site is only updated when both pass.',
    ],
  },
  {
    id: 'simplifications', title: 'Deliberate simplifications',
    items: [
      'Logic is 0, 1 or X: there is no high-impedance state, drive strength or analog voltage.',
      'The CMOS view uses ideal switches: no threshold voltages, resistance or leakage.',
      'The microcontroller is one 8-bit port and one timer in fast PWM mode, with AVR register names. Real parts have more registers and modes.',
      'I\u00b2C is shown as a single write; SPI as one byte each way.',
      'The ADC and DAC are ideal: no offset, gain error or noise.',
      'The robot moves without slip or inertia.',
      'The sandbox has no gate delays; use tabs 6 to 8 for timing.',
      'Hardware stays out of this lab: everything is simulated in the page, and no board is needed.',
    ],
  },
];

export function renderAbout(topics, go) {
  const page = h('article', { class: 'about-page' });
  const ready = topics.tabs.filter(t => t.status === 'ready');
  const tabLink = (t, text) => h('a', { href: `#/${t.id}`, class: 'link', onclick: e => { e.preventDefault(); go(t.id); } }, text);
  page.append(
    h('p', null, 'Browser simulations for an introduction to digital logic: number representation, gates and CMOS, Boolean algebra and K-maps, combinational building blocks and adders, timing and hazards, latches, flip-flops, counters and state machines, a simulated microcontroller (GPIO, timers and PWM, interrupts and debouncing, serial links, ADC and DAC), a tiny CPU and a free-build sandbox. Everything runs in the page: no board, account or install is needed.'),
    h('p', null, 'Each tab has its controls, a live circuit or plot, a challenge that checks itself, and theory notes. Every setup can be shared as a link.'));

  const nav = h('nav', { class: 'about-nav', 'aria-label': 'On this page' });
  for (const unit of topics.units) {
    const ts = ready.filter(t => t.unit === unit.id);
    if (!ts.length) continue;
    nav.append(h('div', { class: 'about-nav-group' }, h('span', { class: 'about-nav-label' }, unit.title), ts.map(t => h('a', { href: `#about-${t.id}`, onclick: e => { e.preventDefault(); document.getElementById(`about-${t.id}`)?.scrollIntoView(); } }, `${t.num}. ${t.title}`))));
  }
  nav.append(h('div', { class: 'about-nav-group' }, h('span', { class: 'about-nav-label' }, 'Also'),
    [...GENERAL, { id: 'source', title: 'Source and licence' }].map(sec => h('a', { href: `#about-${sec.id}`, onclick: e => { e.preventDefault(); document.getElementById(`about-${sec.id}`)?.scrollIntoView(); } }, sec.title))));
  page.append(nav);

  for (const unit of topics.units) {
    for (const t of ready.filter(x => x.unit === unit.id)) {
      page.append(
        h('h2', { id: `about-${t.id}` }, h('span', null, h('span', { class: 'about-group' }, unit.title.replace(/^[A-Z]\. /, '')), `${t.num}. ${t.title}`), tabLink(t, 'Open tab →')),
        h('h3', null, 'What it shows'), h('p', null, t.summary),
        ...(HOW[t.id] ? [h('h3', null, 'How it is simulated'), h('p', null, HOW[t.id])] : []),
        ...(t.challenge ? [h('h3', null, 'Challenge'), h('p', null, t.challenge)] : []));
    }
  }
  for (const sec of GENERAL) page.append(h('h2', { id: `about-${sec.id}` }, sec.title), h('ul', null, sec.items.map(x => h('li', null, x))));
  page.append(
    h('h2', { id: 'about-source' }, 'Source and licence'),
    h('p', null, 'Plain HTML and JavaScript modules with no build step and no libraries or fonts fetched from elsewhere, licensed GPL-2.0, at ',
      h('a', { href: REPO, class: 'link', target: '_blank', rel: 'noopener' }, REPO.replace('https://', '')), '.'),
    h('p', null, 'Something wrong or unclear? Press Report at the top and choose what kind of problem it is (a typo, something broken, a result that looks wrong, a challenge that will not pass, or an idea). The GitHub form opens with the tab and this page\u2019s link filled in, so the exact setup can be reproduced. You can also ', h('a', { href: `${REPO}/issues`, class: 'link', target: '_blank', rel: 'noopener' }, 'browse the open issues'), '.'));
  return page;
}

export { HOW };
