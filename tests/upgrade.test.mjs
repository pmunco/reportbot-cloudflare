import test from 'node:test';
import assert from 'node:assert/strict';
import {readTarget,verifyBindings,activeVersion} from '../scripts/check-target.mjs';
import {upgrade} from '../scripts/upgrade.mjs';

const target=readTarget();
const id='bb133445-0301-4196-94b0-d43000000041';
function env(){
  const bindings=[
    {type:'d1',name:'DB',id:target.id},
    ...['BOT_TOKEN','WEBHOOK_SECRET','ADMIN_ID','GROQ_API_KEY'].map(name=>({name,type:'secret_text'})),
    {name:'AI',type:'ai'}
  ];
  const steps=[], replies=['G','DEPLOY'];
  return {bindings,steps,replies,target,log(){},version:()=>id,info:()=>({resources:{bindings}}),
    ask:async()=>replies.shift(),backup:()=>steps.push('backup'),deploy:args=>steps.push(args)};
}
test('Upgrade accepts the selected configuration and rejects empty database placeholders',()=>{
  assert.equal(target.id.length,36);
  assert.throws(()=>readTarget('name="test"\n[[d1_databases]]\nbinding="DB"\ndatabase_name="test"\ndatabase_id="00000000-0000-0000-0000-000000000000"'),/working v2.9/);
  assert.equal(activeVersion({versions:[{version_id:id,percentage:100}]}),id);
  assert.throws(()=>activeVersion({versions:[{version_id:id,percentage:50},{version_id:id,percentage:50}]}),/active Worker/);
});
test('Mismatched D1 and missing Worker settings prevent any backup or deploy',async()=>{
  for(const name of ['DB','BOT_TOKEN','ADMIN_ID','WEBHOOK_SECRET']){
    const s=env();
    if(name==='DB') s.bindings[0].id='99999999-1234-1234-1234-123456789012';
    else s.bindings.splice(s.bindings.findIndex(b=>b.name===name),1);
    await assert.rejects(upgrade(s),/different D1|Missing Worker settings/);
    assert.deepEqual(s.steps,[]);
  }
});
test('Read-only checks skip prompts, exports and deployment. Secret values are never needed',async()=>{
  const s=env();
  await upgrade({...s,inspect:true});
  assert.deepEqual(s.steps,[]);
  assert.equal(s.replies.length,2);
  s.bindings.push({name:'ADMIN_ID',type:'plain_text',text:'15'});
  assert.throws(()=>verifyBindings(target,s.info()),/ADMIN_ID/);
});
test('Unknown or cancelled decisions cause no cloud changes',async()=>{
  for(const input of [[''],['G',''],['G','yes'],['X','DEPLOY']]){
    const s=env();s.replies.splice(0,2,...input);
    assert.equal(await upgrade(s),false);
    assert.deepEqual(s.steps,[]);
  }
});
test('Existing Worker variables survive and only explicitly confirmed plans are added',async()=>{
  const s=env();
  assert.equal(await upgrade(s),true);
  assert.deepEqual(s.steps,['backup',['deploy','--keep-vars','--var','GROQ_FREE_PLAN_CONFIRMED:true']]);
  const t=env();
  t.bindings.push({type:'plain_text',name:'CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED',text:'true'});
  t.replies.shift();
  assert.equal(await upgrade(t),true);
  assert.deepEqual(t.steps,['backup',['deploy','--keep-vars']]);
});
test('Backup error or change of active version prevents deployment',async()=>{
  const a=env();
  await assert.rejects(upgrade({...a,backup:()=>{throw Error('backup failed');}}),/backup failed/);
  assert.deepEqual(a.steps,[]);
  const b=env();let n=0;
  await assert.rejects(upgrade({...b,version:()=>++n===3?'changed':id}),/changed/);
  assert.deepEqual(b.steps,['backup']);
});

import {readFileSync} from 'node:fs';
test('The Windows inspection path exits before upgrade and errors cannot fall through to a success label',()=>{
  const cmd=readFileSync(new URL('../deploy.cmd',import.meta.url),'utf8').replaceAll('\r\n','\n');
  const wrapper=readFileSync(new URL('../check.cmd',import.meta.url),'utf8');
  assert.match(wrapper,/deploy\.cmd" --inspect/);
  const labels=[...cmd.matchAll(/^:(\w+)$/gm)].map(m=>m[1]);
  assert.equal(labels.length,new Set(labels).size);
  for (const [,label] of cmd.matchAll(/goto :(\w+)/gi)) assert.ok(labels.includes(label));
  assert.match(cmd,/upgrade\.mjs --inspect\n    if errorlevel 1 goto :check_failed[\s\S]*?exit \/b 0\n\)\necho \[4\/4\]/);
  assert.match(cmd,/:deploy_failed\necho Upgrade stopped\.[\s\S]*?goto :failed/);
  assert.equal((cmd.match(/DEPLOYMENT COMPLETED SUCCESSFULLY/g)||[]).length,1);
});

import {existsSync} from 'node:fs';
import {prepareWebhook} from '../scripts/webhook-setup.mjs';

