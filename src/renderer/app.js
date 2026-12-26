'use strict';

const $ = (id) => document.getElementById(id);
const tr = (key, vars) => window.I18N.t(key, vars);

const THEMES = ['light', 'midnight', 'obsidian', 'graphite'];

function applyTheme(theme) {
  const next = THEMES.includes(theme) ? theme : 'midnight';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('ic-theme', next);
  } catch (_e) {
    /* ignore */
  }
}

const state = {
  listening: false,
  settings: null,
  // 采集资源
  contexts: [],
  nodes: [],
  streams: [],
  // 转写
  interim: { interviewer: null, interviewee: null },
  lastFinalSpeaker: null,
  history: [], // 已敲定的对话（去重）：{ role, text }
  sessionStart: null,
  autoQuestion: '', // 上次自动识别并回填到问题框的问题（用户未改动时视作"留空"）
  autoTimer: null, // 自动作答的去抖定时器
  lastAutoKey: null, // 上次自动作答的问题（去重，避免重复触发）
  // 生成
  reqId: 0,
  generating: false,
};

// ---------------- 工具 ----------------
function toast(msg, isError = false) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), 3500);
}

function setStatus(text, kind) {
  $('statusText').textContent = text;
  const dot = $('statusDot');
  dot.classList.remove('live', 'error');
  if (kind) dot.classList.add(kind);
}

function charCount(s) {
  return [...(s || '')].length;
}

// ---------------- 转写显示 ----------------
const MIC_SVG =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';

function showEmptyState() {
  $('transcript').innerHTML =
    `<div class="transcript-empty"><div class="empty-mic">${MIC_SVG}</div>` +
    `<p>${tr('transcript.empty')}</p></div>`;
}

function clearEmptyState() {
  const e = $('transcript').querySelector('.transcript-empty');
  if (e) e.remove();
}

function setLive(on) {
  $('liveIndicator').classList.toggle('hidden', !on);
}

function formatElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function addDaySeparator() {
  const t = $('transcript');
  const sep = document.createElement('div');
  sep.className = 'day-sep';
  const clock = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  sep.dataset.time = clock;
  sep.textContent = tr('transcript.today', { time: clock });
  t.appendChild(sep);
}

function isQuestion(text) {
  const t = String(text || '').trim();
  return (
    /[?？]/.test(t) ||
    /^(what|why|how|when|where|who|which|can you|could you|tell me|walk me|describe|explain|do you|have you|would you|would you mind)\b/i.test(
      t,
    ) ||
    /(什么|为什么|怎么|如何|请|能不能|可以|介绍|说说|谈谈|讲讲|有没有|是不是|你觉得|你怎样)/.test(t)
  );
}

function avatarEl(role) {
  const a = document.createElement('div');
  a.className = role === 'interviewee' ? 'avatar you-av' : 'avatar';
  a.textContent = role === 'interviewee' ? 'YOU' : 'IV';
  return a;
}

function metaEl(role, rightText) {
  const m = document.createElement('div');
  m.className = 'msg-meta';
  const who = `<span class="who">${
    role === 'interviewee' ? tr('transcript.you') : tr('transcript.interviewer')
  }</span>`;
  const ts = `<span class="ts">${rightText}</span>`;
  m.innerHTML = role === 'interviewee' ? `${ts} ${who}` : `${who} ${ts}`;
  return m;
}

function appendFinalLine(role, text) {
  clearEmptyState();
  const t = $('transcript');
  const elapsed = formatElapsed(state.sessionStart ? Date.now() - state.sessionStart : 0);

  const msg = document.createElement('div');
  msg.className = `msg ${role === 'interviewee' ? 'you' : 'interviewer'}`;

  const main = document.createElement('div');
  main.className = 'msg-main';
  main.appendChild(metaEl(role, elapsed));

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  main.appendChild(bubble);

  if (role === 'interviewer' && isQuestion(text)) {
    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.innerHTML =
      '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/></svg> <span class="badge-text"></span>';
    badge.querySelector('.badge-text').textContent = tr('transcript.detected');
    main.appendChild(badge);
  }

  msg.appendChild(avatarEl(role));
  msg.appendChild(main);
  t.appendChild(msg);
  t.scrollTop = t.scrollHeight;
}

function updateInterim(role, text) {
  clearEmptyState();
  const t = $('transcript');
  let el = state.interim[role];
  if (!el) {
    el = document.createElement('div');
    el.className = `msg ${role === 'interviewee' ? 'you' : 'interviewer'} interim`;
    const main = document.createElement('div');
    main.className = 'msg-main';
    main.appendChild(metaEl(role, tr('transcript.liveShort')));
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    main.appendChild(bubble);
    el.appendChild(avatarEl(role));
    el.appendChild(main);
    t.appendChild(el);
    state.interim[role] = el;
  }
  el.querySelector('.bubble').textContent = text;
  t.scrollTop = t.scrollHeight;
}

function clearInterim(role) {
  const el = state.interim[role];
  if (el) {
    el.remove();
    state.interim[role] = null;
  }
}

function normalizeText(s) {
  return (s || '')
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, ' ')
    .trim();
}

