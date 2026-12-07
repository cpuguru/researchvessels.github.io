import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Platforms listing column heading sort, including grouped-by-institution rows.
import {readFileSync} from 'node:fs';
import { start, sleep, waitEv } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8899/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport,send}=t;
const DASH=/\u2014|\u2013/;
const html=readFileSync(__ROOT+'platforms.html','utf8');
const js=readFileSync(__ROOT+'assets/platforms.js','utf8');

ok('platforms.html heading cells are buttons with data-sort; sortPlatforms takes a direction',
  /id="ptable"/.test(html)&&html.includes('data-sort="name"')&&html.includes('data-sort="class"')&&html.includes('data-sort="autonomy"')
  &&html.includes('data-sort="model"')&&html.includes('data-sort="status"')&&html.includes('data-sort="depth"')
  &&html.includes('data-sort="evidence"')&&html.includes('data-sort="operator"')
  &&/type="button"/.test(html)&&/aria-sort="ascending"/.test(html)
  &&/const sortPlatforms=\(list,key,dir\)=>/.test(js)&&/const empty=v=>/.test(js)
  &&!/<script[^>]*>[\s\S]*innerHTML\s*=/.test(html));
ok('added platforms listing copy has no em or en dash',!DASH.test('The list is sorted by name. Click a column heading to sort; when grouping is on, rows sort inside each institution group.'));

const STATE=`(()=>{
  const headers=[...document.querySelectorAll('#ptable thead th[scope="col"]')].map(th=>{
    const b=th.querySelector('[data-sort]');
    return {k:b&&b.getAttribute('data-sort'),label:(b?b.textContent:th.textContent).trim(),aria:th.getAttribute('aria-sort'),tag:b&&b.tagName,type:b&&b.getAttribute('type')};
  });
  const rows=[...document.querySelectorAll('#rows tr')].map(tr=>{
    if(tr.classList.contains('inst-group'))return {kind:'g',inst:tr.getAttribute('data-inst')||'',label:tr.textContent.trim()};
    const td=[...tr.children];
    const opDivs=[...((td[7]&&td[7].querySelectorAll(':scope > div'))||[])];
    const opText=opDivs.filter(d=>!/^owner:/.test((d.textContent||'').trim())).map(d=>(d.querySelector('a')&&d.querySelector('a').textContent)||'').filter(Boolean).join(', ');
    return {kind:'r',id:tr.getAttribute('data-id'),
      name:td[0]?.querySelector('a')?.textContent||'',
      class:(td[1]?.querySelector('.badge')?.textContent||td[1]?.textContent||'').trim(),
      autonomy:(td[2]?.textContent||'').trim(),
      model:(()=>{const n=[...((td[3]&&td[3].childNodes)||[])].find(x=>x.nodeType===3);return n?n.textContent.trim():''})(),
      status:td[4]?.querySelector('[data-status]')?.getAttribute('data-status')||'',
      depth:(td[5]?.textContent||'').replace(/\\s+/g,' ').trim(),
      evidence:((td[6]?.childNodes&&td[6].childNodes[0]&&td[6].childNodes[0].textContent)||td[6]?.textContent||'').trim(),
      operator:opText==='not stated'?'':opText};
  });
  return {headers,rows,n:rows.filter(r=>r.kind==='r').length,groups:rows.filter(r=>r.kind==='g').map(r=>r.inst),
    url:location.search,count:document.getElementById('count')?.textContent,
    q:document.getElementById('q')?.value,cls:document.getElementById('cls')?.value,
    grouped:document.getElementById('group')?.checked,sort:document.getElementById('sort')?.value,
    statuses:window.RVP&&RVP.STATUSES};
})()`;

