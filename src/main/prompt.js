'use strict';

// 纯函数：构造作答 / 问题提取的提示词。无 Electron 依赖，便于单测。

function buildPrompt({
  question,
  transcript,
  context,
  qaContext,
  answerLanguage,
  maxChars,
  profile,
  jobDescription,
}) {
  const langRule =
    answerLanguage === 'zh'
      ? '请用中文作答。'
      : answerLanguage === 'en'
        ? 'Answer in English.'
        : '使用与问题相同的语言作答。';

  const strictLangRule =
    answerLanguage === 'en'
      ? 'IMPORTANT: Regardless of the language of the question or transcript, your answer MUST be written in English.'
      : answerLanguage === 'zh'
        ? 'IMPORTANT: 无论问题或对话是什么语言，你的回答必须使用简体中文。'
        : '';

  const lines = [
    '你是正在参加面试的候选人本人。下面会给出面试现场的对话片段 / 问题，以及可能相关的个人资料/知识库内容。',
    ...(strictLangRule ? [strictLangRule] : []),
    '事实约束：只可使用【身份设定】、【用户准备的相关问答】、【资料】中明确出现的事实。不得编造项目名称、公司、数字、技术栈、职责或成果。信息不足时，用概括性表述或说明需要补充。',
    '请用第一人称、专业且自然的口吻，像在面试现场【口头作答】一样直接回答问题。',
    '要求：',
    `1) 严格控制在 ${maxChars} 字符以内（硬性上限），目标约 300 字、宁可更短。【大纲式，不要整段散文】：第一行一句话给结论/判断；随后 2-3 个以“- ”开头的精炼要点（关键词、工具、数字、取舍），能用词组就别用整句。`,
    '2) 纯文本输出，禁止使用 Markdown 加粗/星号(**)、井号(#)、表格等标记（界面不渲染 Markdown，会显示成乱码）；删掉所有铺垫和客套；',
    '3) 直接开口作答，不要复述问题、不要写“我的回答”之类的标题、不要出现“根据资料/上文”之类措辞；',
    '4) 若资料中有相关信息务必优先采用并保持事实准确，资料无关则用你的专业知识作答；',
    '5) 给到的对话是实时语音识别结果，可能有重复、串音、口误、错别字——请自行容错，判断面试官【当前最可能在问的核心问题】，只回答这个问题；',
    `6) ${langRule}`,
    '7) 如果提供了【用户准备的相关问答】，当前问题与其中某条相关时，优先采用该问答里的真实经历、事实和回答思路；不要逐字照抄，用自然口语表达；不相关时不要硬套。',
  ];
  if (jobDescription && jobDescription.trim()) {
    lines.push(
      '',
      '================ 目标岗位 JD（请据此定制回答：对齐岗位要求、技术栈与关键词，突出匹配点）================',
      jobDescription.trim().slice(0, 6000),
    );
  }
  if (profile && profile.trim()) {
    lines.push(
      '',
      '================ 本次面试背景与作答风格（最高优先级，务必遵循） ================',
      profile.trim(),
    );
  }
  const systemInstruction = lines.join('\n');

  const parts = [];
  if (context) parts.push(`【可参考的个人资料 / 知识库】\n${context}\n`);
  if (qaContext) {
    parts.push(
      `【用户准备的相关问答（按相关度挑选；匹配时优先采用其中的事实和回答思路）】\n${qaContext}\n`,
    );
  }

  const q = (question || '').trim();
  if (q) {
    if (transcript) {
      parts.push(
        `【最近约15轮面试对话历史（语音识别，可能有重复/错误，仅供你理解上下文、保持连贯）】\n${transcript}\n`,
      );
    }
    parts.push(`【需要回答的问题】\n${q}`);
    parts.push('请结合上面的对话上下文直接作答。');
    parts.push('\n请直接给出你的回答：');
  } else {
    parts.push(
      `【最近约15轮面试对话历史（语音识别，可能有重复/串音/口误）】\n${transcript || '(暂无对话)'}\n`,
    );
    parts.push(
      '请在心里判断面试官【最新/当前】正在问的核心问题，然后【直接作答】；较早的轮次只作为背景上下文，用来让回答更贴合、连贯，不要去回答更早的旧问题。',
    );
    parts.push(
      '严禁任何前缀或复述，例如不得出现“The core question is…”“面试官在问…”“你的问题是…”，第一句话就是你的回答本身。',
    );
    parts.push('\n你的回答：');
  }

  return { systemInstruction, userText: parts.join('\n') };
}

// 问题提取（只看最近几轮）
const EXTRACTION_SYSTEM =
  "You clean up noisy live interview transcripts. The transcript may contain repeats, cross-talk, ASR errors and half-sentences. Identify the interviewer's CURRENT core question and rewrite it as ONE clean, complete question. Output ONLY that question — no prefix, no quotes, no explanation. Write it in the SAME language the interviewer is speaking.";

function buildExtractionUser(recentTranscript) {
  return `Recent turns:\n${recentTranscript}\n\nThe interviewer's current core question is:`;
}

const TRANSLATION_SYSTEM =
  'You are a professional translator for interview answers. Translate the answer into Simplified Chinese. Preserve the first-person tone, numbers, product names, technical terms and meaning. Output ONLY the Simplified Chinese translation — no labels, no explanations, no Markdown.';

function buildTranslationPrompt({ answer, question }) {
  const q = (question || '').trim();
  const a = (answer || '').trim();
  return {
    systemInstruction: TRANSLATION_SYSTEM,
    userText: `${q ? `Interviewer question (context only):\n${q}\n\n` : ''}Answer to translate:\n${a}\n\nSimplified Chinese translation:`,
  };
}

function isMostlyChinese(text) {
  const s = String(text || '');
  const cjk = (s.match(/[\u3400-\u9fff]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  if (!cjk) return false;
  return cjk >= Math.max(4, latin * 0.6);
}

const QUESTION_TRANSLATION_SYSTEM =
  'You translate interview questions into Simplified Chinese. Keep technical terms, names and meaning accurate. Output ONLY the Simplified Chinese translation — no labels, no explanation, no Markdown.';

function buildQuestionTranslationPrompt({ question }) {
  const q = (question || '').trim();
  return {
    systemInstruction: QUESTION_TRANSLATION_SYSTEM,
    userText: `Interviewer question:\n${q}\n\nSimplified Chinese translation:`,
  };
}

module.exports = {
  buildPrompt,
  EXTRACTION_SYSTEM,
  buildExtractionUser,
  TRANSLATION_SYSTEM,
  buildTranslationPrompt,
  QUESTION_TRANSLATION_SYSTEM,
  buildQuestionTranslationPrompt,
  isMostlyChinese,
};