// 把已敲定的句子写入历史，并对双声道串音/ASR 重复做去重
function pushHistory(role, text) {
  const norm = normalizeText(text);
  if (!norm) return;
  const recent = state.history.slice(-3);
  for (const h of recent) {
    const hn = normalizeText(h.text);
    if (hn === norm || hn.includes(norm) || norm.includes(hn)) {
      // 近似重复：保留信息更全的那条
      if (norm.length > hn.length) {
        h.text = text;
        h.role = role;
      }
      return;
    }
  }
  state.history.push({ role, text });
  if (state.history.length > 60) state.history.shift();
}

// 取最近几轮对话（去重后）交给大模型提取问题
function buildRecentDialogue(maxItems = 12) {
  return state.history
    .slice(-maxItems)
    .map((h) => `${h.role === 'interviewer' ? 'Interviewer' : 'Candidate'}: ${h.text}`)
    .join('\n');
}

// 把 "Control+A" 渲染成 ⌃Control / A 之类的按键 chip
function renderHotkeyHint(hotkey) {
  const sym = {
    control: '⌃ Control',
    command: '⌘',
    cmd: '⌘',
    commandorcontrol: '⌘/⌃',
    shift: '⇧ Shift',
    alt: '⌥ Option',
    option: '⌥ Option',
  };
  const chips = (hotkey || 'Control+A')
    .split('+')
    .map((t) => `<kbd>${sym[t.toLowerCase()] || t}</kbd>`)
    .join(' ');
  $('hotkeyHint').innerHTML = chips;
}

function handleTranscript(role, { text, isFinal }) {
  if (!isFinal) {
    updateInterim(role, text);
    return;
  }
  clearInterim(role);
  appendFinalLine(role, text);
  pushHistory(role, text);
  state.lastFinalSpeaker = role;
  scheduleAuto(role);
}

// ---------------- 自动作答（监测到问题就触发） ----------------
const AUTO_DELAY_MS = 1300; // 面试官停顿这么久 ≈ 一个问题问完

function scheduleAuto(role) {
  clearTimeout(state.autoTimer);
  if (!state.settings.autoAnswer || !state.listening) return;
  if (role === 'interviewee') return; // 你开口了 → 取消待触发的自动作答
  // 面试官每说完一句就重置去抖；停顿 AUTO_DELAY_MS 后判定问完
  state.autoTimer = setTimeout(maybeAutoAnswer, AUTO_DELAY_MS);
}

function maybeAutoAnswer() {
  if (!state.settings.autoAnswer || !state.listening || state.generating) return;
  // 当前问题轮 = 最后一次「你」说话之后的面试官内容
  let lastYou = -1;
  for (let i = state.history.length - 1; i >= 0; i--) {
    if (state.history[i].role === 'interviewee') {
      lastYou = i;
      break;
    }
  }
  const turnText = state.history
    .slice(lastYou + 1)
    .filter((h) => h.role === 'interviewer')
    .map((h) => h.text)
    .join(' ')
    .trim();
  if (turnText.length < 15 || !isQuestion(turnText)) return;
  const key = normalizeText(turnText);
  if (key === state.lastAutoKey) return; // 本轮已自动答过
  state.lastAutoKey = key;
  triggerGenerate();
}

// ---------------- 音频采集 ----------------
async function listInputDevices() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter((d) => d.kind === 'audioinput');

    const micSel = $('micSelect');
    const sysSel = $('sysSelect');
    const prevMic = micSel.value;
    const prevSys = sysSel.value;

    micSel.innerHTML = '';
    inputs.forEach((d, i) => {
      const opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.textContent = d.label || tr('device.microphone', { n: i + 1 });
      micSel.appendChild(opt);
    });
    if (prevMic) micSel.value = prevMic;

    // 系统音源：保留 loopback 选项 + 追加可选输入设备（如 BlackHole）
    sysSel.innerHTML = `<option value="__loopback__">${tr('topbar.loopback')}</option>`;
    inputs.forEach((d, i) => {
      const opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.textContent = d.label || tr('device.input', { n: i + 1 });
      sysSel.appendChild(opt);
    });
    if (prevSys) sysSel.value = prevSys;
  } catch (e) {
    console.error(e);
  }
}

async function getMicStream(deviceId) {
  const audio = deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : true;
  return navigator.mediaDevices.getUserMedia({
    audio: {
      ...(typeof audio === 'object' ? audio : {}),
      echoCancellation: false,
      noiseSuppression: true,
    },
  });
}

async function handleSystemCaptureError(e, sysVal) {
  if (sysVal === '__loopback__') {
    const status = await window.api.getScreenPermission();
    if (status !== 'granted') {
      toast(tr('toast.systemPermission'), true);
      setStatus(tr('status.screenPermission'), 'error');
      window.api.openScreenSettings();
      return;
    }
  }
  toast(tr('toast.systemCaptureFailed', { message: e.message }), true);
}

async function getSystemStream(value) {
  if (value === '__loopback__') {
    // 通过主进程的 displayMediaRequestHandler 抓取系统声音
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    // 丢弃视频轨，只保留音频
    stream.getVideoTracks().forEach((t) => t.stop());
    return stream;
  }
  return navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: value } } });
}

