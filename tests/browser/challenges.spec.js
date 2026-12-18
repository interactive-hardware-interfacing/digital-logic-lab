// SPDX-License-Identifier: GPL-2.0-only
// Every ready tab: it loads with no console errors, and its challenge can be passed by clicking,
// the way a student would. Run with: npx playwright test
import { test, expect } from '@playwright/test';

const key = k => `[data-key="${k}"]`;
const state = obj => `?s=${encodeURIComponent(JSON.stringify(obj))}`;

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
});
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

// Switching tabs only changes the hash, so wait until the sidebar marks this tab as the current one
// (the shell does that after the tab has rendered), not just for any title to be present.
async function open(page, tab, s = '') {
  await page.goto(`index.html#/${tab}${s}`);
  await expect(page.locator(`.sidebar a[data-tab="${tab}"]`)).toHaveAttribute('aria-current', 'page');
}
const click = async (page, ...keys) => { for (const k of keys) await page.locator(key(k)).click(); };
const passed = page => expect(page.locator('#challengeBadge')).toHaveText('Passed');

test('every tab loads', async ({ page }) => {
  await page.goto('index.html');
  const ids = await page.$$eval('.sidebar a[data-tab]', as => as.map(a => a.dataset.tab));
  expect(ids.length).toBe(17);
  for (const id of ids) {
    await open(page, id);
    await expect(page.locator('#tabBody')).not.toBeEmpty();
    // a null or undefined passed to DOM append shows up as the literal word
    const stray = await page.evaluate(() => document.getElementById('tabBody').innerText.split('\n').filter(l => /^(null|undefined)$/.test(l.trim())));
    expect(stray, id).toEqual([]);
    await expect(page.locator('#challengeBadge'), `${id} must not start out passed`).toHaveText('Not yet');
  }
});

test('a link that already holds the answer does not tick the challenge', async ({ page }) => {
  // A Gates link with solved: true, as someone might share or hand-edit.
  await open(page, 'gates', state({ type: 'NAND', a: 0, b: 0, mk: 3, ma: 0, mb: 0, seen: [true, true, true, true], guess: 'AND', solved: true, miss: null }));
  await expect(page.locator('#challengeBadge')).toHaveText('Solved in link');
  await expect(page.locator('.sidebar a[data-tab="gates"] .done')).toHaveCount(0);
  await click(page, 'type-AND'); // other interaction keeps it given, not earned
  await expect(page.locator('#challengeBadge')).toHaveText('Solved in link');
  await page.locator('#resetTab').click();
  await expect(page.locator('#challengeBadge')).toHaveText('Not yet');
  expect(await page.evaluate(() => localStorage.getItem('digital-logic-lab:passed'))).toBeNull();
});

test('1 binary', async ({ page }) => {
  await open(page, 'binary');
  await page.fill(key('A-set'), '42'); await page.press(key('A-set'), 'Enter');
  await click(page, 'A-neg');
  await page.fill(key('B-set'), '50'); await page.press(key('B-set'), 'Enter');
  await passed(page);
});

test('2 float', async ({ page }) => {
  await open(page, 'float');
  await click(page, 'fb-13', 'fb-12', 'fb-11');
  await page.fill(key('entry'), '0.1');
  await click(page, 'store');
  await passed(page);
});

test('3 gates: guessing fails, trying rows and then naming the gate passes', async ({ page }) => {
  await open(page, 'gates');
  const MYSTERY = ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'];
  const mystery = async () => {
    const s = JSON.parse(decodeURIComponent((await page.evaluate(() => location.hash)).split('?s=')[1]));
    return MYSTERY.find((_, i) => (i * 5 + 3) % 6 === s.mk);
  };
  // Clicking through every name without trying rows never passes: each miss brings a new gate.
  for (const g of MYSTERY) {
    await click(page, `guess-${g}`);
    await expect(page.locator('#challengeBadge')).toHaveText('Not yet');
  }
  // Try rows 00, 01 and 11 (enough to tell all six apart), then name it.
  await click(page, 'm-B', 'm-A');
  await click(page, `guess-${await mystery()}`);
  await passed(page);
});

test('4 kmap', async ({ page }) => {
  await open(page, 'kmap');
  await page.fill(key('expr'), "B'D' + BD");
  await passed(page);
});

test('5 blocks, and sending a segment to the K-map', async ({ page }) => {
  await open(page, 'blocks');
  await click(page, 'seg-3', 'seg-2', 'seg-0', 'mux-S1', 'mux-D0', 'mux-D2', 'mux-D3');
  await passed(page);
  await click(page, 'to-kmap');
  await expect(page.locator('#tabBody')).toContainText('Loaded from tab 5');
});

