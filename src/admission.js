import * as db from './db.js';
import { EXCL, isAdminId, kickUser, nowSec, notifyAdmins, cooldownDays } from './seats.js';
import { todayTehran } from './logic.js';
import { hasCurrentConsent, RULES_VERSION } from './consent.js';

const pendingKey = id => `pending_join_${id}`;
const registered = (DB, chat, user) => DB.prepare('SELECT 1 FROM members WHERE chat_id=? AND user_id=?').bind(chat,user).first();

export async function allowedActivity(env, chat, user) {
  if (await db.isGroupMemberBanned(env.DB,chat,user)) return false;
  const lg = await db.getLevelGroup(env.DB,chat);
  if (!lg || isAdminId(env,user) || await registered(env.DB,chat,user)) return true;
  return lg.level === EXCL && !await db.groupLocked(env.DB,chat);
}

async function reject(bot, env, chat, id, permanent) {
  await db.delState(env.DB, chat, pendingKey(id));
  await db.removeMember(env.DB,chat,id);
  try {
    if (permanent) await bot.api.banChatMember(chat,id);
    else await kickUser(bot,chat,id);
  } catch {
    await notifyAdmins(bot, env, `⚠️ Check user ${id} in group ${chat}. Telegram could not remove this unverified join.`);
  }
  await db.logEvent(env.DB, permanent ? 'ban_rejoin_blocked' : 'kick_uninvited', chat, id);
  return 'rejected';
}

// The used invitation, membership, level, queue and cleanup record commit together.
// A failed or competing claim cannot advance the other writes.
async function commitInvite(env, chat, user, group, link) {
  const { DB } = env;
  const now = nowSec(), id = user.id;
  const token = 'joining:' + crypto.randomUUID();
  const claimed = 'EXISTS (SELECT 1 FROM invites WHERE link=? AND status=?)';
  const results = await DB.batch([
    DB.prepare(`UPDATE invites SET status=? WHERE link=? AND status='active' AND user_id=? AND chat_id=?
      AND level=? AND expires_at>? AND NOT EXISTS(SELECT 1 FROM group_locks l WHERE l.chat_id=invites.chat_id AND l.locked=1) AND EXISTS (SELECT 1 FROM level_groups WHERE chat_id=? AND level=?)
      AND EXISTS (SELECT 1 FROM users WHERE user_id=? AND rules_ok=1 AND consent_version=? AND consent_withdrawn_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM bot_access_bans WHERE user_id=? AND is_active=1)
      AND NOT EXISTS (SELECT 1 FROM group_bans WHERE user_id=? AND chat_id=? AND is_active=1)`)
      .bind(token,link,id,chat,group.level,now,chat,group.level,id,RULES_VERSION,id,id,chat),
    DB.prepare(`INSERT OR REPLACE INTO bot_state(chat_id,key,value)
      SELECT m.chat_id,?,? FROM members m JOIN level_groups g ON m.chat_id=g.chat_id
      WHERE m.user_id=? AND m.chat_id<>? AND g.level<>'EXCL' AND g.level<>? AND ${claimed}`)
      .bind(`departure_${id}`,String(chat),id,chat,group.level,link,token),
    DB.prepare(`INSERT OR IGNORE INTO members (chat_id,user_id,username,joined_at,first_name,last_seen_at)
      SELECT ?,?,?,?,?,? WHERE ${claimed}`).bind(chat,id,user.username || user.first_name || String(id),todayTehran(),user.first_name || null,now,link,token),
    DB.prepare(`UPDATE users SET last_level_change=CASE WHEN level IS NOT NULL AND level<>? THEN ? ELSE last_level_change END,
      level=? WHERE user_id=? AND ${claimed}`).bind(group.level,now,group.level,id,link,token),
    DB.prepare(`DELETE FROM queue WHERE user_id=? AND ${claimed}`).bind(id,link,token),
    DB.prepare(`DELETE FROM bot_state WHERE chat_id=? AND key=? AND ${claimed}`).bind(chat,pendingKey(id),link,token),
    DB.prepare("UPDATE invites SET status='used' WHERE link=? AND status=?").bind(link,token),
  ]);
  return !!results[0].meta.changes;
}

