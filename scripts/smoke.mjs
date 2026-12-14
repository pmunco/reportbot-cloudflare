// Offline Cloudflare emulator. All outbound requests terminate in this function.
import { createHmac } from 'node:crypto';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { RULES_VERSION } from '../src/consent.js';
import { todayTehran } from '../src/logic.js';

const secret='local-test-secret';
const me={id:501,username:'test_quiz_bot',first_name:'Test',is_bot:true};
const admin=1922115674;
const calls=[];
let seq=100;
const emulator=new Miniflare(convertV4MiniflareOptions({
  modules:true,scriptPath:'dist/index.js',compatibilityDate:'2024-11-01',compatibilityFlags:['nodejs_compat'],
  bindings:{TEST_USER_IDS:'8',BOT_TOKEN:'501:local-test',ADMIN_ID:String(admin),WEBHOOK_SECRET:secret,GROQ_API_KEY:'local-example',GROQ_FREE_PLAN_CONFIRMED:'true'},
  d1Databases:['DB'],
  outboundService:async request=>{
    const url=new URL(request.url);
    if(url.host==='api.groq.com'){
      const input=await request.json();
      assert.equal(input.model,'openai/gpt-oss-20b');
      const output={question:'',revision:'The menu is missing.'};
      return Response.json({choices:[{message:{content:JSON.stringify(output)}}]});
    }
    assert.equal(url.host,'api.telegram.org');
    const method=url.pathname.split('/').pop();
    const args=await request.json();
    calls.push({method,...args});
    let result=true;
    if(method==='getMe')result=me;
    if(method==='sendMessage')result={message_id:++seq,text:args.text,chat:{id:args.chat_id}};
    if(method==='getChatMember')result={status:'member',user:{id:args.user_id}};
    if(method==='getChat')result={id:args.chat_id,type:'supergroup',title:'Test'};
    return Response.json({ok:true,result});
  },
}));

