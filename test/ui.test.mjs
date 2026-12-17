import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { readPack } from '../report/validate.mjs';
import { auditBoundaries } from '../report/boundaries.mjs';

class FakeNode {
  constructor(tag = '') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = new Map();
    this.listeners = new Map();
    this.dataset = {};
    this.className = '';
    this.id = '';
    this.value = '';
    this.type = '';
    this.disabled = false;
    this.hidden = false;
    this.open = false;
    this.scrollWidth = 100;
    this.clientWidth = 100;
    this.offsetLeft = 0;
    this.offsetWidth = 20;
    this.scrollLeft = 0;
    this._text = '';
    this.parentNode = null;
    this.validity = { valid: true };
    this.classList = {
      add: (c) => {
        const parts = new Set(this.className.split(/\s+/).filter(Boolean));
        parts.add(c);
        this.className = [...parts].join(' ');
      },
      remove: (c) => {
        const parts = this.className.split(/\s+/).filter((x) => x && x !== c);
        this.className = parts.join(' ');
      },
    };
  }
  get valueAsNumber() {
    return Number(this.value);
  }
  get textContent() {
    if (!this.children.length) return this._text;
    return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
  }
  set textContent(v) {
    this.children = [];
    this._text = String(v);
  }
  get innerText() {
    return this.textContent;
  }
  append(...nodes) {
    for (const n of nodes) {
      if (n instanceof FakeNode) n.parentNode = this;
      this.children.push(n);
    }
  }
  replaceChildren(...nodes) {
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
    this.parentNode = null;
  }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
    if (k === 'class') this.className = String(v);
  }
  getAttribute(k) {
    return this.attrs.get(k) ?? null;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  dispatch(type) {
    for (const fn of this.listeners.get(type) ?? []) fn({ target: this });
  }
  click() {
    if (!this.disabled) this.dispatch('click');
  }
  focus() {
    // No-op in headless DOM harness
  }
  walk(fn) {
    fn(this);
    for (const child of this.children) {
      if (child instanceof FakeNode) child.walk(fn);
    }
  }
  matchesSelector(sel) {
    if (sel.startsWith('#')) return this.id === sel.slice(1);
    if (sel.startsWith('.')) {
      const classes = this.className.split(/\s+/);
      return sel
        .slice(1)
        .split('.')
        .every((c) => classes.includes(c));
    }
    if (sel.startsWith('[') && sel.endsWith(']')) {
      return this.attrs.has(sel.slice(1, -1));
    }
    return this.tagName.toLowerCase() === sel.toLowerCase();
  }
  querySelectorAll(selector) {
    const parts = selector.trim().split(/\s+/);
    const out = [];
    const matchChain = (node, idx) => {
      if (idx < 0) return true;
      if (!node) return false;
      if (node.matchesSelector(parts[idx])) {
        if (idx === 0) return true;
        let p = node.parentNode;
        while (p) {
          if (matchChain(p, idx - 1)) return true;
          p = p.parentNode;
        }
      }
      return false;
    };
    this.walk((n) => {
      if (n !== this && matchChain(n, parts.length - 1)) out.push(n);
    });
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function installDom(payload, lang = 'en') {
  const root = new FakeNode('body');
  const dataEl = new FakeNode('script');
  dataEl.id = 'data';
  dataEl.textContent = gzipSync(JSON.stringify(payload), { level: 6 }).toString('base64');
  const appEl = new FakeNode('div');
  appEl.id = 'app';
  const liveEl = new FakeNode('div');
  liveEl.id = 'live';
  const loadingEl = new FakeNode('div');
  loadingEl.id = 'loading';
  root.append(dataEl, appEl, liveEl, loadingEl);

  const pageListeners = new Map();
  let clipboardFail = false;
  let copied = '';

  const doc = {
    documentElement: { lang },
    title: '',
    body: root,
    createElement: (tag) => new FakeNode(tag),
    createElementNS: (_ns, tag) => new FakeNode(tag),
    getElementById: (id) => {
      let found = null;
      root.walk((n) => {
        if (!found && n.id === id) found = n;
      });
      return found;
    },
    querySelector: (s) => root.querySelector(s),
    querySelectorAll: (s) => root.querySelectorAll(s),
    createRange: () => ({ selectNodeContents() {} }),
  };

  const prev = {
    Node: globalThis.Node,
    document: globalThis.document,
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    getSelection: globalThis.getSelection,
    scrollTo: globalThis.scrollTo,
    addEventListener: globalThis.addEventListener,
  };

  globalThis.Node = FakeNode;
  globalThis.document = doc;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (text) => {
          if (clipboardFail) throw new Error('denied');
          copied = text;
        },
      },
    },
  });
  globalThis.getSelection = () => ({ removeAllRanges() {}, addRange() {} });
  globalThis.scrollTo = () => {};
  globalThis.addEventListener = (type, fn) => {
    if (!pageListeners.has(type)) pageListeners.set(type, []);
    pageListeners.get(type).push(fn);
  };

  return {
    doc,
    appEl,
    setClipboardFail: (v) => {
      clipboardFail = v;
    },
    getCopied: () => copied,
    triggerPageHide: () => {
      for (const fn of pageListeners.get('pagehide') ?? []) fn();
    },
    restore: () => {
      globalThis.Node = prev.Node;
      globalThis.document = prev.document;
      if (prev.navigator) Object.defineProperty(globalThis, 'navigator', prev.navigator);
      globalThis.getSelection = prev.getSelection;
      globalThis.scrollTo = prev.scrollTo;
      globalThis.addEventListener = prev.addEventListener;
    },
  };
}

