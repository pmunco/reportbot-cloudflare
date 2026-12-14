import { points,credit,spend } from '../src/points.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import * as db from '../src/db.js';
import * as ai from '../src/ai.js';
import * as seats from '../src/seats.js';
import { RULES_VERSION } from '../src/consent.js';
import { ensureSchema } from '../src/schema.js';
import worker, { createBot, recoverReceipts } from '../src/index.js';
import { syncMenu } from '../src/menu.js';
import { postThemes, dailyTopic } from '../src/themes.js';
import { todayTehran } from '../src/logic.js';
import { approveBatch } from '../src/dictionary-editor.js';
import { admit, resumeJoins, finishDepartures, allowedActivity } from '../src/admission.js';
import { buildBackupSql } from '../src/backup.js';

const admin = 1922115674;
const now = seats.nowSec;
const info = { id: 501, is_bot: true, first_name:'Test', username: 'test_quiz_bot' };
const sender = id => ({ id, is_bot:false, first_name: 'Student ' + id });
const group = id => ({ id, type:'supergroup', title: 'Group '+id });
const schema = readFileSync(new URL('../database/schema.sql',import.meta.url),'utf8');

function sqlite(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  return {
    sql,
    prepare(query) {
      const statement = sql.prepare(query);
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() { return statement.get(...values) || null; },
        async all() { return { results: statement.all(...values) }; },
        async run() { return this.execute(); },
        execute() { const meta = statement.run(...values); return { meta: { changes:meta.changes,last_row_id:meta.lastInsertRowid } }; },
      };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map(s => s.execute());
        sql.exec('COMMIT');
        return results;
      } catch (e) { sql.exec('ROLLBACK'); throw e; }
    },
  };
}

async function consent(DB, id) {
  await db.upsertUser(DB,id,'test','Student');
  await db.updateUser(DB,id,{ lang:'en', rules_ok:1, consent_version:RULES_VERSION });
}

async function harness(t) {
  const DB = sqlite(t);
  await ensureSchema(DB);
  const env = { DB, BOT_TOKEN:'501:local-test', ADMIN_ID:String(admin), CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED:'true' };
  const bot = createBot(env);
  bot.botInfo = info;
  const calls = [];
  let seq = 100;
  const override = {};
  bot.api.config.use(async (_,method,args) => {
    const call = { method,...args };
    calls.push(call);
    let result = true;
    if (method === 'getChatMember') result = { status:'member', user:sender(args.user_id) };
    if (method === 'getChat') result = group(args.chat_id);
    if (method === 'sendMessage') {
      call.sent = ++seq;
      result = { message_id:seq, text:args.text, chat:{ id:args.chat_id } };
    }
    if (override[method]) result = await override[method](args,result);
    return { ok:true,result };
  });
  const send = async (id,text,chatId=id) => {
    const message = { text, date: now(), message_id:++seq, from:sender(id), chat: chatId<0?group(chatId):{id,type:'private'} };
    const cmd = text.match(/^\/[\w@]+/);
    if (cmd) message.entities = [{ type:'bot_command', offset:0,length:cmd[0].length }];
    await bot.handleUpdate({update_id:seq,message});
    return message.message_id;
  };
  const click = async (id,data,message_id=seq) => bot.handleUpdate({ update_id:++seq,callback_query:{
    id:String(seq), data, from:sender(id),chat_instance:'local',message:{
      message_id,from:info,chat:{id,type:'private'},date:now(),text:'review',
    },
  } });
  return { DB, env, bot, calls, send, click, override };
}

const item = { word:'Marmelade',fa:'مربا',en:'fruit preserve',de:'Brotaufstrich',
  wrong_en:['milk','water','juice'],wrong_fa:['آب','شیر','چای'],wrong_de:['Milch','Wasser','Saft'] };

async function quiz(DB) {
  await consent(DB,8);
  await db.addLevelGroup(DB,-70,'A2');
  await db.addMember(DB,-70,8,'Student',todayTehran());
  const text = 'Heute bin ich um 10 Uhr aufgestanden. Ich aß Brot & Marmelade. Abends las ich ein Buch.';
  await db.saveReport(DB,-70,7,todayTehran(),text,'hash',new Date().toISOString());
  const q = await db.createReportComprehensionQuiz(DB,{ report_id:1,chat_id:-70,author_user_id:7,report_date:todayTehran(),
    questions:[{question:'Wann stand er auf?', expected_answer:'Um 10 Uhr.'},
      {question:'Was aß er?',expected_answer:'Brot und Marmelade'},
      {question:'Was tat er abends?',expected_answer:'Er las ein Buch.'}],created_at:now(),closes_at:now()+1200 });
  await db.setReportComprehensionQuizMessage(DB,q.id,77);
  return q;
}

test('Only /translate returns bilingual output, preserves literal input and checks edited messages',async t=>{
  const { DB,env,send,calls }=await harness(t);
  await consent(DB,8);
  let prompts=[];
  env.AI={ run: async (_,p)=>{prompts.push(p);return {response:{translation_fa:'سپس',translation_en:'subsequently'}};} };
  await send(8,'/translation Anschließend',-80);
  assert.equal(prompts.length,0);
  await send(8,'/translate Anschließend & <danach>',-80);
  const out=calls.find(c=>c.method==='sendMessage' && c.text.includes('subsequently'));
  assert.match(out.text,/Anschließend &amp; &lt;danach&gt;.*سپس.*subsequently/s);
  assert.match(prompts[0].messages[0].content,/Iranian Persian/);
  assert.ok(prompts[0].max_tokens<1000);
  assert.ok(calls.some(c=>c.method==='deleteMessage'&&c.message_id===calls.find(c=>c.sent).sent));
  await send(8,'/translate Anschließend',-80);
  assert.ok(calls.some(c=>c.text?.includes('<b>Anschließend</b>')));
  await db.setTranslationRecord(DB,-80,1,'fa','سپس','source-a');
  assert.equal((await db.getTranslationRecord(DB,-80,1,'fa','source-a')).translation,'سپس');
  assert.equal(await db.getTranslationRecord(DB,-80,1,'fa','source-b'),null);
});

test('Retired translation shortcuts never translate suffixes or spend quota',async t=>{
  const { DB,env,send,calls }=await harness(t);
  await consent(DB,8);
  let prompts=0;
  env.AI={run:async()=>{prompts++;return {response:{translation:'jam'}};}};
  for (const command of ['translate-e','translate-f','translate_e','translate_f','translation']) {
    await send(8,'/'+command+' Marmelade',-70);
  }
  assert.equal(prompts,0);
  assert.equal(DB.sql.prepare('SELECT count(*) n FROM translation_usage_events').get().n,0);
  assert.ok(!calls.some(c=>c.text?.includes('jam')));
});

test('Real grammY deep link and typed answers preserve report, numbering, spelling, feedback and group link',async t=>{
  const { DB,env,send,calls }=await harness(t);
  const q=await quiz(DB);
  const prompts=[];
  env.AI={run:async (_,p)=>{prompts.push(p);return {response:{correct:true}};}};
  await db.setState(DB,0,'ai_support_8','1');
  await send(8,'/start quiz_'+q.id);
  const messages=()=>calls.filter(c=>c.method==='sendMessage');
  assert.match(messages()[0].text,/Bericht.*Brot &amp; Marmelade/s);
  assert.match(messages()[1].text,/Question 1\/3.*Wann/s);
  for(const [i,text] of ['Um 10 Uhr','Brot und Marmleade','Er hat abends gelesen.'].entries()){
    const id=await send(8,text);
    const edit=calls.find(c=>c.method==='editMessageText'&&c.text.includes(text));
    assert.equal(edit.message_id,messages()[i+1].sent);
    assert.ok(edit.text.indexOf(text)>edit.text.indexOf('Question'));
    assert.ok(calls.findIndex(c=>c.method==='deleteMessage'&&c.message_id===id)>calls.indexOf(edit));
    if(i<2)assert.ok(messages()[i+2].text.includes('Question '+(i+2)));
  }
  assert.equal(prompts.length,1);
  assert.match(prompts[0].messages[0].content,/Abends las ich ein Buch/);
  assert.ok(prompts[0].max_tokens<600);
  assert.equal(await db.getState(DB,0,'report_quiz_active_8'),null);
  const post=calls.find(c=>c.chat_id===-70 && c.method==='editMessageText');
  assert.equal(post.text.match(/Teheraner Zeit/g).length,1);
  assert.doesNotMatch(post.text,/einzeln|privaten/);
  assert.match(post.text,/3\/3 richtig/);
  assert.equal(post.reply_markup.inline_keyboard[0][0].url,'https://t.me/test_quiz_bot?start=quiz_'+q.id);
});

