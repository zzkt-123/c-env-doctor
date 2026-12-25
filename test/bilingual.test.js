'use strict';

const test = require('node:test');
const assert = require('node:assert');
const {
  buildPrompt,
  buildTranslationPrompt,
  buildQuestionTranslationPrompt,
  isMostlyChinese,
  TRANSLATION_SYSTEM,
  QUESTION_TRANSLATION_SYSTEM,
} = require('../src/main/prompt');

test('buildPrompt: English mode adds a strict language rule', () => {
  const { systemInstruction } = buildPrompt({
    question: '为什么？',
    transcript: '面试官：为什么？',
    context: '',
    answerLanguage: 'en',
    maxChars: 500,
    profile: '',
  });
  assert.match(systemInstruction, /MUST be written in English/);
});

test('buildPrompt: Q&A context is injected as preferential context', () => {
  const { userText } = buildPrompt({
    question: 'Tell me about yourself.',
    transcript: '',
    context: '',
    qaContext: 'Q: Tell me about yourself.\nA: I am a CS student.',
    answerLanguage: 'en',
    maxChars: 500,
    profile: '',
  });
  assert.match(userText, /用户准备的相关问答/);
  assert.match(userText, /I am a CS student/);
});

test('buildTranslationPrompt: includes question and answer', () => {
  const { systemInstruction, userText } = buildTranslationPrompt({
    answer: 'I would start with observability.',
    question: 'How would you debug it?',
  });
  assert.equal(systemInstruction, TRANSLATION_SYSTEM);
  assert.match(userText, /How would you debug it\?/);
  assert.match(userText, /I would start with observability\./);
  assert.match(userText, /Simplified Chinese translation:/);
});

test('buildQuestionTranslationPrompt: translates the interviewer question', () => {
  const { systemInstruction, userText } = buildQuestionTranslationPrompt({
    question: 'Tell me about a time you improved a slow system.',
  });
  assert.equal(systemInstruction, QUESTION_TRANSLATION_SYSTEM);
  assert.match(userText, /Tell me about a time you improved a slow system\./);
  assert.match(userText, /Simplified Chinese translation:/);
});

test('isMostlyChinese: distinguishes Chinese from English answers', () => {
  assert.equal(isMostlyChinese('我认为应该先确认需求。'), true);
  assert.equal(isMostlyChinese('I would first clarify the requirements.'), false);
  assert.equal(isMostlyChinese(''), false);
});
