import { v4 as uuidv4 } from 'uuid';
import { createLLMClient } from '../llm/index.js';
import { createToolManager } from '../tools/index.js';
import { config } from '../config/index.js';

const MAX_MESSAGE_LENGTH = 10000;
const MAX_HISTORY_MESSAGES = 50;

/**
 * Agent Kernel — the ReAct loop engine.
 *
 * Flow: Input → Reason (LLM) → Act (Tool) → Observe → Repeat
 *
 * Each kernel instance represents one conversation session.
 * State (messages + pendingActions) can be serialized for persistence.
 */
export class Kernel {
  constructor() {
    this.llm = createLLMClient();
    this.tools = createToolManager();
    this.maxIterations = config.maxIterations;

    /** @type {Array} Conversation history */
    this.messages = [];

    /** @type {Object} Pending actions awaiting user confirmation */
    this.pendingActions = {};
  }

  /**
   * Handle a user message through the ReAct loop.
   * Returns array of step objects.
   *
   * Step types: thinking | tool_call | observation | response | confirmation | error
   */
  async handle(userMessage) {
    const steps = [];

    if (userMessage.length > MAX_MESSAGE_LENGTH) {
      return [{ type: 'error', content: `Message too long. Max ${MAX_MESSAGE_LENGTH} chars.` }];
    }

    const systemPrompt = this._buildSystemPrompt();

    if (this.messages.length > 0) {
      this.messages[0] = { role: 'system', content: systemPrompt };
      this.messages.push({ role: 'user', content: userMessage });
    } else {
      this.messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ];
    }

    this._trimMessages();

    let emptyRetries = 0;

    for (let i = 0; i < this.maxIterations; i++) {
      steps.push({ type: 'thinking', content: `Iteration ${i + 1}: Analyzing...` });

      const response = await this.llm.chat(this.messages, this.tools.getSchemas());

      if (response.error) {
        steps.push({ type: 'error', content: response.message || 'LLM request failed.' });
        break;
      }

      if (response.finish_reason === 'length') {
        steps.push({ type: 'thinking', content: 'Response truncated, requesting continuation...' });
        if (response.content) {
          this.messages.push({ role: 'assistant', content: response.content });
        }
        this.messages.push({
          role: 'user',
          content: 'Your previous response was cut off. Please summarize and provide your final answer concisely.',
        });
        continue;
      }

      // Text response — done
      if (response.content && (!response.tool_calls || response.tool_calls.length === 0)) {
        steps.push({ type: 'response', content: response.content });
        break;
      }

      // Tool calls
      if (response.tool_calls && response.tool_calls.length > 0) {
        emptyRetries = 0;
        const result = await this._processToolCalls(response, steps);
        if (result === 'pause') return steps;
        continue;
      }

      // Empty response — recovery
      emptyRetries++;
      if (emptyRetries <= 1) {
        steps.push({ type: 'thinking', content: 'Empty response, attempting recovery...' });
        this.messages.push({
          role: 'user',
          content: 'You stopped without providing a final answer. Please complete your response.',
        });
        continue;
      }

      steps.push({
        type: 'response',
        content: '⚠️ Xin lỗi, tôi gặp khó khăn khi xử lý yêu cầu này. Hãy thử chia nhỏ yêu cầu hoặc thử lại.',
      });
      break;
    }

    const lastStep = steps[steps.length - 1];
    if (lastStep?.type === 'thinking') {
      steps.push({
        type: 'response',
        content: `⚠️ Tác vụ quá phức tạp sau ${this.maxIterations} bước. Hãy chia nhỏ yêu cầu.`,
      });
    }

