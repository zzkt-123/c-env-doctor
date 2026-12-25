'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { DeepSeekAsrStream, pcm16ToWav, pcmRms } = require('../src/main/stt/deepseekAsr');

function speechChunk(samples = 1600) {
  const buf = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) buf.writeInt16LE(10000, i * 2);
  return buf;
}

test('deepseek: WAV header wraps PCM16 mono 16k', () => {
  const pcm = Buffer.alloc(3200);
  const wav = pcm16ToWav(pcm, 16000);
  assert.equal(wav.length, 44 + 3200);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(40), 3200);
});

test('deepseek: RMS distinguishes silence and speech', () => {
  assert.equal(pcmRms(Buffer.alloc(3200)), 0);
  assert.ok(pcmRms(speechChunk()) > 0.2);
});

test('deepseek: silence-based segmentation flushes one segment', async () => {
  const captured = [];
  const stream = new DeepSeekAsrStream({
    apiKey: 'test-key',
    vadThreshold: 0.01,
    silenceMs: 200,
    minSpeechMs: 100,
    maxSegmentMs: 1000,
    preRollMs: 100,
  });
  stream.transcribe = async (pcm) => {
    captured.push(pcm.length);
  };
  stream.connect();
  for (let i = 0; i < 3; i++) stream.send(speechChunk());
  for (let i = 0; i < 3; i++) stream.send(Buffer.alloc(3200));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(captured.length, 1);
  assert.ok(captured[0] > 0);
  stream.close();
});