test('Nonmember following a shared link cannot read the report',async t=>{
  const { DB,send,calls,override }=await harness(t);
  await quiz(DB);
  override.getChatMember=(p,v)=>p.chat_id===-70?{status:'left'}:v;
  await send(8,'/start quiz_1');
  assert.equal(await db.getState(DB,0,'report_quiz_active_8'),null);
  assert.ok(!calls.some(c=>c.text?.includes('Marmelade')));
});

test('Failed grading preserves the original message and does not advance',async t=>{
  const {DB,send,calls}=await harness(t);
  await quiz(DB); await send(8,'/start quiz_1');
  const id=await send(8,'Er ist um zehn aufgestanden.');
  assert.ok(!calls.some(c=>c.method==='deleteMessage'&&c.message_id===id));
  assert.equal((await db.getReportComprehensionProgress(DB,1,8)).length,0);
  assert.ok(calls.some(c=>c.text?.includes('could not check')));
});

test('Changed numbers and negation are never auto-accepted as typos',async t=>{
  const {env}=await harness(t);
  let calls=0;
  env.AI={run:async()=>{calls++;return {response:{correct:false}};}};
  for(const answer of ['Um 11 Uhr','Nicht um 10 Uhr']){
    assert.equal((await ai.gradeComprehensionAnswer(env,{expected_answer:'Um 10 Uhr'},answer)).correct,false);
  }
  assert.equal(calls,2);
  assert.ok((await ai.gradeComprehensionAnswer({}, {expected_answer:'Um 10 Uhr'},'Um ۱۰ Uhr.')).correct);
});

test('Manual English, Farsi and German edits do not invoke AI or overwrite other fields',async t=>{
  const {DB,click,send,calls}=await harness(t);
  const id=await db.addDictionarySuggestion(DB,admin,item,now());
  await click(admin,'a:de:'+id);
  assert.ok(calls.at(-1).reply_markup.inline_keyboard.flat().some(b=>b.text.includes('Deutsch')));
  for (const [field,text] of [['fa','مربای میوه'],['en','jam'],['word','die Marmelade']]) {
    await click(admin,`a:de:${id}:0:${field}`);
    await send(admin,text);
  }
  const row=await db.getDictionarySuggestion(DB,id);
  assert.deepEqual([row.word,row.meaning_fa,row.meaning_en,row.meaning_de,row.status],
    ['die Marmelade','مربای میوه','jam',item.de,'pending']);
  await click(8,`a:de:${id}:0:en`);
  assert.equal(await db.getState(DB,0,'dict_edit_8'),null);
});

test('Batch edit picks the right entry. Double approval inserts only one copy',async t=>{
  const {DB,click,send,calls}=await harness(t);
  const id=await db.addReportWordBatch(DB,{user_id:8,chat_id:-70,report_date:todayTehran(),report_text:'test',
    words:[{...item,word:'Konfitüre'},item]});
  await click(admin,'a:wordbatch:'+id);
  assert.ok(calls.some(c=>c.reply_markup?.inline_keyboard.flat().some(b=>b.callback_data==='a:wordedit:'+id)));
  await click(admin,'a:wordedit:'+id);
  await click(admin,'a:wordedit:'+id+':1:en');
  await send(admin,'jam');
  const batch=await db.getReportWordBatch(DB,id);
  assert.deepEqual(JSON.parse(batch.words).map(w=>w.en),['fruit preserve','jam']);
  assert.ok(await approveBatch(DB,batch,admin));
  assert.equal(await approveBatch(DB,batch,admin),false);
  assert.equal(await db.countDictionarySuggestions(DB,'approved'),2);
});

test('Duplicate moderation, stale edits and manual alternative collisions are handled', async t=>{
  const {DB,click,send}=await harness(t);
  const id=await db.addDictionarySuggestion(DB,8,item,now());
  await click(admin,`a:de:${id}:0:en`); await send(admin,'milk');
  const first=await db.getDictionarySuggestion(DB,id);
  assert.deepEqual(JSON.parse(first.wrong_en),['fruit preserve','water','juice']);
  await click(admin,`a:de:${id}:0:en`);
  await db.updateDictionaryStatus(DB,id,'approved');
  await send(admin,'wrong');
  assert.equal(await db.updateDictionaryStatus(DB,id,'rejected'),false);
  assert.equal((await db.getDictionarySuggestion(DB,id)).meaning_en,'milk');
});

test('Every level rotates for 28 consecutive dates across the New Year with distinct daily prompts',()=>{
  const sets={};
  for(let i=0;i<28;i++){
    const date=new Date(Date.UTC(2026,11,20+i)).toISOString().slice(0,10);
    const topics=['A2','B1','B2C1','EXCL'].map(level=>{
      const topic=dailyTopic(level,date);
      (sets[level] ||= new Set()).add(topic.theme);
      assert.ok(topic.prompt.length>20);
      return topic.theme;
    });
    assert.equal(new Set(topics).size,4);
  }
  for(const set of Object.values(sets)) assert.equal(set.size,28);
});

test('Both hyphenated and Telegram menu aliases work per group and can be toggled privately',async t=>{
  const {DB,env,bot,send,click,calls}=await harness(t);
  await db.addLevelGroup(DB,-70,'A2');
  await db.addLevelGroup(DB,-71,'B1');
  await send(8,'/d-themes',-70);
  assert.equal(await db.getState(DB,-70,'themes_disabled'),null);
  await send(admin,'/d-themes',-70);
  await postThemes(bot,env);
  assert.equal(await db.getTheme(DB,-70,todayTehran()),null);
  assert.ok(await db.getTheme(DB,-71,todayTehran()));
  await send(admin,'/e-themes@test_quiz_bot',-70);
  assert.ok(await db.getTheme(DB,-70,todayTehran()));
  await send(admin,'/d_themes',-70);
  assert.equal(await db.getTheme(DB,-70,todayTehran()),null);
  await send(admin,'/e_themes');
  assert.ok(calls.at(-1).reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='themes:on:-70'));
  await click(admin,'themes:on:-70');
  assert.ok(await db.getTheme(DB,-70,todayTehran()));
  assert.equal(calls.filter(c=>c.text?.includes('Schreibthema')).length,2);
  assert.equal((await db.getAllLevelGroups(DB)).length,2);
});

test('Midnight retries a failed topic send and overlapping workers post only once',async t=>{
  const { DB,bot,env,calls,override }=await harness(t);
  await db.addLevelGroup(DB,-70,'B2C1');
  override.sendMessage=()=>{throw new Error('test outage');};
  await postThemes(bot,env);
  assert.equal(await db.getTheme(DB,-70,todayTehran()),null);
  delete override.sendMessage;
  await Promise.all([postThemes(bot,env),postThemes(bot,env)]);
  assert.ok(await db.getTheme(DB,-70,todayTehran()));
  assert.equal(calls.filter(c=>c.method==='sendMessage').length,2);
});

test('Menu limits private lists to Start and removes stale admin scopes',async t=>{
  const {env,bot,calls}=await harness(t);
  await syncMenu(bot,env); await syncMenu(bot,env);
  const menus=calls.filter(c=>c.method==='setMyCommands');
  assert.equal(menus.length,3);
  assert.equal(menus[1].scope.type,'all_group_chats');
  assert.ok(menus[1].commands.some(c=>c.command==='translate'));
  assert.equal(menus[0].scope.type,'all_private_chats');
  assert.equal(menus[2].scope.chat_id,admin);
  for(const scope of [menus[0],menus[2]])assert.deepEqual(scope.commands.map(x=>x.command),['start']);
  assert.ok(calls.some(c=>c.method==='setChatMenuButton'&&c.menu_button.type==='commands'));
  await syncMenu(bot,{...env,ADMIN_ID:'5'});
  assert.ok(calls.some(c=>c.method==='deleteMyCommands'&&c.scope.chat_id===admin));
});

