'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function createMockElement(tag, id) {
  const classes = new Set();
  const listeners = new Map();
  const attrs = {};
  const node = {
    tagName: tag.toUpperCase(),
    id: id || '',
    value: '',
    type: '',
    placeholder: '',
    checked: false,
    title: '',
    dataset: {},
    style: {},
    children: [],
    parentNode: null,
    _textContent: '',
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (force) {
          classes.add(name);
        } else {
          classes.delete(name);
        }
      },
      contains: (name) => classes.has(name)
    },
    get className() {
      return Array.from(classes).join(' ');
    },
    set className(val) {
      classes.clear();
      String(val || '').split(/\s+/).filter(Boolean).forEach((n) => classes.add(n));
    },
    get firstChild() {
      return node.children[0] || null;
    },
    get textContent() {
      if (node.children.length === 0) {
        return node._textContent;
      }
      return node._textContent + node.children.map((c) => c.textContent).join('');
    },
    set textContent(val) {
      node.children = [];
      node._textContent = String(val ?? '');
    },
    appendChild(child) {
      child.parentNode = node;
      node.children.push(child);
      return child;
    },
    append(...items) {
      for (const item of items) {
        node.appendChild(typeof item === 'string' ? { nodeType: 3, textContent: item, children: [] } : item);
      }
    },
    removeChild(child) {
      const idx = node.children.indexOf(child);
      if (idx >= 0) {
        node.children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    },
    setAttribute(k, v) {
      attrs[k] = String(v);
      if (k.startsWith('data-')) {
        node.dataset[k.slice(5)] = String(v);
      }
    },
    getAttribute(k) {
      return attrs[k];
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const e = Object.assign({ preventDefault() {} }, evt, { target: node });
      const list = listeners.get(e.type) || [];
      list.forEach((fn) => fn(e));
    },
    click() {
      node.dispatchEvent({ type: 'click' });
    },
    focus() {},
    scrollIntoView() {},
    querySelectorAll(selector) {
      const out = [];
      function walk(curr) {
        for (const c of curr.children) {
          if (selector === 'input[type="checkbox"]' && c.tagName === 'INPUT' && c.type === 'checkbox') {
            out.push(c);
          }
          walk(c);
        }
      }
      walk(node);
      return out;
    }
  };
  return node;
}