test('6 adders', async ({ page }) => {
  await open(page, 'adders');
  await click(page, 'ra-0', 'ra-1', 'ra-2', 'rb-0', 'rb-1', 'rb-2', 'rb-3', 'r-C0', 'ra-0');
  await passed(page);
});

test('7 timing', async ({ page }) => {
  await open(page, 'timing');
  await click(page, 'tm-A');
  await expect(page.locator('#challengeMsg')).toContainText('Glitch seen');
  await click(page, 'tm-cons', 'tm-A', 'tm-A');
  await passed(page);
});

test('8 flip-flops', async ({ page }) => {
  await open(page, 'flipflops');
  await click(page, 'ff-S', 'ff-R', 'ff-both');
  await expect(page.locator('#tabBody')).toContainText('oscillating');
  await click(page, 'kind-dff', 'ff-D', 'ff-pulse', 'ff-D');
  await passed(page);
});

test('9 registers', async ({ page }) => {
  await open(page, 'registers');
  await click(page, 'ctype-ripple');
  for (let i = 0; i < 8; i++) await click(page, 'rg-clock');
  await expect(page.locator('#tabBody')).toContainText('0111 → 0110 → 0100 → 0000 → 1000');
  await passed(page);
});

test('10 fsm: build a 101 detector in the editor', async ({ page }) => {
  await open(page, 'fsm');
  await page.selectOption(key('fsm-ex'), 'detector');
  await click(page, 'st-add', 'st-add', 'st-add');
  await page.locator(key('st-out-3-Z')).check();
  const T = [['S0', 'X', 'S1'], ['S0', "X'", 'S0'], ['S1', 'X', 'S1'], ['S1', "X'", 'S2'], ['S2', 'X', 'S3'], ['S2', "X'", 'S0'], ['S3', 'X', 'S1'], ['S3', "X'", 'S2']];
  for (let i = 0; i < T.length; i++) {
    await click(page, 'tr-add');
    await page.selectOption(key(`tr-from-${i}`), T[i][0]);
    await page.fill(key(`tr-cond-${i}`), T[i][1]);
    await page.selectOption(key(`tr-to-${i}`), T[i][2]);
  }
  await expect(page.locator('#tabBody')).toContainText('No conflicts');
  await passed(page);
  // feed a bit string and check the trace ends in the detecting state
  await page.fill(key('fsm-bits'), '10101');
  await click(page, 'fsm-bits-run');
  await expect(page.locator('#tabBody h2').first()).toContainText('state S3');
});

test('10 fsm: robot drives', async ({ page }) => {
  await open(page, 'fsm');
  for (let i = 0; i < 25; i++) await click(page, 'fsm-clock');
  await expect(page.locator('#tabBody')).toContainText('Tick 25');
});

test('11 gpio', async ({ page }) => {
  await open(page, 'gpio');
  await page.fill(key('gp-input'), 'DDRB = 0x0F;');
  await page.press(key('gp-input'), 'Enter');
  await expect(page.locator('#challengeMsg')).toContainText('buzzer stopped');
  await click(page, 'gp-reset');
  for (const line of ['DDRB |= 0x0F;', 'PORTB |= (1 << 1) | (1 << 3) | _BV(6);']) {
    await page.fill(key('gp-input'), line);
    await page.press(key('gp-input'), 'Enter');
  }
  await passed(page);
});

test('12 pwm', async ({ page }) => {
  await open(page, 'pwm');
  await page.selectOption(key('pw-pre'), '64');
  await page.fill(key('pw-top'), '249'); await page.press(key('pw-top'), 'Enter');
  await page.fill(key('pw-ocr'), '62'); await page.press(key('pw-ocr'), 'Enter');
  await passed(page);
});

test('13 interrupts', async ({ page }) => {
  await open(page, 'interrupts');
  await click(page, 'method-lockout');
  await page.fill(key('db-lockout'), '70');
  await expect(page.locator('#challengeBadge')).toHaveText('Not yet');
  await click(page, 'method-stable');
  await page.fill(key('db-stable'), '5');
  await passed(page);
});

test('14 serial', async ({ page }) => {
  // the mystery character is stored scrambled: (code * 37 + 11) % 251; 'K' = 75
  await open(page, 'serial', state({ mk: (75 * 37 + 11) % 251 }));
  await page.fill(key('mys-answer'), 'R'); // a wrong answer
  await expect(page.locator('#challengeBadge')).toHaveText('Not yet');
  await page.fill(key('mys-answer'), 'K');
  await passed(page);
  for (const p of ['i2c', 'spi']) { await click(page, `proto-${p}`); await expect(page.locator('#tabBody svg').first()).toBeVisible(); }
});

