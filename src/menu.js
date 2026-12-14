import * as db from './db.js';
import { adminIds, nowSec } from './seats.js';

const common = [{command:'start',description:'Open main menu'}];
const groups = [
  ['translate', 'Show original, Persian and English'], ['dictionary', 'Suggest a German word'],
  ['status', 'Show the seven-day grid'], ['flag', 'Flag a report by replying to it'],
  ['help', 'Show commands'], ['rules', 'Get the rules in private'], ['faq', 'Get help in private'], ['id', 'Show my Telegram ID'],
].map(([command,description])=>({command,description}));

export const menuPath='/_reportbot/menu';

// A native commands button cannot send /start. The tiny Telegram Web App
// closes after opening the same private chat panel. Never include a webhook
// path, token or query string in the public button URL.
export async function syncMenu(bot,env) {
  const ids=adminIds(env).filter(id=>id>0);
  const key='telegram_menu_v3';
  const config=JSON.stringify({bot:env.BOT_TOKEN.split(':')[0],ids,version:31});
  const previous=await db.getState(env.DB,0,key);
  if(previous===config)return;
  let button={type:'commands'};
  const hook=await bot.api.getWebhookInfo?.();
  if(hook?.url){
    const u=new URL(hook.url);
    if(u.protocol==='https:' && /^[\w-]+\.[\w-]+\.workers\.dev$/i.test(u.hostname) && !u.port && u.pathname!==menuPath)
      button={type:'web_app',text:'Menu',web_app:{url:u.origin+menuPath}};
  }
  await bot.api.setMyCommands(common,{scope:{type:'all_private_chats'}});
  await bot.api.setMyCommands(groups,{scope:{type:'all_group_chats'}});
  async function set(chat_id) {
    try { await bot.api.setChatMenuButton({chat_id,menu_button:button}); }
    catch (e) {
      if(button.type!=='web_app'||e.error_code!==400)throw e;
      await bot.api.setChatMenuButton({chat_id,menu_button:{type:'commands'}});
    }
  }
  await set();
  for(const id of JSON.parse(previous||'{}').ids||[]){
    if(!ids.includes(id))await bot.api.deleteMyCommands({scope:{type:'chat',chat_id:id}});
  }
  for(const id of ids){
    await bot.api.setMyCommands(common,{scope:{type:'chat',chat_id:id}});
    await set(id);
  }
  await db.setState(env.DB,0,key,config);
}

const html=`<!DOCTYPE html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Strenger Lehrer</title><style>body{color:var(--tg-theme-text-color,#17413b);background:var(--tg-theme-bg-color,#f5faf7);font:17px system-ui;text-align:center;padding:16vh 1em}</style>
<p id="note">Opening the menu…</p>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<script>
(async()=>{
 const app=window.Telegram?.WebApp;
 try{
  if(!app?.initData)throw Error();
  app.ready();
  const response=await fetch(location.pathname,{method:'POST',body:app.initData,credentials:'omit'});
  if(!response.ok)throw Error();
  app.close();
 }catch{document.getElementById('note').textContent='Close this window and send /start in the bot chat.'}
})();
</script></html>`;

const utf8=new TextEncoder();
async function hmac(key,value){
  const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return crypto.subtle.sign('HMAC',k,utf8.encode(value));
}
export async function signedMenuUser(raw,token) {
  if(!token || !raw || raw.length>8192)return null;
  const params=new URLSearchParams(raw);
  if(new Set(params.keys()).size!==[...params].length)return null;
  const hash=params.get('hash');
  const date=Number(params.get('auth_date'));
  if(!/^[a-f0-9]{64}$/.test(hash)||!Number.isSafeInteger(date)||date<nowSec()-300||date>nowSec()+10)return null;
  params.delete('hash');
  params.sort();
  const check=[...params].map(([k,v])=>k+'='+v).join('\n');
  const key=await hmac(utf8.encode('WebAppData'),token);
  const expected=new Uint8Array(await hmac(key,check));
  let diff=0;
  for(let i=0;i<32;i++)diff|=expected[i]^parseInt(hash.slice(i*2,i*2+2),16);
  if(diff)return null;
  let user;
  try {user=JSON.parse(params.get('user'));} catch {return null;}
  return Number.isSafeInteger(user?.id)&&user.id>0&&!user.is_bot ? {user,date}:null;
}

export async function handleMenu(request,env,open) {
  if(request.method==='GET')return new Response(html,{headers:{
    'content-type':'text/html;charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer',
    'content-security-policy':"default-src 'none'; script-src 'unsafe-inline' https://telegram.org; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'"
  }});
  if(request.method!=='POST'||!request.body)return new Response(null,{status:405});
  const length=Number(request.headers.get('content-length'));
  if(!length||length>8192)return new Response(null,{status:413});
  const signed=await signedMenuUser(await request.text(),env.BOT_TOKEN);
  if(!signed)return new Response(null,{status:403});
  // One monotonic claim per account. No launch credentials are retained.
  const {user,date}=signed;
  const claim=await env.DB.prepare(`INSERT INTO bot_state(chat_id,key,value) VALUES(?,'menu_auth_time',?)
    ON CONFLICT(chat_id,key) DO UPDATE SET value=excluded.value
    WHERE CAST(bot_state.value AS INTEGER)<CAST(excluded.value AS INTEGER)`).bind(user.id,String(date)).run();
  if(claim.meta.changes)await open(user);
  return new Response(null,{status:204});
}