async function wireStream(stream, sendChunk) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  if (ctx.sampleRate !== 16000) {
    console.warn('AudioContext sample rate is', ctx.sampleRate, 'instead of 16000');
  }
  await ctx.audioWorklet.addModule('pcm-worklet.js');
  const source = ctx.createMediaStreamSource(stream);
  const worklet = new AudioWorkletNode(ctx, 'pcm-worklet');
  // 静音接到 destination，确保 worklet 持续处理且不产生回声
  const silent = ctx.createGain();
  silent.gain.value = 0;

  worklet.port.onmessage = (e) => sendChunk(e.data);

  source.connect(worklet);
  worklet.connect(silent);
  silent.connect(ctx.destination);

  state.contexts.push(ctx);
  state.nodes.push(source, worklet, silent);
}

function setListeningUI(on) {
  const btn = $('toggleBtn');
  btn.classList.toggle('primary', !on);
  btn.classList.toggle('danger', on);
  btn.querySelector('.label').textContent = on ? tr('topbar.stop') : tr('topbar.start');
  const icon = on
    ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>'
    : '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  btn.querySelector('svg').outerHTML = icon;
}

async function startListening() {
  const sttProvider = ['deepgram', 'deepseek'].includes(state.settings.sttProvider)
    ? state.settings.sttProvider
    : 'qwen';
  const keyName = sttProvider;
  if (!state.settings.secretStatus || !state.settings.secretStatus[keyName]) {
    const label =
      sttProvider === 'deepgram'
        ? tr('provider.deepgram')
        : sttProvider === 'deepseek'
          ? tr('provider.deepseek')
          : tr('provider.qwenFull');
    toast(tr('toast.missingKey', { provider: label }), true);
    openSettings();
    return;
  }

  setStatus(tr('status.initializing'));
  try {
    await window.api.ensureMicPermission();
    const micStream = await getMicStream($('micSelect').value);
    let sysStream = null;
    const sysVal = $('sysSelect').value;
    try {
      // Loopback 需要屏幕录制权限：已明确拒绝时直接引导，不触发 getDisplayMedia（避免一串报错）。
      if (sysVal === '__loopback__' && (await window.api.getScreenPermission()) === 'denied') {
        await handleSystemCaptureError(new Error('Screen Recording permission denied'), sysVal);
      } else {
        sysStream = await getSystemStream(sysVal);
      }
    } catch (e) {
      console.error('system audio capture failed:', e);
      await handleSystemCaptureError(e, sysVal);
    }

    const micStart = await window.api.sttStart({ role: 'interviewee' });
    if (!micStart || !micStart.ok) {
      throw new Error((micStart && micStart.error) || tr('error.startSpeech'));
    }
    await wireStream(micStream, (chunk) =>
      window.api.sttAudio({ role: 'interviewee', data: chunk }),
    );
    state.streams.push(micStream);

    if (sysStream) {
      const sysStart = await window.api.sttStart({ role: 'interviewer' });
      if (!sysStart || !sysStart.ok) {
        throw new Error((sysStart && sysStart.error) || tr('error.startSpeech'));
      }
      await wireStream(sysStream, (chunk) =>
        window.api.sttAudio({ role: 'interviewer', data: chunk }),
      );
      state.streams.push(sysStream);
    }

    state.listening = true;
    state.sessionStart = Date.now();
    state.lastAutoKey = null;
    clearEmptyState();
    if (!$('transcript').querySelector('.day-sep')) addDaySeparator();
    setLive(true);
    setListeningUI(true);
    setStatus(tr('status.listening'), 'live');
    window.api.setListeningState(true);
    window.api.showOverlay();
    // 拿到权限后刷新设备名称
    listInputDevices();
  } catch (e) {
    console.error(e);
    setStatus(tr('status.failed'), 'error');
    toast(tr('toast.startFailed', { message: e.message }), true);
    await stopListening();
  }
}

function onSttEvent(ev) {
  if (!ev) return;
  if (ev.type === 'transcript') {
    handleTranscript(ev.role, { text: ev.text, isFinal: !!ev.isFinal });
    return;
  }
  if (ev.type === 'state' && ev.state === 'error') {
    setStatus(tr('status.transcriptionError'), 'error');
    if (ev.info) toast(tr('toast.speechRecognition', { info: ev.info }), true);
  }
}

async function stopListening() {
  state.listening = false;
  clearTimeout(state.autoTimer);
  try {
    await window.api.sttStop({ role: 'interviewee' });
  } catch (_e) {}
  try {
    await window.api.sttStop({ role: 'interviewer' });
  } catch (_e) {}

  state.nodes.forEach((n) => {
    try {
      n.disconnect();
    } catch (_e) {}
  });
  state.nodes = [];
  for (const c of state.contexts) {
    try {
      await c.close();
    } catch (_e) {}
  }
  state.contexts = [];
  state.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
  state.streams = [];

  clearInterim('interviewer');
  clearInterim('interviewee');
  setLive(false);
  setListeningUI(false);
  setStatus(tr('status.idle'));
  window.api.setListeningState(false);
}

