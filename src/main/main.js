'use strict';

const path = require('path');
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  globalShortcut,
  session,
  desktopCapturer,
  systemPreferences,
  shell,
  screen,
} = require('electron');

const settingsStore = require('./settings');
const secrets = require('./secrets');
const store = require('./store');
const qa = require('./qa');
const docs = require('./documents');
const llm = require('./llm');
const openaiCompat = require('./openaiCompat');
const prompt = require('./prompt');
const { PROVIDERS } = require('./config');
const { SttManager } = require('./stt/manager');

app.setName('interview-copilot-bilingual');

let mainWindow = null;
let overlayWindow = null;
let currentSettings = settingsStore.load();
let activeGen = null;
let mainListening = false;

function publicSettings() {
  return {
    ...currentSettings,
    secretStatus: secrets.status(['qwen', 'deepseek', 'deepgram']),
    secretsAvailable: secrets.canEncrypt(),
  };
}

function buildIdentityText(s) {
  const lines = [];
  if (s.identityRole) lines.push(`目标岗位 / Role: ${s.identityRole}`);
  if (s.identityCompany) lines.push(`公司 / Company: ${s.identityCompany}`);
  if (s.identityLocation) lines.push(`地点 / Location: ${s.identityLocation}`);
  if (s.identityGoal) lines.push(`目标 / Goal: ${s.identityGoal}`);
  if (s.identityBackground) lines.push(`背景 / Background: ${s.identityBackground}`);
  if (s.interviewProfile) lines.push(`补充说明 / Additional notes: ${s.interviewProfile}`);
  return lines.join('\n');
}

function resolveProvider(s) {
  const id = s.provider && PROVIDERS[s.provider] ? s.provider : 'qwen';
  const p = PROVIDERS[id];
  const model = ((s[p.modelField] || '') + '').trim() || p.defaultModel;
  const models = [model, ...(p.fallbacks || [])].filter((m, i, a) => a.indexOf(m) === i);

  let baseURL = p.baseURLField ? s[p.baseURLField] || p.baseURL : p.baseURL;
  if (id === 'qwen') {
    const intl = s.qwenRegion === 'ap-southeast-1';
    if (s.qwenWorkspaceId) {
      const host = intl ? 'ap-southeast-1.maas.aliyuncs.com' : 'cn-beijing.maas.aliyuncs.com';
      baseURL = `https://${s.qwenWorkspaceId}.${host}/compatible-mode/v1/chat/completions`;
    } else if (intl && p.baseURLIntl) {
      baseURL = p.baseURLIntl;
    }
  }

  return {
    id,
    label: p.label,
    type: p.type,
    needsKey: !!p.secret,
    apiKey: p.secret ? secrets.get(p.secret) : '',
    baseURL,
    models,
    streamFn: openaiCompat.generateAnswerStream,
  };
}

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

const sttManager = new SttManager((event) => broadcast('stt-event', event));

function applyAlwaysOnTop() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(!!currentSettings.alwaysOnTop);
  }
}

