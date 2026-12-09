import { InlineKeyboard } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as seats from './seats.js';
import { t, helpText, LANGS, AI_PROMPT } from './i18n.js';

const { LEVELS, levelLabel } = seats;

const escHtml = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SUPPORT_WINDOW = 1800;   // seconds a user has to type the support message
const REPLY_WINDOW = 900;      // seconds an admin has to type a reply

/** Send the AI prompt (intro + copyable block). Throws if the user can't be messaged. */
export async function sendPrompt(api, chatId, lang) {
  await api.sendMessage(chatId, t(lang, 'prompt_intro'));
  await api.sendMessage(chatId, `<pre>${escHtml(AI_PROMPT)}</pre>`, { parse_mode: 'HTML' });
}

export function registerPrivate(bot, env) {
  const isAdmin = (id) => seats.isAdminId(env, id);

  // ---------- helpers ----------
  async function getUser(ctx) {
    const f = ctx.from;
    await db.upsertUser(env.DB, f.id, f.username || null, f.first_name || null);
    return await db.getUser(env.DB, f.id);
  }

  async function show(ctx, text, kb, extra = {}) {
    const opts = { reply_markup: kb, ...extra };
    try {
      if (ctx.callbackQuery) await ctx.editMessageText(text, opts);
      else await ctx.reply(text, opts);
    } catch (e) {
      if (String(e.description || e).includes('not modified')) return;
      await ctx.reply(text, opts).catch((err) => console.error('show failed', err));
    }
  }

  const backKb = (lang) => new InlineKeyboard().text(t(lang, 'b_back'), 'menu');

  function showLang(ctx) {
    const kb = new InlineKeyboard();
    for (const [code, name] of Object.entries(LANGS)) kb.text(name, `lang:${code}`);
    return show(ctx, t('en', 'pick_lang'), kb);
  }

  function showRules(ctx, user, withAccept) {
    const kb = new InlineKeyboard();
    if (withAccept) kb.text(t(user.lang, 'rules_btn'), 'rules:ok');
    else kb.text(t(user.lang, 'b_back'), 'menu');
    return show(ctx, t(user.lang, 'rules'), kb);
  }

  function showMenu(ctx, user) {
    const lang = user.lang;
    const kb = new InlineKeyboard();
    if (user.level) kb.text(t(lang, 'b_change'), 'chg');
    else kb.text(t(lang, 'b_level'), 'lvl');
    kb.text(t(lang, 'b_queue'), 'qpos').row();
    kb.text(t(lang, 'b_streak'), 'streak').text(t(lang, 'b_lb'), 'lb').row();
    kb.text(t(lang, 'b_rem', { state: t(lang, user.reminders ? 'on' : 'off') }), 'rem')
      .text(t(lang, 'b_lang'), 'langmenu').row();
    kb.text(t(lang, 'b_prompt'), 'prompt').text(t(lang, 'b_support'), 'sup').row();
    kb.text(t(lang, 'b_rules'), 'rules').text(t(lang, 'b_help'), 'help').row();
    if (isAdmin(ctx.from.id)) kb.text('🛠 Admin panel', 'a:menu').row();
    return show(ctx, t(lang, 'menu'), kb);
  }

  // Returns the user when language + rules are done, otherwise starts onboarding and returns null
  async function gate(ctx) {
    const user = await getUser(ctx);
    if (!user.lang) { await showLang(ctx); return null; }
    if (!user.rules_ok) { await showRules(ctx, user, true); return null; }
    return user;
  }

  const guarded = (fn) => async (ctx) => {
    await ctx.answerCallbackQuery?.().catch(() => {});
    const user = await gate(ctx);
    if (!user) return;
    return fn(ctx, user, user.lang);
  };

  function levelKb(prefix) {
    const kb = new InlineKeyboard();
    for (const [k, label] of Object.entries(LEVELS)) kb.text(label, `${prefix}:${k}`);
    return kb;
  }

  async function reportSeatResult(ctx, lang, res) {
    if (res.status === 'cooldown') return show(ctx, t(lang, 'cooldown', { days: res.days }), backKb(lang));
    if (res.status === 'invited') return show(ctx, t(lang, 'invite_sent'), backKb(lang));
    if (res.status === 'member') return show(ctx, t(lang, 'already_member', { level: levelLabel(res.level) }), backKb(lang));
    if (res.status === 'queued') {
      const key = res.already ? 'already_queued' : 'queued';
      return show(ctx, t(lang, key, { level: levelLabel(res.level), pos: res.pos }), backKb(lang));
    }
  }

  // ---------- onboarding ----------
  bot.chatType('private').command('start', async (ctx) => {
    const user = await getUser(ctx);
    if (!user.lang) return showLang(ctx);
    if (!user.rules_ok) return showRules(ctx, user, true);
    return showMenu(ctx, user);
  });

  bot.chatType('private').command('panel', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return;
    return showAdminMenu(ctx);
  });

  bot.callbackQuery(/^lang:(fa|en|de)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await getUser(ctx);
    await db.updateUser(env.DB, ctx.from.id, { lang: ctx.match[1] });
    const user = await db.getUser(env.DB, ctx.from.id);
    if (!user.rules_ok) return showRules(ctx, user, true);
    return showMenu(ctx, user);
  });

  bot.callbackQuery('rules:ok', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    if (!user.lang) return showLang(ctx);
    await db.updateUser(env.DB, ctx.from.id, { rules_ok: 1 });
    return showMenu(ctx, { ...user, rules_ok: 1 });
  });

  bot.callbackQuery('langmenu', async (ctx) => { await ctx.answerCallbackQuery().catch(() => {}); await getUser(ctx); return showLang(ctx); });
  bot.callbackQuery('menu', guarded((ctx, user) => showMenu(ctx, user)));
  bot.callbackQuery('rules', guarded((ctx, user) => showRules(ctx, user, false)));
  bot.callbackQuery('help', guarded((ctx, user, lang) => show(ctx, helpText(lang), backKb(lang))));

  // ---------- level choice ----------
  bot.callbackQuery('lvl', guarded(async (ctx, user, lang) => {
    const cd = await seats.cooldownDays(env, user.user_id);
    if (cd) return show(ctx, t(lang, 'cooldown', { days: cd }), backKb(lang));
    return show(ctx, t(lang, 'pick_level'), levelKb('lvl'));
  }));

  bot.callbackQuery(/^lvl:(A2|B1|B2C1)$/, guarded(async (ctx, user, lang) => {
    if (user.level) return showMenu(ctx, user);   // already has a level -> must use "change"
    const cd = await seats.cooldownDays(env, user.user_id);
    if (cd) return show(ctx, t(lang, 'cooldown', { days: cd }), backKb(lang));
    const level = ctx.match[1];
    await db.updateUser(env.DB, user.user_id, { level });
    const res = await seats.requestSeat(bot, env, user.user_id, level);
    return reportSeatResult(ctx, lang, res);
  }));

  // ---------- level change (once a week) ----------
  bot.callbackQuery('chg', guarded(async (ctx, user, lang) => {
    if (!user.level) return show(ctx, t(lang, 'change_no_level'), backKb(lang));
    const wait = user.last_level_change + seats.WEEK - seats.nowSec();
    if (wait > 0) {
      return show(ctx, t(lang, 'change_wait', { days: Math.ceil(wait / 86400) }), backKb(lang));
    }
    return show(ctx, t(lang, 'pick_new_level'), levelKb('chg'));
  }));

  bot.callbackQuery(/^chg:(A2|B1|B2C1)$/, guarded(async (ctx, user, lang) => {
    const level = ctx.match[1];
    if (!user.level) return show(ctx, t(lang, 'change_no_level'), backKb(lang));
    const wait = user.last_level_change + seats.WEEK - seats.nowSec();
    if (wait > 0) return show(ctx, t(lang, 'change_wait', { days: Math.ceil(wait / 86400) }), backKb(lang));
    if (level === user.level) return show(ctx, t(lang, 'change_same'), backKb(lang));

    await seats.cancelUserSeat(bot, env, user.user_id);
    await db.updateUser(env.DB, user.user_id, { level, last_level_change: seats.nowSec() });
    // the old level may now have a free seat
    seats.fillSeats(bot, env, user.level).catch((e) => console.error(e));
    const res = await seats.requestSeat(bot, env, user.user_id, level);
    if (res.status === 'invited' || res.status === 'queued') {
      await ctx.reply(t(lang, 'level_changed', { level: levelLabel(level) })).catch(() => {});
    }
    return reportSeatResult(ctx, lang, res);
  }));

  // ---------- queue / streak / leaderboard / reminders ----------
  bot.callbackQuery('qpos', guarded(async (ctx, user, lang) => {
    const q = await db.getQueueRow(env.DB, user.user_id);
    if (!q) return show(ctx, t(lang, 'queue_none'), backKb(lang));
    const pos = await db.queuePosition(env.DB, user.user_id);
    return show(ctx, t(lang, 'already_queued', { level: levelLabel(q.level), pos }), backKb(lang));
  }));

  async function groupStats(userId) {
    const groups = await db.getUserGroups(env.DB, userId);
    if (!groups.length) return null;
    const g = groups[0];
    const today = logic.todayTehran();
    const since = DateTime.fromISO(today).minus({ days: 120 }).toISODate();
    const reports = await db.getReportsSince(env.DB, g.chat_id, since);
    const excuses = await db.getExcusesSince(env.DB, g.chat_id, since);
    return { g, today, reports, excuses };
  }

  bot.callbackQuery('streak', guarded(async (ctx, user, lang) => {
    const s = await groupStats(user.user_id);
    if (!s) return show(ctx, t(lang, 'not_in_group'), backKb(lang));
    const r = logic.streakFor(user.user_id, s.reports, s.excuses, s.today);
    return show(ctx, t(lang, 'streak', { n: r.streak, w: r.week }), backKb(lang));
  }));

  bot.callbackQuery('lb', guarded(async (ctx, user, lang) => {
    const s = await groupStats(user.user_id);
    if (!s) return show(ctx, t(lang, 'not_in_group'), backKb(lang));
    const members = await db.getActiveMembers(env.DB, s.g.chat_id);
    const rows = logic.buildLeaderboard(members, s.reports, s.excuses, s.today).slice(0, 10);
    const medals = ['🥇', '🥈', '🥉'];
    const lines = rows.map((r, i) =>
      `${medals[i] || `${i + 1}.`} ${r.username || r.user_id} — 🔥${r.streak} · ${r.week}/7`);
    return show(ctx, `${t(lang, 'lb_title')} (${levelLabel(s.g.level)})\n${t(lang, 'lb_hint')}\n\n${lines.join('\n')}`, backKb(lang));
  }));

  bot.callbackQuery('rem', guarded(async (ctx, user) => {
    const reminders = user.reminders ? 0 : 1;
    await db.updateUser(env.DB, user.user_id, { reminders });
    return showMenu(ctx, { ...user, reminders });
  }));

  // ---------- /prompt (works everywhere) ----------
  bot.command('prompt', async (ctx) => {
    if (!ctx.from) return;
    const u = await db.getUser(env.DB, ctx.from.id);
    const isPrivate = ctx.chat.type === 'private';
    const lang = u?.lang || (isPrivate ? 'en' : 'de');
    if (isPrivate) return sendPrompt(ctx.api, ctx.chat.id, lang);
    try {
      await sendPrompt(ctx.api, ctx.from.id, lang);
      await ctx.reply(t(lang, 'prompt_dm_ok'));
    } catch {
      await ctx.reply(t(lang, 'prompt_dm_fail', { bot: ctx.me.username }));
    }
  });

  bot.callbackQuery('prompt', guarded((ctx, user, lang) => sendPrompt(ctx.api, ctx.from.id, lang)));

  // ---------- contact admin (support inbox) ----------
  async function askSupport(ctx, user, lang) {
    await db.setState(env.DB, 0, `support_${user.user_id}`, String(seats.nowSec()));
    const kb = new InlineKeyboard().text(t(lang, 'b_cancel'), 'sup:cancel');
    return show(ctx, t(lang, 'sup_ask'), kb);
  }

  bot.chatType('private').command('support', async (ctx) => {
    const user = await gate(ctx);
    if (user) return askSupport(ctx, user, user.lang);
  });
  bot.callbackQuery('sup', guarded(askSupport));
  bot.callbackQuery('sup:cancel', guarded(async (ctx, user) => {
    await db.delState(env.DB, 0, `support_${user.user_id}`);
    return showMenu(ctx, user);
  }));

  async function deliverSupport(ctx, user, lang, text) {
    await db.delState(env.DB, 0, `support_${user.user_id}`);
    const recent = await db.countRecentSupport(env.DB, user.user_id, seats.nowSec() - 3600);
    if (recent >= 5) return ctx.reply(t(lang, 'sup_limit'), { reply_markup: backKb(lang) });

    const body = text.slice(0, 3500);
    const id = await db.addSupportMessage(env.DB, user, body, seats.nowSec());
    await ctx.reply(t(lang, 'sup_sent'), { reply_markup: backKb(lang) });

    const who = `${user.first_name || ''} ${user.username ? '@' + user.username : ''}`.trim() || 'user';
    const kb = new InlineKeyboard()
      .text('💬 Reply', `a:rp:${id}`).text('✅ Done', `a:dn:${id}`);
    for (const adminId of seats.adminIds(env)) {
      try {
        await bot.api.sendMessage(adminId,
          `📩 New message #${id}\nFrom: ${who} (ID ${user.user_id}, ${lang})\n\n${body}`, { reply_markup: kb });
      } catch (e) { console.error('support notify failed', e); }
    }
  }

  // text in private chat: admin reply -> support message -> menu
  bot.chatType('private').on('message:text', async (ctx) => {
    const text = ctx.message.text;

    if (isAdmin(ctx.from.id) && !text.startsWith('/')) {
      const st = await db.getState(env.DB, 0, `reply_${ctx.from.id}`);
      if (st) {
        const [msgId, ts] = st.split(':').map(Number);
        await db.delState(env.DB, 0, `reply_${ctx.from.id}`);
        if (seats.nowSec() - ts < REPLY_WINDOW) {
          const msg = await db.getSupportMessage(env.DB, msgId);
          if (!msg) return ctx.reply('Message not found.');
          const lang = await db.getLang(env.DB, msg.user_id);
          const kb = new InlineKeyboard().text(t(lang, 'b_reply'), 'sup');
          try {
            await bot.api.sendMessage(msg.user_id, t(lang, 'sup_reply', { text: text.slice(0, 3500) }), { reply_markup: kb });
            await db.setSupportStatus(env.DB, msgId, 'answered');
            return ctx.reply(`✅ Reply sent to ${msg.first_name || msg.user_id}.`,
              { reply_markup: new InlineKeyboard().text('📥 Inbox', 'a:inb') });
          } catch {
            return ctx.reply('❌ Could not deliver (the user blocked the bot).');
          }
        }
      }
    }

    const user = await gate(ctx);
    if (!user) return;

    if (!text.startsWith('/')) {
      const since = Number(await db.getState(env.DB, 0, `support_${user.user_id}`) || 0);
      if (since && seats.nowSec() - since < SUPPORT_WINDOW) {
        return deliverSupport(ctx, user, user.lang, text);
      }
    }
    return showMenu(ctx, user);
  });

  // ======================= ADMIN PANEL (English) =======================
  async function showAdminMenu(ctx) {
    const open = await db.countOpenSupport(env.DB);
    const kb = new InlineKeyboard()
      .text(`📥 Inbox (${open})`, 'a:inb').row()
      .text('📊 Summary', 'a:sum').text('👥 Groups', 'a:grp').row()
      .text('✏️ Character limit', 'a:lim').text('🟡 Excuse member', 'a:exc').row()
      .text('⚠️ Missed-day limit', 'a:miss').text('🔁 Refresh queues', 'a:ref').row()
      .text('⬅️ Back', 'menu');
    return show(ctx, '🛠 Admin panel', kb);
  }

  const aBack = () => new InlineKeyboard().text('⬅️ Admin panel', 'a:menu');
  const gTitle = (g) => `${levelLabel(g.level)} – ${g.title || g.chat_id}`;

  bot.callbackQuery(/^a:/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (ctx.chat?.type !== 'private' || !isAdmin(ctx.from.id)) return;
    const [, act, a, b, c] = ctx.callbackQuery.data.split(':');

    if (act === 'menu') return showAdminMenu(ctx);

    // ---- support inbox ----
    if (act === 'inb') {
      const rows = await db.listOpenSupport(env.DB, 8);
      const kb = new InlineKeyboard();
      for (const r of rows) {
        const who = r.first_name || r.username || r.user_id;
        kb.text(`#${r.id} ${who}: ${r.text.replace(/\s+/g, ' ').slice(0, 24)}`, `a:in:${r.id}`).row();
      }
      kb.text('⬅️ Admin panel', 'a:menu');
      return show(ctx, rows.length ? `📥 Open messages (${await db.countOpenSupport(env.DB)})` : '📥 Inbox is empty 🎉', kb);
    }

    if (act === 'in' || act === 'rp' || act === 'dn') {
      const msg = await db.getSupportMessage(env.DB, Number(a));
      if (!msg) return show(ctx, 'Message not found.', aBack());
      if (act === 'dn') {
        await db.setSupportStatus(env.DB, msg.id, 'done');
        return show(ctx, `✅ #${msg.id} marked as done.`, new InlineKeyboard().text('📥 Inbox', 'a:inb'));
      }
      if (act === 'rp') {
        await db.setState(env.DB, 0, `reply_${ctx.from.id}`, `${msg.id}:${seats.nowSec()}`);
        const kb = new InlineKeyboard().text('✖️ Cancel', 'a:rc');
        return ctx.reply(`✏️ Write your reply to ${msg.first_name || msg.user_id} (#${msg.id}) now:`, { reply_markup: kb });
      }
      const who = `${msg.first_name || ''} ${msg.username ? '@' + msg.username : ''}`.trim() || msg.user_id;
      const kb = new InlineKeyboard()
        .text('💬 Reply', `a:rp:${msg.id}`).text('✅ Done', `a:dn:${msg.id}`).row()
        .text('⬅️ Inbox', 'a:inb');
      return show(ctx, `📩 #${msg.id} · ${who} (ID ${msg.user_id}) · ${msg.status}\n\n${msg.text}`, kb);
    }

    if (act === 'rc') {
      await db.delState(env.DB, 0, `reply_${ctx.from.id}`);
      return show(ctx, 'Cancelled.', new InlineKeyboard().text('📥 Inbox', 'a:inb'));
    }

    if (act === 'sum') return show(ctx, await seats.buildSummary(bot, env), aBack());

    if (act === 'grp') {
      const groups = await db.getAllLevelGroups(env.DB);
      const text = groups.length
        ? groups.map((g) => `• ${gTitle(g)}\n  id ${g.chat_id} · ${g.level === seats.EXCL ? 'no seat limit' : 'max ' + g.capacity}`).join('\n')
        : 'No level groups yet.\nAdd the bot as admin to a group and send /addgroup there.';
      return show(ctx, text, aBack());
    }

    if (act === 'ref') {
      await seats.expireInvites(bot, env);
      for (const l of Object.keys(LEVELS)) await seats.fillSeats(bot, env, l);
      return show(ctx, '🔁 Done.', aBack());
    }

    // ---- character limit ----
    // ---- missed-day limit ----
    if (act === 'miss') {
      const groups = (await db.getAllLevelGroups(env.DB)).filter((g) => g.level !== seats.EXCL);
      if (!groups.length) return show(ctx, 'No level groups yet.', aBack());
      const kb = new InlineKeyboard();
      for (const g of groups) kb.text(gTitle(g).slice(0, 40), `a:mg:${g.chat_id}`).row();
      kb.text('⬅️ Admin panel', 'a:menu');
      return show(ctx, 'Missed-day limit – which group?', kb);
    }

    if (act === 'mg' || act === 'mm') {
      const chatId = Number(a);
      if (act === 'mm') await db.setState(env.DB, chatId, 'max_missed', String(Math.min(15, Math.max(0, Number(b)))));
      const stored = await db.getState(env.DB, chatId, 'max_missed');
      const cur = stored === null ? seats.DEFAULT_MAX_MISSED : Number(stored);
      const kb = new InlineKeyboard();
      if (cur > 0) kb.text('−1', `a:mm:${chatId}:${cur - 1}`);
      if (cur < 15) kb.text('+1', `a:mm:${chatId}:${cur + 1}`);
      kb.row().text('⬅️ Back', 'a:miss');
      return show(ctx,
        cur ? `Members are removed after ${cur} missed report days per month.\n${cur >= 3 ? `(Warnings at ${cur - 2} and ${cur - 1}. ` : '('}Excused days don't count.)`
            : 'Missed-day kicks are OFF for this group.', kb);
    }

    if (act === 'lim' || act === 'exc') {
      const groups = await db.getAllLevelGroups(env.DB);
      if (!groups.length) return show(ctx, 'No level groups yet.', aBack());
      const kb = new InlineKeyboard();
      for (const g of groups) kb.text(gTitle(g).slice(0, 40), act === 'lim' ? `a:lg:${g.chat_id}` : `a:eg:${g.chat_id}:0`).row();
      kb.text('⬅️ Admin panel', 'a:menu');
      return show(ctx, act === 'lim' ? 'Which group?' : 'Excuse a member – which group?', kb);
    }

    if (act === 'lg' || act === 'lm') {
      const chatId = Number(a);
      if (act === 'lm') await db.setCharLimit(env.DB, chatId, Math.min(2000, Math.max(100, Number(b))));
      const cur = await db.getSettings(env.DB, chatId);
      const kb = new InlineKeyboard();
      for (const d of [-100, -50, 50, 100]) kb.text(`${d > 0 ? '+' : ''}${d}`, `a:lm:${chatId}:${cur + d}`);
      kb.row().text('⬅️ Back', 'a:lim');
      return show(ctx, `Minimum report length: ${cur} characters`, kb);
    }

    // ---- excuse ----
    if (act === 'eg') {
      const chatId = Number(a);
      const page = Number(b) || 0;
      const PAGE = 8;
      const total = await db.countMembers(env.DB, chatId);
      const members = await db.getMembersPage(env.DB, chatId, PAGE, page * PAGE);
      const kb = new InlineKeyboard();
      for (const m of members) kb.text(String(m.username || m.user_id).slice(0, 30), `a:ex:${chatId}:${m.user_id}`).row();
      if (page > 0) kb.text('◀️', `a:eg:${chatId}:${page - 1}`);
      if ((page + 1) * PAGE < total) kb.text('▶️', `a:eg:${chatId}:${page + 1}`);
      kb.row().text('⬅️ Back', 'a:exc');
      return show(ctx, members.length ? 'Pick a member:' : 'No known members yet.', kb);
    }

    if (act === 'ex') {
      const kb = new InlineKeyboard()
        .text('Today', `a:ed:${a}:${b}:0`).text('Yesterday', `a:ed:${a}:${b}:1`).row()
        .text('⬅️ Back', `a:eg:${a}:0`);
      return show(ctx, 'Excuse for which day?', kb);
    }

    if (act === 'ed') {
      const date = DateTime.fromISO(logic.todayTehran()).minus({ days: Number(c) }).toISODate();
      await db.addExcuse(env.DB, Number(a), Number(b), date);
      return show(ctx, `🟡 Excused user ${b} for ${date}.`, new InlineKeyboard().text('⬅️ Admin panel', 'a:menu'));
    }
  });
}
