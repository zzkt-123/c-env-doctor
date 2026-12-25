'use strict';

const test = require('node:test');
const assert = require('node:assert');
const qa = require('../src/main/qa');

test('qa: add, summary, remove and clear', () => {
  qa._reset();
  const first = qa.add('Tell me about yourself.', 'I am a computer science student.');
  assert.equal(first.length, 1);
  assert.match(first[0].question, /Tell me/);
  const id = first[0].id;
  assert.equal(qa.remove(id).length, 0);
  qa.add('Why this internship?', 'I want to work on real products.');
  assert.equal(qa.clear().length, 0);
});

test('qa: buildContext prefers a matching question/answer', () => {
  qa._reset();
  qa.add('Why do you want this internship?', 'I want to build products used by real people.');
  qa.add('What are your strengths?', 'I am good at debugging and learning quickly.');
  const context = qa.buildContext('Why do you want this internship?');
  const firstBlock = context.split('\n\n')[0];
  assert.match(firstBlock, /Why do you want this internship\?/);
  assert.match(firstBlock, /build products/);
});
