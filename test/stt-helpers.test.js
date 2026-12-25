'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { mapQwenLanguage, qwenRealtimeUrl } = require('../src/main/stt/qwenAsr');
const { mapDeepgramLanguage, deepgramUrl } = require('../src/main/stt/deepgramAsr');

test('Qwen ASR: language mapping', () => {
  assert.equal(mapQwenLanguage('en-US'), 'en');
  assert.equal(mapQwenLanguage('zh'), 'zh');
  assert.equal(mapQwenLanguage('multi'), '');
});

test('Qwen ASR: legacy and workspace URLs', () => {
  assert.equal(
    qwenRealtimeUrl('cn-beijing', ''),
    'wss://dashscope.aliyuncs.com/api-ws/v1/realtime',
  );
  assert.equal(
    qwenRealtimeUrl('ap-southeast-1', ''),
    'wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime',
  );
  assert.equal(
    qwenRealtimeUrl('cn-beijing', 'ws-demo'),
    'wss://ws-demo.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime',
  );
});

test('Deepgram ASR: language mapping and URL', () => {
  assert.equal(mapDeepgramLanguage('multi'), 'multi');
  assert.equal(mapDeepgramLanguage('zh'), 'zh-CN');
  assert.equal(mapDeepgramLanguage('en-US'), 'en-US');
  const url = deepgramUrl({ language: 'multi', sampleRate: 16000 });
  assert.match(url, /^wss:\/\/api\.deepgram\.com\/v1\/listen\?/);
  assert.match(url, /model=nova-3/);
  assert.match(url, /language=multi/);
});
