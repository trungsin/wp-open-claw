import OpenAI from 'openai';
import { config } from '../config/index.js';

/**
 * OpenAI LLM client.
 * Maps responses to our common internal format:
 * { content, tool_calls, finish_reason, error, message }
 */
export class OpenAIClient {
  constructor() {
    this.client = new OpenAI({ apiKey: config.openaiApiKey });
    this.model = config.openaiModel;
  }

  /**
   * @param {Array} messages - OpenAI-style message array
   * @param {Array} tools - Tool schemas in OpenAI function format
   * @returns {Promise<Object>} Normalized response
   */
  async chat(messages, tools = []) {
    try {
      const params = {
        model: this.model,
        max_tokens: 8192,
        messages: messages.map(this._mapMessage),
      };

      if (tools.length > 0) {
        params.tools = tools;
        params.tool_choice = 'auto';
      }

      const response = await this.client.chat.completions.create(params);
      return this._parseResponse(response);
    } catch (err) {
      return { error: true, message: err.message || 'OpenAI request failed' };
    }
  }

  _mapMessage(msg) {
    // OpenAI native format — pass through as-is
    return msg;
  }

  _parseResponse(response) {
    const choice = response.choices[0];
    const message = choice.message;

    const toolCalls = (message.tool_calls || []).map(tc => ({
      id: tc.id,
      name: tc.function.name,
      arguments: JSON.parse(tc.function.arguments || '{}'),
    }));

    return {
      content: message.content || null,
      tool_calls: toolCalls,
      finish_reason: choice.finish_reason,
    };
  }
}
