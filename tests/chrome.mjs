/* Headless Chrome spawn and teardown for the browser tests.
   Chrome is started in its own process group on POSIX so zygote, GPU, utility,
   renderer, and chrome_crashpad_handler children can be stopped together. */
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';

const tracked=new Set();
let hooksInstalled=false;
const isWin=process.platform==='win32';

function sleepSync(ms){
 const buf=new Int32Array(new SharedArrayBuffer(4));
 Atomics.wait(buf,0,0,ms);
}

function userDataDirFromArgs(args){
 for(const a of args||[]){
  if(typeof a==='string'&&a.startsWith('--user-data-dir='))return a.slice('--user-data-dir='.length);
 }
 return null;
}

function groupAlive(pid){
 if(!pid)return false;
 try{
  if(isWin)process.kill(pid,0);
  else process.kill(-pid,0);
  return true;
 }catch{
  try{process.kill(pid,0);return true}catch{return false}
 }
}

function signalGroup(pid,signal){
 if(!pid)return;
 try{
  if(isWin){
   if(signal==='SIGKILL')spawnSync('taskkill',['/pid',String(pid),'/T','/F'],{stdio:'ignore'});
   else process.kill(pid,signal);
  }else process.kill(-pid,signal);
 }catch{
  try{process.kill(pid,signal)}catch{}
 }
}

function removeUserDataDir(dir){
 if(!dir)return;
 try{fs.rmSync(dir,{recursive:true,force:true})}catch{}
}

export function listChromePids(){
 const out=spawnSync('ps',['-eo','pid=,ppid=,pgid=,comm=,args='],{encoding:'utf8'});
 const rows=[];
 for(const line of String(out.stdout||'').split('\n')){
  const m=line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
  if(!m)continue;
  const rec={pid:Number(m[1]),ppid:Number(m[2]),pgid:Number(m[3]),comm:m[4],args:m[5]};
  if(/chrome|chromium|crashpad/i.test(rec.comm)||/chrome|chromium|crashpad|\/tmp\/cdp-/.test(rec.args))rows.push(rec);
 }
 return rows;
}

export function stopChrome(handle){
 if(!handle||handle.stopped)return;
 handle.stopped=true;
 const pid=handle.pid||(handle.child&&handle.child.pid);
 if(pid&&groupAlive(pid)){
  signalGroup(pid,'SIGTERM');
  const t0=Date.now();
  while(Date.now()-t0<1200&&groupAlive(pid))sleepSync(50);
  if(groupAlive(pid)){
   signalGroup(pid,'SIGKILL');
   const t1=Date.now();
   while(Date.now()-t1<500&&groupAlive(pid))sleepSync(50);
  }
 }
 try{if(handle.child&&handle.child.exitCode==null)handle.child.kill('SIGKILL')}catch{}
 removeUserDataDir(handle.userDataDir);
 tracked.delete(handle);
}

export function stopAllChrome(){
 for(const handle of [...tracked])stopChrome(handle);
}

function onSignal(sig){
 stopAllChrome();
 process.exit(sig==='SIGINT'?130:143);
}

export function installChromeCleanup(){
 if(hooksInstalled)return;
 hooksInstalled=true;
 process.on('SIGINT',()=>onSignal('SIGINT'));
 process.on('SIGTERM',()=>onSignal('SIGTERM'));
 process.on('SIGHUP',()=>onSignal('SIGHUP'));
 process.on('exit',()=>stopAllChrome());
 process.on('uncaughtException',err=>{
  stopAllChrome();
  console.error(err);
  process.exit(1);
 });
 process.on('unhandledRejection',err=>{
  stopAllChrome();
  console.error(err);
  process.exit(1);
 });
}

export function spawnChrome(args,opts={}){
 installChromeCleanup();
 const stdio=opts.stdio||'ignore';
 const userDataDir=opts.userDataDir||userDataDirFromArgs(args);
 if(userDataDir)fs.mkdirSync(userDataDir,{recursive:true});
 const child=spawn(opts.bin||'google-chrome',args,{
  stdio,
  detached:!isWin,
  windowsHide:true
 });
 const handle={child,pid:child.pid,userDataDir,stopped:false};
 tracked.add(handle);
 child.on('error',()=>{});
 return handle;
}

export function makeUserDataDir(prefix='cdp'){
 return '/tmp/'+prefix+'-'+process.pid+'-'+Date.now();
}
