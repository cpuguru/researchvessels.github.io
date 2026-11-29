import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Vessel directory column heading sort, 2026-11-29.
import net from 'node:net';
import { start, sleep, AUDIT } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8899/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
function freePort(){
 return new Promise((resolve,reject)=>{
  const s=net.createServer();s.unref();s.on('error',reject);
  s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(err=>err?reject(err):resolve(p))});
 });
}
const t=await start({port:await freePort(),base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport,send}=t;

const STATE=`(()=>{
  const headers=[...document.querySelectorAll('#vtable th[scope="col"]')].map(th=>{
    const b=th.querySelector('[data-sort]');
    return {k:b&&b.getAttribute('data-sort'),label:(b?b.textContent:th.textContent).trim(),aria:th.getAttribute('aria-sort'),tag:b&&b.tagName,type:b&&b.getAttribute('type')};
  });
  const rows=[...document.querySelectorAll('#rows tr[data-id]')].map(tr=>{
    const td=[...tr.children];
    return {id:tr.dataset.id,
      name:td[0]?.querySelector('a')?.textContent||'',
      country:td[1]?.textContent||'',
      operator:td[2]?.textContent||'',
      owner:td[3]?.textContent||'',
      len:td[4]?.textContent||'',
      built:td[5]?.textContent||'',
      rebuilt:td[6]?.textContent||'',
      ids:(td[7]?.innerText||'').replace(/\\s+/g,' ').trim()};
  });
  return {headers,rows,n:rows.length,url:location.search,count:document.getElementById('count')?.textContent,
    country:document.getElementById('country')?.value,q:document.getElementById('q')?.value,
    status:document.getElementById('status')?.value};
})()`;

function empty(v){return v==null||String(v).trim()===''}
function sortedEmptyLast(vals,dir,kind){
  let i=0;while(i<vals.length&&!empty(vals[i]))i++;
  const filled=vals.slice(0,i),rest=vals.slice(i);
  if(!rest.every(empty))return {ok:false,why:'empty not last',at:i,sample:vals.slice(Math.max(0,i-2),i+3)};
  const cmp=(a,b)=>kind==='num'?(parseFloat(String(a))-parseFloat(String(b)))*dir:String(a).localeCompare(String(b),'en',{sensitivity:'base',numeric:true})*dir;
  for(let j=1;j<filled.length;j++){if(cmp(filled[j-1],filled[j])>0)return {ok:false,why:'out of order',j,a:filled[j-1],b:filled[j],n:filled.length}}
  return {ok:true,n:filled.length,first:filled[0],last:filled.at(-1)};
}
function ariaOf(s){
  const o={};for(const h of (s.headers||[]))o[h.k]=h.aria;return o;
}
async function state(){return ev(STATE)}
async function ready(){
  const expr=`document.querySelectorAll('#rows tr[data-id]').length>0?document.querySelectorAll('#rows tr[data-id]').length:null`;
  if(typeof t.waitEv==='function'){const r=await t.waitEv(expr,{timeout:15000});return r}
  await sleep(400);
  return ev(`document.querySelectorAll('#rows tr[data-id]').length`);
}
async function clickSort(k){
  await ev(`document.querySelector('#vtable [data-sort=${JSON.stringify(k)}]').click()`);
  await sleep(200);
  return state();
}
async function key(k){
  const map={Enter:{code:'Enter',key:'Enter',windowsVirtualKeyCode:13,text:'\r'},' ':{code:'Space',key:' ',text:' ',windowsVirtualKeyCode:32}};
  const m=map[k];
  const base={key:m.key,code:m.code,windowsVirtualKeyCode:m.windowsVirtualKeyCode,nativeVirtualKeyCode:m.windowsVirtualKeyCode};
  await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...base});
  if(m.text)await send('Input.dispatchKeyEvent',{type:'char',...base,text:m.text,unmodifiedText:m.text});
  await send('Input.dispatchKeyEvent',{type:'keyUp',...base});
}

const COLS=[
  ['name','Name','name','text'],
  ['country','Country','country','text'],
  ['operator','Operator','operator','text'],
  ['owner','Owner','owner','text'],
  ['len','Length','len','num'],
  ['built','Built','built','num'],
  ['rebuilt','Rebuilt','rebuilt','num'],
  ['ids','IDs','ids','text']
];

