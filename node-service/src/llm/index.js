import { config } from '../config/index.js';
import { OpenAIClient } from './openai.js';
import { AnthropicClient } from './anthropic.js';
import { GeminiClient } from './gemini.js';

export function createLLMClient() {
  switch (config.llmProvider) {
    case 'anthropic': return new AnthropicClient();
    case 'gemini':    return new GeminiClient();
    default:          return new OpenAIClient();
  }
}