test('15 adc', async ({ page }) => {
  await open(page, 'adc');
  await click(page, 'view-sar');
  // 2.30 V on 8 bits, 5 V: code 117 = 0111 0101
  for (const b of '01110101') await click(page, b === '1' ? 'sar-keep' : 'sar-clear');
  await passed(page);
  await click(page, 'view-sampling', 'view-quant');
});

test('16 cpu: step the datapath, then solve the challenge', async ({ page }) => {
  await open(page, 'cpu');
  await click(page, 'cpu-clock', 'cpu-clock');
  await expect(page.locator('#tabBody')).toContainText('T1 fetch: IR ← RAM[MAR], PC ← PC + 1');
  await click(page, 'cpu-finish');
  await expect(page.locator('#tabBody')).toContainText('Shown so far: 42');
  await page.selectOption(key('cpu-ex'), 'challenge');
  await page.fill(key('cpu-src'), ['loop: LDA 15', 'JZ done', 'ADD sum', 'STA sum', 'LDA 15', 'SUB one', 'STA 15', 'JMP loop',
    'done: LDA sum', 'OUT', 'HLT', 'one: DB 1', 'sum: DB 0'].join('\n'));
  await expect(page.locator('#challengeBadge')).toHaveText('Not yet'); // typed, not loaded yet
  await click(page, 'cpu-load');
  await passed(page);
  await page.fill(key('cpu-n'), '10'); await page.press(key('cpu-n'), 'Enter');
  await click(page, 'cpu-finish');
  await expect(page.locator('#tabBody')).toContainText('Shown so far: 55');
});

test('17 sandbox: wire XOR from four NANDs, then a clock divider', async ({ page }) => {
  await open(page, 'sandbox');
  const pin = p => page.locator(`[data-pin="${p}"]`);
  const wire = async (out, inp) => { await pin(out).click(); await pin(inp).click(); };
  for (let i = 0; i < 4; i++) await click(page, 'sb-add-NAND'); // c4..c7; starter is A = c1, B = c2, Y = c3
  await wire('c1|out|0', 'c4|in|0'); await wire('c2|out|0', 'c4|in|1');
  await wire('c1|out|0', 'c5|in|0'); await wire('c4|out|0', 'c5|in|1');
  await wire('c2|out|0', 'c6|in|0'); await wire('c4|out|0', 'c6|in|1');
  await wire('c5|out|0', 'c7|in|0'); await wire('c6|out|0', 'c7|in|1');
  await wire('c7|out|0', 'c3|in|0');
  await passed(page);
  await expect(page.locator('#tabBody')).toContainText('the minimum');
  // flip A: the LED and the truth-table row follow
  await page.locator('[data-comp="c1"] text').first().click();
  await expect(page.locator('#tabBody')).toContainText('Y=1');

  await page.selectOption(key('sb-task'), 'divider'); // CLK = c1, Q = c2
  await click(page, 'sb-add-DFF'); // c3
  await wire('c1|out|0', 'c3|in|1'); await wire('c3|out|1', 'c3|in|0'); await wire('c3|out|0', 'c2|in|0');
  await expect(page.locator('#tabBody')).toContainText('Q toggles on every rising edge');
  await page.locator('[data-comp="c1"] text').first().click(); // one clock pulse
  await expect(page.locator('#tabBody')).toContainText('Q=1');
});

test('a bad or out-of-date shared link resets the tab instead of breaking it', async ({ page }) => {
  test.setTimeout(180_000);
  const uncaught = [];
  page.on('pageerror', e => uncaught.push(String(e)));
  await page.goto('index.html');
  const ids = await page.$$eval('.sidebar a[data-tab]', as => as.map(a => a.dataset.tab));
  for (const id of ids) {
    await open(page, id);
    const hash = await page.evaluate(() => location.hash);
    if (!hash.includes('?s=')) continue;
    const good = JSON.parse(decodeURIComponent(hash.split('?s=')[1]));
    for (const k of Object.keys(good)) {
      for (const bad of [null, 'x', 7, [], {}]) {
        await page.evaluate(h => { location.hash = h; }, `#/${id}${state({ ...good, [k]: bad })}`);
        await page.waitForTimeout(15);
        const body = await page.locator('#tabBody').innerText();
        expect(body.trim().length, `${id} ${k}=${JSON.stringify(bad)}`).toBeGreaterThan(20);
        expect(body, `${id} ${k}=${JSON.stringify(bad)}`).not.toContain('This tab failed to load');
      }
    }
  }
  expect(uncaught, uncaught.join('\n')).toEqual([]);
  errors.length = 0; // the shell logs what it recovered from; uncaught errors are checked above
});