try {
  const DB=await emulator.getD1Database('DB');
  const post=async (id,text,sender=admin,secretToken=secret)=>{
    const cmd=text.match(/^\/\w+/);
    const message={chat:{type:'private',id:sender},from:{id:sender,is_bot:false,first_name:'Student'},text,
      date:Math.floor(Date.now()/1000),message_id:id,entities:cmd?[{type:'bot_command',offset:0,length:cmd[0].length}]:[]};
    const response=await emulator.dispatchFetch('https://worker.local/hook',{
      method:'POST',headers:{'content-type':'application/json','x-telegram-bot-api-secret-token':secretToken},
      body:JSON.stringify({update_id:id,message})});
    await response.text();
    return response.status;
  };
  const click=async (id,data,sender=8)=>{
    const from={id:sender,is_bot:false,first_name:'Student'};
    const callback_query={id:String(id),chat_instance:'local',from,data,
      message:{chat:{type:'private',id:sender},from:me,message_id:seq,text:'screen',date:Math.floor(Date.now()/1000)}};
    const response=await emulator.dispatchFetch('https://worker.local/hook',{
      method:'POST',headers:{'content-type':'application/json','x-telegram-bot-api-secret-token':secret},
      body:JSON.stringify({update_id:id,callback_query})});
    assert.equal(response.status,200);
    await response.text();
    await waitFor(id);
  };
  const waitFor=async id=>{
    for(let i=0;i<100;i++){
      const row=await DB.prepare('SELECT * FROM webhook_updates WHERE update_id=?').bind(id).first();
      if(row&&row.payload===null) return;
      await sleep(30);
    }
    throw new Error('Pending update '+id);
  };
  assert.equal(await post(1,'/panel',admin,'invalid'),401);
  assert.equal(await post(2,'/panel'),200);
  await waitFor(2);
  assert.ok(calls.some(c=>c.method==='sendMessage'&&c.chat_id===admin&&c.reply_markup));
  const n=calls.length;
  assert.equal(await post(2,'/panel'),200);
  await sleep(30);
  assert.equal(calls.length,n);
  console.log('PASS  Worker boot, fresh D1, webhook authentication, private admin panel and duplicate delivery');
  await DB.prepare("INSERT INTO level_groups VALUES(-77,'B1',10,'2026-01-02')").run();
  await DB.prepare("INSERT INTO groups VALUES(-77,'Group')").run();
  await post(3,'/d-themes');
  await waitFor(3);
  assert.ok(calls.some(c=>c.reply_markup?.inline_keyboard.flat().some(b=>b.callback_data==='themes:off:-77')));
  console.log('PASS  Private theme management via Telegram command entity /d');
  const date=todayTehran();
  await DB.prepare("INSERT INTO users(user_id,lang,created_at,rules_ok,consent_version) VALUES(8,'en',?,1,?)").bind(date,RULES_VERSION).run();
  await DB.prepare("INSERT INTO reports(chat_id,user_id,date,text,text_hash,created_at) VALUES(-77,7,?,'Ein kurzer Bericht.','test',?)").bind(date,date).run();
  const questions=Array.from({length:3},(_,i)=>({question:'Frage '+(i+1)+'?',expected_answer:'Test'}));
  await DB.prepare("INSERT INTO report_comprehension_quizzes(report_id,chat_id,report_date,author_user_id,questions_json,created_at,closes_at) VALUES(1,-77,?,7,?,1,9999999999)").bind(date,JSON.stringify(questions)).run();
  await post(200,'/start quiz_1',8);
  await waitFor(200);
  for(const id of [201,202,203]){
    await post(id,'Test',8);
    await waitFor(id);
  }
  assert.ok(calls.some(c=>c.text?.includes('Ein kurzer Bericht.')));
  assert.equal(calls.filter(c=>c.method==='editMessageText'&&c.text.includes('✍️ Test')).length,3);
  assert.equal((await DB.prepare('SELECT COUNT(*) n FROM report_comprehension_answers').first()).n,3);
  console.log('PASS  Private quiz from deep link through three answers using bundled grammY and emulated D1');
  assert.equal((await DB.prepare('SELECT SUM(amount) n FROM points_ledger WHERE user_id=8').first()).n,3);
  await post(204,'/points',8);await waitFor(204);
  assert.ok(calls.some(c=>c.text?.includes('Points display is paused')));
  await post(205,'/suggestions',8);await waitFor(205);
  await click(206,'fb:bug');
  await post(207,'Menu missing',8);await waitFor(207);
  const draft=await DB.prepare('SELECT * FROM feedback WHERE id=1').first();
  assert.equal(draft.revision,'The menu is missing.');
  assert.equal((await DB.prepare("SELECT COUNT(*) n FROM bot_state WHERE key GLOB 'ai_quota:groq:*'").first()).n,4);
  await click(208,'fb:send:1');
  await click(209,'review:approved:1',admin);
  assert.equal((await DB.prepare('SELECT status FROM feedback WHERE id=1').first()).status,'approved');
  await click(210,'locks:close:-77',admin);
  assert.equal((await DB.prepare('SELECT locked FROM group_locks WHERE chat_id=-77').first()).locked,1);
  console.log('PASS  Paused points, suggestion review, mocked AI, atomic quota reservation and admission lock');

  const route='https://worker.local/_reportbot/menu';
  const page=await emulator.dispatchFetch(route);
  assert.match(await page.text(),/Telegram/);
  const ts=Math.floor(Date.now()/1000);
  const user=JSON.stringify({id:8,first_name:'Student'});
  const sign=createHmac('sha256','WebAppData').update('501:local-test').digest();
  const hash=createHmac('sha256',sign).update('auth_date='+ts+'\nuser='+user).digest('hex');
  const raw=new URLSearchParams({user,auth_date:ts,hash}).toString();
  const open=body=>emulator.dispatchFetch(route,{method:'POST',body});
  assert.equal((await open(raw+'x')).status,403);
  const beforeMenu=calls.length;
  assert.equal((await open(raw)).status,204);
  assert.equal((await open(raw)).status,204);
  assert.equal(calls.slice(beforeMenu).filter(c=>c.method==='sendMessage'&&c.chat_id===8&&
    c.reply_markup?.inline_keyboard.flat().some(b=>b.callback_data==='fb:home')).length,1);
  assert.ok(!calls.slice(beforeMenu).some(c=>c.method==='deleteMessage'&&c.message_id===0));
  console.log('PASS  Signed private Menu opens the Start screen once and rejects altered data');

  const draftRaw=JSON.stringify({chat_ids:[-77,-78],text:'Group smoke',message:700});
  await DB.prepare("INSERT INTO bot_state(chat_id,key,value) VALUES(0,?,?)").bind('group_bcast_draft_'+admin,draftRaw).run();
  await click(211,'a:bcgpost:700',admin);
  for(let n=0;n<100;n++){
    if((await DB.prepare('SELECT status FROM group_broadcasts LIMIT 1').first())?.status==='done')break;
    await sleep(20);
  }
  assert.deepEqual(calls.filter(c=>c.text==='Group smoke').map(c=>c.chat_id),[-77,-78]);
  assert.equal((await DB.prepare('SELECT status FROM group_broadcasts LIMIT 1').first()).status,'done');
  console.log('PASS  Immediate group delivery on a real emulated Worker request without cron');
  await post(212,'/clearuserhistory 8',admin);
  await waitFor(212);
  const erase=calls.flatMap(c=>c.reply_markup?.inline_keyboard?.flat()||[]).find(b=>b.callback_data?.startsWith('tr:yes:'));
  assert.ok(erase);
  await click(213,erase.callback_data,admin);
  assert.equal(await DB.prepare('SELECT * FROM users WHERE user_id=8').first(),null);
  assert.equal((await DB.prepare('SELECT COUNT(*) n FROM report_comprehension_answers').first()).n,0);
  assert.equal((await DB.prepare('SELECT COUNT(*) n FROM reports WHERE user_id=7').first()).n,1);
  await post(214,'/start',8);
  await waitFor(214);
  assert.equal((await DB.prepare('SELECT rules_ok FROM users WHERE user_id=8').first()).rules_ok,0);
  assert.ok(calls.at(-1).reply_markup?.inline_keyboard.flat().some(b=>b.callback_data==='lang:de'));
  console.log('PASS  Confirmed test account reset on D1, independent report preserved and fresh onboarding');
} finally {
  await emulator.dispose();
}
