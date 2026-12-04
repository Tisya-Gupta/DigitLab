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
