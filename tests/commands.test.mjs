import test from 'node:test';
import assert from 'node:assert/strict';
import { Composer } from 'grammy';
import { createBot } from '../src/index.js';
import { helpText } from '../src/i18n.js';
import { syncMenu } from '../src/menu.js';

const personal = 'start report dictionary suggestions points help faq support rules id'.split(' ');
const groups = 'translate dictionary status flag help rules faq id'.split(' ');
const admin = 'panel backup clearuserhistory ban unban restore aitest d_themes e_themes lockgroup unlockgroup'.split(' ');
const moderation = 'addgroup removegroup invalidate kick unban'.split(' ');
const expected = new Set([...personal,...groups,...admin,...moderation,'ping']);

// Observe real registrations, including command arrays and loop-generated names.
// Restore grammY before dispatching any handlers.
function registrations() {
  const handlers=[];
  const original=Composer.prototype.command;
  try {
    Composer.prototype.command=function(names,...args) {
      handlers.push(...[names].flat());
      return original.call(this,names,...args);
    };
    createBot({BOT_TOKEN:'501:local-test'});
  } finally { Composer.prototype.command=original; }
  return handlers;
}

test('Command audit | 29 unique names, one intentionally scoped pair and no retired translation routes',()=>{
  const names=registrations();
  assert.deepEqual(new Set(names),expected);
  assert.deepEqual(names.filter((name,i)=>names.indexOf(name)!==i),['unban']);
  assert.equal(expected.size,29);
  assert.deepEqual(names.filter(n=>n.startsWith('translat')),['translate']);
  for(const name of names)assert.match(name,/^[a-z0-9_]{1,32}$/);
});

test('Command audit | English, Persian and German help match every supported user and admin command',()=>{
  const list=text=>new Set([...text.matchAll(/\/([a-z][a-z0-9_-]+)/g)].map(m=>m[1]));
  for(const lang of ['en','de','fa']) {
    assert.deepEqual(list(helpText(lang,false)),new Set([...personal,...groups]));
    assert.deepEqual(list(helpText(lang,true)),new Set([...personal,...groups,...admin,...moderation]));
    assert.ok(helpText(lang,true).length<4096);
  }
});

test('Command audit | Telegram scopes only advertise valid and actionable commands without duplicates',async()=>{
  const commands=[];
  const DB={prepare(){return {bind(){return this;},async first(){return null;},async run(){}};}};
  const api={async setMyCommands(menu,{scope}){commands.push({menu,scope});}, async setChatMenuButton(){}};
  await syncMenu({api},{DB,ADMIN_ID:'42',BOT_TOKEN:'501:local-test'});
  assert.equal(commands.length,3);
  for(const {menu,scope} of commands) {
    const names=menu.map(m=>m.command);
    assert.equal(new Set(names).size,names.length);
    assert.ok(menu.every(m=>expected.has(m.command)&&m.description.trim()&&m.description.length<=256));
    if(scope.type==='all_private_chats') assert.deepEqual(names,['start']);
    else if(scope.type==='all_group_chats') assert.deepEqual(new Set(names),new Set(groups));
    else {
      assert.equal(scope.chat_id,42);
      assert.deepEqual(names,['start']);
    }
  }
});
