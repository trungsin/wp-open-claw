/**
 * Formats agent steps into Telegram-safe messages.
 * Telegram supports MarkdownV2 but it's finicky — we use HTML mode instead.
 */

const MAX_MSG_LENGTH = 4096;

/**
 * Format agent steps into an array of Telegram message strings.
 * Skips internal thinking steps, returns only meaningful output.
 */
export function formatSteps(steps) {
  const messages = [];

  for (const step of steps) {
    if (step.type === 'response') {
      messages.push(truncate(escapeHtml(step.content)));
    } else if (step.type === 'tool_call') {
      const name = step.content?.name || 'unknown';
      const args = step.content?.arguments || {};
      const preview = formatArgs(args);
      messages.push(`🔧 <b>${escapeHtml(name)}</b>\n${preview}`);
    } else if (step.type === 'observation') {
      const obs = step.content;
      if (obs?.error) {
        messages.push(`❌ <b>Error:</b> ${escapeHtml(String(obs.message || obs.error))}`);
      }
      // Successful observations are not shown to keep chat clean
    } else if (step.type === 'error') {
      messages.push(`❌ <b>Lỗi:</b> ${escapeHtml(String(step.content))}`);
    }
    // 'thinking' and 'confirmation' steps are handled separately
  }

  return messages;
}

/**
 * Find the first confirmation step (if any).
 */
export function findConfirmation(steps) {
  return steps.find(s => s.type === 'confirmation') || null;
}

/**
 * Build a confirmation card text for Telegram.
 */
export function buildConfirmationText(toolName, params) {
  const paramLines = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .slice(0, 8) // Limit to 8 params for readability
    .map(([k, v]) => {
      const val = typeof v === 'object' ? JSON.stringify(v).slice(0, 100) : String(v).slice(0, 100);
      return `  <code>${escapeHtml(k)}</code>: ${escapeHtml(val)}`;
    })
    .join('\n');

  return `⚠️ <b>Xác nhận hành động</b>\n\n<b>Tool:</b> <code>${escapeHtml(toolName)}</code>\n\n<b>Tham số:</b>\n${paramLines}\n\n<i>Bạn có muốn thực hiện hành động này không?</i>`;
}

function formatArgs(args) {
  const entries = Object.entries(args).slice(0, 5);
  if (entries.length === 0) return '';
  return entries.map(([k, v]) => {
    const val = typeof v === 'string' ? v.slice(0, 80) : JSON.stringify(v).slice(0, 80);
    return `  <code>${escapeHtml(k)}</code>: ${escapeHtml(val)}`;
  }).join('\n');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function truncate(str) {
  if (str.length <= MAX_MSG_LENGTH) return str;
  return str.slice(0, MAX_MSG_LENGTH - 3) + '...';
}
