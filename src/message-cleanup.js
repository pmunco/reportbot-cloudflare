import * as db from './db.js';

/** Delete a batch of scheduled messages. Failed deletions are not retried forever:
 * a message may already be gone, too old, or no longer deletable by the bot.
 */
async function deleteRows(bot, database, rows) {
  for (const row of rows || []) {
    try {
      await bot.api.deleteMessage(Number(row.chat_id), Number(row.message_id));
    } catch (e) {
      // Telegram's "message to delete not found" and permission errors are terminal
      // for this cleanup record; do not let stale rows accumulate indefinitely.
    }
    await db.deleteMessageDeletion(database, row.id).catch(() => {});
  }
}

export async function cleanupChatMessages(bot, database, chatId, includeNextAction = false, now = Math.floor(Date.now() / 1000)) {
  if (!Number.isSafeInteger(Number(chatId))) return 0;
  const rows = await db.getMessageDeletionsForChat(database, chatId, now, includeNextAction, 100);
  await deleteRows(bot, database, rows);
  return rows.length;
}

export async function cleanupDueMessages(bot, database, now = Math.floor(Date.now() / 1000), limit = 200) {
  const rows = await db.getDueMessageDeletions(database, now, limit);
  await deleteRows(bot, database, rows);
  return rows.length;
}
