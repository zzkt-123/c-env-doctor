'use strict';

// DeepSeek ASR is a batch endpoint: the whole WAV segment is uploaded and the
// full transcript comes back. There is no server-side streaming, so this
// provider does local silence-based segmentation and sends each segment.

const ENDPOINT = 'https://api.deepseek.com/v1/tools/asr';

function pcm16ToWav(pcm, sampleRate = 16000) {
  const data = Buffer.from(pcm);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

function pcmRms(chunk) {
  const buf = Buffer.from(chunk);
  const samples = Math.floor(buf.length / 2);
  if (!samples) return 0;
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    const sample = buf.readInt16LE(i * 2) / 32768;
    sum += sample * sample;
  }
  return Math.sqrt(sum / samples);
}

class DeepSeekAsrStream {
  constructor({
    apiKey,
    language = 'multi',
    sampleRate = 16000,
    onTranscript,
    onState,
    endpoint = ENDPOINT,
    vadThreshold = 0.004,
    silenceMs = 700,
    minSpeechMs = 500,
    maxSegmentMs = 15000,
    preRollMs = 300,
  }) {
    if (!apiKey) throw new Error('Missing DeepSeek API key');
    this.apiKey = apiKey;
    this.language = language;
    this.sampleRate = sampleRate;
    this.onTranscript = onTranscript || (() => {});
    this.onState = onState || (() => {});
    this.endpoint = endpoint;
    this.vadThreshold = vadThreshold;
    this.silenceMs = silenceMs;
    this.minSpeechMs = minSpeechMs;
    this.maxSegmentMs = maxSegmentMs;
    this.preRollMs = preRollMs;
    this.preRoll = [];
    this.preRollMsTotal = 0;
    this.active = false;
    this.activeChunks = [];
    this.activeMs = 0;
    this.silence = 0;
    this.closed = false;
    this.queue = Promise.resolve();
  }

  connect() {
    this.onState('open');
  }

  send(chunk) {
    if (!chunk || this.closed) return;
    const buf = Buffer.from(chunk);
    const durationMs = (buf.length / (this.sampleRate * 2)) * 1000;
    const speech = pcmRms(buf) >= this.vadThreshold;

    if (!this.active) {
      if (speech) {
        this.active = true;
        this.activeChunks = [...this.preRoll, buf];
        this.activeMs = this.preRollMsTotal + durationMs;
        this.silence = 0;
        this.preRoll = [];
        this.preRollMsTotal = 0;
        this.maybeFlush();
      } else {
        this.preRoll.push(buf);
        this.preRollMsTotal += durationMs;
        while (this.preRoll.length > 1 && this.preRollMsTotal > this.preRollMs) {
          const removed = this.preRoll.shift();
          this.preRollMsTotal -= (removed.length / (this.sampleRate * 2)) * 1000;
        }
      }
      return;
    }

    this.activeChunks.push(buf);
    this.activeMs += durationMs;
    if (speech) this.silence = 0;
    else this.silence += durationMs;
    this.maybeFlush();
  }

  maybeFlush() {
    if (!this.active) return;
    const shouldFlush =
      (this.silence >= this.silenceMs && this.activeMs >= this.minSpeechMs) ||
      this.activeMs >= this.maxSegmentMs;
    if (shouldFlush) this.flush();
  }

  flush() {
    if (!this.active || !this.activeChunks.length) return;
    const pcm = Buffer.concat(this.activeChunks);
    const speechMs = this.activeMs;
    this.active = false;
    this.activeChunks = [];
    this.activeMs = 0;
    this.silence = 0;
    this.preRoll = [];
    this.preRollMsTotal = 0;
    if (speechMs < 300) return;
    this.queue = this.queue.then(() => this.transcribe(pcm)).catch(() => {});
  }

  async transcribe(pcm) {
    if (!pcm.length) return;
    const wav = pcm16ToWav(pcm, this.sampleRate);
    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'segment.wav');
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(this.endpoint, {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.apiKey}` },
          body: form,
        });
        if (!res.ok) {
          let detail = '';
          try {
            detail = (await res.text()).slice(0, 200);
          } catch (_e) {
            /* ignore */
          }
          const err = new Error(`DeepSeek ASR 失败 (${res.status})${detail ? `: ${detail}` : ''}`);
          err.status = res.status;
          throw err;
        }
        const data = await res.json();
        const text = String(data.text || '').trim();
        if (text) this.onTranscript({ text, isFinal: true });
        return;
      } catch (e) {
        lastErr = e;
        if (e.status && [429, 503, 504].includes(e.status) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
        break;
      }
    }
    if (lastErr) this.onState('error', lastErr.message || 'DeepSeek ASR 失败');
  }

  close() {
    this.closed = true;
    if (this.active) this.flush();
  }
}

module.exports = { DeepSeekAsrStream, pcm16ToWav, pcmRms, ENDPOINT };
