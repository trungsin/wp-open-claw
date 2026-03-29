import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from '../config/index.js';

/**
 * Google Gemini LLM client.
 * Converts between Gemini's format and our common internal format.
 */
export class GeminiClient {
  constructor() {
    this.genAI = new GoogleGenerativeAI(config.geminiApiKey);
    this.modelName = config.geminiModel;
  }

  /**
   * @param {Array} messages - OpenAI-style message array
   * @param {Array} tools - Tool schemas in OpenAI function format
   * @returns {Promise<Object>} Normalized response
   */
  async chat(messages, tools = []) {
    try {
      const modelParams = { model: this.modelName };

      if (tools.length > 0) {
        modelParams.tools = [{ functionDeclarations: tools.map(this._mapTool) }];
        modelParams.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
      }

      // Extract system instruction
      const systemMsg = messages.find(m => m.role === 'system');
      if (systemMsg) {
        modelParams.systemInstruction = { parts: [{ text: systemMsg.content }] };
      }

      const model = this.genAI.getGenerativeModel(modelParams);

      // Build history (exclude system message, exclude last user message)
      const nonSystemMessages = messages.filter(m => m.role !== 'system');
      const history = nonSystemMessages.slice(0, -1).map(this._mapMessage);
      const lastMessage = nonSystemMessages[nonSystemMessages.length - 1];

      const chat = model.startChat({ history });

      const lastParts = this._messageToUserParts(lastMessage);
      const result = await chat.sendMessage(lastParts);
      const response = result.response;

      return this._parseResponse(response);
    } catch (err) {
      return { error: true, message: err.message || 'Gemini request failed' };
    }
  }

  _mapTool(tool) {
    const fn = tool.function;
    // Convert JSON Schema to Gemini's FunctionDeclaration format
    return {
      name: fn.name,
      description: fn.description,
      parameters: fn.parameters,
    };
  }

  _mapMessage(msg) {
    if (msg.role === 'user') {
      return { role: 'user', parts: [{ text: msg.content || '' }] };
    }

    if (msg.role === 'assistant') {
      const parts = [];
      if (msg.content) parts.push({ text: msg.content });
      if (msg.tool_calls) {
        for (const tc of msg.tool_calls) {
          parts.push({
            functionCall: {
              name: tc.function?.name || tc.name,
              args: tc.arguments || JSON.parse(tc.function?.arguments || '{}'),
            },
          });
        }
      }
      return { role: 'model', parts };
    }

    if (msg.role === 'tool') {
      return {
        role: 'user',
        parts: [{
          functionResponse: {
            name: msg.tool_name || '',
            response: {
              content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
            },
          },
        }],
      };
    }

    return { role: 'user', parts: [{ text: msg.content || '' }] };
  }

  _messageToUserParts(msg) {
    if (!msg) return [{ text: '' }];
    if (msg.role === 'tool') {
      return [{
        functionResponse: {
          name: msg.tool_name || '',
          response: {
            content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
          },
        },
      }];
    }
    return [{ text: msg.content || '' }];
  }

  _parseResponse(response) {
    const toolCalls = [];
    let content = null;

    const candidate = response.candidates?.[0];
    if (!candidate) {
      return { content: null, tool_calls: [], finish_reason: 'stop' };
    }

    for (const part of candidate.content?.parts || []) {
      if (part.text) {
        content = (content || '') + part.text;
      } else if (part.functionCall) {
        toolCalls.push({
          id: `call_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          name: part.functionCall.name,
          arguments: part.functionCall.args || {},
        });
      }
    }

    const finishReason = candidate.finishReason === 'STOP' ? 'stop'
      : candidate.finishReason === 'MAX_TOKENS' ? 'length'
      : toolCalls.length > 0 ? 'tool_calls'
      : 'stop';

    return { content, tool_calls: toolCalls, finish_reason: finishReason };
  }
}