function bootAppInSandbox() {
  const html = fs.readFileSync(path.join(ROOT, 'lab.html'), 'utf8');
  const idsInHtml = new Set();
  const idRegex = /\bid="([^"]+)"/g;
  let match;
  while ((match = idRegex.exec(html)) !== null) {
    idsInHtml.add(match[1]);
  }

  const elementsById = new Map();
  const tagWithIdRegex = /<([a-z0-9]+)([^>]*\bid="([^"]+)"[^>]*)>/gi;
  while ((match = tagWithIdRegex.exec(html)) !== null) {
    const tag = match[1];
    const attrs = match[2];
    const id = match[3];
    const el = createMockElement(tag, id);
    const clsMatch = attrs.match(/\bclass="([^"]+)"/);
    if (clsMatch) {
      el.className = clsMatch[1];
    }
    if (id === 'view-slipped-btn') {
      el.dataset.view = 'slipped';
    } else if (id === 'view-caught-btn') {
      el.dataset.view = 'caught';
    }
    elementsById.set(id, el);
  }

  const verifyModeBtn = createMockElement('button');
  verifyModeBtn.className = 'seg-btn active';
  verifyModeBtn.dataset.mode = 'verify';

  const computeModeBtn = createMockElement('button');
  computeModeBtn.className = 'seg-btn';
  computeModeBtn.dataset.mode = 'compute';

  const documentMock = {
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    querySelectorAll(selector) {
      if (selector.includes('data-mode')) {
        return [verifyModeBtn, computeModeBtn];
      }
      return [];
    },
    createElement(tag) {
      return createMockElement(tag);
    },
    createTextNode(text) {
      return {
        nodeType: 3,
        textContent: String(text),
        children: []
      };
    }
  };

  const sandbox = {
    window: null,
    document: documentMock,
    console: console,
    Set: Set,
    Array: Array,
    Object: Object,
    String: String,
    Number: Number,
    Math: Math
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const schemesSrc = fs.readFileSync(path.join(ROOT, 'src/schemes.js'), 'utf8');
  const simSrc = fs.readFileSync(path.join(ROOT, 'src/simulator.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

  vm.runInContext(schemesSrc, sandbox, { filename: 'src/schemes.js' });
  vm.runInContext(simSrc, sandbox, { filename: 'src/simulator.js' });
  vm.runInContext(appSrc, sandbox, { filename: 'app.js' });

  return {
    elementsById,
    verifyModeBtn,
    computeModeBtn
  };
}

test('Every DOM id referenced in app.js exists in lab.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'lab.html'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const appIds = [...appSrc.matchAll(/\$\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);

  assert.ok(appIds.length > 10);
  for (const id of appIds) {
    assert.ok(htmlIds.has(id), `Missing id="${id}" in lab.html`);
  }
  for (const id of ['main-content', 'mode-verify-btn', 'mode-compute-btn', 'lab-particle-stage']) {
    assert.ok(htmlIds.has(id), `Missing new id="${id}" in lab.html`);
  }
});

test('index.html exposes preloader, sticky anchors, 3D stages, audio toggle off by default, and lab.html links', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const id of [
    'preloader', 'preloader-pct', 'scroll-progress-fill', 'audio-toggle', 'main-content',
    'hero', 'hero-stage', 'blind-spots', 'blind-spots-stage', 'blind-step-bar',
    'blind-digits', 'blind-total', 'blind-remainder', 'blind-verdict',
    'counters', 'counters-stage', 'cnt-single', 'cnt-gs1-adj', 'cnt-verhoeff-adj',
    'four-schemes', 'machine-tabs', 'machine-play', 'machine-pause', 'machine-prev', 'machine-step', 'machine-speed-group', 'machine-stage', 'machine-track',
    'method', 'method-counts', 'method-compare-body', 'cta', 'cta-stage'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}" in index.html`);
  }
  assert.match(html, /id="audio-toggle"[^>]*aria-pressed="false"/);
  assert.match(html, /href="lab\.html"\s+data-transition/);
  assert.match(html, /src="vendor\/three\.min\.js"/);
  assert.match(html, /src="src\/landing\/scene3d\.js"/);
  assert.match(html, /src="src\/landing\/fallback2d\.js"/);
  assert.match(html, /src="src\/landing\/audio\.js"/);
});

test('Initial UI starts clean without pre-filled dummy sample data', () => {
  const { elementsById } = bootAppInSandbox();
  assert.equal(elementsById.get('number-input').value, '');
  assert.equal(elementsById.get('result-banner').classList.contains('hidden'), true);
  assert.equal(elementsById.get('sim-results').classList.contains('hidden'), true);
});

