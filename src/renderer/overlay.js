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
  reqId: 0,
  interviewerFinal: [],
  interviewerInterim: '',
  question: '',
  questionZh: '',
  answer: '',
  answerZh: '',
};

function setStatus(text, kind) {
  $('ovStatus').textContent = text;
  const dot = $('ovStatusDot');
  dot.classList.remove('live', 'error');
  if (kind) dot.classList.add(kind);
}

function renderTranscript() {
  const el = $('ovTranscript');
  const lines = state.interviewerFinal.slice(-30).map((text) => ({ text, interim: false }));
  if (state.interviewerInterim) lines.push({ text: state.interviewerInterim, interim: true });
  if (!lines.length) {
    el.innerHTML = `<div class="ov-empty">${tr('ov.waitingTranscript')}</div>`;
    return;
  }
  el.innerHTML = lines
    .map(
      (line) =>
        `<div class="ov-line${line.interim ? ' interim' : ''}"><span class="ov-speaker">IV</span><span class="ov-line-text">${escapeHtml(
          line.text,
        )}</span></div>`,
    )
    .join('');
  el.scrollTop = el.scrollHeight;
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderQuestion() {
  const q = state.question.trim();
  $('ovQuestion').textContent = q || tr('ov.waitingQuestion');
  const wrap = $('ovQuestionTranslationWrap');
  const zh = state.questionZh.trim();
  wrap.classList.toggle('hidden', !zh);
  $('ovQuestionTranslation').textContent = zh;
}

function renderAnswer() {
  const a = state.answer.trim();
  $('ovAnswer').textContent = a || tr('ov.waitingAnswer');
  const wrap = $('ovAnswerTranslationWrap');
  const zh = state.answerZh.trim();
  wrap.classList.toggle('hidden', !zh);
  $('ovAnswerTranslation').textContent = zh;
}

function updateListeningUi() {
  $('ovStartBtn').textContent = state.listening ? tr('ov.stop') : tr('ov.start');
  $('ovStartBtn').classList.toggle('primary', !state.listening);
  setStatus(
    state.listening ? tr('ov.statusListening') : tr('ov.statusIdle'),
    state.listening ? 'live' : '',
  );
}

function bindEvents() {
  $('ovStartBtn').onclick = () => {
    window.api.overlayCommand(state.listening ? 'stop-listening' : 'start-listening');
  };
  $('ovAnswerBtn').onclick = () => window.api.triggerAnswer();
  $('ovHideBtn').onclick = () => window.api.hideOverlay();
  $('ovAuto').onchange = async (e) => {
    const next = await window.api.saveSettings({ autoAnswer: e.target.checked });
    state.settings = next;
  };

  window.api.onSttEvent((ev) => {
    if (!ev || ev.role !== 'interviewer' || ev.type !== 'transcript') return;
    if (ev.isFinal) {
      state.interviewerInterim = '';
      if (ev.text) state.interviewerFinal.push(ev.text);
      renderTranscript();
    } else {
      state.interviewerInterim = ev.text || '';
      renderTranscript();
    }
  });

  window.api.onAnswerQuestion(({ reqId, question }) => {
    if (question) {
      state.question = question;
      state.questionZh = '';
      renderQuestion();
    }
    if (reqId) state.reqId = reqId;
  });

  window.api.onAnswerStart(({ reqId, question }) => {
    if (reqId) state.reqId = reqId;
    if (question) {
      state.question = question;
      renderQuestion();
    }
    state.answer = '';
    state.answerZh = '';
    renderAnswer();
    setStatus(tr('ov.statusAnswering'), 'live');
  });

  window.api.onAnswerChunk(({ reqId, delta }) => {
    if (reqId !== state.reqId) return;
    state.answer += delta;
    renderAnswer();
  });

  window.api.onQuestionTranslationStart(({ reqId }) => {
    if (reqId) state.reqId = reqId;
    state.questionZh = '';
    renderQuestion();
  });
  window.api.onQuestionTranslationChunk(({ reqId, delta }) => {
    if (reqId !== state.reqId) return;
    state.questionZh += delta;
    renderQuestion();
  });
  window.api.onQuestionTranslationComplete(({ reqId, skipped }) => {
    if (reqId !== state.reqId) return;
    if (skipped) {
      state.questionZh = '';
      renderQuestion();
    }
  });
  window.api.onQuestionTranslationError(({ reqId }) => {
    if (reqId !== state.reqId) return;
    setStatus(tr('ov.statusQuestionTranslationError'), 'error');
  });

  window.api.onTranslationStart(() => {
    state.answerZh = '';
    renderAnswer();
  });
  window.api.onTranslationChunk(({ reqId, delta }) => {
    if (reqId !== state.reqId) return;
    state.answerZh += delta;
    renderAnswer();
  });
  window.api.onTranslationComplete(({ reqId, skipped }) => {
    if (reqId !== state.reqId) return;
    if (skipped) {
      state.answerZh = '';
      renderAnswer();
    }
  });
  window.api.onTranslationError(({ reqId }) => {
    if (reqId !== state.reqId) return;
    setStatus(tr('ov.statusTranslationError'), 'error');
  });

  window.api.onAnswerDone(({ reqId, aborted }) => {
    if (reqId && reqId !== state.reqId) return;
    setStatus(aborted ? tr('ov.statusStopped') : tr('ov.statusDone'), aborted ? '' : 'live');
  });
  window.api.onAnswerError(({ reqId, message }) => {
    if (reqId && reqId !== state.reqId) return;
    setStatus(tr('ov.statusFailed'), 'error');
    $('ovAnswer').textContent = message || tr('ov.statusFailed');
  });

  window.api.onListeningState((listening) => {
    state.listening = !!listening;
    updateListeningUi();
  });

  window.api.onSettingsChanged((next) => {
    state.settings = next;
    window.I18N.setLanguage(next.uiLanguage || 'auto');
    window.I18N.apply(document);
    $('ovAuto').checked = !!next.autoAnswer;
    updateProviderLabel(next);
    applyTheme(next.theme || 'midnight');
    renderTranscript();
    renderQuestion();
    renderAnswer();
    updateListeningUi();
  });
}

function updateProviderLabel(s) {
  if (!s) return;
  const stt =
    s.sttProvider === 'deepgram'
      ? 'Deepgram'
      : s.sttProvider === 'deepseek'
        ? 'DeepSeek ASR'
        : 'Qwen3-ASR';
  const answer =
    s.provider === 'deepseek' ? 'DeepSeek' : s.provider === 'ollama' ? 'Ollama' : 'Qwen';
  $('ovProvider').textContent = `${stt} · ${answer}`;
}

async function init() {
  bindEvents();
  state.settings = await window.api.getSettings();
  window.I18N.setLanguage(state.settings.uiLanguage || 'auto');
  window.I18N.apply(document);
  applyTheme(state.settings.theme || 'midnight');
  state.listening = await window.api.getListeningState();
  $('ovAuto').checked = !!state.settings.autoAnswer;
  updateProviderLabel(state.settings);
  renderTranscript();
  renderQuestion();
  renderAnswer();
  updateListeningUi();
}

window.addEventListener('DOMContentLoaded', init);
