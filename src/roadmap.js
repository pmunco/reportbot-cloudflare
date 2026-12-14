import { InputFile } from 'grammy';
import features from '../docs/features.json' with {type:'json'};
import { APP_VERSION } from './release.js';

const sections={current:'Current features',bugs:'Bugs',high:'High priority',medium:'Medium priority',low:'Low priority',unranked:'Awaiting priority'};
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// Private, on-demand document. Read only the chosen submission, never the
// clarification transcript, author identifiers or unsubmitted drafts.
export async function roadmapHtml(DB,page=0) {
  const size=100;
  const rows=await DB.prepare(`SELECT id,submitted,category,priority FROM feedback WHERE status='approved'
    ORDER BY CASE WHEN category='bug' THEN 0 WHEN priority='high' THEN 1 WHEN priority='medium' THEN 2
    WHEN priority='low' THEN 3 ELSE 4 END, id LIMIT ? OFFSET ?`).bind(size+1,page*size).all();
  const content=Object.fromEntries(Object.keys(sections).map(k=>[k,page?[]:[...(features[k]||[])]]));
  for (const row of rows.results.slice(0,size)){
    const section=row.category==='bug'?'bugs':row.priority||'unranked';
    content[section].push(['#'+row.id,row.submitted]);
  }
  const body=Object.entries(sections).map(([k,name])=>{
    if(!content[k].length)return '';
    return `<h2>${name}</h2>`+content[k].map(([title,text])=>
      `<article><b>${escape(title)}</b><p dir="auto">${escape(text)}</p></article>`).join('');
  }).join('');
  return {more:rows.results.length>size,html:`<!doctype html><html lang="en"><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>ReportBot roadmap</title>
  <style>body{font:16px/1.5 system-ui;color:#162e42;max-width:760px;margin:3rem auto;padding:0 1rem}
  h2{color:#086c60;border-bottom:1px solid #aacdc7;break-after:avoid}
  article{break-inside:avoid}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:3px 0 16px}
  @media print{body{margin:0;font-size:11pt}}</style>
  <h1>ReportBot v${APP_VERSION} · Roadmap${page?' · continued':''}</h1>${body}</html>`};
}

export async function sendRoadmap(ctx,DB,page=0) {
  const {html,more}=await roadmapHtml(DB,page);
  return ctx.replyWithDocument(new InputFile(new TextEncoder().encode(html),`Private-roadmap-${page+1}.html`),{
    // A private attachment can be saved locally and printed from the browser.
    disable_notification:true,
    ...(more?{reply_markup:{inline_keyboard:[[{text:'Next 100',callback_data:'review:roadmap:'+(page+1)}]]}}:{})
  });
}
