/* Verify headless Chrome teardown leaves no orphaned Chrome or crashpad processes. */
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {start, sleep} from './lib.mjs';
import {listChromePids, makeUserDataDir, spawnChrome, stopChrome} from './chrome.mjs';

const HERE=fileURLToPath(new URL('.', import.meta.url));
const fails=[];
const ok=(name,pass,info)=>{
 if(!pass)fails.push(info==null?name:name+' '+JSON.stringify(info));
 console.log((pass?'PASS ':'FAIL ')+name+(info!=null&&!pass?' '+JSON.stringify(info):''));
};

function pidsForDir(dir){
 return listChromePids().filter(p=>String(p.args||'').includes(dir));
}

function pidsForGroup(pgid){
 return listChromePids().filter(p=>p.pgid===pgid||p.pid===pgid);
}

const before=listChromePids();
const ud=makeUserDataDir('cdp-cleanup');
const t=await start({base:'about:blank',ud});
await sleep(400);
const live=pidsForDir(ud);
ok('start() launches headless Chrome with the temp user-data-dir', live.length>0, {ud, live:live.map(p=>({pid:p.pid,comm:p.comm}))});
const pgid=t.chromePid;
t.close();
await sleep(200);
const afterClose=pidsForDir(ud).concat(pidsForGroup(pgid));
const leftover=[...new Map(afterClose.map(p=>[p.pid,p])).values()];
ok('close() leaves no Chrome process for that user-data-dir or process group', leftover.length===0, leftover);
ok('close() removes the temporary user-data-dir', !fs.existsSync(ud), ud);

const ud2=makeUserDataDir('cdp-cleanup-term');
const child=spawn(process.execPath,['--input-type=module','-e', `
  import {spawnChrome} from ${JSON.stringify(pathToFileURL(HERE+'chrome.mjs').href)};
  const ud=${JSON.stringify(ud2)};
  spawnChrome(['--headless=new','--no-sandbox','--disable-gpu','--user-data-dir='+ud,'about:blank'],{userDataDir:ud});
  setTimeout(()=>{}, 30000);
`], {stdio:'ignore'});
let ready=false;
for(let i=0;i<40;i++){
 if(pidsForDir(ud2).length){ready=true;break}
 await sleep(150);
}
ok('signal helper child launched Chrome', ready, {ud:ud2, pids:pidsForDir(ud2).map(p=>p.pid)});
try{process.kill(child.pid,'SIGTERM')}catch{}
await new Promise(resolve=>{
 const t0=Date.now();
 const iv=setInterval(()=>{
  if(child.exitCode!=null||Date.now()-t0>4000){clearInterval(iv);resolve()}
 },50);
});
await sleep(300);
if(child.exitCode==null){try{process.kill(child.pid,'SIGKILL')}catch{}}
const afterTerm=pidsForDir(ud2);
ok('SIGTERM on the test process leaves no Chrome process for that user-data-dir', afterTerm.length===0, afterTerm);
try{if(fs.existsSync(ud2))fs.rmSync(ud2,{recursive:true,force:true})}catch{}

const after=listChromePids().filter(p=>!before.some(b=>b.pid===p.pid));
ok('cleanup test itself leaves no new Chrome processes', after.length===0, after);

if(fails.length){
 console.log('CHROME CLEANUP SUMMARY: failed '+fails.length);
 for(const f of fails)console.log(' - '+f);
 process.exit(1);
}
console.log('CHROME CLEANUP SUMMARY: all passed');