await viewport(1280,900,false);
await nav('vessels.html',3000);
let n=await ready();
let s=await state();
ok('vessels.html loads a Name-sorted directory with heading buttons',!s.__err&&s.n>1&&s.headers.length===8&&s.headers.every(h=>h.tag==='BUTTON'&&h.type==='button')&&s.headers.every((h,i)=>h.k===COLS[i][0]&&h.label===COLS[i][1]),{n,s:s.__err||{n:s.n,headers:s.headers,url:s.url}});
const a0=ariaOf(s);
ok('default sort is Name ascending; other columns aria-sort=none; default omitted from the URL',a0.name==='ascending'&&COLS.slice(1).every(c=>a0[c[0]]==='none')&&!/[?&]sort=/.test(s.url)&&!/[?&]dir=/.test(s.url),{aria:a0,url:s.url});
const def=sortedEmptyLast(s.rows.map(r=>r.name),1,'text');
ok('default visible names are locale-sorted ascending, empty last',def.ok&&s.n>=2,def);
await shot('vessels_sort_default.png',false);

for(const [k,label,field,kind] of COLS){
  s=await clickSort(k);
  const a=ariaOf(s);
  const asc=sortedEmptyLast(s.rows.map(r=>r[field]),1,kind);
  const active=s.headers.find(h=>h.aria==='ascending'||h.aria==='descending');
  const urlOk=k==='name'?!/[?&]sort=/.test(s.url):new URLSearchParams(s.url).get('sort')===k;
  const dirOk=!/[?&]dir=/.test(s.url);
  ok('click '+label+' sorts ascending, sets aria-sort, and updates the URL',!s.__err&&s.n>0&&a[k]==='ascending'&&COLS.every(c=>c[0]===k||a[c[0]]==='none')&&active&&active.label===label&&asc.ok&&urlOk&&dirOk,{aria:a,url:s.url,asc,active});
  s=await clickSort(k);
  const ad=ariaOf(s);
  const desc=sortedEmptyLast(s.rows.map(r=>r[field]),-1,kind);
  const urlDesc=new URLSearchParams(s.url).get('dir')==='desc';
  const urlSort=k==='name'?!/[?&]sort=/.test(s.url):new URLSearchParams(s.url).get('sort')===k;
  ok('click '+label+' again reverses to descending',!s.__err&&ad[k]==='descending'&&desc.ok&&urlDesc&&urlSort,{aria:ad,url:s.url,desc});
  // return to ascending so the next column starts from a known state after a fresh click (new col always starts asc)
  await clickSort(k);
}
await shot('vessels_sort_ids_asc.png',false);

// Keyboard: Enter/Space on the heading button
s=await state();
ok('before keyboard, Name is the active sort (ascending after the loop reset)',ariaOf(s).name==='ascending',ariaOf(s));
await ev(`document.querySelector('#vtable [data-sort="country"]').focus()`);
await sleep(100);
await key('Enter');
await sleep(250);
s=await state();
ok('keyboard Enter on Country sorts by Country ascending',ariaOf(s).country==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.country),1,'text').ok&&new URLSearchParams(s.url).get('sort')==='country',{aria:ariaOf(s),url:s.url,focus:await ev('document.activeElement&&document.activeElement.getAttribute("data-sort")')});
await key(' ');
await sleep(250);
s=await state();
ok('keyboard Space on Country toggles to descending',ariaOf(s).country==='descending'&&sortedEmptyLast(s.rows.map(r=>r.country),-1,'text').ok&&new URLSearchParams(s.url).get('dir')==='desc',{aria:ariaOf(s),url:s.url});
await shot('vessels_sort_country_desc.png',false);

// Coexistence with filters: pick a country that has several in-service ships
const pick=await ev(`(()=>{const sel=document.getElementById('country');const cur=new Map();
  [...document.querySelectorAll('#rows tr[data-id] td:nth-child(2)')].forEach(td=>{const c=td.textContent.trim();if(c)cur.set(c,(cur.get(c)||0)+1)});
  const fromPage=[...cur.entries()].filter(([,n])=>n>=3).sort((a,b)=>b[1]-a[1])[0];
  const fromOpts=[...sel.options].map(o=>o.value).filter(Boolean);
  return {choice:fromPage?fromPage[0]:fromOpts[0],n:fromPage?fromPage[1]:null}})()`);