test('Web UI supports verify, compute, repair, caught/unnoticed toggle, and scheme switching', () => {
  const { elementsById, verifyModeBtn, computeModeBtn } = bootAppInSandbox();

  const banner = elementsById.get('result-banner');
  const traceBody = elementsById.get('trace-body');
  const simResults = elementsById.get('sim-results');
  const reportList = elementsById.get('report-list');
  const viewSlippedBtn = elementsById.get('view-slipped-btn');
  const viewCaughtBtn = elementsById.get('view-caught-btn');
  const input = elementsById.get('number-input');
  const validatorForm = elementsById.get('validator-form');

  // Verify a real GS1 ISBN-13 book barcode
  const schemeTabs = elementsById.get('scheme-tabs').children;
  assert.equal(schemeTabs.length, 4);
  schemeTabs[1].click(); // GS1 Barcode
  input.value = '978-0-13-110362-7';
  validatorForm.dispatchEvent({ type: 'submit' });
  assert.match(banner.textContent, /Valid — EAN-13/);
  assert.equal(traceBody.children.length, 13);
  assert.equal(simResults.classList.contains('hidden'), false);
  assert.ok(reportList.children.length > 0);

  // Switch report tab to Caught Mistakes
  viewCaughtBtn.click();
  assert.equal(viewCaughtBtn.classList.contains('active'), true);
  assert.match(reportList.textContent, /Rejected by check digit/);

  // Switch back to Unnoticed (Slipped)
  viewSlippedBtn.click();
  assert.equal(viewSlippedBtn.classList.contains('active'), true);

  // Switch to Compute Check Digit mode on Luhn
  schemeTabs[0].click();
  computeModeBtn.click();
  input.value = '7992739871';
  validatorForm.dispatchEvent({ type: 'submit' });
  assert.match(banner.textContent, /Computed check digit: 3/);
  assert.match(banner.textContent, /79927398713/);

  // Click "Verify & Simulate 79927398713"
  const verifyActionBtn = banner.children.find((c) => c.tagName === 'BUTTON');
  assert.ok(verifyActionBtn);
  verifyActionBtn.click();
  assert.equal(input.value, '79927398713');
  assert.equal(verifyModeBtn.classList.contains('active'), true);
  assert.match(banner.textContent, /Valid/);

  // Test invalid number and one-click repair via #use-valid-check-btn
  input.value = '79927398714';
  validatorForm.dispatchEvent({ type: 'submit' });
  assert.match(banner.textContent, /Mismatch/);
  const repairBtn = banner.children.find((c) => c.id === 'use-valid-check-btn');
  assert.ok(repairBtn, 'Expected #use-valid-check-btn on mismatch');
  repairBtn.click();
  assert.equal(input.value, '79927398713');
  assert.match(banner.textContent, /Valid/);

  // Test Inspect in verifier loads mutated number into #number-input and re-verifies
  const inspectBtn = reportList.children[0].children.find((c) => c.tagName === 'BUTTON');
  assert.ok(inspectBtn);
  inspectBtn.click();
  assert.equal(verifyModeBtn.classList.contains('active'), true);
  assert.match(banner.textContent, /Valid/);
});

// ---------------------------------------------------------------------------
// Re-skin contract (feat/qs-reskin): framed chrome, fonts, and section IDs
// ---------------------------------------------------------------------------
const readPage = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const idsOf = (html) => new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

