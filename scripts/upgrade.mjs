// Existing secret installations and read-only checks never prompt for a bot token.
import {hiddenToken,prepareWebhook,deployWithWebhook} from './webhook-setup.mjs';
import {spawnSync} from 'node:child_process';
import {readFileSync, mkdirSync, statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {readTarget, activeVersion, verifyBindings} from './check-target.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const wrangler=join(root,'node_modules','wrangler','bin','wrangler.js');

function run(args,live=false) {
  const r=spawnSync(process.execPath,[wrangler,...args],{
    cwd:root,encoding:'utf8',shell:false,stdio:live?'inherit':['ignore','pipe','pipe'],
    env:{...process.env,NO_COLOR:'1',WRANGLER_SEND_METRICS:'false',WRANGLER_HIDE_BANNER:'true'},maxBuffer:8*1024*1024
  });
  // Wrangler output can include private binding metadata or a signed export URL.
  if(r.status!==0) throw Error('Wrangler '+args[0]+' failed. Verify login, account selection and permissions for the Worker and D1. '+(live?'Check the current deployment in Cloudflare.':'No deploy command was sent.'));
  return r.stdout || '';
}
function metadata(args) {
  const output=run([...args,'--json']);
  const start=output.indexOf('{'),end=output.lastIndexOf('}');
  try {return JSON.parse(output.slice(start,end+1));}
  catch {throw Error('Could not read Worker metadata from Wrangler. Confirm the selected Cloudflare account. No deployment attempted.');}
}
function saveBackup() {
  const dir=resolve(root,'..','ReportBot-private-backups');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const out=join(dir,`before-v3.1-${new Date().toISOString().replaceAll(':','-')}.sql`);
  run(['d1','export','DB','--remote','--output',out]);
  if(!statSync(out).size) throw Error('D1 export is empty. Deployment cancelled.');
  const sql=readFileSync(out,'utf8');
  for(const name of ['users','members','reports']){
    if(!new RegExp('CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?["\\x60\\[]?'+name+'\\b','i').test(sql))
      throw Error('The backup is missing the expected '+name+' table. No deployment attempted.');
  }
  console.log('Private SQL export saved to '+out);
}

export async function upgrade({target,version,info,ask,backup,deploy,setup,inspect=false,log=console.log}) {
  const before=version();
  const {existing,options,needsSetup,optional}=verifyBindings(target,info(before),Boolean(setup)||inspect);
  log(`Worker ${target.worker} matches D1 ${target.name} (ID ending ${target.id.slice(-6)}).`);
  log('Active version for rollback: '+before);
  log('Found BOT_TOKEN and ADMIN_ID. Check that ADMIN_ID includes 1922115674.');
  if(needsSetup){
    log('WEBHOOK_SECRET is missing. deploy.cmd can create it during the upgrade from v2.9.');
    log('Use the current bot token only at the hidden prompt on this PC. Never send it in chat.');
  } else log('Found WEBHOOK_SECRET. Keep the matching Telegram secret in place.');
  log('Existing AI routes with confirmation settings: '+(existing.join(', ')||'none'));
  log('Hidden flags, provider plans, Telegram delivery and model availability cannot be verified here.');
  for (const item of optional) log(item.name+' key detected. Optional setup is available during upgrade.');
  if(inspect) {
    if(options.length) log('Free plans you can confirm at upgrade time: '+options.map(o=>o.label).join(', '));
    log('Read-only checks finished. No deployment or backup attempted.');
    return false;
  }
  let vars=[];
  if(!existing.length) {
    log('Only choose a service after verifying the account is on its Free plan.');
    for (const o of options) log(o.key+' = confirm '+o.label+' Free and set '+o.flag+'=true on deployment');
    if(options.length===2) log('B = confirm both Free plans');
    const key=(await ask('Free plan confirmed (Enter cancels): ')).trim().toUpperCase();
    const selected=options.filter(o=>o.key===key || (key==='B' && options.length===2));
    if(!selected.length) return false;
    vars=selected.flatMap(o=>['--var',o.flag+':true']);
  }
  for(const {name,missing} of optional) {
    if(name==='OPENROUTER') log('Confirm only if all OpenRouter endpoints require zero retention and training, publication and data collection are disabled.');
    else {
      log('Gemini is optional for fictional, non-personal drafts only. Google may train on inputs and outputs and use human reviewers.');
      log('Confirm a free project with no billing, professional use, and an eligible adult-only service with access limited to supported free regions.');
      log('Do not confirm if minors are likely, or if offered in Iran, the EEA, UK, Switzerland or other ineligible regions. See docs/OPERATIONS.md.');
    }
    const choice=(await ask('Type '+name+' to confirm or press Enter to skip: ')).trim().toUpperCase();
    if(choice===name) vars.push(...missing.flatMap(flag=>['--var',flag+':true']));
    else if(choice) return false;
  }
  let hook;
  if (needsSetup) {
    log('One-time setup: check the running bot and its current webhook with Telegram.');
    hook=await setup(target.worker);
    if (!hook) return false;
    log('Bot @'+hook.username+' | existing webhook host '+hook.host);
    log('Confirm ONLY if both match your running bot and Worker. Enter cancels.');
    log('After backup, setup keeps the webhook URL and pending updates and sets the same new secret in Telegram and Cloudflare.');
  }
  log('This saves a private SQL backup to ../ReportBot-private-backups and updates the existing Worker.');
  log('Keep that folder private. The Worker can send update notices to members.');
  const response=await ask('Type DEPLOY to proceed, or press Enter to cancel: ');
  if(response.trim()!=='DEPLOY') return false;
  if(version()!==before) throw Error('Worker changed during verification. Run the checks again.');
  await backup();
  if(version()!==before) throw Error('Worker changed during backup. Run the checks again.');
  const args=['deploy','--keep-vars',...vars];
  if(hook) await deployWithWebhook({hook,deploy,args,unchanged:()=>version()===before});
  else await deploy(args);
  return true;
}

async function main() {
  const target=readTarget();
  const inspect=process.argv.includes('--inspect');
  if(!inspect && !process.stdin.isTTY) throw Error('Open deploy.cmd from an interactive terminal.');
  const auth=run(['whoami']);
  if(/not authenticated/i.test(auth)) run(['login'],true);
  const args=['--name',target.worker];
  const ok=await upgrade({
    target,inspect,
    version:()=>activeVersion(metadata(['deployments','status',...args])),
    info:id=>metadata(['versions','view',id,...args]),
    ask:async prompt=>{
      const rl=createInterface({input:process.stdin,output:process.stdout});
      try {return await rl.question(prompt);} finally {rl.close();}
    },
    setup:async worker=>{
      const token=await hiddenToken();
      return token ? prepareWebhook(worker,token) : null;
    },
    backup:saveBackup,deploy:args=>run(args,true)
  });
  if(!ok&&!inspect){console.log('Cancelled. No deployment attempted.');process.exitCode=2;}
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
}