await ev(`(()=>{const e=document.getElementById('country');e.value=${JSON.stringify(pick.choice)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(300);
s=await state();
const allMatch=s.rows.every(r=>r.country===pick.choice);
const stillCountry=ariaOf(s).country==='descending';
ok('country filter keeps the current sort and lists only that country',s.n>=1&&allMatch&&stillCountry&&new URLSearchParams(s.url).get('country')===pick.choice&&new URLSearchParams(s.url).get('sort')==='country'&&new URLSearchParams(s.url).get('dir')==='desc',{pick,n:s.n,url:s.url,aria:ariaOf(s)});
s=await clickSort('name');
ok('sorting by Name keeps the country filter applied',s.n>=1&&s.rows.every(r=>r.country===pick.choice)&&ariaOf(s).name==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.name),1,'text').ok&&new URLSearchParams(s.url).get('country')===pick.choice&&!/[?&]sort=/.test(s.url),{n:s.n,url:s.url,names:s.rows.slice(0,5).map(r=>r.name)});
await ev(`(()=>{const e=document.getElementById('q');e.value='NOAA';e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(300);
s=await state();
ok('search and country filter stay applied under the Name sort',s.n>=1&&s.rows.every(r=>r.country===pick.choice)&&/noaa/i.test(s.q)&&new URLSearchParams(s.url).get('q')==='NOAA'&&new URLSearchParams(s.url).get('country')===pick.choice&&ariaOf(s).name==='ascending',{n:s.n,url:s.url,q:s.q});

// URL prefilter and hostile params
await nav('vessels.html?sort=len&dir=desc',3000);
await ready();
s=await state();
ok('?sort=len&dir=desc opens Length descending',ariaOf(s).len==='descending'&&sortedEmptyLast(s.rows.map(r=>r.len),-1,'num').ok&&new URLSearchParams(s.url).get('sort')==='len'&&new URLSearchParams(s.url).get('dir')==='desc',{aria:ariaOf(s),url:s.url,sample:s.rows.slice(0,5).map(r=>r.len)});

await nav('vessels.html?sort=nope&dir=up',2500);
await ready();
s=await state();
ok('unknown sort and dir values are ignored; default Name ascending, params dropped',ariaOf(s).name==='ascending'&&!/[?&]sort=/.test(s.url)&&!/[?&]dir=/.test(s.url)&&sortedEmptyLast(s.rows.map(r=>r.name),1,'text').ok,{aria:ariaOf(s),url:s.url});

await nav('vessels.html?sort=%3Cscript%3Ealert(1)%3C/script%3E&dir=%3Cimg%3E&q=%3Cb%3Ex',2500);
await ready();
s=await ev(`({...${STATE.slice(1,-2)},inj:document.querySelectorAll('main script:not([src]), main [onerror], #vtable b, #q + * b').length,q:document.getElementById('q').value})`);
ok('hostile sort/dir/q URL params are inert',T.errors.length===0&&s.inj===0&&ariaOf(s).name==='ascending'&&!/[?&]sort=/.test(s.url)&&s.q==='<b>x',{aria:ariaOf(s),url:s.url,q:s.q,inj:s.inj,errors:T.errors.slice(0,3)});

await viewport(375,800,true);
await nav('vessels.html',3000);
await ready();
s=await state();
ok('375px: Name sort and heading buttons still work',s.n>0&&ariaOf(s).name==='ascending'&&s.headers.every(h=>h.tag==='BUTTON'),{n:s.n,aria:ariaOf(s)});
await ev(`document.querySelector('#vtable [data-sort="built"]').click()`);
await sleep(250);
s=await state();
ok('375px: click Built sorts ascending',ariaOf(s).built==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.built),1,'num').ok,{aria:ariaOf(s),url:s.url});
await shot('vessels_sort_mobile_built.png',false);

const code=t.done('vessels_sort_test');
t.close();process.exit(code?1:0);