function empty(v){const s=String(v==null?'':v).trim();return !s||s==='\u2014'||s==='—'}
function depthVal(v){const xs=[...String(v).replace(/,/g,'').matchAll(/\d+(?:\.\d+)?/g)].map(m=>Number(m[0])).filter(Number.isFinite);return xs.length?Math.max(...xs):NaN}
function sortedEmptyLast(vals,dir,kind,statusOrder){
  let i=0;while(i<vals.length&&!empty(vals[i]))i++;
  const filled=vals.slice(0,i),rest=vals.slice(i);
  if(!rest.every(empty))return {ok:false,why:'empty not last',at:i,sample:vals.slice(Math.max(0,i-2),i+3)};
  const cmp=(a,b)=>{
    if(kind==='depth')return (depthVal(a)-depthVal(b))*dir;
    if(kind==='status')return ((statusOrder||[]).indexOf(a)-(statusOrder||[]).indexOf(b))*dir;
    if(kind==='num')return (parseFloat(String(a))-parseFloat(String(b)))*dir;
    return String(a).localeCompare(String(b),'en',{sensitivity:'base',numeric:true})*dir;
  };
  for(let j=1;j<filled.length;j++){if(cmp(filled[j-1],filled[j])>0)return {ok:false,why:'out of order',j,a:filled[j-1],b:filled[j],n:filled.length}}
  return {ok:true,n:filled.length,first:filled[0],last:filled.at(-1)};
}
function withinGroups(rows,field,dir,kind,statusOrder){
  const groups=[];let cur=null;
  for(const r of rows){
    if(r.kind==='g'){cur={inst:r.inst,vals:[]};groups.push(cur)}
    else if(cur)cur.vals.push(r[field]);
  }
  if(!groups.length)return sortedEmptyLast(rows.filter(r=>r.kind==='r').map(r=>r[field]),dir,kind,statusOrder);
  const checks=groups.filter(g=>g.vals.length>1).map(g=>({inst:g.inst,...sortedEmptyLast(g.vals,dir,kind,statusOrder)}));
  const bad=checks.find(c=>!c.ok);
  return {ok:!bad&&groups.length>0,n:groups.length,bad,sample:checks.slice(0,3)};
}
function ariaOf(s){const o={};for(const h of (s.headers||[]))o[h.k]=h.aria;return o}
async function state(){return ev(STATE)}
async function ready(){
  return waitEv(t,`(()=>{if(typeof RVP==='undefined'||!RVP.data)throw new Error('RVP not loaded');const n=document.querySelectorAll('#rows tr[data-id]').length;if(!n)throw new Error('no rows');return n})()`);
}
async function clickSort(k){
  await ev(`document.querySelector('#ptable thead [data-sort=${JSON.stringify(k)}]').click()`);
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
  ['name','Platform','name','text'],
  ['class','Class','class','text'],
  ['autonomy','Autonomy','autonomy','text'],
  ['model','Model / maker','model','text'],
  ['status','Status','status','status'],
  ['depth','Depth rating','depth','depth'],
  ['evidence','Latest evidence','evidence','text'],
  ['operator','Operator / group','operator','text']
];

await viewport(1280,900,false);
await nav('platforms.html',3000);
let n=await ready();
let s=await state();
ok('platforms.html loads a grouped directory with heading buttons',!s.__err&&s.n>1&&s.grouped&&s.groups.length>1&&s.headers.length===8&&s.headers.every(h=>h.tag==='BUTTON'&&h.type==='button')&&s.headers.every((h,i)=>h.k===COLS[i][0]&&h.label===COLS[i][1]),{n,s:s.__err||{n:s.n,headers:s.headers,groups:s.groups,url:s.url}});
const a0=ariaOf(s);
ok('default sort is Platform ascending; other columns aria-sort=none; default omitted from the URL',a0.name==='ascending'&&COLS.slice(1).every(c=>a0[c[0]]==='none')&&!/[?&]sort=/.test(s.url)&&!/[?&]dir=/.test(s.url),{aria:a0,url:s.url});
const group0=s.groups.slice();
const def=withinGroups(s.rows,'name',1,'text');
ok('default grouped names are locale-sorted ascending inside each institution, empty last',def.ok&&s.n>=2,def);
await shot('platforms_sort_default.png',false);

for(const [k,label,field,kind] of COLS){
  s=await state();
  if(ariaOf(s)[k]!=='ascending')s=await clickSort(k);
  const a=ariaOf(s);
  const asc=withinGroups(s.rows,field,1,kind,s.statuses);
  const active=s.headers.find(h=>h.aria==='ascending'||h.aria==='descending');
  const urlOk=k==='name'?!/[?&]sort=/.test(s.url):new URLSearchParams(s.url).get('sort')===k;
  const dirOk=!/[?&]dir=/.test(s.url);
  const groupsSame=JSON.stringify(s.groups)===JSON.stringify(group0);
  ok('click '+label+' sorts ascending within groups, sets aria-sort, keeps group order, and updates the URL',!s.__err&&s.n>0&&a[k]==='ascending'&&COLS.every(c=>c[0]===k||a[c[0]]==='none')&&active&&active.label===label&&asc.ok&&urlOk&&dirOk&&groupsSame&&s.sort===k,{aria:a,url:s.url,asc,active,groups:s.groups});
  s=await clickSort(k);
  const ad=ariaOf(s);
  const desc=withinGroups(s.rows,field,-1,kind,s.statuses);
  const urlDesc=new URLSearchParams(s.url).get('dir')==='desc';
  const urlSort=k==='name'?!/[?&]sort=/.test(s.url):new URLSearchParams(s.url).get('sort')===k;
  ok('click '+label+' again reverses to descending within groups',!s.__err&&ad[k]==='descending'&&desc.ok&&urlDesc&&urlSort&&JSON.stringify(s.groups)===JSON.stringify(group0),{aria:ad,url:s.url,desc});
}
await shot('platforms_sort_operator_desc.png',false);

