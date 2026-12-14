import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function readTarget(raw=readFileSync(new URL('../wrangler.toml', import.meta.url),'utf8')) {
  const prop=(s,key)=>s.match(new RegExp(`^\\s*${key}\\s*=\\s*['"]([^'"]+)['"]`,'m'))?.[1];
  const worker=prop(raw.split(/^\s*\[/m)[0],'name');
  const blocks=raw.split(/^\s*\[\[d1_databases\]\]/m).slice(1).map(s=>s.split(/^\s*\[/m)[0]);
  const db=blocks.find(b=>prop(b,'binding')==='DB') || '';
  const id=prop(db,'database_id'), name=prop(db,'database_name');
  if (!worker || !name || !uuid.test(id) || /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(id)) {
    throw Error('This folder needs the working v2.9 wrangler.toml with its existing Worker name, DB binding and D1 ID. Do not create a replacement database.');
  }
  return {worker,id,name};
}

export function activeVersion(deployment) {
  const active=deployment?.versions?.filter(v=>Number(v.percentage)>0) || [];
  if (active.length!==1 || Number(active[0].percentage)!==100 || !uuid.test(active[0].version_id))
    throw Error('Could not identify one active Worker version at 100% traffic. Check Cloudflare deployments before upgrading.');
  return active[0].version_id;
}

export function verifyBindings(target,version,allowSetup=false) {
  const bindings=version?.resources?.bindings;
  if (!Array.isArray(bindings)) throw Error('The active Worker binding list is unavailable. Check your Cloudflare account and Worker read access.');
  const byName=new Map(bindings.map(b=>[b.name,b]));
  const db=byName.get('DB');
  if (db?.type!=='d1'||String(db.id||db.database_id).toLowerCase()!==target.id.toLowerCase())
    throw Error('The active Worker and wrangler.toml have different D1 targets. Use the configuration of your running Worker. Do not create a new D1 database.');
  const value=k=>byName.get(k)?.text;
  const has=k=>byName.get(k)?.type==='secret_text' || (typeof value(k)==='string' && value(k).trim().length>0);
  const needsSetup=!byName.has('WEBHOOK_SECRET');
  const missing=['BOT_TOKEN','ADMIN_ID','WEBHOOK_SECRET'].filter(k=>!has(k) &&
    !(k==='WEBHOOK_SECRET' && needsSetup && allowSetup));
  if (missing.length) {
    throw Error('Missing Worker settings: '+missing.join(', ')+'. Check Cloudflare > Workers & Pages > '+target.worker+' > Settings > Variables and Secrets. '+
    (missing.includes('WEBHOOK_SECRET')?'Telegram secret_token must match WEBHOOK_SECRET. Read README.md, Security and settings, before proceeding. ':'')+
    'Keep .dev.vars private. It does not configure the live Worker.');
  }
  if (value('WEBHOOK_SECRET')!==undefined && !/^[a-zA-Z0-9_-]{1,256}$/.test(value('WEBHOOK_SECRET')))
    throw Error('The Worker WEBHOOK_SECRET format is invalid. Follow the webhook steps in README.md.');
  if (value('ADMIN_ID')!==undefined && !String(value('ADMIN_ID')).split(',').some(id=>id.trim()==='1922115674'))
    throw Error('ADMIN_ID does not include 1922115674. Check the selected Worker and administrator list.');
  const confirmed=k=>byName.get(k)?.type==='secret_text'||value(k)?.toLowerCase()==='true';
  const options=[];
  const existing=[];
  const providers=[
    ['Groq',has('GROQ_API_KEY'),'GROQ_FREE_PLAN_CONFIRMED','G'],
    ['Cloudflare Workers',byName.get('AI')?.type==='ai','CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED','C'],
  ];
  for (const [label,available,flag,key] of providers) {
    if (!available) continue;
    if (confirmed(flag)) existing.push(label);
    else if (!byName.has(flag)) options.push({label,flag,key});
  }
  if (has('OPENROUTER_API_KEY') && confirmed('OPENROUTER_ZDR_ONLY_CONFIRMED') && confirmed('OPENROUTER_DATA_COLLECTION_DENIED')) existing.push('OpenRouter');
  if (!existing.length&&!options.length) throw Error('No eligible AI settings found. Verify an existing free plan and the corresponding flag in README.md first.');
  const optional=[];
  for(const [name,flags] of [
    ['OPENROUTER',['OPENROUTER_ZDR_ONLY_CONFIRMED','OPENROUTER_DATA_COLLECTION_DENIED']],
    ['GEMINI',['GEMINI_FREE_TIER_NO_BILLING_CONFIRMED','GEMINI_SERVICE_ELIGIBILITY_CONFIRMED']]
  ]) {
    if(!has(name+'_API_KEY') || flags.some(k=>byName.has(k)&&!confirmed(k))) continue;
    const missing=flags.filter(k=>!byName.has(k));
    if(missing.length) optional.push({name,missing});
  }
  return {existing,options,needsSetup,optional};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const t=readTarget();
    console.log(`Local configuration: Worker ${t.worker} / D1 ${t.name} / ID ending ${t.id.slice(-6)}`);
  } catch(e) {console.error(e.message);process.exitCode=1;}
}