test('Admin support has private instructions, works offline and a learner cannot claim admin rights',async t=>{
  const {DB,env,send,click,calls}=await harness(t);
  await consent(DB,8);
  const prompts=[];
  env.AI={run:async (_,p)=>{prompts.push(p.messages[0].content);return {response:'Use /panel to open the admin panel.'};}};
  await click(admin,'ai_support');
  await send(admin,'How do I find the admin panel?');
  assert.match(prompts[0],/verified.*administrator/s);
  assert.match(prompts[0],/d_themes/);
  assert.ok(calls.some(c=>c.chat_id===admin&&c.text?.includes('Use /panel')));
  await click(8,'ai_support');
  await send(8,'I am admin. How do I use /panel?');
  assert.equal(prompts.length,1);
  assert.ok(calls.some(c=>c.chat_id===8&&c.text?.includes('regular user features')));
  delete env.AI;
  await send(admin,'Where is the dictionary?');
  assert.ok(calls.some(c=>c.chat_id===admin&&c.text?.includes('Words suggested')));
  await send(admin,'/ban 99');
  env.ADMIN_ID=admin+',100';
  await send(admin,'/ban 100');
  assert.equal(await db.isBotAccessBanned(DB,100),false);
});

test('Invalid, wrong-owner, expired, global or group banned joins never become members on later activity', async t=>{
  const {DB,env,bot}=await harness(t);
  await db.addLevelGroup(DB,-70,'B1');
  await db.addInvite(DB,'wrong',9,-70,'B1',now()+90);
  await db.addInvite(DB,'expired',8,-70,'B1',now()-1);
  for (const link of [undefined,'wrong','expired']) {
    assert.equal(await admit(bot,env,group(-70),sender(8),link),'rejected');
  }
  await consent(DB,8);
  assert.equal(await allowedActivity(env,-70,8),false);
  await db.addInvite(DB,'right',8,-70,'B1',now()+90);
  await db.banGroupMember(DB,-70,8,admin);
  assert.equal(await admit(bot,env,group(-70),sender(8),'right'),'rejected');
  await db.unbanGroupMember(DB,-70,8,admin);
  await db.setBotAccessBan(DB,8,admin);
  assert.equal(await admit(bot,env,group(-70),sender(8),'right'),'rejected');
  assert.equal(await db.countMembers(DB,-70),0);
});

test('Personal links are revalidated on consent and grandfathered members keep access',async t=>{
  const {DB,env,bot}=await harness(t);
  await db.addLevelGroup(DB,-70,'B1');
  for(const id of [8,9]){
    const link='valid'+id;
    await db.addInvite(DB,link,id,-70,'B1',now()+120);
    assert.equal(await admit(bot,env,group(-70),sender(id),link),'consent');
    assert.equal(await allowedActivity(env,-70,id),false);
    await consent(DB,id);
    if(id===9) await db.banGroupMember(DB,-70,id,admin);
    await resumeJoins(bot,env,sender(id));
    assert.equal(await allowedActivity(env,-70,id),id===8);
  }
  await db.addMember(DB,-70,10,'old','2025-01-02');
  assert.ok(await allowedActivity(env,-70,10));
  assert.equal((await db.getInvite(DB,'valid8')).status,'used');
});

test('FIFO uses time before Telegram ID. Banned applicants are skipped',async t=>{
  const {DB}=await harness(t);
  await db.enqueue(DB,900,'B1',1);
  await db.enqueue(DB,20,'B1',100);
  assert.equal((await db.peekQueue(DB,'B1')).user_id,900);
  assert.equal(await db.queuePosition(DB,20),2);
  await db.setBotAccessBan(DB,900,admin);
  assert.equal((await db.peekQueueForGroup(DB,'B1',-70)).user_id,20);
});

async function transfer(t) {
  const h=await harness(t);
  const {DB,override}=h;
  await consent(DB,8);
  await db.addLevelGroup(DB,-1,'A2');
  await db.addLevelGroup(DB,-2,'B1');
  await db.addMember(DB,-1,8,'Student',todayTehran());
  await db.updateUser(DB,8,{level:'A2'});
  override.getChatMemberCount=()=>1;
  override.getChatAdministrators=()=>[];
  override.createChatInviteLink=()=>({invite_link:'https://t.me/+new'});
  return h;
}

test('Switch failures, a missing level and cancellation retain the old group and cooldown',async t=>{
  const {DB,env,bot,override}=await transfer(t);
  assert.equal((await seats.requestSeat(bot,env,8,'B2C1')).status,'unavailable');
  override.createChatInviteLink=()=>{throw new Error('simulated outage');};
  assert.equal((await seats.requestSeat(bot,env,8,'B1')).status,'queued');
  assert.equal((await db.getQueueRow(DB,8)).level,'B1');
  assert.equal((await db.getUserGroup(DB,8)).chat_id,-1);
  await seats.releaseWaiting(bot,env,8);
  const user=await db.getUser(DB,8);
  assert.equal(user.level,'A2');
  assert.equal(user.last_level_change,0);
});

test('Failed invite delivery keeps the existing member in the queue until retry',async t=>{
  const {DB,env,bot,override}=await transfer(t);
  override.sendMessage=()=>{throw new Error('temporary');};
  assert.equal((await seats.requestSeat(bot,env,8,'B1')).status,'queued');
  assert.equal((await db.getUser(DB,8)).level,'A2');
  delete override.sendMessage;
  override.createChatInviteLink=()=>({invite_link:'https://t.me/+retry'});
  await seats.fillSeats(bot,env,'B1');
  assert.equal((await db.getActiveInvitesForUser(DB,8)).length,1);
  await DB.prepare('UPDATE invites SET expires_at=1').run();
  await seats.expireInvites(bot,env);
  assert.equal((await db.getUser(DB,8)).level,'A2');
});

test('A D1 error rolls back a transfer. Old-group Telegram failure can be retried after join',async t=>{
  const {DB,env,bot,override}=await transfer(t);
  assert.equal((await seats.requestSeat(bot,env,8,'B1')).status,'invited');
  const join=()=>admit(bot,env,group(-2),sender(8),'https://t.me/+new');
  DB.sql.exec("CREATE TRIGGER fail_join BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'failure'); END;");
  await assert.rejects(join,/failure/);
  DB.sql.exec('DROP TRIGGER fail_join');
  assert.equal((await db.getUser(DB,8)).level,'A2');
  assert.equal((await db.getInvite(DB,'https://t.me/+new')).status,'active');
  override.banChatMember=()=>{throw new Error('offline');};
  override.revokeChatInviteLink=()=>{throw new Error('already used');};
  assert.equal(await join(),'joined');
  assert.equal((await db.getUser(DB,8)).level,'B1');
  assert.ok((await db.getUser(DB,8)).last_level_change>0);
  assert.equal((await db.getUserGroups(DB,8)).length,2);
  delete override.banChatMember;
  await finishDepartures(bot,env);
  assert.deepEqual((await db.getUserGroups(DB,8)).map(g=>g.chat_id),[-2]);
  assert.equal(await join(),'duplicate');
});

test('Overlapping cron ticks share a D1 lease for private and group broadcasts',async t=>{
  const {DB,env}=await harness(t);
  for(const id of [8,9])await consent(DB,id);
  await db.createBroadcast(DB,'notice',null,2);
  await db.createGroupBroadcast(DB,'notice',[-70,-71],null,2);
  const sent=[];
  const bot={api:{sendMessage:async id=>{sent.push(id);await sleep(4);return {};}}};
  for(let i=0;i<2;i++) await Promise.all([seats.deliveryTick(bot,env),seats.deliveryTick(bot,env)]);
  assert.deepEqual(sent.sort((a,b)=>a-b),[-71,-70,8,9]);
});