await ev(`document.querySelector('#ptable thead [data-sort="class"]').focus()`);
await sleep(100);
await key('Enter');
await sleep(250);
s=await state();
ok('keyboard Enter on Class sorts by Class ascending within groups',ariaOf(s).class==='ascending'&&withinGroups(s.rows,'class',1,'text').ok&&new URLSearchParams(s.url).get('sort')==='class',{aria:ariaOf(s),url:s.url,focus:await ev('document.activeElement&&document.activeElement.getAttribute("data-sort")')});
await key(' ');
await sleep(250);
s=await state();
ok('keyboard Space on Class toggles to descending',ariaOf(s).class==='descending'&&withinGroups(s.rows,'class',-1,'text').ok&&new URLSearchParams(s.url).get('dir')==='desc',{aria:ariaOf(s),url:s.url});

await ev(`(()=>{const e=document.getElementById('q');e.value='WHOI';e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(300);
s=await state();
ok('search keeps the current Class descending sort',s.n>=1&&s.q==='WHOI'&&ariaOf(s).class==='descending'&&withinGroups(s.rows,'class',-1,'text').ok&&new URLSearchParams(s.url).get('q')==='WHOI'&&new URLSearchParams(s.url).get('sort')==='class'&&new URLSearchParams(s.url).get('dir')==='desc',{n:s.n,url:s.url,aria:ariaOf(s)});
s=await clickSort('name');
ok('sorting by Platform keeps the search applied',s.n>=1&&s.q==='WHOI'&&ariaOf(s).name==='ascending'&&withinGroups(s.rows,'name',1,'text').ok&&new URLSearchParams(s.url).get('q')==='WHOI'&&!/[?&]sort=/.test(s.url),{n:s.n,url:s.url});

await nav('platforms.html?group=none',3000);
await ready();
s=await state();
ok('?group=none lists an ungrouped table still sorted by Platform ascending',!s.grouped&&s.groups.length===0&&ariaOf(s).name==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.name),1,'text').ok, {n:s.n,aria:ariaOf(s),url:s.url});
s=await clickSort('depth');
ok('ungrouped: click Depth rating sorts the whole list numerically, empty last',ariaOf(s).depth==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.depth),1,'depth').ok&&new URLSearchParams(s.url).get('sort')==='depth'&&new URLSearchParams(s.url).get('group')==='none',{aria:ariaOf(s),url:s.url,sample:s.rows.slice(0,6).map(r=>r.depth)});
s=await clickSort('depth');
ok('ungrouped: second click reverses Depth rating',ariaOf(s).depth==='descending'&&sortedEmptyLast(s.rows.map(r=>r.depth),-1,'depth').ok&&new URLSearchParams(s.url).get('dir')==='desc',{aria:ariaOf(s),url:s.url});

await nav('platforms.html?sort=depth&dir=desc',3000);
await ready();
s=await state();
ok('?sort=depth&dir=desc opens Depth rating descending within groups',s.grouped&&ariaOf(s).depth==='descending'&&withinGroups(s.rows,'depth',-1,'depth').ok&&new URLSearchParams(s.url).get('sort')==='depth'&&new URLSearchParams(s.url).get('dir')==='desc'&&JSON.stringify(s.groups)===JSON.stringify(group0),{aria:ariaOf(s),url:s.url});

await nav('platforms.html?sort=nope&dir=up',2500);
await ready();
s=await state();
ok('unknown sort and dir values are ignored; default Platform ascending, params dropped',ariaOf(s).name==='ascending'&&!/[?&]sort=/.test(s.url)&&!/[?&]dir=/.test(s.url)&&withinGroups(s.rows,'name',1,'text').ok,{aria:ariaOf(s),url:s.url});

await nav('platforms.html?sort=%3Cscript%3Ealert(1)%3C/script%3E&dir=%3Cimg%3E&q=%3Cb%3Ex',2500);
await ready();
s=await state();
const inj=await ev(`({inj:document.querySelectorAll('main script:not([src]), main [onerror], #ptable b').length,q:document.getElementById('q').value})`);
ok('hostile sort/dir/q URL params are inert',T.errors.length===0&&inj.inj===0&&ariaOf(s).name==='ascending'&&!/[?&]sort=/.test(s.url)&&inj.q==='<b>x',{aria:ariaOf(s),url:s.url,inj,errors:T.errors.slice(0,3)});

await viewport(375,800,true);
await nav('platforms.html',3000);
await ready();
s=await state();
ok('375px: Platform sort and heading buttons still work',s.n>0&&ariaOf(s).name==='ascending'&&s.headers.every(h=>h.tag==='BUTTON'),{n:s.n,aria:ariaOf(s)});
await ev(`document.querySelector('#ptable thead [data-sort="status"]').click()`);
await sleep(250);
s=await state();
ok('375px: click Status sorts ascending within groups',ariaOf(s).status==='ascending'&&withinGroups(s.rows,'status',1,'status',s.statuses).ok,{aria:ariaOf(s),url:s.url});
await shot('platforms_sort_mobile_status.png',false);

const code=t.done('platforms_sort_test');
t.close();process.exit(code?1:0);
