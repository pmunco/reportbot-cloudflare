import * as db from './db.js';

/**
 * Sends a message and deletes the bot's previous message of the same kind in
 * that chat, so only the newest one stays. `sendFn` returns a Message or an
 * array of Messages. Deleting is best-effort (Telegram only allows 48 h).
 */
export async function replaceMessage(api, DB, chatId, key, sendFn) {
  const stateKey = `last_${key}`;
  const prev = await db.getState(DB, chatId, stateKey);
  const sent = await sendFn();
  const list = Array.isArray(sent) ? sent : [sent];
  const ids = list.map((m) => m?.message_id).filter(Boolean);
  await Promise.all([
    ...(prev ? prev.split(',').map(Number).filter(Number.isFinite).map((id) => api.deleteMessage(chatId, id).catch(() => {})) : []),
    ids.length ? db.setState(DB, chatId, stateKey, ids.join(',')) : null,
  ]);
  return sent;
}
