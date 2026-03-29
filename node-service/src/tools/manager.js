/**
 * Tool Manager — registry and dispatcher for all agent tools.
 *
 * Each tool must implement:
 *   name: string
 *   description: string
 *   schema: object (JSON Schema for parameters)
 *   requiresConfirmation(params): boolean
 *   execute(params): Promise<object>
 */
export class ToolManager {
  constructor() {
    /** @type {Map<string, Object>} */
    this._tools = new Map();
  }

  register(tool) {
    this._tools.set(tool.name, tool);
  }

  /** Returns OpenAI-style function schemas for all registered tools. */
  getSchemas() {
    return Array.from(this._tools.values()).map(t => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.schema,
      },
    }));
  }

  /**
   * Dispatch a tool call.
   * Returns { requires_confirmation, message, tool_name, params } if confirmation needed.
   * Otherwise returns the tool execution result directly.
   */
  async dispatch(toolName, params) {
    const tool = this._tools.get(toolName);
    if (!tool) {
      return { error: true, message: `Unknown tool: ${toolName}` };
    }

    if (tool.requiresConfirmation(params)) {
      return {
        requires_confirmation: true,
        tool_name: toolName,
        params,
        message: `Confirm action: ${toolName}`,
      };
    }

    try {
      return await tool.execute(params);
    } catch (err) {
      return { error: true, message: err.message };
    }
  }

  /** Execute a tool directly (bypassing confirmation check — used after user approves). */
  async executeDirectly(toolName, params) {
    const tool = this._tools.get(toolName);
    if (!tool) return { error: true, message: `Unknown tool: ${toolName}` };
    try {
      return await tool.execute(params);
    } catch (err) {
      return { error: true, message: err.message };
    }
  }

  hasTool(name) {
    return this._tools.has(name);
  }
}
