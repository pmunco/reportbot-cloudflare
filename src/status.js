import * as db from './db.js';
import * as logic from './logic.js';

export async function buildDailyStatusText(database, chatId, date = logic.todayTehran()) {
  const since = logic.lastDays(date)[0];
  const [members, reports, excuses] = await Promise.all([
    db.getActiveMembers(database, chatId),
    db.getReportsSince(database, chatId, since),
    db.getExcusesSince(database, chatId, since),
  ]);
  return logic.formatReport(logic.buildGrid(members, reports, excuses, date, date), date);
}

/**
 * Keep one current-day status report per group. It is pinned once, edited after
 * reports/excuses, and replaced (un-pinned + deleted) at the next Tehran day.
 */
export async function refreshDailyStatus(bot, database, chatId, options = {}) {
  const date = options.date || logic.todayTehran();
  const forceNew = options.forceNew === true;
  const [storedDate, storedIdsRaw, legacyIdsRaw, text] = await Promise.all([
    db.getState(database, chatId, 'daily_status_date'),
    db.getState(database, chatId, 'daily_status_ids'),
    db.getState(database, chatId, 'last_status'),
    buildDailyStatusText(database, chatId, date),
  ]);
  let oldIds = [];
  try { oldIds = JSON.parse(storedIdsRaw || '[]').map(Number).filter(Number.isSafeInteger); } catch {}
  const legacyIds = String(legacyIdsRaw || '').split(',').map(Number).filter(Number.isSafeInteger);
  const parts = logic.splitMessage(text, 3800);
  const replace = forceNew || storedDate !== date || oldIds.length === 0;

  const removeOld = async () => {
    if (oldIds.length) {
      try { await bot.api.unpinChatMessage(chatId, oldIds[0]); } catch {}
    }
    const allOldIds = [...new Set([...oldIds, ...legacyIds])];
    if (allOldIds.length) await Promise.all(allOldIds.map(id => bot.api.deleteMessage(chatId, id).catch(() => {})));
    if (legacyIds.length) await db.delState(database, chatId, 'last_status');
  };
  const sendNew = async () => {
    const sent = [];
    for (const part of parts) {
      sent.push(await bot.api.sendMessage(chatId, part, {
        parse_mode: 'HTML', disable_web_page_preview: true,
      }));
    }
    const ids = sent.map(m => m.message_id).filter(Number.isSafeInteger);
    await Promise.all([
      db.setState(database, chatId, 'daily_status_date', date),
      db.setState(database, chatId, 'daily_status_ids', JSON.stringify(ids)),
    ]);
    if (ids.length) {
      try {
        await bot.api.pinChatMessage(chatId, ids[0], { disable_notification: true });
      } catch (e) {
        console.warn(`Could not pin daily status in ${chatId}; check Pin messages permission:`, e?.description || e);
      }
    }
    return ids;
  };

  if (replace) {
    await removeOld();
    return sendNew();
  }

  // Same day: edit the existing pinned message(s) in place.
  if (oldIds.length === parts.length) {
    try {
      for (let i = 0; i < parts.length; i++) {
        try {
          await bot.api.editMessageText(chatId, oldIds[i], parts[i], {
            parse_mode: 'HTML', disable_web_page_preview: true,
          });
        } catch (e) {
          const message = String(e?.description || e?.message || e);
          if (!/message is not modified/i.test(message)) throw e;
        }
      }
      return oldIds;
    } catch (e) {
      const message = String(e?.description || e?.message || e);
      console.warn(`Could not edit daily status in ${chatId}; replacing it:`, message);
    }
  }

  await removeOld();
  return sendNew();
}
