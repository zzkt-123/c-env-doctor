'use strict';

const fs = require('fs');
const path = require('path');
const { app, safeStorage } = require('electron');

const FILE_NAME = 'secrets.json';
let cache = null;

function filePath() {
  return path.join(app.getPath('userData'), FILE_NAME);
}

function canEncrypt() {
  try {
    return !!(safeStorage && safeStorage.isEncryptionAvailable());
  } catch (_e) {
    return false;
  }
}

function loadAll() {
  if (cache) return cache;
  try {
    const text = fs.readFileSync(filePath(), 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(text);
    cache = parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_e) {
    cache = {};
  }
  return cache;
}

function persist() {
  const target = filePath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(cache, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(temp, target);
}

function set(name, value) {
  if (!canEncrypt()) {
    return { ok: false, error: '系统安全存储不可用，API Key 没有保存。' };
  }
  const clean = String(value || '').trim();
  if (!clean) return remove(name);

  const data = loadAll();
  data[name] = {
    v: 1,
    data: safeStorage.encryptString(clean).toString('base64'),
  };
  cache = data;
  persist();
  return { ok: true };
}

function get(name) {
  const entry = loadAll()[name];
  if (!entry || !entry.data || !canEncrypt()) return '';
  try {
    return safeStorage.decryptString(Buffer.from(entry.data, 'base64')) || '';
  } catch (_e) {
    return '';
  }
}

function has(name) {
  const entry = loadAll()[name];
  if (!entry || !entry.data || !canEncrypt()) return false;
  try {
    safeStorage.decryptString(Buffer.from(entry.data, 'base64'));
    return true;
  } catch (_e) {
    return false;
  }
}

function remove(name) {
  const data = loadAll();
  if (data[name]) {
    delete data[name];
    cache = data;
    persist();
  }
  return { ok: true };
}

function removeAll() {
  cache = {};
  persist();
  return { ok: true };
}

function status(names) {
  const out = {};
  for (const name of names) out[name] = has(name);
  return out;
}

function migrateLegacy(legacy) {
  const map = {
    deepgramApiKey: 'deepgram',
    deepseekApiKey: 'deepseek',
    qwenApiKey: 'qwen',
    geminiApiKey: 'gemini',
    openaiApiKey: 'openai',
  };
  let migrated = 0;
  for (const [field, name] of Object.entries(map)) {
    const value = legacy && legacy[field];
    if (value && !has(name)) {
      const result = set(name, value);
      if (result.ok) migrated += 1;
    }
  }
  return migrated;
}

module.exports = {
  canEncrypt,
  filePath,
  set,
  get,
  has,
  remove,
  removeAll,
  status,
  migrateLegacy,
};