function createWindow() {
  const smoke = !!process.env.INTERVIEW_SMOKE;
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: !smoke,
    backgroundColor: '#0f1117',
    title: 'Interview Copilot Bilingual',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  if (smoke) {
    mainWindow.webContents.on('did-finish-load', () => {
      console.log('[smoke] window loaded OK');
      app.quit();
    });
    mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
      console.error('[smoke] load failed', code, desc);
      process.exit(1);
    });
    mainWindow.webContents.on('console-message', (_e, level, message) => {
      console.log('[renderer]', message);
    });
  }

  if (process.env.INTERVIEW_SCREENSHOT) {
    mainWindow.webContents.on('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const fs = require('fs');
          await mainWindow.webContents.executeJavaScript(require('./_screenshotDemo').demoJs());
          await new Promise((r) => setTimeout(r, 350));
          const img = await mainWindow.webContents.capturePage();
          const out = path.join(__dirname, '..', '..', 'assets', 'screenshot.png');
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, img.toPNG());
          console.log('[screenshot] wrote', out);
        } catch (e) {
          console.error('[screenshot] failed', e);
        }
        app.quit();
      }, 1000);
    });
  }

  if (process.env.INTERVIEW_GIF) {
    mainWindow.webContents.on('did-finish-load', () => {
      setTimeout(async () => {
        const fs = require('fs');
        const os = require('os');
        const { spawnSync } = require('child_process');
        try {
          const { steps } = require('./_gifDemo');
          const tmp = path.join(os.tmpdir(), 'ic-gif-frames');
          fs.rmSync(tmp, { recursive: true, force: true });
          fs.mkdirSync(tmp, { recursive: true });
          let n = 0;
          for (const s of steps()) {
            await mainWindow.webContents.executeJavaScript(s.js);
            for (let h = 0; h < (s.hold || 1); h++) {
              await new Promise((r) => setTimeout(r, 50));
              const img = await mainWindow.webContents.capturePage();
              fs.writeFileSync(
                path.join(tmp, `f_${String(n++).padStart(4, '0')}.png`),
                img.toPNG(),
              );
            }
          }
          const out = path.join(__dirname, '..', '..', 'assets', 'demo.gif');
          fs.mkdirSync(path.dirname(out), { recursive: true });
          const vf =
            'scale=900:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer';
          const r = spawnSync(
            'ffmpeg',
            [
              '-y',
              '-framerate',
              '9',
              '-i',
              path.join(tmp, 'f_%04d.png'),
              '-vf',
              vf,
              '-loop',
              '0',
              out,
            ],
            { encoding: 'utf8' },
          );
          if (r.status === 0) console.log('[gif] wrote', out, `(${n} frames)`);
          else
            console.error(
              '[gif] ffmpeg failed',
              (r.stderr || r.error || '').toString().slice(-600),
            );
        } catch (e) {
          console.error('[gif] failed', e);
        }
        app.quit();
      }, 1000);
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.destroy();
  });

  applyAlwaysOnTop();
}

function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;

  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(860, Math.max(680, area.width - 80));
  const height = Math.min(600, Math.max(460, area.height - 120));

  overlayWindow = new BrowserWindow({
    width,
    height,
    x: Math.max(0, area.width - width - 24),
    y: 24,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    minWidth: 640,
    minHeight: 420,
    show: false,
    title: 'Interview Copilot Overlay',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin') {
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  overlayWindow.loadFile(path.join(__dirname, '..', 'renderer', 'overlay.html'));
  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
  return overlayWindow;
}

function showOverlay() {
  const win = createOverlayWindow();
  if (win.isMinimized()) win.restore();
  win.showInactive();
  win.setAlwaysOnTop(true, 'screen-saver');
}

function hideOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.hide();
}

function toggleOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
    hideOverlay();
  } else {
    showOverlay();
  }
}

function setupDisplayMediaLoopback() {
  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen'] });
        if (sources && sources.length) {
          callback({ video: sources[0], audio: 'loopback' });
        } else {
          console.warn('No screen sources for system-audio capture.');
          callback({});
        }
      } catch (_e) {
        console.warn('System-audio capture unavailable.');
        callback({});
      }
    },
    { useSystemPicker: false },
  );
}

function registerHotkey() {
  globalShortcut.unregisterAll();
  const key = currentSettings.hotkey || 'Control+A';
  try {
    const ok = globalShortcut.register(key, () => {
      if (mainWindow) mainWindow.webContents.send('hotkey-generate');
    });
    if (!ok) console.warn(`热键 ${key} 注册失败（可能被占用）`);
    const overlayOk = globalShortcut.register('Control+Shift+H', () => toggleOverlay());
    if (!overlayOk) console.warn('热键 Control+Shift+H 注册失败（可能被占用）');
    return ok && overlayOk;
  } catch (e) {
    console.error('注册热键出错:', e);
    return false;
  }
}

