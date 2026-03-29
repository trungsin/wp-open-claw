import { Telegraf, Markup } from 'telegraf';
import { config } from '../config/index.js';
import { Kernel } from '../agent/kernel.js';
import { sessionStore } from '../session/store.js';
import { formatSteps, findConfirmation, buildConfirmationText } from './formatter.js';

/**
 * Telegram Bot — handles messages and inline keyboard callbacks.
 *
 * - Text messages → run through ReAct agent
 * - Inline keyboard → confirm/reject pending actions
 * - /start → help message
 * - /reset → clear session
 */
export function createBot() {
  const bot = new Telegraf(config.telegramToken);

  // ── Middleware: whitelist check ──────────────────────────────────────────
  bot.use(async (ctx, next) => {
    const chatId = String(ctx.chat?.id || ctx.from?.id || '');
    if (config.telegramAllowedChatIds.length > 0 && !config.telegramAllowedChatIds.includes(chatId)) {
      return; // Silently ignore
    }
    return next();
  });

  // ── /start ───────────────────────────────────────────────────────────────
  bot.command('start', async (ctx) => {
    await ctx.replyWithHTML(
      `🤖 <b>Open Claw Node Agent</b>\n\n` +
      `Gửi tin nhắn để điều khiển WordPress qua AI Agent.\n\n` +
      `<b>Lệnh:</b>\n` +
      `/start — Hiển thị trợ giúp\n` +
      `/reset — Xóa session hiện tại\n` +
      `/status — Xem trạng thái\n\n` +
      `<b>Ví dụ:</b>\n` +
      `• "Tạo category Công Nghệ"\n` +
      `• "Viết bài về AI trends 2025, lưu draft"\n` +
      `• "Cho tôi xem danh sách bài viết"`
    );
  });

  // ── /reset ───────────────────────────────────────────────────────────────
  bot.command('reset', async (ctx) => {
    const key = sessionKey(ctx.chat.id);
    sessionStore.delete(key);
    await ctx.reply('🔄 Session đã được xóa. Bạn có thể bắt đầu cuộc trò chuyện mới.');
  });

  // ── /status ──────────────────────────────────────────────────────────────
  bot.command('status', async (ctx) => {
    const key = sessionKey(ctx.chat.id);
    const session = sessionStore.get(key);
    const msgCount = session?.messages?.length || 0;
    const pendingCount = Object.keys(session?.pendingActions || {}).length;
    await ctx.replyWithHTML(
      `📊 <b>Trạng thái Session</b>\n\n` +
      `💬 Tin nhắn trong session: <code>${msgCount}</code>\n` +
      `⏳ Hành động đang chờ: <code>${pendingCount}</code>`
    );
  });

  // ── Text messages ─────────────────────────────────────────────────────────
  bot.on('text', async (ctx) => {
    const text = ctx.message.text.trim();
    if (text.startsWith('/')) return; // Skip unknown commands
    if (text.length < 2) return;

    const chatId = ctx.chat.id;

    // Show typing indicator
    await ctx.sendChatAction('typing');

    // Restore or create kernel session
    const kernel = new Kernel();
    const session = sessionStore.get(sessionKey(chatId));
    if (session) kernel.restore(session);

    try {
      const steps = await kernel.handle(text);

      // Persist session
      sessionStore.set(sessionKey(chatId), kernel.serialize());

      // Check for confirmation
      const confirmation = findConfirmation(steps);

      // Send text messages
      const messages = formatSteps(steps);
      for (const msg of messages) {
        await ctx.replyWithHTML(msg).catch(() => ctx.reply(stripHtml(msg)));
      }

      // Send confirmation card if needed
      if (confirmation) {
        const cd = confirmation.content;
        await sendConfirmationCard(ctx, cd.action_id, cd.tool_name, cd.params);
      }
    } catch (err) {
      console.error('Agent error:', err);
      await ctx.reply('❌ Đã xảy ra lỗi khi xử lý yêu cầu. Vui lòng thử lại.');
    }
  });

  // ── Callback queries (inline keyboard) ───────────────────────────────────
  bot.on('callback_query', async (ctx) => {
    const data = ctx.callbackQuery.data || '';
    const chatId = ctx.callbackQuery.message?.chat?.id;
    const messageId = ctx.callbackQuery.message?.message_id;

    const parts = data.split(':');
    if (parts.length !== 2 || !['confirm', 'reject'].includes(parts[0])) {
      await ctx.answerCbQuery('Invalid action.');
      return;
    }

    const [action, actionId] = parts;
    const approved = action === 'confirm';

    await ctx.answerCbQuery(approved ? '✅ Đang thực hiện...' : '❌ Đã từ chối');

    // Update the confirmation message
    const statusText = approved ? '✅ <b>Đã chấp nhận</b> — đang thực hiện...' : '❌ <b>Đã từ chối</b>';
    await ctx.telegram.editMessageText(chatId, messageId, null, statusText, { parse_mode: 'HTML' }).catch(() => {});

    const session = sessionStore.get(sessionKey(chatId));
    if (!session) {
      await ctx.telegram.sendMessage(chatId, '⚠️ Session đã hết hạn. Vui lòng thử lại.');
      return;
    }

    const kernel = new Kernel();
    kernel.restore(session);

    let steps;
    if (approved) {
      await ctx.telegram.sendChatAction(chatId, 'typing').catch(() => {});
      steps = await kernel.confirmAction(actionId);
    } else {
      const result = kernel.rejectAction(actionId);
      steps = [result];
    }

    // Save updated session
    sessionStore.set(sessionKey(chatId), kernel.serialize());

    // Check for new confirmation (chain actions)
    const confirmation = findConfirmation(steps);

    const messages = formatSteps(steps);
    for (const msg of messages) {
      await ctx.telegram.sendMessage(chatId, msg, { parse_mode: 'HTML' }).catch(() =>
        ctx.telegram.sendMessage(chatId, stripHtml(msg))
      );
    }

    if (confirmation) {
      const cd = confirmation.content;
      const fakeTgCtx = { telegram: ctx.telegram, chat: { id: chatId } };
      await sendConfirmationCard(fakeTgCtx, cd.action_id, cd.tool_name, cd.params);
    }
  });

  return bot;
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function sessionKey(chatId) {
  return `tg_session_${chatId}`;
}

async function sendConfirmationCard(ctx, actionId, toolName, params) {
  const text = buildConfirmationText(toolName, params);
  const keyboard = Markup.inlineKeyboard([
    Markup.button.callback('✅ Xác nhận', `confirm:${actionId}`),
    Markup.button.callback('❌ Từ chối', `reject:${actionId}`),
  ]);

  const tg = ctx.telegram || ctx;
  const chatId = ctx.chat?.id || ctx;

  await tg.sendMessage(chatId, text, { parse_mode: 'HTML', ...keyboard });
}

function stripHtml(str) {
  return str.replace(/<[^>]*>/g, '');
}