// ---------------- 生成答案 ----------------
function triggerGenerate() {
  let manual = $('questionBox').value.trim();
  // 框里若只是上次自动识别的问题（用户没改），仍按"自动从最近对话提取"处理
  if (manual && manual === state.autoQuestion) manual = '';
  // 作答上下文：最近 15 轮对话历史（问题检测在主进程里只取其末尾几轮）
  const transcript = buildRecentDialogue(15);
  if (!manual && !transcript) {
    toast(tr('toast.nothingToAnswer'), true);
    $('questionBox').focus();
    return;
  }
  state.reqId += 1;
  state.generating = true;
  const ans = $('answer');
  ans.textContent = '';
  ans.classList.add('generating');
  const translation = $('translation');
  if (translation) translation.textContent = '';
  const translationWrap = $('translationWrap');
  if (translationWrap) translationWrap.classList.add('hidden');
  const qTranslation = $('questionTranslation');
  if (qTranslation) qTranslation.textContent = '';
  const qTranslationWrap = $('questionTranslationWrap');
  if (qTranslationWrap) qTranslationWrap.classList.add('hidden');
  updateCounter('');
  $('generateBtn').disabled = true;
  $('cancelBtn').disabled = false;
  if (!manual) {
    const turns = transcript.split('\n').length;
    toast(tr('toast.detectingQuestion', { turns }));
  }
  window.api.generateAnswer({ reqId: state.reqId, question: manual, transcript });
}

function endGenerate() {
  state.generating = false;
  $('answer').classList.remove('generating');
  $('generateBtn').disabled = false;
  $('cancelBtn').disabled = true;
}

function updateCounter(text) {
  const n = charCount(text);
  const max = state.settings ? state.settings.maxChars || 500 : 500;
  const el = $('charCounter');
  el.textContent = tr('answer.counter', { n, max });
  el.classList.toggle('over', n > max);
}

// ---------------- 资料 ----------------
async function refreshDocs(list) {
  const docs = list || (await window.api.listDocuments());
  const ul = $('docList');
  ul.innerHTML = '';
  if (!docs || docs.length === 0) {
    const li = document.createElement('li');
    li.className = 'docs-empty';
    li.textContent = tr('docs.empty');
    ul.appendChild(li);
    return;
  }
  docs.forEach((d) => {
    const li = document.createElement('li');
    const left = document.createElement('span');
    left.className = 'doc-name';
    left.textContent = d.name;
    const meta = document.createElement('span');
    meta.className = 'doc-meta';
    meta.textContent = tr('docs.chars', { n: d.chars.toLocaleString() });
    left.appendChild(meta);
    const rm = document.createElement('button');
    rm.className = 'rm';
    rm.textContent = tr('docs.remove');
    rm.onclick = async () => refreshDocs(await window.api.removeDocument(d.id));
    li.appendChild(left);
    li.appendChild(rm);
    ul.appendChild(li);
  });
}

// ---------------- 设置弹窗 ----------------
function updateKeyStatus() {
  const status = (state.settings && state.settings.secretStatus) || {};
  const available = !state.settings || state.settings.secretsAvailable !== false;
  const setStatus = (id, saved) => {
    const el = $(id);
    if (!el) return;
    el.textContent = !available
      ? tr('key.unavailable')
      : saved
        ? tr('key.saved')
        : tr('key.unsaved');
    el.classList.toggle('saved', !!saved && available);
    el.classList.toggle('error', !available);
  };
  setStatus('qwenKeyStatus', status.qwen);
  setStatus('deepgramKeyStatus', status.deepgram);
  setStatus('deepseekKeyStatus', status.deepseek);

  const note = $('singleKeyNote');
  if (note) {
    const stt = $('setSttProvider') && $('setSttProvider').value;
    const provider = $('setProvider') && $('setProvider').value;
    let key = 'keys.note.generic';
    if (stt === 'qwen' && provider === 'qwen') {
      key = status.qwen ? 'keys.note.qwenQwenSaved' : 'keys.note.qwenQwen';
    } else if (stt === 'deepgram' && provider === 'qwen') {
      key = 'keys.note.qwenDeepgram';
    } else if (stt === 'qwen' && provider === 'deepseek') {
      key = 'keys.note.qwenDeepseek';
    } else if (stt === 'deepgram' && provider === 'deepseek') {
      key = 'keys.note.deepgramDeepseek';
    } else if (stt === 'deepseek' && provider === 'deepseek') {
      key = 'keys.note.deepseekDeepseek';
    } else if (stt === 'deepseek' && provider === 'qwen') {
      key = 'keys.note.deepseekQwen';
    } else if (stt === 'deepseek' && provider === 'ollama') {
      key = 'keys.note.deepseekOllama';
    }
    note.textContent = tr(key);
  }
}

function syncSettingsVisibility() {
  const stt = $('setSttProvider').value;
  const provider = $('setProvider').value;
  const show = (id, on) => {
    const el = $(id);
    if (el) el.classList.toggle('hidden', !on);
  };
  show('qwenSttFields', stt === 'qwen' || provider === 'qwen');
  show('deepgramFields', stt === 'deepgram');
  show('qwenAnswerFields', provider === 'qwen');
  show('deepseekFields', provider === 'deepseek' || stt === 'deepseek');
  show('ollamaFields', provider === 'ollama');
  updateKeyStatus();
}

