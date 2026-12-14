import { InlineKeyboard } from 'grammy';
import { getUser, setState, getState } from './db.js';
import { isAdminId } from './seats.js';

const eligible = (env,id) => Number.isSafeInteger(id) && id > 0 && !isAdminId(env,id)
  && String(env.TEST_USER_IDS || '').split(',').some(v=>v.trim() === String(id));
const key = admin => 'test_reset_'+admin;

// D1 executes a batch in one transaction. Each write checks the same single-use
// ticket so that duplicate callbacks cannot affect a newly registered account.
async function erase(DB,admin,id,ticket) {
  const ops = [];
  const guard = ' AND EXISTS (SELECT 1 FROM bot_state WHERE chat_id=0 AND key=? AND value=?)';
  const add = (sql,...args)=>ops.push(DB.prepare(sql+guard).bind(...args,key(admin),ticket));
  const ownedQuiz = 'SELECT id FROM report_comprehension_quizzes WHERE author_user_id=? OR report_id IN (SELECT id FROM reports WHERE user_id=?)';
  for (const table of ['report_comprehension_answers','report_comprehension_sessions']) {
    add(`DELETE FROM ${table} WHERE user_id=?`,id);
  }
  // Keep the remaining learners' answers and scores without the source
  // report or its question text. Empty quizzes can simply be removed.
  add(`DELETE FROM report_comprehension_quizzes WHERE id IN (${ownedQuiz})
    AND NOT EXISTS (SELECT 1 FROM report_comprehension_sessions s WHERE s.quiz_id=report_comprehension_quizzes.id)
    AND NOT EXISTS (SELECT 1 FROM report_comprehension_answers a WHERE a.quiz_id=report_comprehension_quizzes.id)`,id,id);
  add(`UPDATE report_comprehension_quizzes SET author_user_id=0,questions_json='[]',status='closed',
    group_message_id=NULL,report_id=-id WHERE id IN (${ownedQuiz})`,id,id);
  add('DELETE FROM flags WHERE (flagger_id=? OR report_id IN (SELECT id FROM reports WHERE user_id=?))',id,id);
  add('DELETE FROM quiz_answers WHERE (user_id=? OR question_id IN (SELECT id FROM quiz_questions WHERE user_id=?))',id,id);
  // Other learners' vocabulary questions hold their own word and choices.
  // Remove only the pointer to a deleted test suggestion.
  add('UPDATE quiz_questions SET suggestion_id=0 WHERE user_id<>? AND suggestion_id IN (SELECT id FROM dictionary_suggestions WHERE user_id=?)',id,id);
  for (const table of ['quiz_questions','members','queue','invites','reports','excuses','events',
    'support_messages','report_drafts','dictionary_suggestions','report_word_batches',
    'ai_support_logs','translation_usage_events','group_bans','analytics_events',
    'bot_access_bans','points_ledger','feedback','users']) {
    add(`DELETE FROM ${table} WHERE user_id=?`,id);
  }
  add('DELETE FROM message_cleanup WHERE chat_id=?',id);
  const names = ['pending_join','departure','consent_join_prompt','consent_withdrawal','cooldown',
    'ai_support','feedback_input','groq_chat','lang_return','translation_lang_return','pending_report_quiz',
    'report_mode','quiz_message','report_preview_messages','report_preview_summary','report_quiz_active',
    'report_words','support'].map(prefix=>prefix+'_'+id);
  add(`DELETE FROM bot_state WHERE (chat_id=? OR key IN (${names.map(()=>'?').join(',')})
    OR (chat_id=0 AND (key GLOB ? OR key GLOB ? OR key GLOB ? OR key GLOB ?)))`,id,...names,
    'rules_pdf_sent_*_'+id,'deployment_user_notice_*_'+id,'group_translate_dictionary_*_'+id,'translation_'+id+'_*');
  add(`UPDATE bot_state SET value=(SELECT json_group_array(json(j.value)) FROM json_each(bot_state.value) j
    WHERE coalesce(CAST(json_extract(j.value,'$.user_id') AS INTEGER),-1)<>?)
    WHERE chat_id=0 AND key IN ('groq_abuse_log','vocab_suggestions_pending','vocab_suggestions_approved')
    AND json_valid(value) AND json_type(value)='array'`,id);
  add(`UPDATE bot_state SET value=(SELECT json_group_array(j.value) FROM json_each(bot_state.value) j WHERE CAST(j.value AS INTEGER)<>?)
    WHERE chat_id=0 AND key='groq_banned_users' AND json_valid(value) AND json_type(value)='array'`,id);
  add(`UPDATE webhook_updates SET payload=NULL WHERE payload IS NOT NULL AND json_valid(payload) AND
    ? IN (json_extract(payload,'$.message.from.id'),json_extract(payload,'$.callback_query.from.id'),
    json_extract(payload,'$.edited_message.from.id'),json_extract(payload,'$.chat_member.new_chat_member.user.id'))`,id);
  ops.push(DB.prepare('DELETE FROM bot_state WHERE chat_id=0 AND key=? AND value=?').bind(key(admin),ticket));
  const result = await DB.batch(ops);
  return result.at(-1).meta.changes === 1;
}

export function registerTestReset(bot,env) {
  const {DB}=env;
  bot.command('clearuserhistory',async ctx=>{
    if(ctx.chat?.type!=='private'||!isAdminId(env,ctx.from.id)) return;
    const input=String(ctx.match||'').trim();
    if(!/^[1-9]\d{0,15}$/.test(input)) return ctx.reply('Use /clearuserhistory ID with one numeric test account ID.');
    const id=Number(input);
    if(!eligible(env,id)) return ctx.reply('Only non-admin accounts listed in TEST_USER_IDS can be reset.');
    const user=await getUser(DB,id);
    if(!user) return ctx.reply('No saved test profile for this ID.');
    const token=crypto.randomUUID();
    await setState(DB,0,key(ctx.from.id),JSON.stringify({id,token,until:Date.now()+120000}));
    return ctx.reply(`Reset test account ${id} (${user.first_name || user.username || 'unnamed'})?\n\nThis permanently clears its D1 profile, consent, history, bans, invitations and group records. Quizzes on its reports close. Other learners keep their scores. Telegram messages, membership and existing backups remain. Leave groups from the test account first.\n\nConfirmation expires in two minutes.`,
      {reply_markup:new InlineKeyboard().text('Cancel','tr:no:'+token).text('Erase '+id,'tr:yes:'+token)});
  });
  bot.callbackQuery(/^tr:(yes|no):([a-f0-9-]{36})$/,async ctx=>{
    await ctx.answerCallbackQuery().catch(()=>{});
    const admin=ctx.from.id;
    if(ctx.chat?.type!=='private'||ctx.chat.id!==admin||!isAdminId(env,admin)) return;
    const ticket=await getState(DB,0,key(admin));
    if(!ticket) return;
    const {id,token,until}=JSON.parse(ticket);
    if(token!==ctx.match[2]) return;
    if(ctx.match[1]!=='yes'||!eligible(env,id)||Date.now()>=until) {
      await DB.prepare('DELETE FROM bot_state WHERE chat_id=0 AND key=? AND value=?').bind(key(admin),ticket).run();
      return ctx.editMessageText('Reset cancelled or expired.');
    }
    try {
      if(!await erase(DB,admin,id,ticket)) return;
    } catch {
      return ctx.reply('D1 did not confirm the reset. Check the account before trying again.');
    }
    return ctx.editMessageText('Test profile cleared. Send /start from the test account.').catch(()=>ctx.reply('Test profile cleared.'));
  });
}
