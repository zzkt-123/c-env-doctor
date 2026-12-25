'use strict';

const WebSocket = require('ws');

function mapDeepgramLanguage(language) {
  if (!language || language === 'multi' || language === 'auto') return 'multi';
  if (language === 'en' || language === 'en-US') return 'en-US';
  if (language === 'zh' || language === 'zh-CN' || language === 'zh-Hans') return 'zh-CN';
  return language;
}

function deepgramUrl({ language, sampleRate = 16000 }) {
  const params = new URLSearchParams({
    model: 'nova-3',
    smart_format: 'true',
    interim_results: 'true',
    encoding: 'linear16',
    sample_rate: String(sampleRate),
    channels: '1',
    endpointing: '300',
  });
  const lang = mapDeepgramLanguage(language);
  params.set('language', lang);
  return `wss://api.deepgram.com/v1/listen?${params.toString()}`;
}

class DeepgramAsrStream {
  constructor({ apiKey, language = 'multi', sampleRate = 16000, onTranscript, onState }) {
    if (!apiKey) throw new Error('Missing Deepgram API key');
    this.apiKey = apiKey;
    this.language = language;
    this.sampleRate = sampleRate;
    this.onTranscript = onTranscript || (() => {});
    this.onState = onState || (() => {});
    this.ws = null;
    this.keepAlive = null;
    this.closing = false;
  }

  connect() {
    const url = deepgramUrl({ language: this.language, sampleRate: this.sampleRate });
    try {
      this.ws = new WebSocket(url, {
        headers: {
          Authorization: `Token ${this.apiKey}`,
          'user-agent': 'interview-copilot-bilingual',
        },
      });
    } catch (e) {
      this.onState('error', e.message);
      return;
    }

    this.ws.on('open', () => {
      this.onState('open');
      this.keepAlive = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'KeepAlive' }));
        }
      }, 8000);
    });

    this.ws.on('message', (raw) => {
      let data;
      try {
        data = JSON.parse(raw.toString());
      } catch (_e) {
        return;
      }
      if (data.type === 'Results') {
        const alt = data.channel && data.channel.alternatives && data.channel.alternatives[0];
        const text = alt && alt.transcript ? String(alt.transcript).trim() : '';
        if (text) this.onTranscript({ text, isFinal: !!data.is_final });
      } else if (data.type === 'Error') {
        this.onState('error', data.description || data.message || 'Deepgram 错误');
      }
    });

    this.ws.on('error', () => {
      this.onState('error', 'Deepgram 连接失败，请检查 API Key 和网络。');
    });

    this.ws.on('close', (code) => {
      clearInterval(this.keepAlive);
      this.keepAlive = null;
      this.onState('closed', this.closing ? '' : `连接已关闭 (${code})`);
    });
  }

  send(chunk) {
    if (!chunk || this.closing) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(Buffer.from(chunk));
    }
  }

  close() {
    this.closing = true;
    clearInterval(this.keepAlive);
    this.keepAlive = null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: 'CloseStream' }));
      } catch (_e) {
        /* ignore */
      }
      try {
        this.ws.close();
      } catch (_e) {
        /* ignore */
      }
    } else if (this.ws) {
      try {
        this.ws.close();
      } catch (_e) {
        /* ignore */
      }
    }
    this.ws = null;
  }
}

module.exports = { DeepgramAsrStream, mapDeepgramLanguage, deepgramUrl };