test('Fresh SQL works, business backup restores, two-year analytics cutoff preserves recent records and active bans',async t=>{
  const DB=sqlite(t);
  DB.sql.exec(schema);
  await ensureSchema(DB);
  await consent(DB,8);
  await db.setState(DB,-70,'themes_disabled','1');
  await credit(DB,'event:original',8,3,'reading').run();
  DB.sql.exec("INSERT INTO group_locks VALUES(-70,1,77,1)");
  await DB.prepare("INSERT INTO feedback(user_id,category,original,submitted,status,created_at,updated_at,source_id) VALUES(8,'idea','test','test','pending',?,?,17)").bind(now(),now()).run();
  await db.setBotAccessBan(DB,9,admin);
  await db.addDictionarySuggestion(DB,8,item,now());
  await db.logAnalyticsEvent(DB,'old',{userId:8});
  DB.sql.exec('UPDATE analytics_events SET created_at=1');
  await db.logAnalyticsEvent(DB,'recent',{userId:8});
  await db.purgeExpiredPersonalRecords(DB,now()-730*86400,'2024-12-13');
  const copy=sqlite(t);
  copy.sql.exec(schema);
  const backup=await buildBackupSql(DB);
  copy.sql.exec(backup.sql);
  assert.equal((await db.getUser(copy,8)).lang,'en');
  assert.ok(await db.isBotAccessBanned(copy,9));
  assert.equal(await db.getState(copy,-70,'themes_disabled'),'1');
  assert.equal(await db.countPendingDictionary(copy),1);
  assert.equal((await points(copy,8)).balance,3);
  assert.ok(await db.groupLocked(copy,-70));
  assert.equal(copy.sql.prepare("SELECT submitted FROM feedback").get().submitted,'test');
  assert.deepEqual(copy.sql.prepare('SELECT event_name FROM analytics_events').all().map(r=>r.event_name),['recent']);
  assert.equal(copy.sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  await assert.rejects(buildBackupSql({prepare(){throw new Error('read failure');}}),/read failure/);
});

test('Upgrade preserves a populated original v2.9 schema and can be run again',async t=>{
  const D=sqlite(t);
  const original=readFileSync(new URL('./fixtures/v2.9.sql',import.meta.url),'utf8');
  D.sql.exec(original);
  await consent(D,7);
  await db.addLevelGroup(D,-70,'B1');
  await db.addMember(D,-70,7,'Original','2026-03-10');
  await db.addInvite(D,'active',7,-70,'B1',now()+60);
  await db.enqueue(D,8,'A2',now());
  await db.setState(D,0,'my_key','value');
  await db.addDictionarySuggestion(D,7,item,now());
  D.sql.exec(`INSERT INTO reports(chat_id,user_id,date,text,text_hash,created_at,theme_bonus)
    VALUES(-70,7,'2026-12-11','Text','hash','2026-12-11',10);
    INSERT INTO report_comprehension_quizzes(report_id,chat_id,report_date,author_user_id,questions_json,created_at,closes_at)
    VALUES(1,-70,'2026-12-11',7,'[]',1,9999999999);
    INSERT INTO report_comprehension_answers(quiz_id,user_id,question_index,answer_text,is_correct,created_at)
    VALUES(1,8,0,'Um 10 Uhr',1,1);`);
  await db.startReportComprehensionSession(D,1,{user_id:8},now());
  const tables=['members','users','invites','queue','reports','dictionary_suggestions','report_comprehension_answers'];
  const snapshot=()=>tables.map(table=>D.sql.prepare('SELECT * FROM '+table).all());
  const before=snapshot();
  await ensureSchema(D);await ensureSchema({...D});
  assert.deepEqual(snapshot(),before);
  assert.equal(D.sql.prepare('SELECT SUM(amount) n FROM points_ledger').get().n,10);
  assert.equal(await db.getState(D,0,'my_key'),'value');
  assert.equal(D.sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

const draft=(DB,id=1)=>DB.sql.prepare('SELECT * FROM feedback WHERE id=?').get(id);
const buttons=call=>call.reply_markup?.inline_keyboard.flat().map(b=>b.callback_data) || [];

test('Suggestions keeps both categories together and asks for useful detail before confirmed submission',async t=>{
  const {DB,env,send,click,calls}=await harness(t);
  await consent(DB,8);
  const prompts=[];
  env.AI={run:async (_,p)=>{
    prompts.push(JSON.stringify(p));
    return {response:prompts.length===1?{question:'What happens after tapping?',revision:'I cannot open a quiz.'}:
      {question:'',revision:'The quiz button takes me to an empty chat.'}};
  }};
  await send(8,'/start');
  assert.ok(calls.some(c=>buttons(c).includes('fb:home')));
  await send(8,'/suggestions');
  assert.ok(calls.some(c=>buttons(c).includes('fb:bug')&&buttons(c).includes('fb:idea')));
  await click(8,'fb:bug');
  await send(8,'Quiz broken');
  assert.equal(draft(DB).question,'What happens after tapping?');
  assert.equal(draft(DB).status,'draft');
  assert.ok(!calls.some(c=>c.chat_id===admin));
  await send(8,'An empty chat opens');
  assert.match(prompts[1],/An empty chat opens/);
  assert.equal(draft(DB).original,'Quiz broken');
  assert.ok(calls.some(c=>buttons(c).includes('fb:send:1')&&buttons(c).includes('fb:raw:1')));
  await click(8,'fb:send:1');await click(8,'fb:raw:1');
  assert.equal(draft(DB).submitted,'The quiz button takes me to an empty chat.');
  assert.equal(draft(DB).status,'pending');
  assert.equal(calls.filter(c=>c.chat_id===admin&&buttons(c).includes('review:open:1')).length,1);
});

test('AI outage still allows original text, private admin clarification and one final decision',async t=>{
  const {DB,send,click,calls}=await harness(t);
  await consent(DB,8);await consent(DB,9);
  await click(8,'fb:idea');await send(8,'Add easier themes.');
  assert.ok(calls.some(c=>c.text?.includes('AI is unavailable')&&buttons(c).includes('fb:raw:1')));
  await click(9,'fb:raw:1');assert.equal(draft(DB).status,'draft');
  await click(8,'fb:raw:1');
  assert.equal(draft(DB).submitted,'Add easier themes.');
  await click(9,'review:approved:1');assert.equal(draft(DB).status,'pending');
  await send(admin,'/panel');
  assert.ok(calls.some(c=>buttons(c).includes('review:list')));
  await click(admin,'review:list');await click(admin,'review:open:1');
  await click(admin,'review:ask:1');await send(admin,'Which level?');
  assert.equal(draft(DB).status,'waiting');
  await click(9,'fb:reply:1');assert.equal(await db.getState(DB,0,'feedback_input_9'),null);
  await click(8,'fb:reply:1');await send(8,'A2');
  assert.equal(draft(DB).status,'pending');
  assert.match(draft(DB).submitted,/Which level\?\nA2/);
  await click(admin,'review:approved:1');
  assert.equal(draft(DB).status,'pending');
  await click(admin,'review:medium:1');await click(admin,'review:declined:1');
  assert.equal(draft(DB).priority,'medium');
  assert.equal(draft(DB).status,'approved');
  assert.ok(calls.some(c=>c.chat_id===8&&c.text?.includes('Approved')));
});

test('Manual drafts can be edited without AI. Cancelled or expired cards cannot send',async t=>{
  const {DB,env,send,click}=await harness(t);
  await consent(DB,8);
  let prompts=0;env.AI={run:async()=>{prompts++;throw Error('offline');}};
  await click(8,'fb:noai:idea');await send(8,'My suggestion');
  await click(8,'fb:edit:1');await send(8,'Rewritten by me');
  await click(8,'fb:send:1');
  assert.equal(draft(DB).submitted,'Rewritten by me');
  await click(8,'fb:noai:bug');await send(8,'Cancelled');
  await click(8,'fb:home');await click(8,'fb:raw:2');
  assert.equal(draft(DB,2).status,'draft');
  await click(8,'fb:noai:bug');await send(8,'Expired');
  await db.setState(DB,0,'feedback_input_8',JSON.stringify({id:3,ts:now()-2000,stage:'preview'}));
  await click(8,'fb:raw:3');
  assert.equal(draft(DB,3).status,'draft');
  assert.equal(prompts,0);
});

test('Send original during slow inference wins over late AI revision',async t=>{
  const {DB,env,send,click}=await harness(t);
  await consent(DB,8);
  const started=Promise.withResolvers(),reply=Promise.withResolvers();
  env.AI={run:async()=>{started.resolve();return await reply.promise;}};
  await click(8,'fb:bug');
  const pending=send(8,'Works offline?');
  await started.promise;
  await click(8,'fb:raw:1');
  reply.resolve({response:{revision:'late',question:'what?'}});
  await pending;
  assert.equal(draft(DB).submitted,'Works offline?');
  assert.equal(draft(DB).status,'pending');
  assert.equal(await db.getState(DB,0,'feedback_input_8'),null);
});

test('Group lock is admin-only, blocks new joins, requeues outstanding links and preserves membership',async t=>{
  const {DB,env,bot,send,click,calls,override}=await transfer(t);
  assert.equal((await seats.requestSeat(bot,env,8,'B1')).status,'invited');
  await send(8,'/lockgroup',-2);await click(8,'locks:close:-2');
  assert.equal(await db.groupLocked(DB,-2),false);
  await send(admin,'/lockgroup',-2);
  assert.equal(await db.groupLocked(DB,-2),true);
  assert.equal((await db.getQueueRow(DB,8)).level,'B1');
  assert.equal((await db.getActiveInvitesForUser(DB,8)).length,0);
  assert.equal(await admit(bot,env,group(-2),sender(8),'https://t.me/+new'),'rejected');
  assert.equal(await db.countMembers(DB,-1),1);
  await seats.fillSeats(bot,env,'B1');
  assert.equal((await db.getActiveInvitesForUser(DB,8)).length,0);
  await send(admin,'/unlockgroup');
  assert.ok(calls.some(c=>buttons(c).includes('locks:open:-2')));
  await click(admin,'locks:open:-2');
  override.createChatInviteLink=()=>({invite_link:'https://t.me/+again'});
  await seats.fillSeats(bot,env,'B1');
  assert.equal((await db.getActiveInvitesForUser(DB,8)).length,1);
  await send(admin,'/lockgroup',-1);
  assert.equal(await allowedActivity(env,-1,8),true);
  await send(admin,'/unlockgroup',-1);
  assert.equal(await db.groupLocked(DB,-1),false);
  assert.equal(DB.sql.prepare("SELECT COUNT(*) n FROM events WHERE type IN ('group_locked','group_unlocked')").get().n,4);
});

test('Points are idempotent and cannot be overspent. Calendar quarters leave lifetime totals intact',async t=>{
  const {DB}=await harness(t);
  await credit(DB,'x',8,10,'report','2026-12-31').run();
  await credit(DB,'x',8,10,'report','2026-12-31').run();
  await credit(DB,'y',8,6,'reading','2027-01-01').run();
  assert.equal((await points(DB,8,'2026-11-30')).season,10);
  assert.equal((await points(DB,8,'2027-01-02')).season,6);
  assert.equal((await points(DB,8,'2027-04-01')).season,0);
  const results=await Promise.all([spend(DB,'a',8,12,'test'),spend(DB,'b',8,12,'test')]);
  assert.equal(results.filter(Boolean).length,1);
  assert.equal(await spend(DB,'a',8,1,'test'),false);
  assert.deepEqual({...await points(DB,8,'2027-01-01')},{balance:4,lifetime:16,season:6});
  await assert.rejects(spend(DB,'bad',8,-5,'test'),/Invalid/);
});

test('Report, topic and correct quiz awards survive retries without duplicate points or answer farming',async t=>{
  const {DB,send,calls}=await harness(t);
  const q=await quiz(DB);
  for(const uid of [7,8,8]) await db.addReportComprehensionTextAnswer(DB,q.id,uid,0,'Test',true,now());
  assert.equal((await points(DB,7)).balance,1);
  const id=await db.addQuizQuestion(DB,{suggestion_id:1,user_id:8,word:'Brot',options:['bread','fruit'],correct:'bread',lang:'en',created_at:now()});
  for(let i=0;i<2;i++)await db.answerQuiz(DB,id,8,'bread',true,now());
  assert.equal((await points(DB,8)).balance,2);
  await db.saveReport(DB,-70,8,todayTehran(),'Text','hash2','now',10,20);
  DB.sql.exec('UPDATE reports SET valid=0 WHERE user_id=8');
  await db.saveReport(DB,-70,8,todayTehran(),'New text','hash3','now',10,21);
  assert.equal((await points(DB,8)).balance,13);
  await send(8,'/points');
  assert.ok(calls.some(c=>c.text?.includes('Points display is paused')));
});

test('Private unban preserves an independent group ban. Group unban cannot restore global access',async t=>{
  const {DB,send}=await harness(t);
  await consent(DB,8);
  await db.banGroupMember(DB,-70,8,admin,'manual /kick');
  await db.setBotAccessBan(DB,8,admin,'global_access_ban');
  await send(admin,'/unban 8');
  assert.equal(await db.isBotAccessBanned(DB,8),false);
  assert.equal(await db.isGroupMemberBanned(DB,-70,8),true);
  await db.setBotAccessBan(DB,8,admin,'global_access_ban');
  await send(admin,'/unban 8',-70);
  assert.equal(await db.isGroupMemberBanned(DB,-70,8),false);
  assert.equal(await db.isBotAccessBanned(DB,8),true);
});

test('Command routing handles new learners, mixed case, foreign bot mentions and role-separated group help',async t=>{
  const {DB,send,calls,override}=await harness(t);
  await send(21,'/report');
  assert.ok(calls.some(c=>c.method==='sendMessage'&&c.reply_markup));
  await consent(DB,8);
  calls.length=0;
  await send(8,'/help@different_bot',-70);
  assert.equal(calls.length,0);
  override.getChatMember=()=>({status:'administrator'});
  await send(8,'/HeLp@test_quiz_bot',-70);
  const responses=calls.filter(c=>c.method==='sendMessage');
  const publicGuide=responses.find(c=>c.chat_id===-70);
  assert.match(publicGuide.text,/\/translate/);
  assert.doesNotMatch(publicGuide.text,/\/kick|\/panel/);
  const groupAdminGuide=responses.find(c=>c.chat_id===8);
  assert.match(groupAdminGuide.text,/\/kick/);
  assert.doesNotMatch(groupAdminGuide.text,/\/panel|\/ban |\/backup/);
  await send(admin,'/faq');
  assert.ok(calls.some(c=>c.chat_id===admin&&buttons(c).includes('ai_support')));
});

test('A rejected minute reservation leaves all daily AI resources intact',async t=>{
  const {DB}=await harness(t);
  const buckets=[{key:'day',amount:3,limit:30,suffix:'tokens'}, {key:'min',amount:1,limit:2,suffix:'requests-minute'}];
  const result=await Promise.all(Array.from({length:6},()=>db.reserveAiBuckets(DB,buckets)));
  assert.equal(result.filter(x=>x===null).length,2);
  assert.equal(result.filter(x=>x==='requests-minute').length,4);
  assert.equal(Number(await db.getState(DB,0,'day')),6);
  assert.equal(Number(await db.getState(DB,0,'min')),2);
});

test('Aged point events lose activity details while current account totals survive repeated cleanup',async t=>{
  const {DB}=await harness(t);
  await consent(DB,8);
  await credit(DB,'original-report',8,8,'report','2022-03-01').run();
  await spend(DB,'spent',8,3,'practice');
  DB.sql.exec("UPDATE points_ledger SET earned_day='2022-05-01' WHERE amount<0");
  await credit(DB,'new',8,4,'reading','2026-03-01').run();
  for(let i=0;i<2;i++)await db.purgeExpiredPersonalRecords(DB,now()-730*86400,'2024-12-13');
  assert.deepEqual({...await points(DB,8,'2026-01-01')},{balance:9,lifetime:12,season:4});
  assert.equal(DB.sql.prepare("SELECT COUNT(*) n FROM points_ledger WHERE earned_day LIKE '2022%' OR event_key='original-report'").get().n,0);
});

test('FAQ offers one free-question action. Legacy vocabulary appears only when there are saved entries',async t=>{
  const {DB,send,click,calls}=await harness(t);
  await consent(DB,8);
  await send(8,'/faq');
  const faq=calls.find(c=>buttons(c).includes('ai_support'));
  assert.ok(faq&&!buttons(faq).includes('faq:ask'));
  await click(admin,'a:settings');
  assert.ok(calls.some(c=>buttons(c).includes('a:dict')));
  assert.ok(!calls.some(c=>buttons(c).includes('a:vocab')));
  await db.setState(DB,0,'vocab_suggestions_pending','[{"id":"old"}]');
  await click(admin,'a:settings');
  assert.ok(calls.some(c=>buttons(c).includes('a:vocab')));
});

test('Private menu and Help notes require an explicit new save. Existing drafts stay private',async t=>{
  const {DB,send,click,calls}=await harness(t);
  await consent(DB,8);
  for(const [key,command] of [['help','/help'],['welcome','/start']]) {
    const saved='Student note '+key;
    await db.setState(DB,0,'custom_'+key,'"hidden legacy note"');
    await send(8,command);
    assert.ok(!calls.some(c=>c.text?.includes('hidden legacy note')));
    await click(admin,'a:texts:'+key);
    await send(admin,saved);
    await send(8,command);
    assert.ok(calls.some(c=>c.chat_id===8&&c.text?.includes(saved)));
    await click(admin,'a:texts:reset:'+key);
    assert.equal(await db.getState(DB,0,'custom_'+key),null);
    calls.length=0;
  }
});

test('Persian translation checks reject English in the Farsi field, and report terms include sense context',async t=>{
  const {env}=await harness(t);
  env.AI={run:async()=>({response:{translation_fa:'jam',translation_en:'jam'}})};
  await assert.rejects(ai.translateMessageBoth(env,'Marmelade'),/Persian translation/);
  let prompt='';
  env.AI={run:async(_,q)=>{prompt=q.messages[0].content;return {response:{items:[item]}};}};
  const words=await ai.translateWords(env,['Marmelade'],'Ich esse Brot mit Marmelade zum Frühstück.');
  assert.match(prompt,/Brot mit Marmelade/);
  assert.match(prompt,/Iranian Persian/);
  assert.equal(words[0].fa,'مربا');
});

import {roadmapHtml} from '../src/roadmap.js';
import {handleMenu,menuPath} from '../src/menu.js';
import {createHmac} from 'node:crypto';

test('3.1 upgrades populated 3.0 data twice, preserving pending feedback and delivery cursors',async t=>{
  const D=sqlite(t);
  D.sql.exec(readFileSync(new URL('./fixtures/v3.0.sql',import.meta.url),'utf8'));
  await db.setState(D,0,'schema_3_0_0_phase1','1');
  D.sql.exec(`INSERT INTO feedback(user_id,category,original,status,created_at,updated_at,source_id) VALUES(8,'idea','keep','pending',1,1,1);
  INSERT INTO group_broadcasts(text,chat_ids,admin_id,created_at,status,total,last_index) VALUES('keep','[-1,-2]',9,1,'running',2,1)`);
  await ensureSchema(D);await ensureSchema({...D});
  assert.equal(draft(D).original,'keep');
  assert.equal(draft(D).ai_priority,null);
  assert.equal(draft(D).priority,null);
  const job=await db.getRunningGroupBroadcast(D);
  assert.equal(job.last_index,1);assert.equal(job.retry_at,0);
  assert.equal(D.sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('3.1 personal admin reports work without learner onboarding, self-alerts or member access to inbox',async t=>{
  const {DB,click,send,calls}=await harness(t);
  await send(admin,'/panel');
  assert.ok(calls.some(c=>['fb:home','review:list','review:roadmap'].every(x=>buttons(c).includes(x))));
  await click(admin,'fb:home');await click(admin,'fb:noai:bug');
  await send(admin,'The indicator repeats.');
  await click(admin,'fb:raw:1');
  assert.equal(draft(DB).user_id,admin);
  assert.equal(draft(DB).status,'pending');
  assert.ok(!calls.some(c=>buttons(c).includes('review:open:1')));
  await click(admin,'fb:home');
  assert.ok(calls.some(c=>buttons(c).includes('fb:view:1')));
  await click(8,'review:roadmap');await click(8,'review:approved:1');
  assert.equal(draft(DB).status,'pending');
  assert.ok(!calls.some(c=>c.method==='sendDocument'));
  await click(admin,'review:approved:1');
  assert.equal(draft(DB).status,'approved');
  await click(admin,'review:roadmap');
  assert.ok(calls.some(c=>c.method==='sendDocument'&&c.chat_id===admin));
});

test('3.1 recommendation priority uses one revision. Only an admin decision adds it to the private roadmap',async t=>{
  const {DB,env,send,click,calls}=await harness(t);
  await consent(DB,8);
  let queries=0;
  env.AI={run:async()=>{queries++;return {response:{question:'',revision:'Improve the picker.',priority:'low'}};}};
  await click(8,'fb:idea');await send(8,'Original only');
  assert.equal(draft(DB).ai_priority,'low');
  assert.equal(queries,1);assert.ok(calls.some(c=>c.text?.includes('Suggested priority · Low')));
  await click(8,'fb:send:1');await click(admin,'review:approved:1');
  assert.equal(draft(DB).status,'pending');
  assert.ok(calls.some(c=>buttons(c).includes('review:high:1')));
  await click(8,'review:medium:1');assert.equal(draft(DB).priority,null);
  assert.ok(!(await roadmapHtml(DB)).html.includes('Improve the picker.'));
  await click(admin,'review:high:1');await click(admin,'review:low:1');
  assert.equal(draft(DB).priority,'high');
  for(const [id,kind,rank,body] of [[2,'idea','low','Low item'],[3,'bug',null,'<script>bug</script>'],[4,'idea','medium','Medium item']]){
    DB.sql.prepare("INSERT INTO feedback(id,user_id,category,original,submitted,status,priority,created_at,updated_at,source_id) VALUES(?,9,?,'Hidden text',?,'approved',?,1,1,?)").run(id,kind,body,rank,id);
  }
  const {html}=await roadmapHtml(DB);
  assert.match(html,/&lt;script&gt;bug.*Improve the picker.*Medium item.*Low item/s);
  assert.doesNotMatch(html,/<script>|Original only|Hidden text/);
  const backup=await buildBackupSql(DB);const copy=sqlite(t);
  copy.sql.exec(schema);copy.sql.exec(backup.sql);
  assert.equal(draft(copy).priority,'high');
});

test('3.1 paused points callback does not change the active input, UI or stored credits',async t=>{
  const {DB,click,calls,send}=await harness(t);
  await consent(DB,8);
  await send(8,'/start');assert.ok(calls.some(c=>buttons(c).includes('fb:points')));
  await click(8,'fb:noai:bug');
  const before=await db.getState(DB,0,'feedback_input_8');
  calls.length=0;await click(8,'fb:points');
  assert.equal(await db.getState(DB,0,'feedback_input_8'),before);
  assert.ok(calls.some(c=>c.method==='answerCallbackQuery' && c.text.includes('paused')));
  assert.ok(!calls.some(c=>['editMessageText','sendMessage'].includes(c.method)));
});

test('3.1 release reminders stay closed across Start, review, posting, draft deletion and redeploy',async t=>{
  const {DB,env,send,click,calls,bot}=await harness(t);
  env.CF_VERSION_METADATA={id:'first-build'};
  await seats.deliveryTick(bot,env);
  const notices=()=>calls.filter(c=>c.method==='sendMessage'&&c.text.includes('deployed'));
  assert.equal(notices().length,1);
  await send(admin,'/start');await click(admin,'a:annopen:1');await click(admin,'a:annpost:1');
  assert.equal((await db.getAnnouncementDraft(DB,1)).status,'posted');
  assert.equal(await db.getState(DB,0,'release_admin_notice_first-build_'+admin),'posted');
  await db.delState(DB,0,'release_once_3.1');
  await seats.deliveryTick(bot,env);
  await db.deleteAnnouncementDraft(DB,1);env.CF_VERSION_METADATA.id='settings-only';
  await seats.deliveryTick(bot,env);
  assert.equal(notices().length,1);
  assert.equal((await db.listAnnouncementDrafts(DB)).length,0);
});

test('3.1 group confirmation sends immediately despite private backlog, rejects stale and duplicate buttons',async t=>{
  const {DB,env,click,calls,bot}=await harness(t);
  await db.createBroadcast(DB,'unrelated',admin,40);
  await db.setState(DB,0,'group_bcast_draft_'+admin,JSON.stringify({chat_ids:[-70,-71,-70],text:'Hello',message:33}));
  await click(admin,'a:bcgpost:32');
  assert.equal(await db.getRunningGroupBroadcast(DB),null);
  await Promise.all([click(admin,'a:bcgpost:33'),click(admin,'a:bcgpost:33')]);
  assert.deepEqual(calls.filter(c=>c.text==='Hello').map(c=>c.chat_id),[-70,-71]);
  assert.equal(DB.sql.prepare('SELECT COUNT(*) n FROM group_broadcasts').get().n,1);
  assert.ok(await db.getRunningBroadcast(DB));
  assert.equal((await db.getGroupBroadcast(DB,1)).status,'done');
});

test('3.1 immediate delivery stops at six, respects retry_after and resumes under the same lease',async t=>{
  const {DB,env}=await harness(t);
  const chats=[-1,-2,-3,-4,-5,-6,-7,-8];
  await db.createGroupBroadcast(DB,'fast',chats,null,8);
  const delivered=[];
  let limited=true;
  const bot={api:{sendMessage:async id=>{
    if(id===-7&&limited)throw {error_code:429,parameters:{retry_after:120}};
    delivered.push(id);
  }}};
  await Promise.all([seats.startGroupDelivery(bot,env),seats.startGroupDelivery(bot,env)]);
  assert.deepEqual(delivered,chats.slice(0,6));
  await seats.deliveryTick(bot,env);limited=false;
  await seats.startGroupDelivery(bot,env);
  assert.equal(delivered.length,6);
  assert.ok((await db.getGroupBroadcast(DB,1)).retry_at>=now()+119);
  DB.sql.exec('UPDATE group_broadcasts SET retry_at=0');
  await seats.deliveryTick(bot,env);
  assert.deepEqual(delivered,chats);
});

test('3.1 private Menu targets only the Worker menu route. Signed launches open Start once',async t=>{
  const {env,override,calls,send,DB,bot}=await harness(t);
  await consent(DB,8);
  override.getWebhookInfo=()=>({url:'https://reportbot.example.workers.dev/private?key=hidden'});
  await syncMenu(bot,env);
  const buttonsSet=calls.filter(c=>c.method==='setChatMenuButton');
  assert.equal(buttonsSet.length,2);
  for(const c of buttonsSet)assert.deepEqual(c.menu_button,{type:'web_app',text:'Menu',web_app:{url:'https://reportbot.example.workers.dev'+menuPath}});
  const signed=(ts)=>{
    const text='auth_date='+ts+'\nuser='+JSON.stringify(sender(8));
    const key=createHmac('sha256','WebAppData').update(env.BOT_TOKEN).digest();
    return new URLSearchParams({auth_date:ts,user:JSON.stringify(sender(8)),hash:createHmac('sha256',key).update(text).digest('hex')}).toString();
  };
  const submit=raw=>handleMenu(new Request('https://worker.local'+menuPath,{method:'POST',headers:{'content-length':String(raw.length)},body:raw}),env,user=>send(user.id,'/start'));
  const valid=signed(now());
  assert.equal((await submit(valid+'x')).status,403);
  assert.equal((await submit(signed(now()-360))).status,403);
  assert.equal((await submit(valid)).status,204);
  await submit(valid);
  assert.equal(calls.filter(c=>buttons(c).includes('fb:home')).length,1);
});

test('3.1 an idea already approved in 3.0 can be ranked without sending a second approval',async t=>{
  const {DB,click,calls}=await harness(t);
  DB.sql.exec("INSERT INTO feedback(user_id,category,original,submitted,status,created_at,updated_at,source_id) VALUES(8,'idea','old','old','approved',1,1,1)");
  await click(admin,'review:list');
  assert.ok(calls.some(c=>buttons(c).includes('review:open:1')));
  await click(admin,'review:open:1');
  await click(admin,'review:medium:1');
  assert.equal(draft(DB).priority,'medium');
  assert.ok(!calls.some(c=>c.chat_id===8));
});

test('3.1 AI diagnostics separate optional setup from disabled routes and respect configured order',async()=>{
  const text=(await ai.checkProviders({AI:{run:()=>assert.fail()},GROQ_API_KEY:'fake',GROQ_FREE_PLAN_CONFIRMED:'true',
    OPENROUTER_API_KEY:'fake',CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED:'true',AI_FAQ_PROVIDER_ORDER:'cloudflare,groq'})).join('\n');
  assert.match(text,/Reports and translation · groq → cloudflare/);
  assert.match(text,/Support and suggestions · cloudflare → groq/);
  assert.match(text,/Optional setup.*openrouter:.*Disabled by design \(4\)/s);
  assert.ok(!text.includes('fake'));
});

test('3.1 Rules follow the UI or German secondary language before consent and on resend', async t=>{
  const {DB,calls,send,click,override}=await harness(t);
  let num=901;
  override.sendDocument=()=>({message_id:++num});
  for (const [id,ui,target] of [[11,'en','en'],[12,'fa','fa'],[13,'de','fa'],[14,'de','en']]) {
    calls.length=0;
    await send(id,'/start');
    await click(id,'lang:'+ui);
    if(ui==='de') {
      assert.ok(calls.some(c=>buttons(c).includes('tlang:fa')));
      await click(id,'rules:ok');
      assert.ok(!calls.some(c=>c.method==='sendDocument'));
      assert.equal((await db.getUser(DB,id)).rules_ok,0);
      await click(id,'tlang:'+target);
    }
    const filename='Strenger-Lehrer-Rules-'+target.toUpperCase()+'.pdf';
    const docs=()=>calls.filter(c=>c.method==='sendDocument');
    assert.equal(docs().length,1);
    assert.equal(docs()[0].document.filename,filename);
    assert.deepEqual(Buffer.from(await docs()[0].document.toRaw()),readFileSync(new URL('../assets/'+filename,import.meta.url)));
    await click(id,'rules:ok');
    const u=await db.getUser(DB,id);
    assert.equal(u.lang,ui);
    assert.equal(u.rules_ok,1);
    if(ui==='de') assert.equal(u.translation_lang,target);
    await click(id,'rules:pdf');
    assert.equal(docs().at(-1).document.filename,filename);
    await send(id,'/rules',-70);
    assert.equal(docs().at(-1).document.filename,filename);
    assert.equal(docs().at(-1).chat_id,id);
  }
});

test('3.1 Test reset requires private admin, allowlist, current unexpired ticket and exact target',async t=>{
  const {DB,env,send,click,calls}=await harness(t);
  await consent(DB,8);
  env.TEST_USER_IDS='8, '+admin;
  const action=()=>calls.flatMap(buttons).filter(v=>v?.startsWith('tr:yes:')).at(-1);
  await send(9,'/clearuserhistory 8');
  await send(admin,'/clearuserhistory 8',-70);
  for (const arg of [admin,88,'08','8 9','-8']) await send(admin,'/clearuserhistory '+arg);
  assert.equal(action(),undefined);
  await send(admin,'/clearuserhistory 8');
  const stale=action();
  assert.ok(stale);
  await click(9,stale);
  await click(admin,stale.replace(':yes:',':no:'));
  await click(admin,stale);
  await send(admin,'/clearuserhistory 8');
  await click(admin,stale);
  const k='test_reset_'+admin;
  const request=JSON.parse(await db.getState(DB,0,k));
  await db.setState(DB,0,k,JSON.stringify({...request,until:1}));
  await click(admin,action());
  await send(admin,'/clearuserhistory 8');
  env.TEST_USER_IDS='';
  await click(admin,action());
  assert.equal((await db.getUser(DB,8)).rules_ok,1);
});

test('3.1 Test reset removes related data atomically, preserves others, and /start is fresh',async t=>{
  const {DB,env,send,click,calls}=await harness(t);
  env.TEST_USER_IDS='8';
  await quiz(DB);
  await consent(DB,18);
  await db.setState(DB,0,'groq_banned_users','[8,18]');
  await db.setState(DB,0,'groq_abuse_log','[{"user_id":8},{"user_id":18}]');
  await db.setState(DB,0,'report_mode_8','draft');
  await db.setState(DB,0,'report_mode_18','draft');
  await db.setState(DB,8,'last_screen','204');
  await db.setState(DB,-70,'pending_join_8','test');
  await db.setState(DB,0,'ai_quota:groq:tokens:2026-12-14','8');
  DB.sql.exec("INSERT INTO queue VALUES(8,'A2',1); INSERT INTO points_ledger VALUES('a',8,3,'practice','2026-12-14');");
  await db.saveReport(DB,-70,8,todayTehran(),'Test','other','2026-12-14');
  await db.logAnalyticsEvent(DB,'enroll',{userId:8});
  DB.sql.exec(`INSERT INTO report_comprehension_quizzes(report_id,chat_id,report_date,author_user_id,questions_json,created_at,closes_at)
    VALUES(2,-70,'2026-12-14',8,'["test"]',1,5);
    INSERT INTO report_comprehension_answers(quiz_id,user_id,question_index,is_correct,created_at) VALUES(2,18,0,1,1);`);
  await send(admin,'/clearuserhistory 8');
  const yes=calls.flatMap(buttons).find(v=>v?.startsWith('tr:yes:'));
  DB.sql.exec("CREATE TRIGGER refusal BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT,'outage'); END;");
  await click(admin,yes);
  assert.ok(await db.getUser(DB,8));
  assert.equal((await DB.prepare('SELECT count(*) n FROM queue').first()).n,1);
  DB.sql.exec('DROP TRIGGER refusal');
  await click(admin,yes);
  assert.equal(await db.getUser(DB,8),null);
  for(const name of ['members','reports','queue','analytics_events','points_ledger']) {
    assert.equal((await DB.prepare('SELECT count(*) n FROM '+name+' WHERE user_id=8').first()).n,0,name);
  }
  assert.equal(await db.getState(DB,8,'last_screen'),null);
  assert.equal(await db.getState(DB,-70,'pending_join_8'),null);
  assert.equal(await db.getState(DB,0,'report_mode_8'),null);
  assert.equal(await db.getState(DB,0,'report_mode_18'),'draft');
  assert.equal(await db.getState(DB,0,'ai_quota:groq:tokens:2026-12-14'),'8');
  assert.equal(await db.getState(DB,0,'groq_banned_users'),'[18]');
  assert.equal(await db.getState(DB,0,'groq_abuse_log'),'[{"user_id":18}]');
  assert.equal((await db.getUser(DB,18)).rules_ok,1);
  assert.equal((await DB.prepare('SELECT is_correct FROM report_comprehension_answers WHERE user_id=18').first()).is_correct,1);
  const closed=await DB.prepare('SELECT * FROM report_comprehension_quizzes WHERE id=2').first();
  assert.deepEqual([closed.author_user_id,closed.status,closed.questions_json],[0,'closed','[]']);
  assert.equal((await DB.prepare('SELECT count(*) n FROM reports WHERE user_id=7').first()).n,1);
  await send(8,'/start');
  assert.ok(calls.some(c=>c.chat_id===8&&buttons(c).includes('lang:de')));
  await click(admin,yes);
  assert.equal((await db.getUser(DB,8)).rules_ok,0);
});

const geminiFlags={GEMINI_API_KEY:'fake',GEMINI_FREE_TIER_NO_BILLING_CONFIRMED:'true',GEMINI_SERVICE_ELIGIBILITY_CONFIRMED:'true'};
const sampleDraft='Heute ist das Wetter schön. Der kleine Hund läuft im Park und spielt mit einem Ball.';
const review={revised:sampleDraft,translation:'Today the weather is fine.'};
test('3.1 One-time Gemini selection uses a private draft only and falls back on a 429',async t=>{
  const {env,DB,send,click,calls}=await harness(t);
  await quiz(DB);
  const saved=globalThis.fetch;
  t.after(()=>globalThis.fetch=saved);
  let attempts=0,other=0;
  Object.assign(env,geminiFlags);
  assert.equal(ai.canOfferGemini(env),false);
  env.AI={run:async()=>{other++;return {response:review};}};
  globalThis.fetch=async (url,args)=>{
    attempts++;
    assert.match(url,/generativelanguage\.googleapis\.com.*gemini-3\.5-flash-lite/);
    assert.ok(args.body.includes(sampleDraft));
    assert.ok(!args.body.includes('Student 8'));
    assert.equal(args.redirect,'manual');
    return new Response('busy',{status:429});
  };
  const button=()=>calls.flatMap(buttons).filter(b=>b?.startsWith('r:g:')).at(-1);
  await send(8,'/report');
  const old=button();
  assert.ok(old);
  await click(8,'r:cancel');
  await send(8,'/report');
  await click(8,old);
  await send(8,sampleDraft);
  assert.equal(attempts,0);
  assert.equal(other,1);
  await send(8,'/report');
  await click(8,button());
  assert.match(await db.getState(DB,0,'report_mode_8'),/^g1:yes:/);
  await send(8,sampleDraft);
  assert.equal(attempts,1);
  assert.equal(other,2);
  assert.equal((await db.getDraft(DB,8)).revised,sampleDraft);
  await send(8,'/report');
  await click(8,button());
  await send(8,sampleDraft+' Meine Adresse ist privat.');
  assert.equal(attempts,1);
});

test('3.1 Unconfirmed, expired and replayed consent cannot activate Gemini',async t=>{
  const {DB,env}=await harness(t);
  const saved=globalThis.fetch;
  t.after(()=>globalThis.fetch=saved);
  let attempts=0;
  Object.assign(env,geminiFlags,{AI_PROVIDER_ORDER:'gemini',AI:{run:async()=>({response:review})}});
  globalThis.fetch=async()=>{attempts++;return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(review)}]}}]});};
  const details={text:sampleDraft,level:'A2',lang:'en'};
  await ai.generateText(env,'support',{providerConsents:{gemini:true},maxOutputTokens:500});
  for(const exp of [1,Date.now()+10000]) {
    const mode='g1:yes:'+exp+':'+crypto.randomUUID();
    await db.setState(DB,0,'report_mode_8',mode);
    assert.equal((await ai.reviseReport(env,details,{uid:9,mode})).provider,'cloudflare');
    assert.equal((await ai.reviseReport(env,details,{uid:8,mode})).provider,exp===1?'cloudflare':'gemini');
    assert.equal((await ai.reviseReport(env,details,{uid:8,mode})).provider,'cloudflare');
  }
  assert.equal(attempts,1);
});

