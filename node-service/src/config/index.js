import 'dotenv/config';

export const config = {
  // Telegram
  telegramToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramAllowedChatIds: (process.env.TELEGRAM_ALLOWED_CHAT_IDS || '')
    .split(',')
    .map(id => id.trim())
    .filter(Boolean),

  // LLM Provider: 'openai' | 'anthropic' | 'gemini'
  llmProvider: process.env.LLM_PROVIDER || 'gemini',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',

  // WordPress
  wpUrl: process.env.WP_URL || '',           // e.g. https://mysite.com
  wpUsername: process.env.WP_USERNAME || '',
  wpAppPassword: process.env.WP_APP_PASSWORD || '',

  // WooCommerce
  wooKey: process.env.WOO_CONSUMER_KEY || '',
  wooSecret: process.env.WOO_CONSUMER_SECRET || '',

  // Agent
  maxIterations: parseInt(process.env.MAX_ITERATIONS || '10', 10),

  // Web search (optional)
  googleCseApiKey: process.env.GOOGLE_CSE_API_KEY || '',
  googleCseId: process.env.GOOGLE_CSE_ID || '',

  // Session TTL in milliseconds (default 1 hour)
  sessionTtl: parseInt(process.env.SESSION_TTL_MS || '3600000', 10),
};

export function validateConfig() {
  const errors = [];
  if (!config.telegramToken) errors.push('TELEGRAM_BOT_TOKEN is required');
  if (!config.wpUrl) errors.push('WP_URL is required');

  const needsAuth = config.llmProvider;
  if (needsAuth === 'openai' && !config.openaiApiKey) errors.push('OPENAI_API_KEY is required');
  if (needsAuth === 'anthropic' && !config.anthropicApiKey) errors.push('ANTHROPIC_API_KEY is required');
  if (needsAuth === 'gemini' && !config.geminiApiKey) errors.push('GEMINI_API_KEY is required');

  if (errors.length > 0) {
    throw new Error('Config errors:\n' + errors.map(e => '  - ' + e).join('\n'));
  }
}
