import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config/index.js';

/**
 * Anthropic (Claude) LLM client.
 * Converts between Anthropic's format and our common internal format.
 */
export class AnthropicClient {
  constructor() {
    this.client = new Anthropic({ apiKey: config.anthropicApiKey });
    this.model = config.anthropicModel;
  }

  /**
   * @param {Array} messages - OpenAI-style message array (we convert internally)
   * @param {Array} tools - Tool schemas in OpenAI function format (we convert internally)
   * @returns {Promise<Object>} Normalized response
   */
  async chat(messages, tools = []) {
    try {
      // Separate system message
      let system = '';
      const conversationMessages = [];

      for (const msg of messages) {
        if (msg.role === 'system') {
          system += msg.content + '\n';
        } else {
          conversationMessages.push(this._mapMessage(msg));
        }
      }

      const params = {
        model: this.model,
        max_tokens: 8192,
        messages: conversationMessages,
      };

      if (system.trim()) params.system = system.trim();

      if (tools.length > 0) {
        params.tools = tools.map(t => ({
          name: t.function.name,
          description: t.function.description,
          input_schema: t.function.parameters,
        }));
      }

      const response = await this.client.messages.create(params);
      return this._parseResponse(response);
    } catch (err) {
      return { error: true, message: err.message || 'Anthropic request failed' };
    }
  }

  _mapMessage(msg) {
    if (msg.role === 'tool') {
      return {
        role: 'user',
        content: [{
          type: 'tool_result',
          tool_use_id: msg.tool_call_id || '',
          content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
        }],
      };
    }

    if (msg.role === 'assistant' && msg.tool_calls) {
      const content = [];
      if (msg.content) content.push({ type: 'text', text: msg.content });
      for (const tc of msg.tool_calls) {
        content.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.function?.name || tc.name || '',
          input: tc.arguments || JSON.parse(tc.function?.arguments || '{}'),
        });
      }
      return { role: 'assistant', content };
    }

    return { role: msg.role, content: msg.content };
  }

  _parseResponse(response) {
    let content = '';
    const toolCalls = [];

    for (const block of response.content || []) {
      if (block.type === 'text') {
        content += block.text;
      } else if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id,
          name: block.name,
          arguments: block.input || {},
        });
      }
    }

    const stopReason = response.stop_reason;
    return {
      content: content || null,
      tool_calls: toolCalls,
      finish_reason: stopReason === 'tool_use' ? 'tool_calls' : stopReason,
    };
  }
}