export async function finishDepartures(bot, env, onlyUser = null) {
  const { DB } = env;
  const rows = await DB.prepare("SELECT * FROM bot_state WHERE key GLOB 'departure_[0-9]*' AND (? IS NULL OR key=?) LIMIT 6")
    .bind(onlyUser,`departure_${onlyUser}`).all();
  for (const row of rows.results) {
    const id = Number(row.key.slice(10)), chat = row.chat_id;
    const dest = Number(row.value);
    const group = await db.getLevelGroup(DB,chat);
    if (group && group.level !== EXCL && await registered(DB, dest, id) && !isAdminId(env,id)
        && !await db.isGroupMemberBanned(DB,chat,id) && !await db.isBotAccessBanned(DB,id)) {
      try {
        const member = await bot.api.getChatMember(chat,id);
        if (['administrator','creator'].includes(member.status)) continue;
        if (member.status === 'kicked') await bot.api.unbanChatMember(chat,id,{ only_if_banned:true });
        else if (member.status !== 'left') await kickUser(bot,chat,id);
        await db.removeMember(DB,chat,id);
      } catch (e) {
        console.error('Old level cleanup will retry',chat,id,e.description || e.message);
        continue;
      }
    }
    await DB.prepare('DELETE FROM bot_state WHERE chat_id=? AND key=? AND value=?').bind(chat,row.key,row.value).run();
  }
}

export async function admit(bot, env, chat, user, link) {
  const { DB } = env;
  const id = user.id;
  const group = await db.getLevelGroup(DB,chat.id);
  if (await db.isBotAccessBanned(DB,id) || await db.isGroupMemberBanned(DB,chat.id,id)) {
    return reject(bot,env,chat.id,id,true);
  }
  if (group && !isAdminId(env,id) && await db.groupLocked(DB,chat.id)) {
    if (await registered(DB,chat.id,id)) return 'duplicate';
    return reject(bot,env,chat.id,id,false);
  }
  const personal = group && group.level !== EXCL && !isAdminId(env,id);
  if (personal) {
    const inv = link && await db.getInvite(DB,link);
    if (inv?.status === 'used' && inv.user_id === id && inv.chat_id === chat.id &&
        await registered(DB,chat.id,id)) return 'duplicate';
    if (!inv || inv.status !== 'active' || inv.user_id !== id || inv.chat_id !== chat.id ||
        inv.level !== group.level || inv.expires_at <= nowSec() || await cooldownDays(env,id)) {
      return reject(bot,env,chat.id,id,false);
    }
  }
  const profile = await db.getUser(DB,id);
  if (!hasCurrentConsent(profile)) {
    if (personal) await db.setState(DB,chat.id,pendingKey(id),link);
    return 'consent';
  }
  await db.registerGroup(DB,chat.id,chat.title || String(chat.id));
  if (personal) {
    if (!await commitInvite(env, chat.id, user, group, link)) return 'conflict';
    await bot.api.revokeChatInviteLink(chat.id,link).catch(() => {});
    await finishDepartures(bot,env,id);
  } else {
    await db.addMember(DB,chat.id,id,user.username || user.first_name || String(id),todayTehran(),user.first_name || null);
  }
  await db.delState(DB,chat.id,`consent_join_prompt_${id}`);
  return 'joined';
}

export async function resumeJoins(bot,env,user) {
  const rows = await env.DB.prepare('SELECT chat_id,value FROM bot_state WHERE key=?').bind(pendingKey(user.id)).all();
  for (const row of rows.results) {
    const chat = row.chat_id;
    const member = await bot.api.getChatMember(chat,user.id);
    if (['member','administrator','creator'].includes(member.status) || member.is_member === true) {
      if (!await db.getLevelGroup(env.DB,chat)) continue;
      await admit(bot,env,await bot.api.getChat(chat),user,row.value);
    } else await db.delState(env.DB,chat,pendingKey(user.id));
  }
}
