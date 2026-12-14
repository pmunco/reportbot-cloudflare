// Local verification only. No Cloudflare login, member data or bot token.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const expectedHash='0f0bbf9e98d910fb59936e5ef4563367279ba2a8a000419448356ad6337b31d7';

export function verifyTools({load=require,run=spawnSync,read=readFileSync}={}) {
  let runtime;
  try { runtime=load('workerd'); }
  catch {
    throw Error('Windows workerd.exe is missing. Extract the entire ZIP including vendor into a new local folder and check Windows Security protection history for blocked files.');
  }
  if(createHash('sha256').update(read(runtime.default)).digest('hex')!==expectedHash)
    throw Error('Windows workerd.exe integrity check failed. The file was not executed. Extract a fresh copy of the complete ZIP.');
  const result=run(runtime.default,['--version'],{encoding:'utf8',timeout:20000,windowsHide:true});
  if(result.status!==0) {
    const code=result.error?.code || (result.status==null?'unknown':'0x'+(result.status>>>0).toString(16));
    const hint=code==='0xc0000135' || code==='0xc000007b'
      ?' Install or repair the Microsoft Visual C++ x64 runtime from https://aka.ms/vs/17/release/vc_redist.x64.exe and retry.'
      :' Check Windows Security protection history and Windows application logs.';
    throw Error('Windows workerd.exe was verified but could not start ('+code+').'+hint);
  }
  if(result.stdout.trim()!=='workerd '+runtime.compatibilityDate)
    throw Error('The local Cloudflare runtime version does not match the installed package.');
  load('esbuild').transformSync('const ok = true');
  load('sharp');
  return result.stdout.trim();
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.platform!=='win32'||!['x64','arm64'].includes(process.arch))
      throw Error('This Windows launcher requires x64 or ARM64 Node.js. Install 64-bit Node.js 24 LTS.');
    console.log('Verified local tools including '+verifyTools()+'.');
  }catch(e){console.error(e.message);process.exitCode=1;}
}