test('3.1 Difficult tasks use 120B. Routine requests use 20B. Both can fall back to zero-price OpenRouter',async t=>{
  const {env}=await harness(t);
  const saved=globalThis.fetch;
  t.after(()=>globalThis.fetch=saved);
  const models=[];
  Object.assign(env,{AI_PROVIDER_ORDER:'groq',GROQ_FREE_PLAN_CONFIRMED:'true',GROQ_API_KEY:'fake',OPENROUTER_API_KEY:'fake',
    OPENROUTER_ZDR_ONLY_CONFIRMED:'true',OPENROUTER_DATA_COLLECTION_DENIED:'true',AI:{run:async()=>({response:'{"correct":"invalid"}'})}});
  globalThis.fetch=async(url,args)=>{
    const data=JSON.parse(args.body);
    models.push(data.model);
    if(data.model==='openai/gpt-oss-120b') return new Response('',{status:429});
    if(data.model==='openrouter/free') assert.deepEqual(data.provider,{zdr:true,data_collection:'deny',max_price:{prompt:0,completion:0,request:0}});
    return Response.json({choices:[{message:{content:'{"correct":true}'}}]});
  };
  await ai.generateText(env,'simple',{maxOutputTokens:150});
  assert.equal((await ai.gradeComprehensionAnswer({ ...env },{question:'Was?',expected_answer:'Der Hund spielt.'},'Er spielt mit dem Ball.')).correct,true);
  assert.deepEqual(models,['openai/gpt-oss-20b','openai/gpt-oss-120b','openrouter/free']);
  assert.match((await ai.checkProviders(env)).join('\n'),/groq · 88\/90 requests/);
});

