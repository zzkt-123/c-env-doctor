'use strict';

// Answer provider registry.
// type: 'openai' -> OpenAI-compatible Chat Completions (openaiCompat.js)
// secret: name in secrets.json; modelField/baseURLField point to settings fields.
const PROVIDERS = {
  qwen: {
    label: 'Qwen (Alibaba Bailian)',
    type: 'openai',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    baseURLIntl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
    secret: 'qwen',
    modelField: 'qwenModel',
    defaultModel: 'qwen-plus',
    fallbacks: [],
  },
  deepseek: {
    label: 'DeepSeek',
    type: 'openai',
    baseURL: 'https://api.deepseek.com/chat/completions',
    secret: 'deepseek',
    modelField: 'deepseekModel',
    defaultModel: 'deepseek-chat',
    fallbacks: [],
  },
  ollama: {
    label: 'Ollama (local)',
    type: 'openai',
    baseURL: 'http://localhost:11434/v1/chat/completions',
    baseURLField: 'ollamaBaseURL',
    secret: null,
    modelField: 'ollamaModel',
    defaultModel: 'llama3.1',
    fallbacks: [],
  },
};

module.exports = { PROVIDERS };
