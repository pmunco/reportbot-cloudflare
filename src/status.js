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


/** Delete only bot-owned daily-status messages left in a chat that is not a group. */
async function clearInvalidChatStatus(bot, database, chatId) {
  const [idsRaw, legacyRaw] = await Promise.all([
    db.getState(database, chatId, 'daily_status_ids'),
    db.getState(database, chatId, 'last_status'),
  ]);
  let ids = [];
  try { ids = JSON.parse(idsRaw || '[]').map(Number).filter(Number.isSafeInteger); } catch {}
  const legacyIds = String(legacyRaw || '').split(',').map(Number).filter(Number.isSafeInteger);
  const allIds = [...new Set([...ids, ...legacyIds])];
  if (ids.length) await bot.api.unpinChatMessage(chatId, ids[0]).catch(() => {});
  const results = await Promise.all(allIds.map(async messageId => {
    try { await bot.api.deleteMessage(chatId, messageId); return { messageId, deleted: true }; }
    catch (error) {
      console.warn(`Could not remove stale daily status ${messageId} from invalid chat ${chatId}:`, error?.description || error);
      return { messageId, deleted: false };
    }
  }));
  const remaining = results.filter(result => !result.deleted).map(result => result.messageId);
  if (remaining.length) {
    // Keep failed IDs so the announcement-channel cleanup can retry next day.
    await db.setState(database, chatId, 'daily_status_ids', JSON.stringify(remaining));
    await db.setState(database, chatId, 'last_status', remaining.join(','));
  } else {
    await Promise.all([
      db.delState(database, chatId, 'daily_status_ids'),
      db.delState(database, chatId, 'daily_status_date'),
      db.delState(database, chatId, 'last_status'),
    ]);
  }
}

/**
 * Publish the midnight grid only to registered study groups.
 * Telegram's chat type is checked before any outbound report is sent so a channel
 * accidentally present in old membership data can never receive a report.
 */
export async function postDailyReports(bot, database, announcementChatRef = null) {
  let announcementChat = null;
  if (announcementChatRef !== null && announcementChatRef !== undefined && String(announcementChatRef).trim()) {
    try {
      announcementChat = await bot.api.getChat(announcementChatRef);
    } catch (e) {
      const numeric = Number(announcementChatRef);
      if (Number.isSafeInteger(numeric) && numeric !== 0) announcementChat = { id: numeric };
      else console.warn('Could not resolve announcements channel while preparing daily reports:', e?.description || e?.message || e);
    }
  }

  const announcementId = Number(announcementChat?.id || 0);
  const announcementIsChannel = announcementChat?.type === 'channel';
  if (announcementId && announcementIsChannel) {
    // Remove the stale bot-generated channel grid as well as the subscriber rows
    // collected by the old chat_member handler. Historical reports/excuses remain.
    await clearInvalidChatStatus(bot, database, announcementId);
    await db.removeGroupRegistration(database, announcementId);
  }

  const sent = [];
  for (const group of await db.getDailyReportGroups(database)) {
    const chatId = Number(group.chat_id);
    if (!Number.isSafeInteger(chatId) || (announcementId && chatId === announcementId)) {
      if (Number.isSafeInteger(chatId) && chatId === announcementId && announcementIsChannel) {
        await db.removeGroupRegistration(database, chatId);
      }
      continue;
    }

    let chat;
    try {
      chat = await bot.api.getChat(chatId);
    } catch (e) {
      console.warn(`Skipping daily status for unverified chat ${chatId}:`, e?.description || e?.message || e);
      continue;
    }

    if (!['group', 'supergroup'].includes(chat?.type)) {
      console.warn(`Skipping daily status for non-group chat ${chatId} (${chat?.type || 'unknown'}).`);
      await clearInvalidChatStatus(bot, database, chatId);
      await db.removeGroupRegistration(database, chatId);
      continue;
    }

    try {
      await refreshDailyStatus(bot, database, chatId, { forceNew: true });
      sent.push(chatId);
      await db.logAnalyticsEvent(database, 'daily_status_published', {
        chatId,
        properties: { level: group.level || null, report_date: logic.todayTehran() },
      }).catch(e => console.warn('daily status analytics log failed', e?.message || e));
    } catch (e) {
      console.error(`Daily status failed for chat ${chatId}:`, e);
    }
  }
  return sent;
}
