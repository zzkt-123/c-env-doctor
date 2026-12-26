'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rendererDir = path.join(__dirname, '..', 'src', 'renderer');

function loadI18n() {
  const code = fs.readFileSync(path.join(rendererDir, 'i18n.js'), 'utf8');
  const ctx = {
    window: {},
    document: { documentElement: { lang: '', dataset: {} }, querySelectorAll: () => [] },
    navigator: { language: 'zh-CN' },
    localStorage: { getItem: () => null, setItem: () => {} },
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.window.I18N;
}

function usedKeys() {
  const keys = new Set();
  for (const file of ['index.html', 'overlay.html']) {
    const html = fs.readFileSync(path.join(rendererDir, file), 'utf8');
    for (const m of html.matchAll(/data-i18n(?:-placeholder|-title|-aria-label)?="([^"]+)"/g)) {
      keys.add(m[1]);
    }
  }
  for (const file of ['app.js', 'overlay.js']) {
    const js = fs.readFileSync(path.join(rendererDir, file), 'utf8');
    for (const m of js.matchAll(/\btr\(\s*'([^']+)'/g)) keys.add(m[1]);
  }
  return keys;
}

test('i18n: every referenced UI key has Chinese and English text', () => {
  const i18n = loadI18n();
  const keys = usedKeys();
  assert.ok(keys.size > 100);
  const missing = [];
  for (const key of keys) {
    i18n.setLanguage('zh');
    if (i18n.t(key) === key) missing.push(`zh:${key}`);
    i18n.setLanguage('en');
    if (i18n.t(key) === key) missing.push(`en:${key}`);
  }
  assert.deepEqual(missing, []);
});

test('i18n: auto follows system language and explicit switch overrides it', () => {
  const i18n = loadI18n();
  assert.equal(i18n.resolve('auto'), 'zh');
  assert.equal(i18n.resolve('en'), 'en');
  i18n.setLanguage('en');
  assert.equal(i18n.t('topbar.start'), 'Start Listening');
  i18n.setLanguage('zh');
  assert.equal(i18n.t('topbar.start'), '开始监听');
});
