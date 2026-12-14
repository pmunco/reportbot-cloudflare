import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {verifyTools} from '../scripts/windows-tools.mjs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const lock=JSON.parse(read('package-lock.json')).packages;

test('Windows setup includes optional tools offline, validates them, then runs the full checks',()=>{
  const cmd=read('deploy.cmd').toString();
  const ci=cmd.match(/^call npm ci .+$/m)[0];
  for(const opt of ['--offline','--include=dev','--include=optional','--ignore-scripts']) assert.ok(ci.includes(opt));
  assert.ok(cmd.indexOf(ci)<cmd.indexOf('windows-tools.mjs') && cmd.indexOf('windows-tools.mjs')<cmd.indexOf('call npm run check'));
  assert.match(cmd,/windows-tools\.mjs\r?\nif errorlevel 1 goto :tools_failed/);
});
test('Both Windows architectures have local packages with the original integrity hashes',()=>{
  for(const [name,p] of Object.entries(lock)){
    if(!name||p.os&&!p.os.includes('win32')||p.cpu&&!p.cpu.some(c=>['x64','arm64'].includes(c))) continue;
    assert.match(p.resolved,/^file:vendor\/[\w.+-]+\.tgz$/);
    const [algo,value]=p.integrity.split('-');
    assert.equal(createHash(algo).update(read(p.resolved.slice(5))).digest('base64'),value,name);
  }
  const native=lock['node_modules/@cloudflare/workerd-windows-64'];
  assert.equal(native.version,lock['node_modules/workerd'].version);
  for(const cpu of ['x64','arm64']) assert.ok(native.cpu.includes(cpu));
});
test('Missing or damaged Windows executable stops before launch',()=>{
  const run=()=>assert.fail('an unverified file must never be executed');
  assert.throws(()=>verifyTools({load(){throw Error('missing');},run}),/missing/);
  assert.throws(()=>verifyTools({load:()=>({default:'example'}),read:()=>Buffer.from('bad'),run}),/integrity/);
});