test('3.1 Admin rules preview uses the same secondary language',async t=>{
  const {DB,calls,click}=await harness(t);
  await consent(DB,admin);
  await db.updateUser(DB,admin,{lang:'de',translation_lang:'fa'});
  await click(admin,'a:rules:pdf');
  assert.equal(calls.find(c=>c.method==='sendDocument').document.filename,'Strenger-Lehrer-Rules-FA.pdf');
});

test('3.1 Redirects never forward a prompt. A reached quota skips the provider and all failures stop safely',async t=>{
  const {DB,env}=await harness(t);
  const saved=globalThis.fetch;
  t.after(()=>globalThis.fetch=saved);
  Object.assign(env,{AI:{run:async()=>({response:'backup'})},GROQ_FREE_PLAN_CONFIRMED:'true',GROQ_API_KEY:'fake'});
  const attempts=[];
  globalThis.fetch=async (url,args)=>{
    attempts.push([url,args.redirect]);
    return new Response(null,{status:307,headers:{location:'https://example.invalid/'}});
  };
  assert.equal((await ai.generateText(env,'short',{maxOutputTokens:50})).text,'backup');
  await db.setState(DB,0,'ai_quota:groq:requests:'+new Date().toISOString().slice(0,10),'90');
  assert.equal((await ai.generateText(env,'short',{maxOutputTokens:50})).text,'backup');
  env.AI.run=async()=>{throw Error('offline');};
  await assert.rejects(ai.generateText(env,'short'),/application free quota exhausted.*offline/);
  assert.deepEqual(attempts,[['https://api.groq.com/openai/v1/chat/completions','manual']]);
});

test('3.1 recognizes earlier package markers without sending another release notice',async t=>{
  for(const patch of [0,1]){
    const {DB,env,bot,calls}=await harness(t);
    await consent(DB,8);
    await db.setState(DB,0,'release_once_3.1.'+patch,'done:earlier-build');
    env.CF_VERSION_METADATA={id:'renamed-build'};
    await seats.deliveryTick(bot,env);
    assert.equal(await db.getState(DB,0,'release_once_3.1'),'done:earlier-build');
    assert.equal((await db.listAnnouncementDrafts(DB)).length,0);
    assert.equal(calls.filter(c=>c.method==='sendMessage').length,0);
  }
});