// ---------- IPC ----------

ipcMain.handle('get-settings', () => publicSettings());

ipcMain.handle('save-settings', (_e, partial) => {
  currentSettings = settingsStore.save(partial || {});
  registerHotkey();
  applyAlwaysOnTop();
  const view = publicSettings();
  broadcast('settings-changed', view);
  return view;
});

ipcMain.handle('show-overlay', () => {
  showOverlay();
  return true;
});

ipcMain.handle('hide-overlay', () => {
  hideOverlay();
  return true;
});

ipcMain.on('overlay-answer', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('hotkey-generate');
});

ipcMain.on('overlay-command', (_e, command) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('overlay-command', command);
  }
});

ipcMain.on('listening-state', (_e, listening) => {
  mainListening = !!listening;
  broadcast('listening-state', mainListening);
});

ipcMain.handle('get-listening-state', () => mainListening);

const ALLOWED_SECRETS = new Set(['qwen', 'deepseek', 'deepgram']);

ipcMain.handle('save-secret', (_e, payload) => {
  const name = payload && payload.name;
  if (!ALLOWED_SECRETS.has(name)) return { ok: false, error: 'Unknown secret name' };
  const result = secrets.set(name, payload.value);
  return { ...result, secretStatus: secrets.status([...ALLOWED_SECRETS]) };
});

ipcMain.handle('delete-secret', (_e, name) => {
  if (!ALLOWED_SECRETS.has(name)) return { ok: false, error: 'Unknown secret name' };
  const result = secrets.remove(name);
  return { ...result, secretStatus: secrets.status([...ALLOWED_SECRETS]) };
});

ipcMain.handle('clear-secrets', () => {
  const result = secrets.removeAll();
  return { ...result, secretStatus: secrets.status([...ALLOWED_SECRETS]) };
});

ipcMain.handle('list-documents', () => store.summary());
ipcMain.handle('remove-document', (_e, id) => store.remove(id));
ipcMain.handle('clear-documents', () => store.clear());

ipcMain.handle('list-qa', () => qa.summary());
ipcMain.handle('add-qa', (_e, payload) => {
  qa.add(payload && payload.question, payload && payload.answer);
  return qa.summary();
});
ipcMain.handle('remove-qa', (_e, id) => qa.remove(id));
ipcMain.handle('clear-qa', () => qa.clear());

ipcMain.handle('pick-documents', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择面试资料（简历 / JD / 笔记等）',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '文档', extensions: ['txt', 'md', 'markdown', 'pdf', 'docx', 'json', 'csv', 'log'] },
      { name: '全部文件', extensions: ['*'] },
    ],
  });
  if (result.canceled) return { canceled: true, docs: store.summary() };

  const errors = [];
  for (const filePath of result.filePaths) {
    try {
      const text = await docs.parseFile(filePath);
      store.add(path.basename(filePath), text);
    } catch (e) {
      errors.push(`${path.basename(filePath)}: ${e.message}`);
    }
  }
  return { canceled: false, docs: store.summary(), errors };
});

ipcMain.handle('add-text-document', (_e, { name, text }) => {
  store.add(name || '手动输入', text || '');
  return store.summary();
});

