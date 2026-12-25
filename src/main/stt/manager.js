'use strict';

const { QwenAsrStream } = require('./qwenAsr');
const { DeepgramAsrStream } = require('./deepgramAsr');
const { DeepSeekAsrStream } = require('./deepseekAsr');

const ROLES = new Set(['interviewer', 'interviewee']);

class SttManager {
  constructor(emit) {
    this.emit = emit;
    this.sessions = new Map();
  }

  start(role, options) {
    if (!ROLES.has(role)) throw new Error('Unknown STT role');
    this.stop(role);

    const Provider =
      options.provider === 'deepgram'
        ? DeepgramAsrStream
        : options.provider === 'deepseek'
          ? DeepSeekAsrStream
          : QwenAsrStream;
    const session = new Provider({
      ...options,
      onTranscript: (result) => {
        this.emit({ type: 'transcript', role, ...result });
      },
      onState: (state, info) => {
        this.emit({ type: 'state', role, state, info: info || '' });
      },
    });
    this.sessions.set(role, session);
    session.connect();
  }

  send(role, chunk) {
    const session = this.sessions.get(role);
    if (session) session.send(chunk);
  }

  stop(role) {
    const session = this.sessions.get(role);
    if (!session) return;
    this.sessions.delete(role);
    try {
      session.close();
    } catch (_e) {
      /* ignore */
    }
  }

  stopAll() {
    for (const role of Array.from(this.sessions.keys())) this.stop(role);
  }
}

module.exports = { SttManager };