const fakeToken='123456789:'+'x'.repeat(35);
function unsigned(){
  const s=env();
  s.bindings.splice(s.bindings.findIndex(b=>b.name==='WEBHOOK_SECRET'),1);
  s.me={id:123456789,is_bot:true,username:'local_bot'};
  s.webhook={url:'https://'+target.worker+'.example.workers.dev/hook?private=1',max_connections:30,
    allowed_updates:['callback_query','message','chat_member','edited_message']};
  s.lines=[];
  s.log=line=>s.lines.push(line);
  s.request=async(url,opt)=>{
    const method=url.split('/').pop();
    assert.equal(url,'https://api.telegram.org/bot'+fakeToken+'/'+method);
    assert.equal(opt.method,'POST');
    assert.equal(opt.redirect,'error');
    s.steps.push(method);
    let result;
    if(method==='getMe') result=s.me;
    if(method==='getWebhookInfo') result={...s.webhook};
    if(method==='setWebhook'){
      s.sent=JSON.parse(opt.body);
      result=!s.reject;
    }
    return Response.json({ok:true,result});
  };
  s.setup=worker=>prepareWebhook(worker,fakeToken,s.request);
  return s;
}
test('An unsigned v2.9 Worker can be inspected without Telegram or any write',async()=>{
  const s=unsigned();
  await upgrade({...s,inspect:true});
  assert.deepEqual(s.steps,[]);
  assert.equal(s.replies.length,2);
  assert.match(s.lines.join(' '),/WEBHOOK_SECRET is missing/);
});
test('Existing webhook secret skips the setup and never prompts for a token',async()=>{
  const s=env();
  await upgrade({...s,setup:()=>assert.fail()});
  assert.equal(s.steps.length,2);
  assert.equal(s.steps[1].includes('--secrets-file'),false);
});
test('Blank token or cancelled confirmation cannot change the webhook',async()=>{
  const s=unsigned();
  assert.equal(await upgrade({...s,setup:async()=>null}),false);
  assert.deepEqual(s.steps,[]);
  const t=unsigned();t.replies[1]='';
  assert.equal(await upgrade(t),false);
  assert.deepEqual(t.steps,['getMe','getWebhookInfo']);
});
test('A failed export stops before webhook registration',async()=>{
  const s=unsigned();
  await assert.rejects(upgrade({...s,backup:()=>{throw Error('export failed');}}),/export failed/);
  assert.deepEqual(s.steps,['getMe','getWebhookInfo']);
});
test('Back up, register, preserve pending updates, then upload one matching secret and clean up',async()=>{
  const s=unsigned();let path;
  s.deploy=args=>{
    s.steps.push('deploy');
    assert.deepEqual(args.slice(0,-1),['deploy','--keep-vars','--var','GROQ_FREE_PLAN_CONFIRMED:true','--secrets-file']);
    path=args.at(-1);
    assert.match(s.sent.secret_token,/^[0-9a-f]{64}$/);
    assert.deepEqual(JSON.parse(readFileSync(path,'utf8')),{WEBHOOK_SECRET:s.sent.secret_token});
    assert.deepEqual(s.sent,{...s.webhook,drop_pending_updates:false,secret_token:s.sent.secret_token});
  };
  assert.equal(await upgrade(s),true);
  assert.deepEqual(s.steps,['getMe','getWebhookInfo','backup','getWebhookInfo','setWebhook','getWebhookInfo','deploy']);
  assert.equal(existsSync(path),false);
  for(const secret of [fakeToken,s.webhook.url,s.sent.secret_token]) assert.equal(s.lines.join(' ').includes(secret),false);
});
test('A failed upload removes the temporary file. Telegram refusal blocks upload',async()=>{
  const s=unsigned();let file;
  await assert.rejects(upgrade({...s,deploy:args=>{file=args.at(-1);throw Error('upload failed');}}),/upload failed/);
  assert.ok(file && !existsSync(file));
  const t=unsigned();t.reject=true;
  await assert.rejects(upgrade(t),/setWebhook failed/);
  assert.equal(t.steps.at(-1),'setWebhook');
});
test('A changed URL, invalid identity or unrelated webhook cannot be overwritten',async()=>{
  for(const edit of [s=>s.me.id++,s=>s.webhook.url='',s=>s.webhook.url='https://reportbot.bad.workers.dev.example.org',s=>s.webhook.has_custom_certificate=true]){
    const s=unsigned();edit(s);
    await assert.rejects(upgrade(s),/identity|webhook|certificate/);
    assert.ok(!s.steps.includes('backup')&&!s.steps.includes('setWebhook'));
  }
  const s=unsigned();
  await assert.rejects(upgrade({...s,backup:()=>{s.webhook.url+='2';}}),/Webhook changed/);
  assert.ok(!s.steps.includes('setWebhook'));
});
test('Telegram network failures do not expose credentials in errors',async()=>{
  await assert.rejects(prepareWebhook(target.worker,fakeToken,async url=>{throw Error(url);}),
    e=>e.message.includes('getMe failed')&&!e.message.includes(fakeToken));
});

test('Optional confirmations apply only to existing keys, can be skipped and preserve explicit false',async()=>{
  for (const deny of [false,true]) {
    const s=env();
    s.bindings.push(...['OPENROUTER_API_KEY','GEMINI_API_KEY'].map(name=>({name,type:'secret_text'})));
    if(deny) s.bindings.push({name:'GEMINI_SERVICE_ELIGIBILITY_CONFIRMED',type:'plain_text',text:'false'});
    s.replies.splice(1,0,...(deny?['']:['OPENROUTER','GEMINI']));
    assert.equal(await upgrade(s),true);
    for(const flag of ['OPENROUTER_ZDR_ONLY_CONFIRMED','OPENROUTER_DATA_COLLECTION_DENIED','GEMINI_SERVICE_ELIGIBILITY_CONFIRMED','GEMINI_FREE_TIER_NO_BILLING_CONFIRMED'])
      assert.equal(s.steps[1].includes(flag+':true'),!deny);
  }
});