test('Morning report UI renders all six tabs, bilingual views, policy explorer and calculator', async (t) => {
  const proofDir = fileURLToPath(new URL('../runs/recovery/', import.meta.url));
  const pack = await readPack(proofDir);
  const payload = {
    ...pack,
    manifest: {
      ...pack.manifest,
      schema: 2,
      gate: 'PASS',
      gatePolicy: { blocked: false, failed: [], action: 'REVIEW_ONLY' },
      capture: {
        source: 'https://sonarcloud.io',
        project: 'demo-project',
        branch: 'main',
        revision: 'a'.repeat(40),
        id: 'AX-test-001',
        analysedAt: '2026-12-17T04:00:00Z',
        capturedAt: '2026-12-17T04:05:00Z',
        lines: 2500,
        projectStatus: {
          status: 'OK',
          ignoredConditions: false,
          conditions: [{ metricKey: 'new_coverage', status: 'OK' }],
        },
      },
    },
    audit: auditBoundaries(pack),
    notices: [{ name: 'test-notice 1.0 · MIT', text: 'MIT' }],
  };

  const dom = installDom(payload, 'en');
  t.after(() => dom.restore());

  await import('../report/ui/start.js');
  const { doc } = dom;
  assert.equal(doc.getElementById('loading').hidden, true);
  assert.ok(doc.getElementById('app').textContent.includes('SonarQube'));

  // Morning tab interactions
  doc.getElementById('timer').click();
  assert.equal(doc.getElementById('timer').getAttribute('aria-pressed'), 'true');
  doc.getElementById('wall').click();
  doc.getElementById('variant0').click();
  doc.getElementById('batch1').click();
  doc.getElementById('batch2').click();

  // Copy button success + clipboard fallback
  const copyBtn = doc.querySelector('.copy');
  assert.ok(copyBtn);
  copyBtn.click();
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(dom.getCopied().includes('Asia/Shanghai'));
  dom.setClipboardFail(true);
  copyBtn.click();
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(copyBtn.textContent.includes('Selected'));
  dom.setClipboardFail(false);

  // Switch to Chinese and visit every tab
  doc.getElementById('lang').click();
  assert.equal(doc.documentElement.lang, 'zh-CN');

  // Cases tab: records mode filters, search, reset, navigation
  doc.getElementById('tab-cases').click();
  const searchInput = doc.querySelector('input');
  searchInput.value = 'Lord Howe';
  searchInput.dispatch('input');
  assert.ok(doc.getElementById('app').textContent.includes('Lord_Howe'));
  const selects = doc.querySelectorAll('select');
  for (const kind of ['drift', 'ambiguous', 'destination', 'coarse', 'half', 'day', 'held', 'model', 'clean', 'all']) {
    selects[0].value = kind;
    selects[0].dispatch('change');
  }
  selects[1].value = String(pack.summary.years[0]);
  selects[1].dispatch('change');
  doc.querySelector('.filters .link').click();
  doc.getElementById('row0').click();
  assert.equal(doc.getElementById('tab-morning').getAttribute('aria-current'), 'page');

  // Cases tab: interactive calculator mode
  doc.getElementById('tab-cases').click();
  doc.getElementById('mode-try').click();
  for (let i = 0; i < 5; i++) {
    doc.getElementById('example-' + i).click();
  }
  doc.getElementById('example-1').click();
  doc.getElementById('demo-target-later').click();
  assert.ok(doc.querySelector('.calc-card h2').textContent.includes('60'));
  doc.getElementById('demo-reopen').click();
  doc.getElementById('demo-target-earlier').click();
  doc.getElementById('demo-intent-elapsed').click();
  doc.getElementById('demo-intent-wall').click();
  const weeksEl = doc.getElementById('demo-weeks');
  weeksEl.value = '105';
  weeksEl.validity.valid = false;
  weeksEl.dispatch('input');
  assert.ok(doc.querySelector('.calc-card h2').textContent.includes('检查输入'));
  weeksEl.validity.valid = true;
  weeksEl.value = '1';
  weeksEl.dispatch('input');
  const zoneSel = doc.getElementById('demo-zone');
  zoneSel.value = 'UTC';
  zoneSel.dispatch('change');
  doc.getElementById('demo-reset').click();
  dom.triggerPageHide();

  // Clocks / target policy tab
  doc.getElementById('tab-clocks').click();
  doc.getElementById('policy-later').click();
  assert.ok(doc.getElementById('impact').textContent.includes('60'));
  doc.getElementById('policy-earlier').click();
  doc.getElementById('policy-undecided').click();
  const regionSel = doc.getElementById('policy-region');
  regionSel.value = 'America/New_York';
  regionSel.dispatch('change');
  const slotSel = doc.getElementById('policy-slot');
  slotSel.value = '0';
  slotSel.dispatch('change');

  // Review tab (SonarQube gate details + Tirion repair)
  doc.getElementById('tab-review').click();
  assert.ok(doc.getElementById('app').textContent.includes('AX-test-001'));
  assert.ok(doc.getElementById('app').textContent.includes('sonarcloud.io'));

  // Shift tab
  doc.getElementById('tab-shift').click();
  assert.equal(doc.querySelectorAll('.event').length, 7);

  // Recovery tab
  doc.getElementById('tab-restart').click();
  for (let i = 0; i < 4; i++) {
    doc.getElementById('cut' + i).click();
    assert.equal(doc.getElementById('cut' + i).getAttribute('aria-pressed'), 'true');
  }

  // Toggle back to English and verify all tabs render cleanly
  doc.getElementById('lang').click();
  assert.equal(doc.documentElement.lang, 'en');
  for (const tab of ['morning', 'cases', 'clocks', 'review', 'shift', 'restart']) {
    doc.getElementById('tab-' + tab).click();
    assert.equal(doc.getElementById('tab-' + tab).getAttribute('aria-current'), 'page');
  }
});