function openSettings() {
  const s = state.settings;
  $('setSttProvider').value = s.sttProvider || 'qwen';
  $('setQwenRegion').value = s.qwenRegion || 'cn-beijing';
  $('setQwenAsrModel').value = s.qwenAsrModel || 'qwen3-asr-flash-realtime';
  $('setQwenWorkspaceId').value = s.qwenWorkspaceId || '';
  $('setQwenKey').value = '';
  $('setDeepgramKey').value = '';
  $('setProvider').value = s.provider || 'qwen';
  $('setQwenModel').value = s.qwenModel || 'qwen-plus';
  $('setDeepseekKey').value = '';
  $('setDeepseekModel').value = s.deepseekModel || 'deepseek-chat';
  $('setOllamaURL').value = s.ollamaBaseURL || 'http://localhost:11434/v1/chat/completions';
  $('setOllamaModel').value = s.ollamaModel || 'llama3.1';
  $('setSttLang').value = s.sttLanguage || 'multi';
  $('setAnswerLang').value = s.answerLanguage || 'auto';
  $('setTheme').value = s.theme || 'midnight';
  $('setUiLanguage').value = s.uiLanguage || 'auto';
  $('setBilingual').checked = s.bilingual !== false;
  $('setAlwaysOnTop').checked = !!s.alwaysOnTop;
  $('setMaxChars').value = s.maxChars || 500;
  $('setHotkey').value = s.hotkey || 'Control+A';
  $('setProfile').value = s.interviewProfile || '';
  $('setJD').value = s.jobDescription || '';
  updateKeyStatus();
  syncSettingsVisibility();
  $('settingsModal').classList.remove('hidden');
}

async function saveSettings() {
  const keyErrors = [];
  const keyInputs = [
    ['qwen', 'setQwenKey'],
    ['deepgram', 'setDeepgramKey'],
    ['deepseek', 'setDeepseekKey'],
  ];
  for (const [name, id] of keyInputs) {
    const value = $(id).value.trim();
    if (!value) continue;
    const res = await window.api.saveSecret(name, value);
    if (!res || !res.ok) {
      keyErrors.push(`${name}: ${(res && res.error) || tr('messages.saveFailed')}`);
    } else {
      $(id).value = '';
    }
  }

  const partial = {
    sttProvider: $('setSttProvider').value,
    qwenRegion: $('setQwenRegion').value,
    qwenAsrModel: $('setQwenAsrModel').value.trim() || 'qwen3-asr-flash-realtime',
    qwenWorkspaceId: $('setQwenWorkspaceId').value.trim(),
    provider: $('setProvider').value,
    qwenModel: $('setQwenModel').value.trim() || 'qwen-plus',
    deepseekModel: $('setDeepseekModel').value.trim() || 'deepseek-chat',
    ollamaBaseURL: $('setOllamaURL').value.trim() || 'http://localhost:11434/v1/chat/completions',
    ollamaModel: $('setOllamaModel').value.trim() || 'llama3.1',
    sttLanguage: $('setSttLang').value,
    answerLanguage: $('setAnswerLang').value,
    uiLanguage: $('setUiLanguage').value,
    theme: $('setTheme').value,
    bilingual: $('setBilingual').checked,
    alwaysOnTop: $('setAlwaysOnTop').checked,
    maxChars: parseInt($('setMaxChars').value, 10) || 500,
    hotkey: $('setHotkey').value.trim() || 'Control+A',
    interviewProfile: $('setProfile').value,
    jobDescription: $('setJD').value,
  };
  state.settings = await window.api.saveSettings(partial);
  applyTheme(state.settings.theme || 'midnight');
  applyUiLanguage(state.settings.uiLanguage || 'auto');
  renderHotkeyHint(state.settings.hotkey);
  $('langSelect').value = state.settings.sttLanguage || 'multi';
  $('settingsModal').classList.add('hidden');
  updateCounter($('answer').textContent);
  toast(
    keyErrors.length
      ? tr('toast.settingsSavedKeyErrors', { errors: keyErrors.join('; ') })
      : tr('toast.settingsSaved'),
    keyErrors.length > 0,
  );
}

// ---------------- 面试准备 / 身份 / Q&A ----------------
async function refreshQA() {
  const items = await window.api.listQA();
  const ul = $('qaList');
  ul.innerHTML = '';
  if (!items || !items.length) {
    const li = document.createElement('li');
    li.className = 'qa-empty';
    li.textContent = tr('qa.empty');
    ul.appendChild(li);
    return;
  }
  items.forEach((item) => {
    const li = document.createElement('li');
    const content = document.createElement('div');
    content.className = 'qa-content';
    const q = document.createElement('div');
    q.className = 'qa-q';
    q.textContent = item.question;
    const a = document.createElement('div');
    a.className = 'qa-a';
    a.textContent = item.answer;
    content.appendChild(q);
    content.appendChild(a);
    const rm = document.createElement('button');
    rm.className = 'qa-remove';
    rm.textContent = tr('qa.remove');
    rm.onclick = async () => {
      await window.api.removeQA(item.id);
      await refreshQA();
    };
    li.appendChild(content);
    li.appendChild(rm);
    ul.appendChild(li);
  });
}

