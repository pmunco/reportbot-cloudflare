import { Bot, webhookCallback } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';

/**
 * Helper to check if chat is a group
 */
function isGroup(ctx) {
  return ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
}

/**
 * Notify admin privately
 */
async function notifyAdmin(bot, adminId, text) {
  try {
    await bot.api.sendMessage(adminId, text);
  } catch (e) {
    console.error('Failed to notify admin:', e);
  }
}

/**
 * Build report text for a chat
 */
async function buildReportText(database, chatId, today = null) {
  today = today || logic.todayTehran();
  const since = logic.lastDays(today)[0];
  
  const members = await db.getActiveMembers(database, chatId);
  const reports = await db.getReportsSince(database, chatId, since);
  const excuses = await db.getExcusesSince(database, chatId, since);
  
  const rows = logic.buildGrid(members, reports, excuses, today);
  return logic.formatReport(rows, today);
}

/**
 * Post daily report to all groups
 */
async function postDailyReport(bot, database) {
  const yesterday = DateTime.now()
    .setZone(logic.TEHRAN)
    .minus({ days: 1 })
    .toISODate();
  
  const groups = await db.getGroups(database);
  
  for (const group of groups) {
    try {
      const text = await buildReportText(database, group.chat_id, yesterday);
      await bot.api.sendMessage(group.chat_id, text);
    } catch (e) {
      console.error(`Report failed for chat ${group.chat_id}:`, e);
    }
  }
}

/**
 * Cleanup old reports (older than 30 days)
 */
async function cleanupOldReports(database) {
  const cutoff = DateTime.now()
    .setZone(logic.TEHRAN)
    .minus({ days: 30 })
    .toISODate();
  
  await db.deleteOldReports(database, cutoff);
  console.log(`Cleaned up reports before ${cutoff}`);
}

/**
 * Main worker export
 */
export default {
  async fetch(request, env, ctx) {
    const bot = new Bot(env.BOT_TOKEN);
    const adminId = parseInt(env.ADMIN_ID);
    
    // Ping command
    bot.command('ping', async (ctx) => {
      await ctx.reply('pong');
    });
    
    // Flag command
    bot.command('flag', async (ctx) => {
      if (!isGroup(ctx)) return;
      if (!ctx.message?.reply_to_message?.from) return;
      
      const chatId = ctx.chat.id;
      const flaggerId = ctx.from.id;
      const targetId = ctx.message.reply_to_message.from.id;
      
      if (flaggerId === targetId) {
        await notifyAdmin(bot, adminId, `Self-flag blocked: ${flaggerId} in chat ${chatId}`);
        return;
      }
      
      const reportId = await db.findReportId(env.DB, chatId, targetId, logic.todayTehran());
      if (!reportId) return;
      
      const { added, count } = await db.addFlag(env.DB, reportId, flaggerId);
      if (!added) return;
      
      if (count >= 3) {
        await db.invalidateReport(env.DB, reportId);
        await notifyAdmin(bot, adminId, `${targetId} report INVALIDATED in chat ${chatId} (3 flags)`);
      } else {
        await notifyAdmin(bot, adminId, `${flaggerId} flagged ${targetId} in chat ${chatId}. Flags: ${count}/3`);
      }
    });
    
    // Invalidate command
    bot.command('invalidate', async (ctx) => {
      if (!isGroup(ctx)) return;
      if (!ctx.message?.reply_to_message?.from) return;
      
      const chatId = ctx.chat.id;
      
      // Check admin status
      const member = await ctx.getChatMember(ctx.from.id);
      if (member.status !== 'administrator' && member.status !== 'creator') {
        return;
      }
      
      const targetId = ctx.message.reply_to_message.from.id;
      const reportId = await db.findReportId(env.DB, chatId, targetId, logic.todayTehran());
      if (!reportId) return;
      
      await db.invalidateReport(env.DB, reportId);
      await notifyAdmin(bot, adminId, `${targetId} report invalidated by admin ${ctx.from.id} in chat ${chatId}`);
    });
    
    // Status command
    bot.command('status', async (ctx) => {
      if (!isGroup(ctx)) return;
      
      await db.registerGroup(env.DB, ctx.chat.id, ctx.chat.title);
      const text = await buildReportText(env.DB, ctx.chat.id);
      await ctx.reply(text);
    });
    
    // Chat member updates (joins)
    bot.on('chat_member', async (ctx) => {
      const oldStatus = ctx.chatMember.old_chat_member.status;
      const newStatus = ctx.chatMember.new_chat_member.status;
      
      if ((oldStatus === 'left' || oldStatus === 'kicked') && newStatus === 'member') {
        await db.registerGroup(env.DB, ctx.chat.id, ctx.chat.title);
        const user = ctx.chatMember.new_chat_member.user;
        await db.addMember(
          env.DB,
          ctx.chat.id,
          user.id,
          user.username || user.first_name,
          logic.todayTehran()
        );
      }
    });
    
    // All messages (report checking)
    bot.on('message:text', async (ctx) => {
      if (!ctx.from || !isGroup(ctx)) return;
      
      const chatId = ctx.chat.id;
      
      // Language rule: no Persian / Arabic script
      if (logic.hasPersianArabic(ctx.message.text)) {
        try {
          await ctx.deleteMessage();
        } catch (e) {
          await notifyAdmin(bot, adminId,
            `Could not delete Persian message in chat ${chatId}. Give the bot "Delete messages" permission.`);
        }
        await ctx.reply('Persisch ist nicht erlaubt');
        return;
      }
      
      await db.registerGroup(env.DB, chatId, ctx.chat.title);
      await db.addMember(
        env.DB,
        chatId,
        ctx.from.id,
        ctx.from.username || ctx.from.first_name,
        logic.todayTehran()
      );
      
      const result = logic.classifyMessage(ctx.message.text);
      console.log(chatId, ctx.from.id, result);
      
      if (result === 'ignore') return;
      
      const reply = (t) => ctx.reply(t, {
        reply_parameters: { message_id: ctx.message.message_id }
      });
      
      if (result === 'short') {
        await reply('⚠️ Report too short. Minimum is 300 characters, yours has ' +
          ctx.message.text.length + '.');
        return;
      }
      
      const since = DateTime.now()
        .setZone(logic.TEHRAN)
        .minus({ days: 30 })
        .toISODate();
      
      const hash = logic.textHash(ctx.message.text);
      
      if (await db.isCopy(env.DB, chatId, hash, since)) {
        await reply('❌ Rejected: this text matches a report already submitted.');
        return;
      }
      
      const saved = await db.saveReport(
        env.DB,
        chatId,
        ctx.from.id,
        logic.todayTehran(),
        ctx.message.text,
        hash,
        new Date().toISOString()
      );
      
      if (saved) {
        await reply('✅ Report registered for ' + logic.todayTehran() + '.');
      } else {
        await reply('ℹ️ You already have a report for today.');
      }
    });
    
    bot.catch((err) => console.error('Bot error:', err.error ?? err));

    // Handle webhook
    return webhookCallback(bot, 'cloudflare-mod')(request);
  },
  
  async scheduled(event, env, ctx) {
    const bot = new Bot(env.BOT_TOKEN);
    
    // Post daily reports
    await postDailyReport(bot, env.DB);
    
    // Cleanup old reports
    await cleanupOldReports(env.DB);
  }
};
