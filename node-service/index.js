import { validateConfig } from './src/config/index.js';
import { createBot } from './src/telegram/bot.js';

// Validate config before starting
try {
  validateConfig();
} catch (err) {
  console.error('❌ Configuration error:\n' + err.message);
  console.error('\nCopy .env.example to .env and fill in the required values.');
  process.exit(1);
}

const bot = createBot();

// Graceful shutdown
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

// Start bot using long polling (no webhook setup needed)
bot.launch().then(() => {
  console.log('🤖 Open Claw Node Agent is running!');
  console.log('   Send a message to your Telegram bot to get started.');
}).catch((err) => {
  console.error('❌ Failed to start bot:', err.message);
  process.exit(1);
});