function openPrep() {
  const s = state.settings;
  $('prepRole').value = s.identityRole || '';
  $('prepCompany').value = s.identityCompany || '';
  $('prepLocation').value = s.identityLocation || '';
  $('prepGoal').value = s.identityGoal || '';
  $('prepBackground').value = s.identityBackground || '';
  $('qaQuestion').value = '';
  $('qaAnswer').value = '';
  refreshQA();
  $('prepModal').classList.remove('hidden');
}

async function savePrep() {
  const pendingQ = $('qaQuestion').value.trim();
  const pendingA = $('qaAnswer').value.trim();
  if (pendingQ || pendingA) {
    if (!pendingQ || !pendingA) {
      toast(tr('toast.qaIncomplete'), true);
      return;
    }
    await window.api.addQA({ question: pendingQ, answer: pendingA });
    $('qaQuestion').value = '';
    $('qaAnswer').value = '';
    await refreshQA();
  }

  const partial = {
    identityRole: $('prepRole').value.trim(),
    identityCompany: $('prepCompany').value.trim(),
    identityLocation: $('prepLocation').value.trim(),
    identityGoal: $('prepGoal').value.trim(),
    identityBackground: $('prepBackground').value.trim(),
  };
  state.settings = await window.api.saveSettings(partial);
  $('prepModal').classList.add('hidden');
  await refreshContextSummary();
  toast(tr('toast.identitySaved'));
}

async function addQA() {
  const question = $('qaQuestion').value.trim();
  const answer = $('qaAnswer').value.trim();
  if (!question || !answer) {
    toast(tr('toast.qaFilled'), true);
    return;
  }
  await window.api.addQA({ question, answer });
  $('qaQuestion').value = '';
  $('qaAnswer').value = '';
  await refreshQA();
  toast(tr('toast.qaAdded'));
}

async function refreshContextSummary() {
  const s = state.settings || {};
  const parts = [];
  if (s.identityRole) parts.push(`${tr('drawer.role')}: ${s.identityRole}`);
  if (s.identityCompany) parts.push(`${tr('drawer.company')}: ${s.identityCompany}`);
  if (s.identityLocation) parts.push(`${tr('drawer.location')}: ${s.identityLocation}`);
  if (s.identityGoal) parts.push(`${tr('drawer.goal')}: ${s.identityGoal}`);
  if (s.identityBackground) parts.push(`${tr('drawer.background')}: ${s.identityBackground}`);
  const identity = $('identitySummary');
  if (identity) identity.textContent = parts.length ? parts.join('\n') : tr('drawer.identityEmpty');

  const qaSummary = $('qaSummary');
  if (qaSummary) {
    try {
      const items = await window.api.listQA();
      if (!items.length) {
        qaSummary.textContent = tr('drawer.qaEmpty');
      } else {
        const lines = items.slice(0, 4).map((item) => `· ${item.question}`);
        qaSummary.textContent = `${tr('drawer.qaCount', { n: items.length })}\n${lines.join('\n')}${
          items.length > 4 ? '\n…' : ''
        }`;
      }
    } catch (_e) {
      qaSummary.textContent = tr('drawer.qaReadFailed');
    }
  }
}

function setContextDrawer(open) {
  const drawer = $('contextDrawer');
  const scrim = $('contextScrim');
  if (drawer) drawer.classList.toggle('open', open);
  if (scrim) scrim.classList.toggle('hidden', !open);
  if (open) refreshContextSummary();
}

function refreshTranscriptLanguage() {
  document.querySelectorAll('#transcript .msg').forEach((msg) => {
    const who = msg.querySelector('.who');
    if (who) {
      who.textContent = msg.classList.contains('you')
        ? tr('transcript.you')
        : tr('transcript.interviewer');
    }
    if (msg.classList.contains('interim')) {
      const ts = msg.querySelector('.ts');
      if (ts) ts.textContent = tr('transcript.liveShort');
    }
    const badgeText = msg.querySelector('.badge-text');
    if (badgeText) badgeText.textContent = tr('transcript.detected');
  });
  document.querySelectorAll('#transcript .day-sep').forEach((sep) => {
    const time =
      sep.dataset.time || new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    sep.textContent = tr('transcript.today', { time });
  });
}

function missingKeyNames() {
  const s = state.settings || {};
  const status = s.secretStatus || {};
  const sttKey = ['deepgram', 'deepseek'].includes(s.sttProvider) ? s.sttProvider : 'qwen';
  const provider = s.provider || 'qwen';
  const llmKey = provider === 'ollama' ? null : provider === 'deepseek' ? 'deepseek' : 'qwen';
  const missing = [];
  if (!status[sttKey]) missing.push(sttKey);
  if (llmKey && !status[llmKey]) missing.push(llmKey);
  return [...new Set(missing)];
}

