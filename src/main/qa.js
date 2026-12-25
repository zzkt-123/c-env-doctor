'use strict';

const fs = require('fs');
const path = require('path');

// Q&A bank: user-prepared question/answer pairs used as preferential context.
// Persisted to userData/qa.json; in pure Node tests it falls back to memory.
let app = null;
try {
  app = require('electron').app;
} catch (_e) {
  /* not in electron */
}
const canPersist = () => !!(app && typeof app.getPath === 'function');
const filePath = () => path.join(app.getPath('userData'), 'qa.json');

let items = null;
let seq = 0;

function ensureLoaded() {
  if (items !== null) return;
  items = [];
  seq = 0;
  if (!canPersist()) return;
  try {
    const data = JSON.parse(fs.readFileSync(filePath(), 'utf8').replace(/^\uFEFF/, ''));
    if (Array.isArray(data.items)) {
      items = data.items;
      seq = items.reduce((m, item) => {
        const n = parseInt(String(item.id).replace(/\D/g, ''), 10) || 0;
        return Math.max(m, n);
      }, 0);
    }
  } catch (_e) {
    /* no file yet */
  }
}

function persist() {
  if (!canPersist()) return;
  try {
    fs.writeFileSync(filePath(), JSON.stringify({ items }, null, 2), 'utf8');
  } catch (e) {
    console.error('保存问答库失败:', e);
  }
}

function add(question, answer) {
  ensureLoaded();
  const q = String(question || '').trim();
  const a = String(answer || '').trim();
  if (!q || !a) return summary();
  const id = `qa_${++seq}`;
  items.push({ id, question: q, answer: a });
  persist();
  return summary();
}

function remove(id) {
  ensureLoaded();
  items = items.filter((item) => item.id !== id);
  persist();
  return summary();
}

function clear() {
  ensureLoaded();
  items = [];
  persist();
  return summary();
}

function summary() {
  ensureLoaded();
  return items.map((item) => ({ ...item }));
}

function tokenize(text) {
  const lower = String(text || '').toLowerCase();
  const words = (lower.match(/[a-z0-9]+/g) || []).filter((w) => w.length >= 2);
  const cjk = lower.match(/[\u3400-\u9fff]/g) || [];
  return new Set([...words, ...cjk]);
}

function scoreItem(queryTokens, item) {
  if (!queryTokens.size) return 0;
  const itemTokens = tokenize(`${item.question} ${item.answer}`);
  let overlap = 0;
  for (const token of queryTokens) {
    if (itemTokens.has(token)) overlap += 1;
  }
  return overlap / queryTokens.size;
}

function buildContext(query, maxChars = 12000) {
  ensureLoaded();
  if (!items.length) return '';

  const queryTokens = tokenize(query);
  const ranked = items
    .map((item, index) => ({ item, index, score: scoreItem(queryTokens, item) }))
    .sort((a, b) => b.score - a.score || b.index - a.index);

  const selected = [];
  let used = 0;
  for (const row of ranked) {
    const block = `Q: ${row.item.question}\nA: ${row.item.answer}`;
    if (selected.length && used + block.length > maxChars) break;
    if (!selected.length && block.length > maxChars) {
      selected.push(block.slice(0, maxChars));
      break;
    }
    selected.push(block);
    used += block.length + 2;
    if (selected.length >= 12) break;
  }
  return selected.join('\n\n');
}

function _reset() {
  items = [];
  seq = 0;
}

module.exports = { add, remove, clear, summary, buildContext, _reset };
