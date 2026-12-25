'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Settings (never includes API keys)
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (partial) => ipcRenderer.invoke('save-settings', partial),

  // Encrypted secrets: values go in, never come back to the renderer
  saveSecret: (name, value) => ipcRenderer.invoke('save-secret', { name, value }),
  deleteSecret: (name) => ipcRenderer.invoke('delete-secret', name),
  clearSecrets: () => ipcRenderer.invoke('clear-secrets'),

  // Overlay window controls
  showOverlay: () => ipcRenderer.invoke('show-overlay'),
  hideOverlay: () => ipcRenderer.invoke('hide-overlay'),
  triggerAnswer: () => ipcRenderer.send('overlay-answer'),
  overlayCommand: (command) => ipcRenderer.send('overlay-command', command),
  setListeningState: (listening) => ipcRenderer.send('listening-state', listening),
  getListeningState: () => ipcRenderer.invoke('get-listening-state'),

  // Documents
  pickDocuments: () => ipcRenderer.invoke('pick-documents'),
  listDocuments: () => ipcRenderer.invoke('list-documents'),
  removeDocument: (id) => ipcRenderer.invoke('remove-document', id),
  clearDocuments: () => ipcRenderer.invoke('clear-documents'),
  addTextDocument: (payload) => ipcRenderer.invoke('add-text-document', payload),
  pickJD: () => ipcRenderer.invoke('pick-jd'),

  // Q&A bank
  listQA: () => ipcRenderer.invoke('list-qa'),
  addQA: (payload) => ipcRenderer.invoke('add-qa', payload),
  removeQA: (id) => ipcRenderer.invoke('remove-qa', id),
  clearQA: () => ipcRenderer.invoke('clear-qa'),

  // Permissions
  ensureMicPermission: () => ipcRenderer.invoke('ensure-mic-permission'),
  getScreenPermission: () => ipcRenderer.invoke('get-screen-permission'),
  openScreenSettings: () => ipcRenderer.invoke('open-screen-settings'),

  // Speech-to-text (audio is forwarded to the main process; keys stay there)
  sttStart: (payload) => ipcRenderer.invoke('stt-start', payload),
  sttAudio: (payload) => ipcRenderer.send('stt-audio', payload),
  sttStop: (payload) => ipcRenderer.invoke('stt-stop', payload),

  // Answer generation
  generateAnswer: (payload) => ipcRenderer.send('generate-answer', payload),
  cancelGenerate: () => ipcRenderer.send('cancel-generate'),

  // Events
  onHotkeyGenerate: (cb) => sub('hotkey-generate', cb),
  onSttEvent: (cb) => sub('stt-event', cb),
  onOverlayCommand: (cb) => sub('overlay-command', cb),
  onSettingsChanged: (cb) => sub('settings-changed', cb),
  onListeningState: (cb) => sub('listening-state', cb),
  onAnswerStart: (cb) => sub('answer-start', cb),
  onAnswerQuestion: (cb) => sub('answer-question', cb),
  onAnswerChunk: (cb) => sub('answer-chunk', cb),
  onAnswerComplete: (cb) => sub('answer-complete', cb),
  onQuestionTranslationStart: (cb) => sub('question-translation-start', cb),
  onQuestionTranslationChunk: (cb) => sub('question-translation-chunk', cb),
  onQuestionTranslationComplete: (cb) => sub('question-translation-complete', cb),
  onQuestionTranslationError: (cb) => sub('question-translation-error', cb),
  onTranslationStart: (cb) => sub('translation-start', cb),
  onTranslationChunk: (cb) => sub('translation-chunk', cb),
  onTranslationComplete: (cb) => sub('translation-complete', cb),
  onTranslationError: (cb) => sub('translation-error', cb),
  onAnswerDone: (cb) => sub('answer-done', cb),
  onAnswerError: (cb) => sub('answer-error', cb),
});

function sub(channel, cb) {
  const h = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
}
