'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  // Answer provider: qwen / deepseek / ollama
  provider: 'qwen',
  qwenModel: 'qwen-plus',
  deepseekModel: 'deepseek-chat',
  ollamaBaseURL: 'http://localhost:11434/v1/chat/completions',
  ollamaModel: 'llama3.1',

  // Speech-to-text provider: qwen (Alibaba Bailian) / deepgram
  sttProvider: 'qwen',
  qwenAsrModel: 'qwen3-asr-flash-realtime',
  qwenRegion: 'cn-beijing',
  qwenWorkspaceId: '',

  // Transcript language: en-US / zh / multi
  sttLanguage: 'multi',

  // Injected context limit
  maxContextChars: 60000,

  // Global hotkey
  hotkey: 'Control+A',

  // Automatically answer after the interviewer finishes a question
  autoAnswer: false,

  // Keep the window above other windows
  alwaysOnTop: false,

  // Answer length limit
  maxChars: 500,

  // Answer language: auto / en / zh
  answerLanguage: 'auto',

  // Show a Simplified Chinese translation below the answer
  bilingual: true,

  // UI language: auto / zh / en
  uiLanguage: 'auto',

  // UI theme: midnight / obsidian / graphite / light
  theme: 'midnight',

  // Interview background and answering style
  interviewProfile: '',

  // Structured interview identity (set before the interview)
  identityRole: '',
  identityCompany: '',
  identityLocation: '',
  identityBackground: '',
  identityGoal: '',

  // Target job description
  jobDescription: '',
};

const LEGACY_SECRET_FIELDS = [
  'deepgramApiKey',
  'deepseekApiKey',
  'qwenApiKey',
  'geminiApiKey',
  'openaiApiKey',
];

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function readRaw() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch (_e) {
    return {};
  }
}

function writeRaw(data) {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(data, null, 2), 'utf8');
}

function stripSecretFields(data) {
  const copy = { ...data };
  for (const field of LEGACY_SECRET_FIELDS) delete copy[field];
  return copy;
}

function load() {
  const raw = stripSecretFields(readRaw());
  return { ...DEFAULTS, ...raw };
}

function save(partial) {
  const merged = { ...load(), ...stripSecretFields(partial || {}) };
  try {
    writeRaw(merged);
  } catch (e) {
    console.error('保存设置失败:', e);
  }
  return merged;
}

/**
 * One-time migration for upstream versions that stored API keys in settings.json.
 * Returns the legacy secrets and removes them from the settings file.
 */
function extractLegacySecrets() {
  const raw = readRaw();
  const found = {};
  let changed = false;
  for (const field of LEGACY_SECRET_FIELDS) {
    if (raw[field]) {
      found[field] = raw[field];
      delete raw[field];
      changed = true;
    }
  }
  if (changed) {
    try {
      writeRaw(raw);
    } catch (e) {
      console.error('迁移旧版设置失败:', e);
    }
  }
  return found;
}

module.exports = {
  load,
  save,
  DEFAULTS,
  settingsPath,
  extractLegacySecrets,
  LEGACY_SECRET_FIELDS,
};