function applyUiLanguage(mode) {
  const nextMode = mode || (state.settings && state.settings.uiLanguage) || 'auto';
  window.I18N.setLanguage(nextMode);
  window.I18N.apply(document);
  setListeningUI(state.listening);
  renderHotkeyHint((state.settings && state.settings.hotkey) || 'Control+A');
  updateCounter($('answer').textContent);
  if ($('transcript').querySelector('.transcript-empty')) showEmptyState();
  else refreshTranscriptLanguage();
  refreshDocs();
  updateKeyStatus();
  refreshContextSummary();
  if (!$('prepModal').classList.contains('hidden')) refreshQA();
  if (state.listening) setStatus(tr('status.listening'), 'live');
  else setStatus(missingKeyNames().length ? tr('status.configureKeys') : tr('status.idle'));
}

// ---------------- 事件绑定 ----------------
function bindEvents() {
  $('toggleBtn').onclick = () => (state.listening ? stopListening() : startListening());
  $('prepBtn').onclick = openPrep;
  $('contextBtn').onclick = () => setContextDrawer(true);
  $('closeContext').onclick = () => setContextDrawer(false);
  $('contextScrim').onclick = () => setContextDrawer(false);
  $('editPrepBtn').onclick = openPrep;
  $('editQaBtn').onclick = openPrep;
  $('closePrep').onclick = () => $('prepModal').classList.add('hidden');
  $('savePrep').onclick = savePrep;
  $('addQA').onclick = addQA;
  $('clearQA').onclick = async () => {
    if (!window.confirm(tr('confirm.clearQa'))) return;
    await window.api.clearQA();
    await refreshQA();
    toast(tr('toast.qaCleared'));
  };
  $('overlayBtn').onclick = () => window.api.showOverlay();
  $('settingsBtn').onclick = openSettings;
  $('closeSettings').onclick = () => $('settingsModal').classList.add('hidden');
  $('saveSettings').onclick = saveSettings;
  $('setSttProvider').onchange = syncSettingsVisibility;
  $('setProvider').onchange = syncSettingsVisibility;
  $('clearKeys').onclick = async () => {
    if (!window.confirm(tr('confirm.clearKeys'))) return;
    await window.api.clearSecrets();
    state.settings = await window.api.getSettings();
    updateKeyStatus();
    toast(tr('toast.clearedKeys'));
  };

  // 上传 / 清空 目标岗位 JD（保存时随设置一起持久化）
  $('uploadJD').onclick = async () => {
    const r = await window.api.pickJD();
    if (!r) return;
    if (r.error) {
      toast(tr('toast.jdParseFailed', { error: r.error }), true);
      return;
    }
    $('setJD').value = r.text || '';
    toast(tr('toast.jdLoaded', { name: r.name, chars: charCount(r.text) }));
  };
  $('clearJD').onclick = () => {
    $('setJD').value = '';
  };

  $('generateBtn').onclick = triggerGenerate;
  $('cancelBtn').onclick = () => {
    window.api.cancelGenerate();
    endGenerate();
  };

  $('clearTranscript').onclick = () => {
    state.interim = { interviewer: null, interviewee: null };
    state.lastFinalSpeaker = null;
    state.history = [];
    if (state.listening) {
      $('transcript').innerHTML = '';
      addDaySeparator();
    } else {
      showEmptyState();
    }
  };

  $('uploadBtn').onclick = async () => {
    const res = await window.api.pickDocuments();
    if (res.errors && res.errors.length)
      toast(tr('toast.docsParseFailed', { errors: res.errors.join('; ') }), true);
    refreshDocs(res.docs);
  };
  $('clearDocsBtn').onclick = async () => refreshDocs(await window.api.clearDocuments());

  $('pasteBtn').onclick = () => $('pasteModal').classList.remove('hidden');
  $('closePaste').onclick = () => $('pasteModal').classList.add('hidden');
  $('savePaste').onclick = async () => {
    const name = $('pasteName').value.trim() || tr('paste.defaultName');
    const text = $('pasteText').value;
    if (!text.trim()) {
      toast(tr('toast.contentEmpty'), true);
      return;
    }
    const docs = await window.api.addTextDocument({ name, text });
    $('pasteName').value = '';
    $('pasteText').value = '';
    $('pasteModal').classList.add('hidden');
    refreshDocs(docs);
    toast(tr('toast.addedKB'));
  };

  // 转写语言切换：持久化；若正在监听则自动重连以立即生效
  $('langSelect').onchange = async (e) => {
    const lang = e.target.value;
    state.settings = await window.api.saveSettings({ sttLanguage: lang });
    $('setSttLang').value = lang;
    const label = e.target.selectedOptions[0].textContent;
    if (state.listening) {
      toast(tr('toast.transcriptLangReconnect', { label }));
      await stopListening();
      await startListening();
    } else {
      toast(tr('toast.transcriptLangSet', { label }));
    }
  };

  // 设备变化
  navigator.mediaDevices.addEventListener('devicechange', listInputDevices);

  // 用户手动编辑问题框 → 不再视作自动识别值
  $('questionBox').addEventListener('input', () => {
    state.autoQuestion = '';
  });

  // 自动作答开关
  $('autoAnswer').onchange = async (e) => {
    state.settings = await window.api.saveSettings({ autoAnswer: e.target.checked });
    toast(e.target.checked ? tr('toast.autoOn') : tr('toast.autoOff'));
  };

  // 全局热键
  window.api.onHotkeyGenerate(() => triggerGenerate());

  // 语音识别事件（音频在渲染层采集，识别和密钥在主进程）
  window.api.onSttEvent(onSttEvent);

  // 悬浮窗控制
  window.api.onOverlayCommand((command) => {
    if (command === 'toggle-listening') {
      if (state.listening) stopListening();
      else startListening();
    } else if (command === 'start-listening') {
      if (!state.listening) startListening();
    } else if (command === 'stop-listening') {
      if (state.listening) stopListening();
    }
  });

  window.api.onSettingsChanged((next) => {
    state.settings = next;
    $('autoAnswer').checked = !!next.autoAnswer;
    $('langSelect').value = next.sttLanguage || 'multi';
    if ($('setUiLanguage')) $('setUiLanguage').value = next.uiLanguage || 'auto';
    applyTheme(next.theme || 'midnight');
    applyUiLanguage(next.uiLanguage || 'auto');
  });

  // 生成事件流
  window.api.onAnswerStart(({ model, primary }) => {
    $('answer').textContent = '';
    const translationWrap = $('translationWrap');
    if (translationWrap) translationWrap.classList.add('hidden');
    const translation = $('translation');
    if (translation) translation.textContent = '';
    updateCounter('');
    if (model && primary && model !== primary) {
      toast(tr('toast.fallbackModel', { primary, model }));
    }
  });
  window.api.onAnswerComplete(() => {});
  window.api.onQuestionTranslationStart(() => {
    const wrap = $('questionTranslationWrap');
    const el = $('questionTranslation');
    if (wrap) wrap.classList.remove('hidden');
    if (el) el.textContent = '';
  });
  window.api.onQuestionTranslationChunk(({ reqId, delta }) => {
    if (reqId !== state.reqId) return;
    const wrap = $('questionTranslationWrap');
    const el = $('questionTranslation');
    if (wrap) wrap.classList.remove('hidden');
    if (el) el.textContent += delta;
  });
  window.api.onQuestionTranslationComplete(({ reqId, skipped }) => {
    if (reqId !== state.reqId) return;
    const wrap = $('questionTranslationWrap');
    if (wrap && skipped) wrap.classList.add('hidden');
  });
  window.api.onQuestionTranslationError(({ reqId, message }) => {
    if (reqId !== state.reqId) return;
    toast(tr('toast.questionTranslationFailed', { message }), true);
  });
  window.api.onTranslationStart(() => {
    const wrap = $('translationWrap');
    const el = $('translation');
    if (wrap) wrap.classList.remove('hidden');
    if (el) el.textContent = '';
  });
  window.api.onTranslationChunk(({ reqId, delta }) => {
    if (reqId !== state.reqId) return;
    const wrap = $('translationWrap');
    const el = $('translation');
    if (wrap) wrap.classList.remove('hidden');
    if (el) {
      el.textContent += delta;
      el.scrollTop = el.scrollHeight;
    }
  });
  window.api.onTranslationComplete(({ reqId, skipped }) => {
    if (reqId !== state.reqId) return;
    const wrap = $('translationWrap');
    if (wrap && skipped) wrap.classList.add('hidden');
  });
  window.api.onTranslationError(({ reqId, message }) => {
    if (reqId !== state.reqId) return;
    toast(tr('toast.translationFailed', { message }), true);
  });
  // 识别到的问题：回填到「Current Question」框供查看/编辑
  window.api.onAnswerQuestion(({ reqId, question }) => {
    if (reqId !== state.reqId || !question) return;
    const box = $('questionBox');
    box.value = question; // 程序化赋值不会触发 input 事件
    state.autoQuestion = question;
    const qTranslation = $('questionTranslation');
    if (qTranslation) qTranslation.textContent = '';
    const qTranslationWrap = $('questionTranslationWrap');
    if (qTranslationWrap) qTranslationWrap.classList.add('hidden');
  });
  window.api.onAnswerChunk(({ reqId, delta }) => {
    if (reqId !== state.reqId) return;
    const ans = $('answer');
    ans.textContent += delta;
    updateCounter(ans.textContent);
    ans.scrollTop = ans.scrollHeight;
  });
  window.api.onAnswerDone(({ reqId }) => {
    if (reqId !== state.reqId) return;
    endGenerate();
  });
  window.api.onAnswerError(({ reqId, message }) => {
    if (reqId && reqId !== state.reqId) return;
    endGenerate();
    toast(message, true);
  });
}

// ---------------- 启动 ----------------
async function init() {
  state.settings = await window.api.getSettings();
  window.I18N.setLanguage(state.settings.uiLanguage || 'auto');
  window.I18N.apply(document);
  applyTheme(state.settings.theme || 'midnight');
  renderHotkeyHint(state.settings.hotkey || 'Control+A');
  $('autoAnswer').checked = !!state.settings.autoAnswer;
  $('langSelect').value = state.settings.sttLanguage || 'multi';
  setListeningUI(state.listening);
  showEmptyState();
  updateCounter('');
  bindEvents();
  await listInputDevices();
  await refreshDocs();
  await refreshContextSummary();

  const missing = missingKeyNames();
  if (missing.length) {
    setStatus(tr('status.configureKeys'));
    openSettings();
  } else {
    setStatus(tr('status.idle'));
  }
}

window.addEventListener('DOMContentLoaded', init);
