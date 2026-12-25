'use strict';

const WebSocket = require('ws');

function mapQwenLanguage(language) {
  if (!language || language === 'multi' || language === 'auto') return '';
  if (language === 'en' || language === 'en-US') return 'en';
  if (language === 'zh' || language === 'zh-CN' || language === 'zh-Hans') return 'zh';
  return language;
}

function qwenRealtimeUrl(region, workspaceId) {
  const intl = region === 'ap-southeast-1';
  if (workspaceId) {
    const host = intl ? 'ap-southeast-1.maas.aliyuncs.com' : 'cn-beijing.maas.aliyuncs.com';
    return `wss://${workspaceId}.${host}/api-ws/v1/realtime`;
  }
  return intl
    ? 'wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime'
    : 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime';
}

class QwenAsrStream {
  constructor({
    apiKey,
    language = 'multi',
    sampleRate = 16000,
    region = 'cn-beijing',
    workspaceId = '',
    model = 'qwen3-asr-flash-realtime',
    onTranscript,
    onState,
  }) {
    if (!apiKey) throw new Error('Missing Qwen API key');
    this.apiKey = apiKey;
    this.language = language;
    this.sampleRate = sampleRate;
    this.region = region;
    this.workspaceId = workspaceId;
    this.model = model || 'qwen3-asr-flash-realtime';
    this.onTranscript = onTranscript || (() => {});
    this.onState = onState || (() => {});
    this.ws = null;
    this.ready = false;
    this.queue = [];
    this.keepAlive = null;
    this.readyTimer = null;
    this.closing = false;
    this.closeTimer = null;
    this.eventSeq = 0;
  }

  connect() {
    const base = qwenRealtimeUrl(this.region, this.workspaceId);
    const url = `${base}?model=${encodeURIComponent(this.model)}`;
    try {
      this.ws = new WebSocket(url, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'OpenAI-Beta': 'realtime=v1',
          'user-agent': 'interview-copilot-bilingual',
        },
      });
    } catch (e) {
      this.onState('error', e.message);
      return;
    }

    this.ws.on('open', () => {
      this.onState('open');
      this.sendSessionUpdate();
      this.readyTimer = setTimeout(() => this.markReady(), 1500);
    });

    this.ws.on('message', (raw) => {
      let data;
      try {
        data = JSON.parse(raw.toString());
      } catch (_e) {
        return;
      }
      this.handleEvent(data);
    });

    this.ws.on('error', () => {
      this.onState('error', 'Qwen 语音识别连接失败，请检查 API Key、地域和网络。');
    });

    this.ws.on('close', (code) => {
      clearInterval(this.keepAlive);
      clearTimeout(this.readyTimer);
      this.keepAlive = null;
      this.readyTimer = null;
      this.ready = false;
      this.onState('closed', this.closing ? '' : `连接已关闭 (${code})`);
    });
  }

  sendSessionUpdate() {
    const language = mapQwenLanguage(this.language);
    const transcription = language ? { language } : {};
    this._send({
      type: 'session.update',
      session: {
        modalities: ['text'],
        input_audio_format: 'pcm',
        sample_rate: this.sampleRate,
        input_audio_transcription: transcription,
        turn_detection: {
          type: 'server_vad',
          threshold: 0.2,
          silence_duration_ms: 400,
        },
      },
    });
  }

  markReady() {
    if (this.ready) return;
    this.ready = true;
    clearTimeout(this.readyTimer);
    this.readyTimer = null;
    const pending = this.queue;
    this.queue = [];
    for (const chunk of pending) this.appendAudio(chunk);
  }

  appendAudio(chunk) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this._send({
      type: 'input_audio_buffer.append',
      audio: Buffer.from(chunk).toString('base64'),
    });
  }

  send(chunk) {
    if (!chunk || this.closing) return;
    if (!this.ready) {
      this.queue.push(Buffer.from(chunk));
      if (this.queue.length > 100) this.queue.shift();
      return;
    }
    this.appendAudio(chunk);
  }

  handleEvent(data) {
    switch (data.type) {
      case 'session.created':
        return;
      case 'session.updated':
        this.markReady();
        return;
      case 'conversation.item.input_audio_transcription.text': {
        const text = `${data.text || ''}${data.stash || ''}`.trim();
        if (text) this.onTranscript({ text, isFinal: false });
        return;
      }
      case 'conversation.item.input_audio_transcription.completed': {
        const text = String(data.transcript || '').trim();
        if (text) this.onTranscript({ text, isFinal: true });
        return;
      }
      case 'error': {
        const message =
          (data.error && (data.error.message || data.error.code)) ||
          data.message ||
          'Qwen 语音识别错误';
        this.onState('error', String(message));
        return;
      }
      case 'session.finished':
        this.onState('closed', '');
        try {
          this.ws.close();
        } catch (_e) {
          /* ignore */
        }
        return;
      default:
        return;
    }
  }

  _send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.eventSeq += 1;
      this.ws.send(JSON.stringify({ event_id: `event_${Date.now()}_${this.eventSeq}`, ...obj }));
    }
  }

  close() {
    this.closing = true;
    clearInterval(this.keepAlive);
    clearTimeout(this.readyTimer);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this._send({ type: 'session.finish' });
      } catch (_e) {
        /* ignore */
      }
      this.closeTimer = setTimeout(() => {
        try {
          this.ws.close();
        } catch (_e) {
          /* ignore */
        }
      }, 3000);
    } else if (this.ws) {
      try {
        this.ws.close();
      } catch (_e) {
        /* ignore */
      }
    }
  }
}

module.exports = { QwenAsrStream, mapQwenLanguage, qwenRealtimeUrl };
