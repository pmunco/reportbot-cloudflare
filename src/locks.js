import { InlineKeyboard } from 'grammy';
import * as db from './db.js';
import * as seats from './seats.js';

export async function setLock(bot, env, chat, userId, locked) {
  if (!seats.isAdminId(env,userId)) return false;
  const { DB } = env;
  const group = await db.getLevelGroup(DB,chat);
  if (!group) return false;
  const ts = seats.nowSec();
  const statements = [
    DB.prepare(`INSERT INTO group_locks(chat_id,locked,changed_by,changed_at) VALUES(?,?,?,?)
      ON CONFLICT(chat_id) DO UPDATE SET locked=excluded.locked, changed_by=excluded.changed_by, changed_at=excluded.changed_at`)
      .bind(chat,locked?1:0,userId,ts),
    DB.prepare('INSERT INTO events(ts,type,chat_id,user_id) VALUES(?,?,?,?)')
      .bind(ts,locked?'group_locked':'group_unlocked',chat,userId),
  ];
  if (locked) {
    // Restore waiting positions before invalidating outstanding links. Do not remove members.
    statements.push(
      DB.prepare(`INSERT OR IGNORE INTO queue(user_id,level,joined_at)
        SELECT i.user_id,i.level,i.expires_at-? FROM invites i WHERE i.chat_id=? AND i.status='active'
        AND i.expires_at>? AND NOT EXISTS(SELECT 1 FROM members m WHERE m.chat_id=i.chat_id AND m.user_id=i.user_id)
        AND NOT EXISTS(SELECT 1 FROM bot_access_bans b WHERE b.user_id=i.user_id AND b.is_active=1)`)
        .bind(seats.LINK_TTL,chat,ts),
      DB.prepare("UPDATE invites SET status='locked' WHERE chat_id=? AND status='active'").bind(chat),
      DB.prepare("DELETE FROM bot_state WHERE chat_id=? AND key GLOB 'pending_join_*'").bind(chat),
    );
  }
  await DB.batch(statements);
  if (locked) {
    const links = await DB.prepare("SELECT link FROM invites WHERE chat_id=? AND status='locked' AND expires_at>? LIMIT 20").bind(chat,ts).all();
    for (const {link} of links.results) {
      try {
        await bot.api.revokeChatInviteLink(chat,link);
        await db.setInviteStatus(DB,link,'revoked');
      } catch { /* The join handler also enforces the lock and the local link status. */ }
    }
  }
  return true;
}

export function registerLocks(bot,env) {
  const panel = async ctx => {
    const kb=new InlineKeyboard();
    const groups=await db.getAllLevelGroups(env.DB);
    for(const g of groups) {
      const locked=await db.groupLocked(env.DB,g.chat_id);
      kb.text(`${locked?'🔓 Unlock':'🔒 Lock'} · ${g.level} · ${g.title || g.chat_id}`.slice(0,63),
        `locks:${locked?'open':'close'}:${g.chat_id}`).row();
    }
    kb.text('⬅️ Admin panel','a:menu');
    const text='Group admission\nLocking stops new joins and returns unused invites to the queue. Existing members and daily topics stay unchanged.';
    if (!ctx.callbackQuery) return ctx.reply(text,{reply_markup:kb});
    return ctx.editMessageText(text,{reply_markup:kb}).catch(()=>{});
  };
  bot.callbackQuery(/^locks(?::(open|close):(-?\d+))?$/,async ctx=>{
    await ctx.answerCallbackQuery().catch(()=>{});
    if (ctx.chat?.type!=='private'||!seats.isAdminId(env,ctx.from.id)) return;
    if(ctx.match[1]) await setLock(bot,env,Number(ctx.match[2]),ctx.from.id,ctx.match[1]==='close');
    return panel(ctx);
  });
  for (const command of ['lockgroup','unlockgroup']) {
    bot.command(command,async ctx=>{
      if(!seats.isAdminId(env,ctx.from?.id)) return;
      if(ctx.chat.type==='private') return panel(ctx);
      const locked=command==='lockgroup';
      if(!await setLock(bot,env,ctx.chat.id,ctx.from.id,locked)) return ctx.reply('Group not registered.');
      return ctx.reply(locked?'🔒 New admissions paused.':'🔓 New admissions resumed.');
    });
  }
}