test('a slider can be dragged: redraws keep the element, so the drag goes on', async ({ page }) => {
  await open(page, 'pwm');
  const slider = page.locator(key('pw-ocr-slider'));
  const box = await slider.boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 4, y);
  await page.mouse.down();
  const seen = new Set();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(box.x + 4 + (i * (box.width - 8)) / 6, y, { steps: 3 });
    seen.add(await page.locator(key('pw-ocr')).inputValue());
  }
  await page.mouse.up();
  expect(seen.size, [...seen].join(' ')).toBeGreaterThanOrEqual(5);
  await expect(page.locator(key('pw-ocr'))).toHaveValue('255');
});

test('an FSM state can still be dragged on the diagram', async ({ page }) => {
  await open(page, 'fsm');
  const st = page.locator('[data-state]').first();
  const before = await st.boundingBox();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 60, before.y + before.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  const after = await page.locator('[data-state]').first().boundingBox();
  expect(after.x - before.x).toBeGreaterThan(20); // it moved right with the pointer
  expect(after.y - before.y).toBeGreaterThan(8);
});

test('light/dark toggle switches the theme and remembers it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, 'binary');
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await bg();
  await expect(page.locator('#themeToggle')).toHaveAttribute('aria-label', 'Switch to dark mode');
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await bg()).not.toBe(light);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#themeToggle')).toHaveAttribute('aria-label', 'Switch to light mode');
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await bg()).toBe(light);
});

test('About page and Source link', async ({ page }) => {
  await page.goto('index.html');
  await expect(page.locator('.brand-sub')).not.toContainText('ECE');
  await expect(page.locator('#sourceBtn')).toHaveAttribute('href', 'https://github.com/interactive-hardware-interfacing/digital-logic-lab');
  await page.locator('#aboutBtn').click();
  await expect(page.locator('#tabTitle')).toHaveText('About the Digital Logic Lab');
  await expect(page.locator('#aboutBtn')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#challenge')).toBeHidden();
  // a section for every tab, each with "What it shows" and "How it is simulated"
  const ids = await page.$$eval('.sidebar a[data-tab]', as => as.map(a => a.dataset.tab));
  for (const id of ids) {
    const sec = page.locator(`#about-${id}`);
    await expect(sec, id).toBeVisible();
  }
  await expect(page.locator('.about-page h3', { hasText: /how it is simulated/i })).toHaveCount(ids.length);
  // "Open tab" goes to the tab, and the tab tools come back
  await page.locator('#about-kmap a.link').click();
  await expect(page.locator('.sidebar a[data-tab="kmap"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#resetTab')).toBeVisible();
  await expect(page.locator('#aboutBtn')).not.toHaveAttribute('aria-current', 'page');
});

test('Report menu opens each issue form with the tab and page link filled in', async ({ page }) => {
  await open(page, 'kmap');
  await page.fill(key('expr'), "B'D'");
  await page.locator('#reportBtn').click();
  const items = page.locator('#reportMenu a');
  await expect(items).toHaveCount(6);
  await expect(items.first()).toBeFocused();
  const here = await page.evaluate(() => location.href);
  const forms = ['1-typo.yml', '2-bug.yml', '3-wrong-result.yml', '4-challenge.yml', '5-idea.yml'];
  for (let i = 0; i < forms.length; i++) {
    const url = new URL(await items.nth(i).getAttribute('href'));
    expect(url.origin + url.pathname).toBe('https://github.com/interactive-hardware-interfacing/digital-logic-lab/issues/new');
    expect(url.searchParams.get('template')).toBe(forms[i]);
    expect(url.searchParams.get('tab')).toBe('4. Boolean algebra and K-maps');
    expect(url.searchParams.get('page_link')).toBe(here); // carries the typed answer
    expect(await items.nth(i).getAttribute('target')).toBe('_blank');
  }
  await expect(items.last()).toHaveAttribute('href', /issues\/new\/choose$/);
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#reportMenu')).toBeHidden();
  await expect(page.locator('#reportBtn')).toBeFocused();
  // from the About page the tab field says so
  await page.goto('index.html#/about');
  await page.locator('#reportBtn').click();
  expect(new URL(await page.locator('#reportMenu a').first().getAttribute('href')).searchParams.get('tab')).toBe('About page');
  await page.locator('#tabTitle').click(); // clicking elsewhere closes it
  await expect(page.locator('#reportMenu')).toBeHidden();
});

test('no horizontal overflow on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('index.html');
  const ids = await page.$$eval('.sidebar a[data-tab]', as => as.map(a => a.dataset.tab));
  for (const id of [...ids, 'about']) {
    if (id === 'about') await page.goto('index.html#/about'), await expect(page.locator('#tabTitle')).toHaveText('About the Digital Logic Lab');
    else await open(page, id);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(w, id).toBeLessThanOrEqual(390);
  }
});