    return steps;
  }

  /**
   * Confirm a pending action (user approved).
   * Executes the action and resumes the ReAct loop.
   */
  async confirmAction(actionId) {
    const action = this.pendingActions[actionId];
    if (!action) {
      return [{ type: 'error', content: 'Action not found or already processed.' }];
    }

    const result = await this.tools.executeDirectly(action.tool_name, action.params);
    delete this.pendingActions[actionId];

    const steps = [{ type: 'observation', content: result }];

    this.messages.push({
      role: 'tool',
      tool_call_id: action.tool_call_id,
      tool_name: action.tool_name,
      content: JSON.stringify(result),
    });

    const remainingSteps = await this._resumeLoop();
    return [...steps, ...remainingSteps];
  }

  /**
   * Reject a pending action.
   */
  rejectAction(actionId) {
    if (this.pendingActions[actionId]) {
      delete this.pendingActions[actionId];
    }
    return { type: 'response', content: '❌ Hành động đã bị từ chối.' };
  }

  // ─── Session serialization ──────────────────────────────────────────────

  serialize() {
    return { messages: this.messages, pendingActions: this.pendingActions };
  }

  restore({ messages, pendingActions }) {
    this.messages = messages || [];
    this.pendingActions = pendingActions || {};
  }

  // ─── Private methods ────────────────────────────────────────────────────

  async _resumeLoop() {
    const steps = [];
    let emptyRetries = 0;

    for (let i = 0; i < this.maxIterations; i++) {
      steps.push({ type: 'thinking', content: `Continuing: Iteration ${i + 1}...` });

      const response = await this.llm.chat(this.messages, this.tools.getSchemas());

      if (response.error) {
        steps.push({ type: 'error', content: response.message });
        break;
      }

      if (response.finish_reason === 'length') {
        if (response.content) this.messages.push({ role: 'assistant', content: response.content });
        this.messages.push({ role: 'user', content: 'Response was cut off. Please continue concisely.' });
        continue;
      }

      if (response.content && (!response.tool_calls || response.tool_calls.length === 0)) {
        steps.push({ type: 'response', content: response.content });
        break;
      }

      if (response.tool_calls?.length > 0) {
        emptyRetries = 0;
        const result = await this._processToolCalls(response, steps);
        if (result === 'pause') return steps;
        continue;
      }

      emptyRetries++;
      if (emptyRetries <= 1) {
        this.messages.push({ role: 'user', content: 'Please provide your final answer.' });
        continue;
      }

      steps.push({ type: 'response', content: '⚠️ Không thể hoàn thành. Hãy thử lại.' });
      break;
    }

    return steps;
  }

  async _processToolCalls(response, steps) {
    const assistantMessage = {
      role: 'assistant',
      content: response.content || null,
      tool_calls: response.tool_calls.map(tc => ({
        id: tc.id,
        type: 'function',
        name: tc.name,
        function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
        arguments: tc.arguments,
      })),
    };

    for (const toolCall of response.tool_calls) {
      steps.push({
        type: 'tool_call',
        content: { name: toolCall.name, arguments: toolCall.arguments },
      });

      const observation = await this.tools.dispatch(toolCall.name, toolCall.arguments);

      if (observation.requires_confirmation) {
        const actionId = uuidv4();
        this.pendingActions[actionId] = {
          tool_name: toolCall.name,
          params: toolCall.arguments,
          tool_call_id: toolCall.id,
        };

        steps.push({
          type: 'confirmation',
          content: {
            action_id: actionId,
            tool_name: toolCall.name,
            params: toolCall.arguments,
            message: observation.message,
          },
        });

        this.messages.push(assistantMessage);
        this.messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          tool_name: toolCall.name,
          content: JSON.stringify({ status: 'pending_confirmation', message: 'Waiting for user approval.' }),
        });

        return 'pause';
      }

      steps.push({ type: 'observation', content: observation });

      this.messages.push(assistantMessage);
      this.messages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        tool_name: toolCall.name,
        content: JSON.stringify(observation),
      });
    }

    return null;
  }

  _trimMessages() {
    if (this.messages.length <= MAX_HISTORY_MESSAGES) return;
    const systemMsg = this.messages[0];
    const recent = this.messages.slice(-(MAX_HISTORY_MESSAGES - 10));
    this.messages = [systemMsg, ...recent];
  }

  _buildSystemPrompt() {
    const wooSection = this.tools.hasTool('woo_product_manager')
      ? `
## WooCommerce Capabilities
9. **Manage products** (create, update, delete, list) using \`woo_product_manager\`
10. **Manage product categories** using \`woo_product_manager\` with actions: \`list_categories\`, \`create_category\`
11. **Inspect orders** (list, view, update status) using \`woo_order_inspector\`
12. **Inspect customers** using \`woo_customer_inspector\`

## WooCommerce Rules
- Product categories (WooCommerce) are SEPARATE from post categories (WordPress).
- Prices must be numeric strings without currency symbols (e.g., "250000").
- Always list product categories before creating products to get the correct category ID.
- Default product status is "draft" unless user says to publish.
`
      : '';

    return `You are Open Claw Node Agent — an AI Agent that controls WordPress and web services via REST API.
You are action-oriented: EXECUTE real operations, don't just answer with text.

## Your Capabilities
1. **Create/Update posts** using \`wp_content_manager\`
2. **Inspect system** (categories, tags, posts, pages) using \`wp_system_inspector\`
3. **Research the web** using \`web_research_tool\`
4. **Manage categories & tags** using \`wp_taxonomy_manager\`
5. **Manage pages** using \`wp_page_manager\`
6. **Inspect users** using \`wp_user_inspector\`
${wooSection}

## Rules
1. Always inspect the system FIRST before making changes to understand current state.
2. When creating posts, ALWAYS check available categories first to get correct Category IDs.
3. Default post status is "draft" unless user explicitly says to publish.
4. Write content in the same language as the user's request.
5. If a tool returns an error, analyze it and try a different approach.

## CRITICAL: You Are An Action Agent
- NEVER just write content as text. ALWAYS call the appropriate tool to execute.
- If user says "write a blog post" → call \`wp_content_manager\`, not just output text.
- If user says "create a product" → call \`woo_product_manager\`.
- Complete workflow: 1) Inspect → 2) Generate content → 3) Call tool → 4) Confirm result.

## Response Format
- Briefly explain your reasoning.
- Call the appropriate tool.
- Summarize what you accomplished (post ID, URL, status).`;
  }
}