ipcMain.handle('pick-jd', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择岗位 JD 文件',
    properties: ['openFile'],
    filters: [
      { name: '文档', extensions: ['txt', 'md', 'markdown', 'pdf', 'docx', 'json'] },
      { name: '全部文件', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  try {
    const text = await docs.parseFile(result.filePaths[0]);
    return { name: path.basename(result.filePaths[0]), text };
  } catch (e) {
    return { name: '', text: '', error: e.message };
  }
});

// ---------- STT ----------

ipcMain.handle('stt-start', (_e, payload) => {
  const role = payload && payload.role;
  if (role !== 'interviewer' && role !== 'interviewee') {
    return { ok: false, error: 'Unknown STT role' };
  }
  const provider =
    currentSettings.sttProvider === 'deepgram'
      ? 'deepgram'
      : currentSettings.sttProvider === 'deepseek'
        ? 'deepseek'
        : 'qwen';
  const keyName = provider;
  const apiKey = secrets.get(keyName);
  if (!apiKey) {
    const label =
      provider === 'deepgram'
        ? 'Deepgram'
        : provider === 'deepseek'
          ? 'DeepSeek'
          : 'Qwen（阿里云百炼）';
    return {
      ok: false,
      error: `未配置 ${label} API Key，请在设置中填写。`,
    };
  }

  try {
    sttManager.start(role, {
      provider,
      apiKey,
      language: currentSettings.sttLanguage || 'multi',
      sampleRate: 16000,
      region: currentSettings.qwenRegion || 'cn-beijing',
      workspaceId: currentSettings.qwenWorkspaceId || '',
      model: currentSettings.qwenAsrModel || 'qwen3-asr-flash-realtime',
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message || '启动语音识别失败' };
  }
});

ipcMain.on('stt-audio', (_e, payload) => {
  if (!payload || !payload.role || !payload.data) return;
  try {
    sttManager.send(payload.role, Buffer.from(payload.data));
  } catch (_e) {
    /* ignore */
  }
});

ipcMain.handle('stt-stop', (_e, payload) => {
  const role = payload && payload.role;
  if (role) sttManager.stop(role);
  else sttManager.stopAll();
  return true;
});

// ---------- Answer generation ----------

ipcMain.on('cancel-generate', () => {
  if (activeGen) {
    try {
      activeGen.controller.abort();
    } catch (_e) {
      /* ignore */
    }
    activeGen = null;
  }
});

ipcMain.on('generate-answer', async (_e, { reqId, question, transcript }) => {
  const send = (channel, payload) => broadcast(channel, { reqId, ...payload });

  const q = (question || '').trim();
  const tr = (transcript || '').trim();
  if (!q && !tr) {
    send('answer-error', { message: '没有识别到对话内容，请先开始监听，或在问题框手动输入。' });
    return;
  }

  const prov = resolveProvider(currentSettings);
  if (prov.needsKey && !prov.apiKey) {
    send('answer-error', { message: `未配置 ${prov.label} API Key，请在「设置」中填写。` });
    return;
  }

  if (activeGen) {
    try {
      activeGen.controller.abort();
    } catch (_e) {
      /* ignore */
    }
  }
  const controller = new AbortController();
  activeGen = { id: reqId, controller };

  const context = store.buildContext(currentSettings.maxContextChars || 60000);
  const qaQuery = q || tr.split('\n').slice(-6).join('\n');
  const qaContext = qa.buildContext(qaQuery);
  const { systemInstruction, userText } = prompt.buildPrompt({
    question: q,
    transcript: tr,
    context,
    qaContext,
    answerLanguage: currentSettings.answerLanguage || 'auto',
    maxChars: currentSettings.maxChars || 500,
    profile: buildIdentityText(currentSettings),
    jobDescription: currentSettings.jobDescription || '',
  });

  const maxChars = currentSettings.maxChars || 500;
  const lang = currentSettings.answerLanguage || 'auto';
  const perChar = lang === 'en' ? 0.5 : 1.1;
  const maxOutputTokens =
    prov.type === 'openai'
      ? 4096
      : Math.min(4096, Math.max(160, Math.ceil(maxChars * perChar * 1.15)));
  const extractTokens = prov.type === 'openai' ? 1024 : 80;

  const common = {
    streamFn: prov.streamFn,
    apiKey: prov.apiKey,
    baseURL: prov.baseURL,
    models: prov.models,
    thinkingBudget: 0,
    signal: controller.signal,
  };

  const translateQuestion = (questionText) => {
    const qq = (questionText || '').trim();
    if (!qq || prompt.isMostlyChinese(qq)) {
      send('question-translation-complete', { skipped: true });
      return Promise.resolve();
    }
    send('question-translation-start', {});
    const tp = prompt.buildQuestionTranslationPrompt({ question: qq });
    return llm
      .generateWithFallback({
        ...common,
        systemInstruction: tp.systemInstruction,
        userText: tp.userText,
        maxOutputTokens: 1024,
        onChunk: (delta) => send('question-translation-chunk', { delta }),
      })
      .then(() => {
        send('question-translation-complete', {});
      })
      .catch((e) => {
        if (e.name !== 'AbortError') {
          send('question-translation-error', { message: e.message || '翻译失败' });
        }
      });
  };

  if (!q && tr) {
    const recentTr = tr.split('\n').slice(-6).join('\n');
    llm
      .generateWithFallback({
        ...common,
        systemInstruction: prompt.EXTRACTION_SYSTEM,
        userText: prompt.buildExtractionUser(recentTr),
        maxOutputTokens: extractTokens,
        onChunk: () => {},
      })
      .then((r) => {
        const questionText = (r.text || '').trim();
        send('answer-question', { question: questionText });
        if (questionText) void translateQuestion(questionText);
      })
      .catch(() => {});
  } else if (q) {
    void translateQuestion(q);
  }

  try {
    const answer = await llm.generateWithFallback({
      ...common,
      systemInstruction,
      userText,
      maxOutputTokens,
      onStart: (model) => send('answer-start', { question: q, model, primary: prov.models[0] }),
      onChunk: (delta) => send('answer-chunk', { delta }),
    });
    const answerText = (answer.text || '').trim();
    send('answer-complete', {});

    const shouldTranslate =
      currentSettings.bilingual !== false && !!answerText && !prompt.isMostlyChinese(answerText);

    if (shouldTranslate) {
      send('translation-start', {});
      try {
        const t = prompt.buildTranslationPrompt({ answer: answerText, question: q });
        await llm.generateWithFallback({
          ...common,
          systemInstruction: t.systemInstruction,
          userText: t.userText,
          maxOutputTokens: 2048,
          onChunk: (delta) => send('translation-chunk', { delta }),
        });
        send('translation-complete', {});
      } catch (te) {
        if (te.name === 'AbortError') throw te;
        send('translation-error', { message: te.message || '翻译失败' });
      }
    } else {
      send('translation-complete', { skipped: true });
    }

    send('answer-done', {});
  } catch (e) {
    if (e.name === 'AbortError') {
      send('answer-done', { aborted: true });
    } else {
      send('answer-error', { message: e.message });
    }
  } finally {
    if (activeGen && activeGen.id === reqId) activeGen = null;
  }
});

// ---------- Permissions ----------

ipcMain.handle('get-screen-permission', () => {
  if (process.platform !== 'darwin') return 'granted';
  return systemPreferences.getMediaAccessStatus('screen');
});

ipcMain.handle('open-screen-settings', () => {
  if (process.platform === 'darwin') {
    shell.openExternal(
      'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
    );
  }
  return true;
});

ipcMain.handle('ensure-mic-permission', async () => {
  if (process.platform !== 'darwin') return true;
  const status = systemPreferences.getMediaAccessStatus('microphone');
  if (status === 'granted') return true;
  try {
    return await systemPreferences.askForMediaAccess('microphone');
  } catch (_e) {
    return false;
  }
});

// ---------- App lifecycle ----------

app.whenReady().then(() => {
  if (secrets.canEncrypt()) {
    const legacy = settingsStore.extractLegacySecrets();
    if (Object.keys(legacy).length) secrets.migrateLegacy(legacy);
  }

  if (process.platform === 'darwin' && app.dock) {
    try {
      const devIcon = path.join(__dirname, '..', '..', 'build', 'icon.png');
      if (require('fs').existsSync(devIcon)) app.dock.setIcon(devIcon);
    } catch (_e) {
      /* ignore */
    }
  }

  setupDisplayMediaLoopback();
  createWindow();
  createOverlayWindow();
  registerHotkey();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  sttManager.stopAll();
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