test('Framed chrome: inset frame, menu button, audio dock and self-hosted fonts on both pages', () => {
  const index = readPage('index.html');
  const lab = readPage('lab.html');
  const indexIds = idsOf(index);
  const labIds = idsOf(lab);

  for (const id of ['top-nav', 'nav-links', 'nav-menu-btn', 'audio-toggle', 'audio-label', 'audio-hint', 'scroll-progress-fill']) {
    assert.ok(indexIds.has(id), `Missing id="${id}" in index.html`);
  }
  for (const id of ['lab-nav', 'nav-links', 'nav-menu-btn']) {
    assert.ok(labIds.has(id), `Missing id="${id}" in lab.html`);
  }
  for (const html of [index, lab]) {
    assert.match(html, /class="site-frame"/);
    assert.match(html, /id="nav-menu-btn"[^>]*aria-expanded="false"[^>]*aria-controls="nav-links"/);
    assert.match(html, /src="src\/chrome\.js"/);
  }
  // Audio is opt-in and the hint is announced with the toggle
  assert.match(index, /id="audio-toggle"[^>]*aria-pressed="false"[^>]*aria-describedby="audio-hint"/);
  assert.match(index, /Better with headphones/);
  // lab.html keeps the chrome but has no audio control
  assert.ok(!labIds.has('audio-toggle'));

  const theme = readPage('theme.css');
  assert.match(theme, /vendor\/fonts\/hanken-grotesk-var\.woff2/);
  assert.match(theme, /vendor\/fonts\/jetbrains-mono-var\.woff2/);
  assert.ok(!/https?:\/\//.test(theme.replace(/\/\*[\s\S]*?\*\//g, '')), 'theme.css must not load remote assets');
  for (const f of ['hanken-grotesk-var.woff2', 'jetbrains-mono-var.woff2']) {
    assert.ok(fs.statSync(path.join(ROOT, 'vendor/fonts', f)).size > 1000, `font ${f} missing`);
  }
});

test('No gold accent and no CDN script/style tags on either page', () => {
  for (const name of ['index.html', 'lab.html', 'theme.css', 'landing.css', 'styles.css']) {
    const src = readPage(name);
    assert.ok(!/#(?:c9a227|d4af37|ffd700|e6c15a|cfa64a)/i.test(src), `${name} uses a gold accent`);
    if (name.endsWith('.html')) {
      assert.ok(!/<(?:script|link)[^>]+(?:src|href)="https?:/i.test(src), `${name} loads from a CDN`);
    }
  }
});

test('Preloader: ring gauge on #preloader-bar-fill, real status, wordmark and keyboard-reachable enter choice', () => {
  const index = readPage('index.html');
  const ids = idsOf(index);
  for (const id of ['preloader', 'preloader-pct', 'preloader-bar-fill', 'preloader-status',
    'preloader-enter-wrap', 'preloader-enter', 'preloader-enter-sound', 'preloader-enter-orb', 'site-footer']) {
    assert.ok(ids.has(id), `Missing id="${id}" in index.html`);
  }
  // the progress element is the SVG ring path, normalised to 100
  assert.match(index, /<circle[^>]*class="ring-fill"[^>]*id="preloader-bar-fill"[^>]*pathLength="100"/);
  assert.match(index, /role="progressbar"[^>]*aria-valuemin="0"[^>]*aria-valuemax="100"/);
  assert.match(index, /id="preloader-status"[^>]*aria-live="polite"/);
  assert.match(index, /class="preloader-wordmark"[^>]*aria-hidden="true">CHECK-DIGIT</);
  // both text choices are real buttons; the decorative orb is not in the tab order
  assert.match(index, /<button type="button"[^>]*id="preloader-enter">Enter<\/button>/);
  assert.match(index, /<button type="button"[^>]*id="preloader-enter-sound">Enter with sound<\/button>/);
  assert.match(index, /id="preloader-enter-orb"[^>]*tabindex="-1"[^>]*aria-hidden="true"/);

  const js = readPage('src/landing/landing.js');
  for (const status of ['Sampling number-space lattice', 'Computing catch rates', 'Tracing scheme machines']) {
    assert.ok(js.includes(status), `Preloader status "${status}" missing`);
  }
});

test('Hero: full-bleed #hero-stage with a text equivalent and a word-by-word statement', () => {
  const index = readPage('index.html');
  const ids = idsOf(index);
  for (const id of ['hero', 'hero-stage', 'hero-stage-desc', 'hero-heading', 'hero-renderer-mode']) {
    assert.ok(ids.has(id), `Missing id="${id}" in index.html`);
  }
  assert.match(index, /id="hero-stage"[^>]*role="img"[^>]*aria-describedby="hero-stage-desc"/);
  assert.match(index, /id="hero-heading"[^>]*data-reveal="words"[^>]*>What does a check digit miss\?</);
  // legend pairs colour with a shape cue and a word
  assert.match(index, /cue-caught[^>]*><\/span> Caught/);
  assert.match(index, /cue-slipped[^>]*><\/span> Slipped/);
  assert.match(index, /src="src\/landing\/motion\.js"/);
});

test('Counters: ring gauges carry #bar-* ids, values start at 0.0% and are filled at runtime', () => {
  const index = readPage('index.html');
  const ids = idsOf(index);
  for (const id of ['counters', 'counters-grid', 'counters-stage']) {
    assert.ok(ids.has(id), `Missing id="${id}" in index.html`);
  }
  for (const key of ['single', 'gs1-adj', 'verhoeff-adj']) {
    assert.match(index, new RegExp(`<circle class="stat-ring-caught" id="bar-${key}"[^>]*pathLength="100"`));
    assert.match(index, new RegExp(`id="cnt-${key}">0\\.0%<`));
    assert.match(index, new RegExp(`id="spec-${key}">&mdash;<`));
  }
  // the counters controller reads the runtime numbers, it does not carry its own
  const js = readPage('src/landing/landing.js');
  assert.match(js, /counters\.gs1AdjacentCatchRate/);
  assert.match(js, /stat-ring-rest/);
});

test('Four schemes at a glance: flying cards section precedes #four-schemes and is built from listSchemes()', () => {
  const index = readPage('index.html');
  const ids = idsOf(index);
  for (const id of ['schemes-glance', 'glance-heading', 'glance-cards']) {
    assert.ok(ids.has(id), `Missing id="${id}" in index.html`);
  }
  assert.ok(index.indexOf('id="schemes-glance"') < index.indexOf('id="four-schemes"'), 'glance section must sit before #four-schemes');
  const js = readPage('src/landing/landing.js');
  assert.match(js, /ValidatorSchemes\.listSchemes\(\)/);
  assert.match(js, /scheme\.usedFor/);
  assert.match(js, /formatModulus\(m\.modulus\)/);

  // the data the cards read is real scheme metadata
  const schemes = require(path.join(ROOT, 'src/schemes.js'));
  const list = schemes.listSchemes();
  assert.deepEqual(list.map((s) => s.id), ['luhn', 'gs1', 'isbn10', 'verhoeff']);
  for (const s of list) {
    assert.ok(s.usedFor && s.summary, `${s.id} lacks usedFor/summary`);
  }
});

test('Blind spots: pinned 4-panel switch section with right-edge switch-nav, live readouts and static fallback', () => {
  const index = readPage('index.html');
  const ids = idsOf(index);
  for (const id of ['blind-spots', 'blind-scroll-track', 'blind-step-bar', 'blind-spots-stage', 'blind-digits',
    'blind-total', 'blind-remainder', 'blind-verdict', 'blind-explanation', 'blind-mutation-desc',
    'blind-panel-titles', 'blind-static', 'blind-static-list']) {
    assert.ok(ids.has(id), `Missing id="${id}" in index.html`);
  }
  assert.match(index, /class="pin-track blind-scroll-track" id="blind-scroll-track"/);
  assert.match(index, /class="switch-nav blind-step-bar" id="blind-step-bar" role="tablist"/);
  assert.match(index, /id="blind-total" aria-live="polite"/);
  assert.match(index, /id="blind-verdict" aria-live="polite"/);
  // no hand-typed specimen in the copy: bound at runtime
  assert.match(index, /data-bind="blind-base"/);
  assert.ok(!index.includes('9780131103627'), 'specimen number must be bound at runtime, not typed into index.html');

  // panels come from the data: (a)-(d), and the first four steps match their labels
  const specimens = require(path.join(ROOT, 'src/landing/specimens.js'));
  const steps = specimens.buildBlindSpotSteps().slice(0, 4);
  assert.deepEqual(steps.map((s) => s.title), ['(a) One wrong digit', '(b) Adjacent swap', '(c) Jump swap', '(d) Twin error']);
  assert.deepEqual(steps.map((s) => s.valid), [false, true, true, true]);

  const js = readPage('src/landing/landing.js');
  assert.match(js, /buildBlindSpotSteps\(\)\.slice\(0, 4\)/);
  assert.match(js, /createPin\(blindTrackEl/);
});

test('Four schemes: pinned panels with #machine-tabs as switch-nav, controls, speed and 5-node pipeline', () => {
  const index = readPage('index.html');
  const ids = idsOf(index);
  for (const id of ['four-schemes', 'machine-pin-track', 'machine-shell', 'machine-stage', 'machine-panel-titles',
    'machine-specimen-label', 'machine-tabs', 'machine-play', 'machine-pause', 'machine-prev', 'machine-step',
    'machine-speed-group', 'machine-track', 'machine-pipeline', 'pipe-digit', 'pipe-gate', 'pipe-contrib',
    'pipe-total', 'pipe-mod', 'machine-static', 'machine-static-list']) {
    assert.ok(ids.has(id), `Missing id="${id}" in index.html`);
  }
  assert.match(index, /class="switch-nav machine-tabs" id="machine-tabs" role="tablist"/);
  for (const speed of ['0.5', '1', '2']) {
    assert.match(index, new RegExp(`class="pill-speed[^"]*" data-speed="${speed}" aria-pressed="(true|false)"`));
  }
  // pipeline order: digit -> gate -> contrib -> total -> mod
  const order = ['pipe-digit', 'pipe-gate', 'pipe-contrib', 'pipe-total', 'pipe-mod'].map((id) => index.indexOf(`id="${id}"`));
  assert.deepEqual([...order].sort((a, b) => a - b), order);

  // node labels follow buildSchemeMachines() mode
  const js = readPage('src/landing/landing.js');
  assert.match(js, /m\.mode === 'table'/);
  assert.match(js, /createPin\(machinePinTrackEl/);
  const specimens = require(path.join(ROOT, 'src/landing/specimens.js'));
  assert.deepEqual(specimens.buildSchemeMachines().map((m) => m.mode), ['weighted', 'weighted', 'weighted', 'table']);
});

test('Method, horizontal CTA and footer keep their contract and carry no hand-typed results', () => {
  const index = readPage('index.html');
  const ids = idsOf(index);
  for (const id of ['method', 'method-heading', 'method-counts', 'method-compare-body', 'method-specimen', 'method-payload',
    'cta', 'cta-track', 'cta-label', 'cta-heading', 'cta-stage', 'site-footer', 'go-to-top']) {
    assert.ok(ids.has(id), `Missing id="${id}" in index.html`);
  }
  assert.match(index, /id="cta-label">Try it</);
  assert.match(index, /id="cta-heading">Test your own barcode, card number, or ID</);
  assert.match(index, /<a class="btn btn-primary btn-lg" href="lab\.html" data-transition>Open the lab/);
  assert.ok(!/<form/i.test(index), 'landing page must not contain a contact form');
  assert.match(index, /id="go-to-top"/);
  assert.match(index, /Built on Luhn &middot; GS1 &middot; ISBN-10 &middot; Verhoeff/);

  // Results are computed at runtime: none of them may be typed into the page or its controllers
  const counters = require(path.join(ROOT, 'src/landing/specimens.js')).computeRuntimeCounters();
  const gs1Rate = counters.gs1AdjacentCatchRate.toFixed(1);
  const report = require(path.join(ROOT, 'src/landing/specimens.js')).buildMethodReport('482910537');
  const slipped = require(path.join(ROOT, 'src/landing/specimens.js')).buildBlindSpotSteps()
    .filter((s) => s.valid).map((s) => s.mutated);
  for (const name of ['index.html', 'src/landing/landing.js', 'src/landing/scene3d.js', 'src/landing/fallback2d.js', 'src/landing/motion.js']) {
    const src = readPage(name);
    assert.ok(!src.includes(gs1Rate), `${name} hardcodes ${gs1Rate}`);
    assert.ok(!new RegExp(`\\b${report.totalMutations}\\b`).test(src), `${name} hardcodes ${report.totalMutations}`);
    for (const m of slipped) assert.ok(!src.includes(m), `${name} hardcodes slipped number ${m}`);
  }
});

test('lab.html: same chrome, no pinning/smooth scroll, KPI ring gauges added without touching app.js', () => {
  const lab = readPage('lab.html');
  assert.match(lab, /<body class="page-lab">/);
  assert.match(lab, /src="app\.js"><\/script>\s*<script src="src\/lab-rings\.js">/);
  // a working tool: no landing motion/pinning scripts
  assert.ok(!/src="src\/landing\/(motion|landing)\.js"/.test(lab), 'lab.html must not load landing motion');
  assert.ok(!/pin-track|data-reveal/.test(lab));

  const rings = readPage('src/lab-rings.js');
  assert.match(rings, /getElementById\('sim-kpis'\)/);
  assert.match(rings, /MutationObserver/);
  // the tiles it decorates are the ones app.js renders
  const app = readPage('app.js');
  for (const label of ['Mistakes Tested', 'Caught by Check Digit', 'Went Unnoticed']) {
    assert.ok(app.includes(label), `app.js no longer renders the "${label}" KPI`);
  }
  // full lab contract still present
  const ids = idsOf(lab);
  for (const id of ['scheme-tabs', 'scheme-summary', 'validator-form', 'number-input', 'input-label', 'submit-btn',
    'clear-btn', 'result-banner', 'trace-wrap', 'trace-formula', 'trace-body', 'category-toggles', 'run-sim-btn',
    'sim-notice', 'sim-results', 'sim-kpis', 'sim-breakdown-body', 'view-slipped-btn', 'view-caught-btn',
    'report-filter-pills', 'report-list']) {
    assert.ok(ids.has(id), `Missing id="${id}" in lab.html`);
  }
});

test('Motion rules: smooth scroll gated to >1024px + motion OK, mobile pins capped, reduced-motion fallbacks', () => {
  const motion = readPage('src/landing/motion.js');
  assert.match(motion, /const LERP = 0\.1;/);
  assert.match(motion, /!reducedMotion && root\.innerWidth > 1024/);
  const css = readPage('landing.css');
  const theme = readPage('theme.css');
  assert.match(theme, /--ease-out: cubic-bezier\(0\.16, 1, 0\.3, 1\)/);
  assert.match(theme, /--ease: cubic-bezier\(0\.2, 0\.7, 0\.2, 1\)/);
  assert.match(theme, /--focus: 1\.5px solid var\(--caught\)/);
  assert.match(theme, /@media \(max-width: 768px\)[\s\S]*--frame: 8px/);
  assert.match(css, /@media \(max-width: 768px\)[\s\S]*\.pin-track \{\s*height: 200vh;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.h-track \{\s*height: auto;/);
  // switch-nav stays in the tab order when hidden (opacity only)
  assert.match(css, /\.switch-nav:focus-within/);
  assert.ok(!/\.switch-nav \{[^}]*visibility: hidden/.test(css));
  // landing controller honours reduced motion for pins, flying cards, counters and the preloader
  const js = readPage('src/landing/landing.js');
  assert.match(js, /function isPinMode\(\) \{\s*return !reducedMotion;/);
  assert.match(js, /if \(reducedMotion\) \{\s*glanceCards\.forEach/);
  assert.match(js, /if \(reducedMotion\) return showFinal\(\);/);
  assert.match(js, /if \(reducedMotion\) return resolve\(\);/);
  // one shared renderer, DPR capped at 2, quiet WebGL probe before falling back to 2D
  const scene = readPage('src/landing/scene3d.js');
  assert.match(scene, /Math\.min\(window\.devicePixelRatio \|\| 1, 2\)/);
  assert.match(scene, /getContext\('webgl2'\) \|\| probe\.getContext\('webgl'\)/);
  assert.match(scene, /IntersectionObserver/);
});
