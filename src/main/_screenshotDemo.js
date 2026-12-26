'use strict';

// 仅用于生成 README 截图：返回一段注入渲染进程的 JS，填充演示对话/问题/答案。
function demoJs() {
  const sparkle =
    '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/></svg>';
  const badge = `<div class="badge">${sparkle} <span class="badge-text"></span></div>`;
  const square =
    '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>';

  const iv = (ts, text, extra = '') =>
    `<div class="msg interviewer"><div class="avatar">IV</div><div class="msg-main"><div class="msg-meta"><span class="who">Interviewer</span> <span class="ts">${ts}</span></div><div class="bubble">${text}</div>${extra}</div></div>`;

  const transcript = [
    '<div class="day-sep" data-time="10:24 AM">Today · 10:24 AM</div>',
    iv(
      '00:08',
      "Thanks for joining. To start — can you walk me through your background and what you're working on right now?",
    ),
    iv(
      '00:39',
      'Great. Tell me about a time you improved the performance of a slow system. What was the impact?',
      badge,
    ),
  ].join('');

  const question =
    'Tell me about a time you improved the performance of a slow system, and the impact.';
  const questionTranslation = '请讲一个你改进过运行缓慢的系统，以及它带来的影响。';

  const answer = [
    'Reduced payment confirmation latency 40% by fixing a settlement-pipeline bottleneck.',
    '- Moved a synchronous DB write off the hot path to an async Kafka consumer.',
    '- Result: P99 latency 2.3s → 1.4s; checkout conversion went up.',
  ].join('\n');

  const translation = [
    '通过解决结算流水线瓶颈，将支付确认延迟降低了 40%。',
    '- 将热路径上的同步数据库写入改为异步 Kafka 消费者。',
    '- 结果：P99 延迟从 2.3 秒降到 1.4 秒，结账转化率提升。',
  ].join('\n');

  return `(function () {
    var $ = function (id) { return document.getElementById(id); };
    $('statusText').textContent = I18N.t('status.listening');
    $('statusDot').classList.add('live');
    $('transcript').innerHTML = ${JSON.stringify(transcript)};
    if (window.refreshTranscriptLanguage) window.refreshTranscriptLanguage();
    $('liveIndicator').classList.add('hidden');
    $('questionBox').value = ${JSON.stringify(question)};
    $('questionTranslation').textContent = ${JSON.stringify(questionTranslation)};
    $('questionTranslationWrap').classList.remove('hidden');
    $('answer').textContent = ${JSON.stringify(answer)};
    $('translation').textContent = ${JSON.stringify(translation)};
    $('translationWrap').classList.remove('hidden');
    $('charCounter').textContent = I18N.t('answer.counter', { n: ${[...answer].length}, max: 500 });
    var m = $('micSelect'); if (m) m.innerHTML = '<option>Default — Internal Microphone</option>';
    var b = $('toggleBtn');
    b.classList.remove('primary');
    b.classList.add('danger');
    var sv = b.querySelector('svg'); if (sv) sv.outerHTML = ${JSON.stringify(square)};
    var l = b.querySelector('.label'); if (l) l.textContent = I18N.t('topbar.stop');
  })();`;
}

module.exports = { demoJs };
