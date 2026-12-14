// Runs on the operator's computer only, never inside the Worker.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';

export async function hiddenToken() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('Open deploy.cmd in an interactive terminal.');
  const muted=new Writable({write(_chunk,_enc,done){done();}});
  const rl=createInterface({input:process.stdin,output:muted,terminal:true,historySize:0});
  process.stdout.write('Paste the current Telegram bot token here, then Enter (input hidden, blank cancels): ');
  const cancel=new AbortController();
  rl.once('SIGINT',()=>cancel.abort());
  try {return (await rl.question('',{signal:cancel.signal})).trim();}
  catch {return '';}
  finally {rl.close();process.stdout.write('\n');}
}

function checkHook(info,worker) {
  let link;
  try {link=new URL(info?.url);} catch {throw Error('This bot has no existing HTTPS webhook. No changes made. Check the selected bot.');}
  const parts=link.hostname.split('.');
  if (link.protocol!=='https:' || link.username || link.password || link.port ||
      parts.length!==4 || parts[0]!==worker.toLowerCase() || parts.slice(2).join('.')!=='workers.dev') {
    throw Error('The active webhook does not match the expected Worker hostname. Automatic setup stopped. For custom domains follow README.md.');
  }
  if (info.has_custom_certificate) throw Error('A custom webhook certificate requires manual setup. No change made.');
  return link.hostname;
}

export async function prepareWebhook(worker,token,request=fetch) {
  if (!/^[0-9]{5,16}:[a-zA-Z0-9_-]{25,100}$/.test(token)) throw Error('Unexpected bot token format. Use the existing BotFather token only on this computer.');
  async function telegram(method,body={}) {
    let payload;
    try {
      const response=await request('https://api.telegram.org/bot'+token+'/'+method,{
        method:'POST',redirect:'error',headers:{'content-type':'application/json'},
        body:JSON.stringify(body),signal:AbortSignal.timeout(20000)
      });
      if(response.ok) payload=await response.json();
    } catch { /* Exception URLs can contain the token. Never display them. */ }
    if (!payload?.ok || !payload.result) throw Error('Telegram '+method+' failed. Verify the current token and access to api.telegram.org. No Worker upload started.');
    return payload.result;
  }
  const me=await telegram('getMe');
  if (!me.is_bot || String(me.id)!==token.split(':')[0] || !/^[a-zA-Z0-9_]{5,32}$/.test(me.username))
    throw Error('Could not verify the Telegram bot identity.');
  const first=await telegram('getWebhookInfo');
  const host=checkHook(first,worker);
  return {
    username:me.username,host,
    async register(secret) {
      const current=await telegram('getWebhookInfo');
      checkHook(current,worker);
      if (current.url!==first.url) throw Error('Webhook changed during verification. Run the check again.');
      const body={url:current.url,secret_token:secret,drop_pending_updates:false};
      if (current.max_connections) body.max_connections=current.max_connections;
      // Preserve subscribed updates. Omitting allowed_updates retains Telegram's previous setting.
      if (current.allowed_updates?.length) body.allowed_updates=[...new Set([...current.allowed_updates,'message','chat_member','callback_query'])];
      if(await telegram('setWebhook',body)!==true) throw Error('Telegram did not confirm the change. Upload stopped.');
      const after=await telegram('getWebhookInfo');
      if (after.url!==first.url) throw Error('Webhook URL could not be confirmed. Upload stopped.');
    }
  };
}

// A single Wrangler deploy stores the secret alongside v3, keeping v2.9 active until cutover.
// Only the generated webhook secret enters the temporary file, never the Telegram bot token.
export async function deployWithWebhook({hook,deploy,args,unchanged}) {
  const dir=mkdtempSync(join(tmpdir(),'reportbot-'));
  const file=join(dir,'secret.json');
  try {
    const secret=randomBytes(32).toString('hex');
    writeFileSync(file,JSON.stringify({WEBHOOK_SECRET:secret}),{flag:'wx',mode:0o600});
    await hook.register(secret);
    if (!unchanged()) throw Error('The active Worker changed during setup. Check Cloudflare before continuing.');
    await deploy([...args,'--secrets-file',file]);
  } finally {rmSync(dir,{recursive:true,force:true});}
}
