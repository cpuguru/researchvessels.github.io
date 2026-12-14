import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Fleet dashboards: cruise-per-year chart filters the ship list, 2026-11-29.
import fs from 'node:fs';
import { start, sleep, waitEv } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8833/';
const XBASE=process.env.XBASE||'';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport,send}=t;
const READY=`(()=>{if(typeof RV==='undefined'||!RV.vessels)throw new Error('RV not loaded');if(typeof RV_CRUISES==='undefined'||!RV_CRUISES.cruises)throw new Error('cruises not loaded');const n=document.querySelectorAll('#bars .rv-fbar').length;if(n!==25)throw new Error('bars not ready: '+n);return n})()`;
async function navFleet(path,wait=3000,ctx=t){
  await ctx.nav(path,wait);
  return waitEv(ctx,READY);
}


async function key(k){
  const map={Enter:{code:'Enter',key:'Enter',windowsVirtualKeyCode:13,text:'\r'},Escape:{code:'Escape',key:'Escape',windowsVirtualKeyCode:27},' ':{code:'Space',key:' ',text:' ',windowsVirtualKeyCode:32}};
  const m=map[k];
  const base={key:m.key,code:m.code,windowsVirtualKeyCode:m.windowsVirtualKeyCode,nativeVirtualKeyCode:m.windowsVirtualKeyCode};
  await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...base});
  if(m.text)await send('Input.dispatchKeyEvent',{type:'char',...base,text:m.text,unmodifiedText:m.text});
  await send('Input.dispatchKeyEvent',{type:'keyUp',...base});
}

const STATE=`(()=>{
  const bars=[...document.querySelectorAll('#bars .rv-fbar')].map(b=>({y:b.getAttribute('data-year'),pressed:b.getAttribute('aria-pressed'),disabled:b.disabled,label:b.getAttribute('aria-label'),tag:b.tagName,type:b.getAttribute('type'),tab:b.tabIndex,inRange:b.classList.contains('in-range')}));
  const headers=[...document.querySelectorAll('#shipHead th[scope="col"]')].map(th=>{
    const b=th.querySelector('[data-sort]');
    return {k:b&&b.getAttribute('data-sort'),label:(b?b.textContent:th.textContent).trim(),aria:th.getAttribute('aria-sort'),tag:b&&b.tagName,type:b&&b.getAttribute('type')};
  });
  const rows=[...document.querySelectorAll('#rows tr')].map(tr=>{
    const td=[...tr.children];
    const org=tr.querySelector('[data-org]');
    const off=org?1:0;
    return {
      id:tr.getAttribute('data-id'),
      name:tr.querySelector('a')?.textContent||'',
      org:org?org.textContent:'',
      status:td[1+off]?.innerText||'',
      operator:td[2+off]?.textContent||'',
      owner:td[3+off]?.textContent||'',
      built:td[4+off]?.textContent||'',
      len:td[5+off]?.textContent||'',
      cruises:tr.querySelector('[data-cruises]')?.getAttribute('data-cruises'),
      total:tr.querySelector('[data-cruises]')?.getAttribute('data-total'),
      cell:tr.querySelector('[data-cruises]')?.textContent,
      complete:(td[7+off]?.textContent||'').replace(/\\s+/g,' ').trim()
    };
  });
  const q=new URL(location.href).searchParams;
  return {
    bars,rows,headers,
    nBars:bars.length,nBtn:bars.filter(b=>b.tag==='BUTTON'&&b.type==='button').length,
    nPressed:bars.filter(b=>b.pressed==='true').length,
    pressedYears:bars.filter(b=>b.pressed==='true').map(b=>b.y),
    from:document.getElementById('fromYear')?.value,
    to:document.getElementById('toYear')?.value,
    org:document.getElementById('org')?.value,
    role:document.getElementById('role')?.value,
    fleet:document.getElementById('fleet')?.value,
    agency:document.getElementById('agency')?.value,
    live:document.getElementById('shipLive')?.textContent,
    livePolite:document.getElementById('shipLive')?.getAttribute('aria-live'),
    col:document.getElementById('cruiseCol')?.textContent,
    clearDisabled:document.getElementById('clearYears')?.disabled,
    fromLabel:(document.querySelector('label[for="fromYear"]')||{}).textContent,
    toLabel:(document.querySelector('label[for="toYear"]')||{}).textContent,
    clearText:document.getElementById('clearYears')?.textContent,
    group:document.getElementById('bars')?.getAttribute('role'),
    url:{from:q.get('from'),to:q.get('to'),org:q.get('org'),agency:q.get('agency'),role:q.get('role'),fleet:q.get('fleet'),sort:q.get('sort'),dir:q.get('dir')},
    ids:rows.map(r=>r.id)
  };
})()`;

const EXPECT=`(()=>{
  const V=RV.vessels(),C=RV_CRUISES.cruises,ai=RV_CRUISES.fields.indexOf('agency');
  const yearOf=r=>+String(r[0]||'').slice(0,4);
  const match=(v,agency,from,to,active)=>(C[v.id]||[]).filter(r=>(!agency||r[ai]===agency)&&(!active||(yearOf(r)>=from&&yearOf(r)<=to)));
  const coll=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  const empty=v=>v==null||String(v).trim()==='';
  const byName=(a,b)=>{
    const ea=empty(a.name),eb=empty(b.name);
    if(ea||eb)return ea&&eb?String(a.id||'').localeCompare(String(b.id||'')):ea?1:-1;
    return coll.compare(String(a.name),String(b.name))||String(a.id||'').localeCompare(String(b.id||''));
  };
  return (org,role,agency,from,to)=>{
    const active=from!=null&&to!=null;
    const base=agency?V.filter(v=>(C[v.id]||[]).some(r=>r[ai]===agency)):org==='all'?V.filter(v=>v[role]):V.filter(v=>v[role]===org);
    const ships=base.filter(v=>!active||match(v,agency,from,to,true).length>0).sort(byName);
    return {n:ships.length,ids:ships.map(v=>v.id),counts:Object.fromEntries(ships.map(v=>[v.id,match(v,agency,from,to,active).length])),total:base.length};
  };
})()`;

function emptyVal(v){return v==null||String(v).trim()===''}
function sortedEmptyLast(vals,dir,kind){
  let i=0;while(i<vals.length&&!emptyVal(vals[i]))i++;
  const filled=vals.slice(0,i),rest=vals.slice(i);
  if(!rest.every(emptyVal))return {ok:false,why:'empty not last',at:i,sample:vals.slice(Math.max(0,i-2),i+3)};
  const coll=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  const cmp=(a,b)=>kind==='num'?(parseFloat(String(a))-parseFloat(String(b)))*dir:coll.compare(String(a),String(b))*dir;
  for(let j=1;j<filled.length;j++){if(cmp(filled[j-1],filled[j])>0)return {ok:false,why:'out of order',j,a:filled[j-1],b:filled[j],n:filled.length}}
  return {ok:true,n:filled.length,first:filled[0],last:filled.at(-1)};
}
function ariaOf(s){const o={};for(const h of (s.headers||[]))if(h.k)o[h.k]=h.aria;return o}
function barCount(s,y){
  const b=(s.bars||[]).find(x=>x.y===String(y));
  const m=b&&b.label&&b.label.match(/: (\d+)/);
  return m?+m[1]:-1;
}
async function clickSort(k){
  await ev(`document.querySelector('#shipHead [data-sort=${JSON.stringify(k)}]').click()`);
  await sleep(200);
  return ev(STATE);
}

await viewport(1280,900,false);
let ready0=await navFleet('fleet.html',3000);
ok('fleet.html year bars and cruise data are ready',ready0===25,ready0);
let s=await ev(STATE);
ok('fleet.html loads a 1991-2015 bar group of 25 year buttons with aria-labels',s&&s.nBars===25&&s.nBtn===25&&s.group==='group'&&s.bars[0].y==='1991'&&s.bars[24].y==='2015'&&s.bars.every(b=>b.label&&b.label.startsWith(b.y+': ')&&b.pressed==='false'&&(b.tab===0||b.tab===-1||b.tab==null)),s&&{nBars:s.nBars,nBtn:s.nBtn,first:s.bars[0],last:s.bars[24]});
ok('From year and To year selects are labelled, start empty (Any), and Clear date filter is present and disabled',s&&/From year/i.test(s.fromLabel||'')&&/To year/i.test(s.toLabel||'')&&s.from===''&&s.to===''&&/Clear date filter/i.test(s.clearText||'')&&s.clearDisabled===true,s);
ok('default organization is All organizations (owner) with no date filter in the URL',s&&s.org==='all'&&s.role==='owner'&&s.fleet===''&&s.agency===''&&s.livePolite==='polite'&&s.col==='Legacy cruises'&&s.url.org==='all'&&!s.url.from&&!s.url.to&&!s.url.fleet&&!s.url.sort&&!s.url.dir,s);
const orgOpts=await ev(`(()=>{const os=[...document.getElementById('org').options];const pager=document.getElementById('shipPager');return {first:os[0]?{value:os[0].value,text:os[0].textContent}:null,all:os.filter(o=>o.value==='all').length,named:os.slice(1).map(o=>o.value),orgCells:document.querySelectorAll('#rows [data-org]').length,tools:document.getElementById('shipTools')?.hidden,pager:pager?.hidden,pagerDisplay:pager?getComputedStyle(pager).display:'',th:!!document.getElementById('orgHead'),selected:document.getElementById('org')?.value}})()`);
ok('All organizations is the first and selected organization choice, with an Organization column and pager',orgOpts&&orgOpts.first&&orgOpts.first.value==='all'&&orgOpts.selected==='all'&&/^All organizations \(\d+\)$/.test(orgOpts.first.text||'')&&orgOpts.all===1&&orgOpts.named.includes('NOAA')&&orgOpts.named.includes('US Navy')&&orgOpts.orgCells>0&&orgOpts.tools===false&&orgOpts.pager===false&&orgOpts.pagerDisplay==='flex'&&orgOpts.th===true,orgOpts);
const allOwn0=await ev(`(${EXPECT})('all','owner','',null,null)`);
ok('unfiltered ship list is the first page of every owner organization, sorted by vessel name',s&&allOwn0&&s.ids.join()===allOwn0.ids.slice(0,100).join()&&s.ids.length===Math.min(100,allOwn0.n)&&s.live===allOwn0.n.toLocaleString()+' ships'&&ariaOf(s).name==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.name),1,'text').ok, {got:s&&s.ids.length,exp:allOwn0&&allOwn0.n,aria:ariaOf(s)});
const chartAll=await ev(`(()=>{const V=RV.vessels(),C=RV_CRUISES.cruises,yearOf=r=>+String(r[0]||'').slice(0,4);const count=ships=>{const by={};ships.forEach(v=>(C[v.id]||[]).forEach(r=>{const y=yearOf(r);if(y>=1991&&y<=2015)by[String(y)]=(by[String(y)]||0)+1}));return by};return {all:count(V.filter(v=>v.owner)),noaa:count(V.filter(v=>v.owner==='NOAA')),navy:count(V.filter(v=>v.owner==='US Navy'))}})()`);
ok('Cruises per year on first load counts every owner organization combined from stored cruise rows',s&&chartAll&&barCount(s,2000)=== (chartAll.all['2000']||0)&&barCount(s,2000)>(chartAll.noaa['2000']||0), {got:barCount(s,2000),all:chartAll&&chartAll.all['2000'],noaa:chartAll&&chartAll.noaa['2000']});
ok('heading buttons are present on the Ships table with Vessel as the default sort',s&&s.headers&&s.headers.some(h=>h.k==='name'&&h.tag==='BUTTON'&&h.type==='button'&&h.aria==='ascending')&&s.headers.filter(h=>h.k&&h.k!=='name').every(h=>h.aria==='none'&&h.tag==='BUTTON'),s&&s.headers);

await navFleet('fleet.html?org=NOAA',3000);
s=await ev(STATE);
const all0=await ev(`(${EXPECT})('NOAA','owner','',null,null)`);
ok('?org=NOAA lists every NOAA-owned vessel and still wins over the All default',s&&all0&&s.org==='NOAA'&&s.url.org==='NOAA'&&s.ids.length===all0.n&&s.ids.join()===all0.ids.join()&&s.ids.length>0, {got:s&&s.ids.length,exp:all0&&all0.n,url:s&&s.url});
ok('Cruises per year for NOAA uses only NOAA-owned ships cruise rows',s&&chartAll&&barCount(s,2000)===(chartAll.noaa['2000']||0)&&barCount(s,2000)<(chartAll.all['2000']||0), {got:barCount(s,2000),noaa:chartAll&&chartAll.noaa['2000'],all:chartAll&&chartAll.all['2000']});
ok('default NOAA list is sorted by vessel name ascending',s&&ariaOf(s).name==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.name),1,'text').ok&&!s.url.sort,{aria:ariaOf(s),names:s&&s.rows.slice(0,5).map(r=>r.name)});
s=await clickSort('built');
ok('click Built sorts NOAA ships by year numerically, empty last, and sets aria-sort',s&&s.org==='NOAA'&&ariaOf(s).built==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.built),1,'num').ok&&s.url.sort==='built'&&!s.url.dir,{aria:ariaOf(s),url:s&&s.url,sample:s&&s.rows.slice(0,5).map(r=>r.built)});
s=await clickSort('built');
ok('click Built again reverses to descending and keeps the NOAA filter',s&&s.org==='NOAA'&&ariaOf(s).built==='descending'&&sortedEmptyLast(s.rows.map(r=>r.built),-1,'num').ok&&s.url.dir==='desc',{aria:ariaOf(s),url:s&&s.url});
s=await clickSort('len');
ok('click Length sorts numerically ascending and keeps NOAA',s&&s.org==='NOAA'&&ariaOf(s).len==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.len),1,'num').ok,{sample:s&&s.rows.slice(0,5).map(r=>r.len)});
s=await clickSort('name');
ok('returning to Vessel name sort keeps NOAA and omits default sort from the URL',s&&s.org==='NOAA'&&ariaOf(s).name==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.name),1,'text').ok&&!s.url.sort&&!s.url.dir,{aria:ariaOf(s),url:s&&s.url});
await ev(`document.querySelector('#shipHead [data-sort="owner"]').focus()`);
await sleep(100);
await key('Enter');
await sleep(250);
s=await ev(STATE);
ok('keyboard Enter on Owner sorts ascending',s&&ariaOf(s).owner==='ascending'&&sortedEmptyLast(s.rows.map(r=>r.owner),1,'text').ok&&s.url.sort==='owner',{aria:ariaOf(s),url:s&&s.url});
await key(' ');
await sleep(250);
s=await ev(STATE);
ok('keyboard Space on Owner toggles descending',s&&ariaOf(s).owner==='descending'&&sortedEmptyLast(s.rows.map(r=>r.owner),-1,'text').ok&&s.url.dir==='desc',{aria:ariaOf(s)});
s=await clickSort('name');
ok('name sort restored before year-bar checks',s&&ariaOf(s).name==='ascending'&&s.org==='NOAA'&&s.ids.join()===all0.ids.join(),{aria:ariaOf(s),n:s&&s.ids.length});
s=await clickSort('len');
ok('Length sort is active on the NOAA list before an organization change',s&&s.org==='NOAA'&&ariaOf(s).len==='ascending',{aria:ariaOf(s)});
await ev(`(()=>{const o=document.getElementById('org');o.value='US Navy';o.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const navyAll=await ev(`(${EXPECT})('US Navy','owner','',null,null)`);
ok('changing organization to US Navy keeps the current Length sort and lists only that owner',s&&navyAll&&s.org==='US Navy'&&s.url.org==='US Navy'&&ariaOf(s).len==='ascending'&&s.ids.length===navyAll.n&&s.ids.length>0&&sortedEmptyLast(s.rows.map(r=>r.len),1,'num').ok&&s.rows.every(r=>r.owner==='US Navy'),{org:s&&s.org,n:s&&s.ids.length,aria:ariaOf(s),exp:navyAll&&navyAll.n});
await ev(`(()=>{const o=document.getElementById('org');o.value='NOAA';o.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await clickSort('name');
ok('name sort restored on NOAA after the organization keep-sort check',s&&s.org==='NOAA'&&ariaOf(s).name==='ascending'&&s.ids.join()===all0.ids.join(),{org:s&&s.org,aria:ariaOf(s),n:s&&s.ids.length});

// Click year 2000
const clickYear=await ev(`(()=>{const b=document.querySelector('.rv-fbar[data-year="2000"]');if(!b||b.disabled)return {ok:false,disabled:!!(b&&b.disabled)};b.click();return {ok:true}})()`);
ok('year 2000 bar is present and enabled for NOAA',clickYear&&clickYear.ok,clickYear);
await sleep(200);
s=await ev(STATE);
const exp2000=await ev(`(${EXPECT})('NOAA','owner','',2000,2000)`);
ok('clicking the 2000 bar filters the list to NOAA ships with cruises in 2000 and hides zero-cruise ships',s&&exp2000&&s.ids.join()===exp2000.ids.join()&&s.ids.length>0&&s.ids.length<all0.n, {got:s&&s.ids.length,exp:exp2000&&exp2000.n,all:all0&&all0.n});
ok('each listed ship shows its matching 2000 cruise count (N of total) and the column is "Cruises in range"',s&&exp2000&&s.col==='Cruises in range'&&s.rows.every(r=>r.cruises===String(exp2000.counts[r.id])&&/ of /.test(r.cell)),s&&s.rows.slice(0,3));
ok('chart highlights only 2000 (aria-pressed and in-range) and the selects show 2000',s&&s.from==='2000'&&s.to==='2000'&&s.pressedYears.join()==='2000'&&s.nPressed===1&&s.bars.find(b=>b.y==='2000').inRange,s);
ok('live region announces the 2000 result count and org stays NOAA',s&&s.org==='NOAA'&&s.live===exp2000.n.toLocaleString()+' ships with cruises in 2000', {live:s&&s.live,exp:exp2000&&exp2000.n});
ok('URL has from=2000 and to=2000 (and org=NOAA)',s&&s.url.from==='2000'&&s.url.to==='2000'&&s.url.org==='NOAA'&&!s.url.agency,s&&s.url);
ok('Clear date filter is enabled after a bar click',s&&s.clearDisabled===false,s);
await shot('fleet_year_2000.png',true);

// Click the same bar again to clear
await ev(`document.querySelector('.rv-fbar[data-year="2000"]').click()`);
await sleep(200);
s=await ev(STATE);
ok('clicking the selected 2000 bar again clears the date filter and restores the full NOAA list',s&&s.from===''&&s.to===''&&s.nPressed===0&&s.ids.join()===all0.ids.join()&&s.col==='Legacy cruises'&&!s.url.from&&!s.url.to&&s.clearDisabled===true, {from:s&&s.from,n:s&&s.ids.length,url:s&&s.url});

// Keyboard: focus 2001 (enabled for NOAA), Enter
const focus2001=await ev(`(()=>{const b=document.querySelector('.rv-fbar[data-year="2001"]');if(!b||b.disabled)return false;b.focus();return document.activeElement===b})()`);
ok('2001 bar is focusable with the keyboard',focus2001,focus2001);
await key('Enter');
await sleep(200);
s=await ev(STATE);
const exp2001=await ev(`(${EXPECT})('NOAA','owner','',2001,2001)`);
ok('Enter on the 2001 bar filters to that year',s&&exp2001&&s.from==='2001'&&s.to==='2001'&&s.ids.join()===exp2001.ids.join()&&s.url.from==='2001', {from:s&&s.from,n:s&&s.ids.length});

// Space on the same focused/selected bar clears
await ev(`document.querySelector('.rv-fbar[data-year="2001"]').focus()`);
await key(' ');
await sleep(200);
s=await ev(STATE);
ok('Space on the selected 2001 bar clears the date filter',s&&s.from===''&&s.to===''&&s.nPressed===0&&s.ids.join()===all0.ids.join(), {from:s&&s.from,n:s&&s.ids.length});

// Escape clears a selected year
await ev(`document.querySelector('.rv-fbar[data-year="2001"]').click()`);
await sleep(200);
const focusEsc=await ev(`(()=>{const b=document.querySelector('.rv-fbar[data-year="2001"]');if(!b)return false;b.focus();return document.activeElement===b})()`);
ok('2001 bar is focused before Escape',focusEsc,focusEsc);
await key('Escape');
await sleep(200);
s=await ev(STATE);
ok('Escape clears the date filter and restores the full NOAA list',s&&s.from===''&&s.to===''&&s.nPressed===0&&s.ids.join()===all0.ids.join()&&!s.url.from&&!s.url.to&&s.clearDisabled===true&&s.col==='Legacy cruises', {from:s&&s.from,n:s&&s.ids.length,url:s&&s.url});

// Range via From / To selects
await ev(`(()=>{const a=document.getElementById('fromYear');a.value='1998';a.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(150);
s=await ev(STATE);
const exp1998_2015=await ev(`(${EXPECT})('NOAA','owner','',1998,2015)`);
ok('setting only From year 1998 filters 1998 through 2015 and highlights that range',s&&exp1998_2015&&s.from==='1998'&&s.to===''&&s.url.from==='1998'&&!s.url.to&&s.pressedYears[0]==='1998'&&s.pressedYears[s.pressedYears.length-1]==='2015'&&s.ids.join()===exp1998_2015.ids.join(), {from:s&&s.from,to:s&&s.to,pressed:s&&s.pressedYears,n:s&&s.ids.length});

await ev(`(()=>{const b=document.getElementById('toYear');b.value='2000';b.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(150);
s=await ev(STATE);
const exp1998_2000=await ev(`(${EXPECT})('NOAA','owner','',1998,2000)`);
ok('setting To year 2000 narrows the range to 1998-2000; org stays NOAA',s&&exp1998_2000&&s.from==='1998'&&s.to==='2000'&&s.org==='NOAA'&&s.url.from==='1998'&&s.url.to==='2000'&&s.url.org==='NOAA'&&s.pressedYears.join()==='1998,1999,2000'&&s.ids.join()===exp1998_2000.ids.join()&&s.live===exp1998_2000.n.toLocaleString()+' ships with cruises from 1998 to 2000', {s:s&&{from:s.from,to:s.to,pressed:s.pressedYears,live:s.live,n:s.ids.length},exp:exp1998_2000&&exp1998_2000.n});
ok('matching cruise counts in a range are the cruises whose start year falls in 1998-2000',s&&exp1998_2000&&s.rows.every(r=>r.cruises===String(exp1998_2000.counts[r.id])),s&&s.rows.slice(0,4));
await shot('fleet_year_range_1998_2000.png',true);

// From > To is clamped
await ev(`(()=>{const a=document.getElementById('fromYear');a.value='2002';a.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(150);
s=await ev(STATE);
ok('From year 2002 with To year 2000 is clamped so From <= To (To becomes 2002)',s&&+s.from<=+s.to&&s.from==='2002'&&s.to==='2002'&&s.url.from==='2002'&&s.url.to==='2002',s&&{from:s.from,to:s.to,url:s.url});

await ev(`document.getElementById('clearYears').click()`);
await sleep(150);
s=await ev(STATE);
ok('Clear date filter button restores the full list, clears selects and URL year params, and disables itself',s&&s.from===''&&s.to===''&&!s.url.from&&!s.url.to&&s.nPressed===0&&s.ids.join()===all0.ids.join()&&s.clearDisabled===true&&s.col==='Legacy cruises', {from:s&&s.from,n:s&&s.ids.length,url:s&&s.url});

// Org + year AND, then agency + year AND
await ev(`(()=>{const a=document.getElementById('fromYear');a.value='2000';a.dispatchEvent(new Event('input',{bubbles:true}));const b=document.getElementById('toYear');b.value='2000';b.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(150);
const navy='US Navy';
const hasNavy=await ev(`([...document.getElementById('org').options].some(o=>o.value==='US Navy'))`);
ok('US Navy is in the owner organization list',hasNavy,hasNavy);
await ev(`(()=>{const o=document.getElementById('org');o.value='US Navy';o.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const expNavy=await ev(`(${EXPECT})('US Navy','owner','',2000,2000)`);
ok('changing organization to US Navy keeps the 2000 date filter and ANDs it with the new org',s&&expNavy&&s.from==='2000'&&s.to==='2000'&&s.org==='US Navy'&&s.url.org==='US Navy'&&s.url.from==='2000'&&s.ids.join()===expNavy.ids.join()&&s.ids.length>0&&s.rows.every(r=>r.cruises===String(expNavy.counts[r.id])), {org:s&&s.org,from:s&&s.from,n:s&&s.ids.length,exp:expNavy&&expNavy.n,ids:s&&s.ids});

// Agency NSF + year 2005 (agency replaces org, AND year)
await ev(`document.getElementById('clearYears').click()`);
await ev(`(()=>{const a=document.getElementById('agency');const opt=[...a.options].find(o=>o.value==='NSF');if(!opt)return false;a.value='NSF';a.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
await sleep(200);
const nsfAll=await ev(`(${EXPECT})('','owner','NSF',null,null)`);
s=await ev(STATE);
ok('selecting funder NSF lists ships with NSF-funded cruises (org filter gives way to funder, as before)',s&&nsfAll&&s.agency==='NSF'&&s.ids.join()===nsfAll.ids.join()&&s.ids.length>0, {n:s&&s.ids.length,exp:nsfAll&&nsfAll.n,agency:s&&s.agency});
await ev(`(()=>{const a=document.getElementById('fromYear');a.value='2005';a.dispatchEvent(new Event('input',{bubbles:true}));const b=document.getElementById('toYear');b.value='2005';b.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const nsf2005=await ev(`(${EXPECT})('','owner','NSF',2005,2005)`);
ok('year 2005 ANDs with the NSF funder: only ships with NSF cruises in 2005, matching counts are NSF cruises in that year',s&&nsf2005&&s.agency==='NSF'&&s.from==='2005'&&s.ids.join()===nsf2005.ids.join()&&s.ids.length>0&&s.ids.length<nsfAll.n&&s.rows.every(r=>r.cruises===String(nsf2005.counts[r.id]))&&s.url.agency==='NSF'&&s.url.from==='2005'&&s.url.to==='2005'&&!s.url.org, {n:s&&s.ids.length,exp:nsf2005&&nsf2005.n,all:nsfAll&&nsfAll.n,url:s&&s.url});
await shot('fleet_nsf_2005.png',true);

// Shareable URL on load
await navFleet('fleet.html?org=NOAA&from=2000&to=2001',3000);
s=await ev(STATE);
const exp0001=await ev(`(${EXPECT})('NOAA','owner','',2000,2001)`);
ok('opening ?org=NOAA&from=2000&to=2001 restores the range, highlights 2000-2001, and filters the list',s&&exp0001&&s.org==='NOAA'&&s.from==='2000'&&s.to==='2001'&&s.pressedYears.join()==='2000,2001'&&s.ids.join()===exp0001.ids.join()&&s.live===exp0001.n.toLocaleString()+' ships with cruises from 2000 to 2001', {from:s&&s.from,to:s&&s.to,n:s&&s.ids.length,live:s&&s.live});
ok('invalid year params are ignored: from=abc and to=3000 do not apply a date filter', (await (async()=>{
  await navFleet('fleet.html?org=NOAA&from=abc&to=3000',2500);
  const x=await ev(STATE);
  return x&&x.from===''&&x.to===''&&x.ids.join()===all0.ids.join()&&!x.url.from&&!x.url.to;
})()));
await navFleet('fleet.html?org=NOAA&from=2002&to=1998',2500);
s=await ev(STATE);
ok('opening from=2002&to=1998 swaps the years so From <= To',s&&s.from==='1998'&&s.to==='2002',s&&{from:s.from,to:s.to,url:s.url});

// All organizations (?org=all)
const ALLSHIP=`(()=>{
  const V=RV.vessels(),C=RV_CRUISES.cruises;
  const yearOf=r=>+String(r[0]||'').slice(0,4);
  const byName=(a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base',numeric:true})||String(a.id||'').localeCompare(String(b.id||''));
  return (role,from,to,q)=>{
    const active=from!=null&&to!=null;
    const ships=V.filter(v=>v[role]).filter(v=>!active||(C[v.id]||[]).some(r=>yearOf(r)>=from&&yearOf(r)<=to)).sort(byName);
    const query=q?String(q).toLowerCase():'';
    const listed=query?ships.filter(v=>[v.name,v[role],v.owner,v.operator].some(x=>x!=null&&String(x).toLowerCase().includes(query))):ships;
    const pageSize=+(document.getElementById('rows')?.dataset.pageSize||100);
    const hit=name=>listed.filter(x=>[x.name,x[role],x.owner,x.operator].some(p=>p!=null&&String(p).toLowerCase().includes(name))).length;
    let sample=null;
    for(let i=pageSize;i<listed.length&&!query;i++){
     const name=listed[i]&&listed[i].name?String(listed[i].name).trim():'';
     if(!name||name.length>80)continue;
     if(hit(name.toLowerCase())<=pageSize){sample={id:listed[i].id,name};break}
    }
    return {n:ships.length,listed:listed.length,ids:listed.map(v=>v.id),orgs:listed.map(v=>v[role]||''),pageSize,sample};
  };
})()`;
await navFleet('fleet.html?org=all',3000);
s=await ev(STATE);
let allOwn=await ev(`(${ALLSHIP})('owner',null,null,'')`);
const ownPage=await ev(`(()=>{const rows=[...document.querySelectorAll('#rows tr')];return {ids:rows.map(tr=>tr.getAttribute('data-id')),orgs:rows.map(tr=>(tr.querySelector('[data-org]')||{}).textContent||''),heads:[...document.querySelectorAll('#shipHead th')].map(th=>th.textContent),cap:document.getElementById('shipCap')?.textContent,kpi:document.querySelector('#kpis .rv-stat')?.textContent,tools:document.getElementById('shipTools')?.hidden===false,pager:document.getElementById('shipPager')?.hidden===false,pagerDisplay:getComputedStyle(document.getElementById('shipPager')).display,page:document.getElementById('shipPage')?.textContent,prev:document.getElementById('shipPrev')?.disabled,next:document.getElementById('shipNext')?.disabled,sort:document.getElementById('orgHead')?.getAttribute('aria-sort')}})()`);
const ownSlice=allOwn&&allOwn.ids.slice(0,allOwn.pageSize);
ok('?org=all lists every owner organization together, with an Organization column, and summary counts cover the whole fleet',s&&allOwn&&ownPage&&s.org==='all'&&s.role==='owner'&&s.agency===''&&s.url.org==='all'&&!s.url.agency&&!s.url.from&&!s.url.to&&ownPage.ids.join()===ownSlice.join()&&ownPage.ids.length===Math.min(allOwn.pageSize,allOwn.n)&&ownPage.ids.length>0&&ownPage.ids.length<allOwn.n&&ownPage.orgs.join('\n')===allOwn.orgs.slice(0,ownPage.ids.length).join('\n')&&ownPage.heads[1]==='Organization'&&ownPage.cap==='Ships for all organizations'&&ownPage.kpi===String(allOwn.n)&&s.live===allOwn.n.toLocaleString()+' ships'&&ownPage.tools&&ownPage.pager&&ownPage.pagerDisplay==='flex'&&ownPage.prev===true&&ownPage.next===false&&ownPage.sort==='none'&&ariaOf(s).name==='ascending'&&ownPage.page==='Showing 1 to '+ownPage.ids.length.toLocaleString()+' of '+allOwn.n.toLocaleString()+' ships',{n:allOwn&&allOwn.n,shown:ownPage&&ownPage.ids.length,live:s&&s.live,page:ownPage&&ownPage.page,kpi:ownPage&&ownPage.kpi,url:s&&s.url,heads:ownPage&&ownPage.heads,sort:ownPage&&ownPage.sort,aria:ariaOf(s)});
await ev(`document.getElementById('shipNext').click()`);
await sleep(200);
s=await ev(STATE);
ok('Next shows the following ships without leaving the all-organizations view',s&&allOwn&&s.org==='all'&&s.url.org==='all'&&s.ids.join()===allOwn.ids.slice(allOwn.pageSize,allOwn.pageSize*2).join()&&s.ids.length>0, {n:s&&s.ids.length,url:s&&s.url});
await ev(`document.getElementById('shipPrev').click()`);
await sleep(150);
s=await ev(STATE);
ok('Previous returns to the first page of all organizations',s&&ownSlice&&s.ids.join()===ownSlice.join()&&s.url.org==='all', {n:s&&s.ids.length});
s=await clickSort('org');
ok('Organization heading sorts all-organizations by owner name, empty last, and stays on All organizations',s&&s.org==='all'&&ariaOf(s).org==='ascending'&&s.url.sort==='org'&&sortedEmptyLast(s.rows.map(r=>r.org),1,'text').ok&&s.ids.length===ownSlice.length,{aria:ariaOf(s),url:s&&s.url,orgs:s&&s.rows.slice(0,5).map(r=>r.org)});
s=await clickSort('name');
ok('Vessel name sort on all organizations restores name order on page 1',s&&s.org==='all'&&ariaOf(s).name==='ascending'&&s.ids.join()===ownSlice.join()&&!s.url.sort,{aria:ariaOf(s),url:s&&s.url});
const sample=allOwn&&allOwn.sample;
ok('all-organizations list has a ship past the first page to filter for',!!(sample&&sample.id&&sample.name),sample);
await ev(`(()=>{const i=document.getElementById('shipQ');i.value=${JSON.stringify(sample?sample.name:'')};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const filtered=sample?await ev(`(${ALLSHIP})('owner',null,null,${JSON.stringify(sample.name)})`):null;
const filterView=await ev(`({q:new URL(location.href).searchParams.get('q'),kpi:document.querySelector('#kpis .rv-stat')?.textContent,note:document.getElementById('shipPage')?.textContent,orgs:[...document.querySelectorAll('#rows [data-org]')].map(td=>td.textContent)})`);
const filterShown=filtered?Math.min(filtered.pageSize,filtered.listed):0;
const filterNoun=filtered&&filtered.listed===1?'ship':'ships';
ok('filtering the all-organizations list finds a ship past the first page, keeps fleet totals, and stores q= in the URL',s&&filtered&&sample&&filterView&&s.org==='all'&&s.url.org==='all'&&filterView.q===sample.name&&s.ids.join()===filtered.ids.slice(0,filtered.pageSize).join()&&s.ids.includes(sample.id)&&filterView.kpi===String(allOwn.n)&&s.live===allOwn.n.toLocaleString()+' ships'&&filterView.note==='Showing 1 to '+filterShown.toLocaleString()+' of '+filtered.listed.toLocaleString()+' '+filterNoun+' matching the filter'&&filterView.orgs.length===s.ids.length, {ids:s&&s.ids,exp:filtered&&filtered.ids.slice(0,filtered.pageSize),q:filterView&&filterView.q,note:filterView&&filterView.note,kpi:filterView&&filterView.kpi});
await ev(`(()=>{const i=document.getElementById('shipQ');i.value='zzzz-no-such-ship';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(150);
const none=await ev(`({rows:document.querySelectorAll('#rows tr').length,note:document.getElementById('shipPage')?.textContent,kpi:document.querySelector('#kpis .rv-stat')?.textContent,live:document.getElementById('shipLive')?.textContent,q:new URL(location.href).searchParams.get('q')})`);
ok('a filter that matches nothing leaves the all-organizations totals in place',none&&none.rows===0&&none.note==='No ships match this filter.'&&none.kpi===String(allOwn.n)&&none.live===allOwn.n.toLocaleString()+' ships'&&none.q==='zzzz-no-such-ship',none);
await navFleet('fleet.html?org=all&q='+encodeURIComponent(sample?sample.name:''),3000);
s=await ev(STATE);
const linked=sample?await ev(`(${ALLSHIP})('owner',null,null,${JSON.stringify(sample.name)})`):null;
const linkedQ=await ev(`new URL(location.href).searchParams.get('q')`);
ok('?org=all&q= restores the filtered all-organizations list',s&&linked&&sample&&s.org==='all'&&s.url.org==='all'&&linkedQ===sample.name&&s.ids.join()===linked.ids.slice(0,linked.pageSize).join()&&s.ids.includes(sample.id), {n:s&&s.ids.length,exp:linked&&linked.listed,q:linkedQ});
await navFleet('fleet.html?org=all&from=2000&to=2000',3000);
s=await ev(STATE);
const yAll=await ev(`(${ALLSHIP})('owner',2000,2000,'')`);
const yCounts=await ev(`(()=>{const C=RV_CRUISES.cruises,year=r=>+String(r[0]||'').slice(0,4);return [...document.querySelectorAll('#rows tr')].every(tr=>{const id=tr.getAttribute('data-id'),n=(C[id]||[]).filter(r=>year(r)===2000).length,cell=tr.querySelector('[data-cruises]');return cell&&cell.getAttribute('data-cruises')===String(n)&&/ of /.test(cell.textContent)&&!!tr.querySelector('[data-org]')})})()`);
ok('a year range ANDs with all organizations and still shows the Organization column',s&&yAll&&s.org==='all'&&s.from==='2000'&&s.to==='2000'&&s.url.org==='all'&&s.url.from==='2000'&&s.url.to==='2000'&&!s.url.agency&&s.col==='Cruises in range'&&s.ids.join()===yAll.ids.slice(0,yAll.pageSize).join()&&s.ids.length>0&&s.live===yAll.n.toLocaleString()+' ships with cruises in 2000'&&yCounts===true, {n:s&&s.ids.length,exp:yAll&&yAll.n,live:s&&s.live});
await navFleet('fleet.html?role=operator&org=all',3000);
s=await ev(STATE);
const allOp=await ev(`(${ALLSHIP})('operator',null,null,'')`);
const opPage=await ev(`(()=>{const rows=[...document.querySelectorAll('#rows tr')];const os=document.getElementById('org').options;return {ids:rows.map(tr=>tr.getAttribute('data-id')),orgs:rows.map(tr=>(tr.querySelector('[data-org]')||{}).textContent||''),first:os[0]&&os[0].value,text:os[0]&&os[0].textContent}})()`);
ok('?role=operator&org=all lists every operator, and the Organization column shows the operator',s&&allOp&&opPage&&s.role==='operator'&&s.org==='all'&&s.url.role==='operator'&&s.url.org==='all'&&opPage.first==='all'&&/^All organizations \(\d+\)$/.test(opPage.text||'')&&opPage.ids.join()===allOp.ids.slice(0,allOp.pageSize).join()&&opPage.orgs.join('\n')===allOp.orgs.slice(0,opPage.ids.length).join('\n')&&allOp.n>allOwn.n&&s.live===allOp.n.toLocaleString()+' ships', {n:allOp&&allOp.n,shown:opPage&&opPage.ids.length,live:s&&s.live,url:s&&s.url});
await ev(`(()=>{const r=document.getElementById('role');r.value='owner';r.dispatchEvent(new Event('input',{bubbles:true}));const o=document.getElementById('org');o.value='NOAA';o.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const back=await ev(`({th:!!document.getElementById('orgHead'),cells:document.querySelectorAll('#rows [data-org]').length,tools:document.getElementById('shipTools')?.hidden,q:new URL(location.href).searchParams.get('q')})`);
ok('choosing NOAA again shows only that organization and removes the all-organizations column',s&&all0&&back&&s.org==='NOAA'&&s.role==='owner'&&s.agency===''&&s.url.org==='NOAA'&&!s.url.role&&s.from===''&&s.to===''&&s.ids.join()===all0.ids.join()&&back.th===false&&back.cells===0&&back.tools===true&&!back.q, {n:s&&s.ids.length,exp:all0&&all0.n,back,url:s&&s.url});
await ev(`(()=>{const o=document.getElementById('org');o.value='all';o.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const picked=await ev(`({th:document.getElementById('orgHead')?.textContent||'',cells:document.querySelectorAll('#rows [data-org]').length,kpi:document.querySelector('#kpis .rv-stat')?.textContent})`);
ok('choosing All organizations from the selector shows every owner organization and is linkable as ?org=all',s&&allOwn&&picked&&s.org==='all'&&s.url.org==='all'&&s.role==='owner'&&picked.th==='Organization'&&picked.cells===Math.min(allOwn.pageSize,allOwn.n)&&picked.kpi===String(allOwn.n)&&s.ids.join()===allOwn.ids.slice(0,allOwn.pageSize).join(), {url:s&&s.url,kpi:picked&&picked.kpi,cells:picked&&picked.cells});

// Fleet membership (?fleet=unols). Memberships come from data/fleet_memberships.json.
const fileJson=JSON.parse(fs.readFileSync(__ROOT+'data/fleet_memberships.json','utf8'));
const fileJs=fs.readFileSync(__ROOT+'data/fleet_memberships.js','utf8');
const jsPayload=fileJs.slice(fileJs.indexOf('window.RV_FLEETS=')+'window.RV_FLEETS='.length).replace(/;\s*$/,'');
ok('fleet_memberships.js is the same object as fleet_memberships.json',JSON.stringify(JSON.parse(jsPayload))===JSON.stringify(fileJson));
ok('UNOLS is a fleet membership, not an organization name',fileJson.memberships.length>=1&&fileJson.memberships[0].id==='unols'&&fileJson.memberships[0].label==='UNOLS fleet'&&!/UNOLS/.test(Object.keys(fileJson).join())&&!Object.values(fileJson.vessels).some(tags=>!Array.isArray(tags)));
const MEM=`(()=>{
  const file=window.RV_FLEETS;
  const ids=Object.keys(file.vessels||{}).filter(id=>Array.isArray(file.vessels[id])&&file.vessels[id].indexOf('unols')>=0).sort();
  const rule=RV.vessels().filter(v=>v.schedule&&v.schedule.kind==='unols'&&typeof v.unols_class==='string'&&/^[A-Z]$/.test(v.unols_class)).map(v=>v.id).sort();
  const byId=Object.fromEntries(RV.vessels().map(v=>[v.id,v]));
  const C=RV_CRUISES.cruises,yearOf=r=>+String(r[0]||'').slice(0,4),ai=RV_CRUISES.fields.indexOf('agency');
  const opts=[...document.getElementById('fleet').options].map(o=>({v:o.value,t:o.textContent}));
  return {
    ids,rule,same:ids.join()===rule.join(),n:ids.length,
    opts,
    hasAtlantis:ids.includes('MV-0112'),hasSharp:ids.includes('MV-0423'),hasSikuliaq:ids.includes('MV-0988'),hasLangseth:ids.includes('MV-0600'),
    omitsHealy:!ids.includes('MV-0398'),omitsPointSur:!ids.includes('MV-0812'),
    healyScheduled:!!(byId['MV-0398']&&byId['MV-0398'].schedule&&byId['MV-0398'].schedule.kind==='unols'&&!byId['MV-0398'].unols_class),
    omitsEndeavor:!ids.includes('MV-0295'),omitsHatteras:!ids.includes('MV-0178'),omitsCarson:!ids.includes('MV-0874'),omitsKnorr:!ids.includes('MV-0527'),
    label:(file.memberships.find(m=>m.id==='unols')||{}).label,
    desc:(file.memberships.find(m=>m.id==='unols')||{}).description,
    rows:ids.map(id=>{const v=byId[id]||{};return {id,name:v.name||'',operator:v.operator||'',owner:v.owner||''}}),
    y2000:ids.reduce((s,id)=>s+(C[id]||[]).filter(r=>yearOf(r)===2000).length,0),
    nsf:ids.filter(id=>(C[id]||[]).some(r=>r[ai]==='NSF'))
  };
})()`;
let mem=await ev(MEM);
ok('the UNOLS membership is exactly the ships with a UNOLS schedule link and a UNOLS class, and leaves out unverified class letters',mem&&mem.same&&mem.n===15&&mem.hasAtlantis&&mem.hasSharp&&mem.hasSikuliaq&&mem.hasLangseth&&mem.omitsHealy&&mem.healyScheduled&&mem.omitsPointSur&&mem.omitsEndeavor&&mem.omitsHatteras&&mem.omitsCarson&&mem.omitsKnorr&&mem.label==='UNOLS fleet'&&mem.opts[0]&&mem.opts[0].v===''&&mem.opts[0].t==='All fleets'&&mem.opts.some(o=>o.v==='unols'&&o.t==='UNOLS fleet (15)'),{n:mem&&mem.n,same:mem&&mem.same,opts:mem&&mem.opts,missing:mem&&mem.rule.filter(id=>!mem.ids.includes(id)),extra:mem&&mem.ids.filter(id=>!mem.rule.includes(id))});
ok('membership ids are unols then the owner and operator groups',fileJson.memberships.map(m=>m.id).join()==='unols,navy,noaa,soi,uscg,nsf');
for(const gid of ['navy','noaa','soi','uscg','nsf']){
  await navFleet('fleet.html?fleet='+gid,3000);
  s=await ev(STATE);
  const view=await ev(`(()=>{
    const gid=${JSON.stringify(gid)};
    const file=window.RV_FLEETS;
    const ids=Object.keys(file.vessels||{}).filter(id=>Array.isArray(file.vessels[id])&&file.vessels[id].indexOf(gid)>=0);
    const byId=Object.fromEntries(RV.vessels().map(v=>[v.id,v]));
    const cmp=(a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base',numeric:true})||String(a.id).localeCompare(String(b.id));
    const exp=ids.map(id=>byId[id]).filter(Boolean).sort(cmp).map(v=>v.id);
    const rows=[...document.querySelectorAll('#rows tr')].map(tr=>tr.getAttribute('data-id'));
    const mem=file.memberships.find(m=>m.id===gid)||{};
    const opt=[...document.getElementById('fleet').options].find(o=>o.value===gid);
    return {rows,exp,same:rows.join()===exp.join(),n:rows.length,known:ids.length,opt:opt&&opt.textContent,label:mem.label,desc:mem.description,note:document.getElementById('fleetNote')?.textContent,kpi:document.querySelector('#kpis .rv-stat')?.textContent,live:document.getElementById('shipLive')?.textContent};
  })()`);
  ok('?fleet='+gid+' lists that membership from the data file',s&&view&&s.fleet===gid&&s.org==='all'&&s.url.fleet===gid&&s.url.org==='all'&&!s.url.role&&view.same&&view.n===view.known&&view.n>0&&view.kpi===String(view.n)&&view.opt===view.label+' ('+view.n+')'&&view.note===view.desc&&view.live===Number(view.n).toLocaleString()+' ships ('+view.label+')',{gid,n:view&&view.n,known:view&&view.known,opt:view&&view.opt,live:view&&view.live,url:s&&s.url});
}
await navFleet('fleet.html?role=operator&org=all&fleet=unols',3000);
s=await ev(STATE);
const opView=await ev(`(()=>{const rows=[...document.querySelectorAll('#rows tr')];const kpis=[...document.querySelectorAll('#kpis .rv-stat')].map(n=>n.textContent);const bars=[...document.querySelectorAll('#bars .rv-fbar')].map(b=>b.getAttribute('aria-label'));const y2000=(bars.find(l=>l&&l.indexOf('2000:')===0)||'').match(/: (\\d+)/);const byId=Object.fromEntries(RV.vessels().map(v=>[v.id,v]));const ids=${JSON.stringify(mem?mem.ids:[])};const cmp=(a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base',numeric:true})||String(a.id).localeCompare(String(b.id));const exp=ids.map(id=>byId[id]).filter(Boolean).sort(cmp);return {ids:rows.map(tr=>tr.getAttribute('data-id')),orgs:rows.map(tr=>(tr.querySelector('[data-org]')||{}).textContent||''),expIds:exp.map(v=>v.id),expOrgs:exp.map(v=>v.operator||''),heads:[...document.querySelectorAll('#shipHead th')].map(th=>th.textContent),cap:document.getElementById('shipCap')?.textContent,note:document.getElementById('fleetNote')?.textContent,noteHidden:document.getElementById('fleetNote')?.hidden,kpis,y2000:y2000?+y2000[1]:-1,bars:bars.length,tools:document.getElementById('shipTools')?.hidden===false,pager:document.getElementById('shipPager')?.hidden}})()`);
ok('All organizations plus the UNOLS fleet lists every member in ship-name order, keeps the Organization column, and the summary count matches',s&&mem&&opView&&s.role==='operator'&&s.org==='all'&&s.fleet==='unols'&&s.agency===''&&s.url.role==='operator'&&s.url.org==='all'&&s.url.fleet==='unols'&&!s.url.from&&opView.ids.join()===opView.expIds.join()&&opView.orgs.join('\n')===opView.expOrgs.join('\n')&&opView.heads[1]==='Organization'&&opView.cap==='Ships in the selected fleet for all organizations'&&opView.kpis[0]===String(mem.n)&&s.live===mem.n.toLocaleString()+' ships (UNOLS fleet)'&&opView.note===mem.desc&&opView.noteHidden===false&&opView.y2000===mem.y2000&&opView.bars===25&&opView.tools&&opView.pager===true&&opView.ids.includes('MV-0988')&&opView.ids.length===mem.n, {n:opView&&opView.ids.length,live:s&&s.live,y2000:opView&&opView.y2000,exp:mem&&mem.y2000,url:s&&s.url,cap:opView&&opView.cap,first:opView&&opView.ids[0]});
await shot('fleet_unols_operators.png',true);
await navFleet('fleet.html?org=all&fleet=unols',3000);
s=await ev(STATE);
const ownFleet=await ev(`(()=>{const rows=[...document.querySelectorAll('#rows tr')];const byId=Object.fromEntries(RV.vessels().map(v=>[v.id,v]));const ids=${JSON.stringify(mem?mem.ids:[])};const cmp=(a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base',numeric:true})||String(a.id).localeCompare(String(b.id));const exp=ids.map(id=>byId[id]).filter(Boolean).sort(cmp);return {ids:rows.map(tr=>tr.getAttribute('data-id')),orgs:rows.map(tr=>(tr.querySelector('[data-org]')||{}).textContent||''),expIds:exp.map(v=>v.id),kpi:document.querySelector('#kpis .rv-stat')?.textContent}})()`);
const siku=ownFleet&&ownFleet.ids.indexOf('MV-0988');
ok('All organizations plus UNOLS is sorted by ship name and still includes a member with no owner recorded',s&&mem&&ownFleet&&s.role==='owner'&&s.fleet==='unols'&&s.url.fleet==='unols'&&s.url.org==='all'&&!s.url.role&&ownFleet.ids.join()===ownFleet.expIds.join()&&ownFleet.kpi===String(mem.n)&&siku>=0&&ownFleet.orgs[siku]==='',{kpi:ownFleet&&ownFleet.kpi,siku,org:ownFleet&&siku>=0&&ownFleet.orgs[siku]});
await navFleet('fleet.html?role=operator&org=all&fleet=unols&from=2000&to=2000',3000);
s=await ev(STATE);
const yFleet=await ev(`(()=>{const C=RV_CRUISES.cruises,year=r=>+String(r[0]||'').slice(0,4);const ids=${JSON.stringify(mem?mem.ids:[])};const rows=[...document.querySelectorAll('#rows tr')];const listed=ids.filter(id=>(C[id]||[]).some(r=>year(r)===2000)).sort();const got=rows.map(tr=>tr.getAttribute('data-id')).slice().sort();const counts=rows.every(tr=>{const id=tr.getAttribute('data-id'),n=(C[id]||[]).filter(r=>year(r)===2000).length,cell=tr.querySelector('[data-cruises]');return cell&&cell.getAttribute('data-cruises')===String(n)&&/ of /.test(cell.textContent)});const y2000=(document.querySelector('.rv-fbar[data-year="2000"]')?.getAttribute('aria-label')||'').match(/: (\\d+)/);return {listed:listed.length,same:listed.join()===got.join(),counts,pressed:document.querySelector('.rv-fbar[data-year="2000"]')?.getAttribute('aria-pressed'),y2000:y2000?+y2000[1]:-1,kpi:document.querySelector('#kpis .rv-stat')?.textContent}})()`);
ok('a year range ANDs with the UNOLS fleet and the chart still counts that fleet',s&&mem&&yFleet&&s.fleet==='unols'&&s.org==='all'&&s.from==='2000'&&s.to==='2000'&&s.url.fleet==='unols'&&s.url.from==='2000'&&s.col==='Cruises in range'&&yFleet.same&&yFleet.counts&&yFleet.listed>0&&yFleet.listed<mem.n&&yFleet.pressed==='true'&&yFleet.y2000===mem.y2000&&yFleet.kpi===String(yFleet.listed)&&s.live===yFleet.listed.toLocaleString()+' ships (UNOLS fleet) with cruises in 2000',{listed:yFleet&&yFleet.listed,kpi:yFleet&&yFleet.kpi,y2000:yFleet&&yFleet.y2000,live:s&&s.live});
await navFleet('fleet.html?role=operator&org='+encodeURIComponent('University of Delaware')+'&fleet=unols',3000);
s=await ev(STATE);
const ud=await ev(`(()=>{const ids=[...document.querySelectorAll('#rows tr')].map(tr=>tr.getAttribute('data-id'));const all=RV.vessels().filter(v=>v.operator==='University of Delaware').map(v=>v.id);return {ids,all:all.length,kpi:document.querySelector('#kpis .rv-stat')?.textContent,th:!!document.getElementById('orgHead')}})()`);
ok('a single operator ANDs with the UNOLS fleet and drops the all-organizations column',s&&ud&&s.org==='University of Delaware'&&s.fleet==='unols'&&s.url.fleet==='unols'&&s.url.org==='University of Delaware'&&s.url.role==='operator'&&ud.th===false&&ud.ids.join()==='MV-0423'&&ud.all>ud.ids.length&&ud.kpi==='1',{ids:ud&&ud.ids,all:ud&&ud.all,url:s&&s.url});
await navFleet('fleet.html?org=NOAA&fleet=unols',3000);
s=await ev(STATE);
const noneFleet=await ev(`({rows:document.querySelectorAll('#rows tr').length,kpi:document.querySelector('#kpis .rv-stat')?.textContent,bars:[...document.querySelectorAll('#bars .rv-fbar')].every(b=>b.disabled&&/0 cruise/.test(b.getAttribute('aria-label')||''))})`);
ok('NOAA plus the UNOLS fleet is an empty intersection and the cards and chart follow it',s&&noneFleet&&s.org==='NOAA'&&s.fleet==='unols'&&s.url.org==='NOAA'&&s.url.fleet==='unols'&&!s.url.role&&noneFleet.rows===0&&noneFleet.kpi==='0'&&noneFleet.bars&&s.live==='0 ships (UNOLS fleet)',noneFleet);
await navFleet('fleet.html?fleet=no-such-fleet&org=NOAA',2500);
s=await ev(STATE);
ok('an unknown fleet parameter is ignored',s&&s.fleet===''&&s.org==='NOAA'&&!s.url.fleet&&s.ids.join()===all0.ids.join(),{fleet:s&&s.fleet,n:s&&s.ids.length,url:s&&s.url});
await ev(`(()=>{const a=document.getElementById('agency');a.value='NSF';a.dispatchEvent(new Event('input',{bubbles:true}));const f=document.getElementById('fleet');f.value='unols';f.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const nsfFleet=await ev(`(()=>{const ids=${JSON.stringify(mem?mem.nsf:[])};const got=[...document.querySelectorAll('#rows tr')].map(tr=>tr.getAttribute('data-id')).sort();return {same:ids.slice().sort().join()===got.join(),n:got.length,kpi:document.querySelector('#kpis .rv-stat')?.textContent}})()`);
ok('the NSF funder ANDs with the UNOLS fleet and keeps fleet= in the URL',s&&mem&&nsfFleet&&s.agency==='NSF'&&s.fleet==='unols'&&s.url.agency==='NSF'&&s.url.fleet==='unols'&&!s.url.org&&nsfFleet.same&&nsfFleet.n>0&&nsfFleet.n<=mem.n&&nsfFleet.kpi===String(nsfFleet.n),{n:nsfFleet&&nsfFleet.n,kpi:nsfFleet&&nsfFleet.kpi,url:s&&s.url});

await navFleet('fleet.html',3000);
s=await ev(STATE);
ok('fleet.html still opens on All organizations with no fleet selected',s&&s.org==='all'&&s.fleet===''&&s.url.org==='all'&&!s.url.fleet&&s.ids.join()===allOwn.ids.slice(0,allOwn.pageSize).join(),{org:s&&s.org,fleet:s&&s.fleet,n:s&&s.ids.length});
await ev(`(()=>{const f=document.getElementById('fleet');f.value='unols';f.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const pickedFleet=await ev(`(()=>{const rows=[...document.querySelectorAll('#rows tr')];const byId=Object.fromEntries(RV.vessels().map(v=>[v.id,v]));const ids=${JSON.stringify(mem?mem.ids:[])};const cmp=(a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{sensitivity:'base',numeric:true})||String(a.id).localeCompare(String(b.id));const exp=ids.map(id=>byId[id]).filter(Boolean).sort(cmp);const names=rows.map(tr=>tr.querySelector('a')?.textContent||'');const asc=names.every((n,i)=>i===0||n.localeCompare(names[i-1],undefined,{sensitivity:'base'})>=0);return {ids:rows.map(tr=>tr.getAttribute('data-id')),exp:exp.map(v=>v.id),names,asc,kpi:document.querySelector('#kpis .rv-stat')?.textContent,th:document.getElementById('orgHead')?.textContent||'',y2000:(document.querySelector('.rv-fbar[data-year="2000"]')?.getAttribute('aria-label')||'')}})()`);
ok('selecting UNOLS from All organizations lists the member ships A to Z and keeps the Organization column',s&&mem&&pickedFleet&&s.org==='all'&&s.fleet==='unols'&&s.role==='owner'&&s.url.org==='all'&&s.url.fleet==='unols'&&!s.url.role&&pickedFleet.ids.join()===pickedFleet.exp.join()&&pickedFleet.ids.length===mem.n&&pickedFleet.asc&&pickedFleet.kpi===String(mem.n)&&pickedFleet.th==='Organization'&&s.live===mem.n.toLocaleString()+' ships (UNOLS fleet)'&&pickedFleet.y2000===('2000: '+mem.y2000+' cruises'), {n:pickedFleet&&pickedFleet.ids.length,same:pickedFleet&&pickedFleet.ids.join()===pickedFleet.exp.join(),asc:pickedFleet&&pickedFleet.asc,th:pickedFleet&&pickedFleet.th,live:s&&s.live,y2000:pickedFleet&&pickedFleet.y2000,expY:'2000: '+(mem&&mem.y2000)+' cruises',url:s&&s.url});
await navFleet('fleet.html?fleet=unols',3000);
s=await ev(STATE);
ok('?fleet=unols with no organization parameter loads All organizations and the UNOLS ships',s&&mem&&s.org==='all'&&s.fleet==='unols'&&s.url.org==='all'&&s.url.fleet==='unols'&&!s.url.role&&s.ids.join()===pickedFleet.exp.join()&&s.ids.length===mem.n&&s.live===mem.n.toLocaleString()+' ships (UNOLS fleet)', {n:s&&s.ids.length,url:s&&s.url,live:s&&s.live});
await ev(`(()=>{const o=document.getElementById('org');o.value='University of Delaware';o.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const keptOrg=await ev(`({ids:[...document.querySelectorAll('#rows tr')].map(tr=>tr.getAttribute('data-id')),kpi:document.querySelector('#kpis .rv-stat')?.textContent,th:!!document.getElementById('orgHead')})`);
ok('an explicit organization chosen while a fleet is selected is the intersection, not all organizations',s&&keptOrg&&s.org==='University of Delaware'&&s.role==='owner'&&s.fleet==='unols'&&s.url.org==='University of Delaware'&&s.url.fleet==='unols'&&keptOrg.th===false&&keptOrg.ids.join()==='MV-0423'&&keptOrg.kpi==='1', {url:s&&s.url,keptOrg});
await ev(`(()=>{const f=document.getElementById('fleet');f.value='';f.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await sleep(200);
s=await ev(STATE);
const afterClear=await ev(`document.querySelector('#kpis .rv-stat')?.textContent`);
ok('clearing the fleet leaves the chosen organization in place',s&&s.org==='University of Delaware'&&s.fleet===''&&s.url.org==='University of Delaware'&&!s.url.fleet&&s.role==='owner'&&s.ids.includes('MV-0423')&&s.ids.length>1&&afterClear===String(s.ids.length), {url:s&&s.url,n:s&&s.ids.length,kpi:afterClear});

ok('no script errors or javascript dialogs on the fleet filter pages',T.errors.filter(e=>!/Failed to fetch|WebGL|favicon/.test(e)).length===0&&T.dialogs.length===0, {errors:T.errors,dialogs:T.dialogs});
ok('tests README lists fleet_filter_test.mjs',/fleet_filter_test\.mjs/.test(fs.readFileSync(__ROOT+'tests/README.md','utf8')));

/* ---- XSS clone ---- */
if(XBASE){
 t.close();
 const x=await start({base:XBASE});
 const owner='Evil Owner <img src=x onerror="window.__pwn=61"></script><script>window.__pwn=62</script>';
 const agency='NSF<img src=x onerror="window.__pwn=64">';
 const pages=[
  'fleet.html?org='+encodeURIComponent(owner),
  'fleet.html?org='+encodeURIComponent(owner)+'&from=2003&to=2003',
  'fleet.html?agency='+encodeURIComponent(agency)+'&from=2003&to=2003',
  'fleet.html?org=all',
  'fleet.html?fleet=evil&org=all'
 ];
 for(const p of pages){
  await x.nav(p,4000);
  await waitEv(x,READY);
  const r=await x.ev(`({pwn:window.__pwn||null,img:document.querySelectorAll('body img[src="x"]').length,js:[...document.querySelectorAll('a[href]')].filter(a=>/^\\s*(javascript|vbscript|data):/i.test(a.getAttribute('href')||'')).length,inl:[...document.querySelectorAll('[onerror],[onload],[onclick]')].length,txt:(document.getElementById('content')||document.body).innerText,ids:[...document.querySelectorAll('#rows tr')].map(tr=>tr.getAttribute('data-id')),org:document.getElementById('org')?.value,agency:document.getElementById('agency')?.value,nOpts:[...document.querySelectorAll('#org option')].length})`);
  x.ok('xss '+p+': hostile fleet values stay inert (no script, no injected image or handler, no javascript: link, no dialog)',r&&!r.pwn&&r.img===0&&r.js===0&&r.inl===0&&x.T.dialogs.length===0,r);
 }
 await x.nav('fleet.html?org='+encodeURIComponent(owner)+'&from=2003&to=2003',4000);
 await waitEv(x,READY);
 let r=await x.ev(`(()=>{const tr=document.querySelector('#rows tr[data-id="MV-FLEET-EVIL"]');return {has:!!tr,name:tr&&tr.querySelector('a')?tr.querySelector('a').textContent:'',owner:tr&&tr.cells[3]?tr.cells[3].textContent:'',ops:tr&&tr.cells[2]?tr.cells[2].textContent:'',html:tr?tr.innerHTML:'',bad:tr?!!tr.querySelector('img,script'):false}})()`);
 x.ok('xss: hostile vessel name, owner and operator show as plain text in the filtered list, not as HTML',r&&r.has&&/<img/.test(r.name+r.owner+r.ops)&&!r.bad&&!/<img/i.test(r.html),r);
 await x.nav('fleet.html?agency='+encodeURIComponent(agency)+'&from=2003&to=2003',4000);
 await waitEv(x,READY);
 r=await x.ev(`(()=>{const cap=document.getElementById('cap')?.textContent||'';const badges=[...document.querySelectorAll('#agencies .badge')].map(b=>b.textContent);const opts=[...document.querySelectorAll('#agency option')].map(o=>o.value);return {cap,badges,hasAg:opts.includes(${JSON.stringify(agency)}),img:document.querySelectorAll('#cap img, #agencies img, #agency img').length,pwn:window.__pwn||null}})()`);
 x.ok('xss: hostile agency name is listed and shown as text in the caption and badges, with no injected image',r&&r.hasAg&&!r.pwn&&r.img===0&&/<img/.test(r.cap+r.badges.join(' ')),r);
 await x.nav('fleet.html?org=all',4000);
 await waitEv(x,READY);
 await x.ev(`(()=>{const i=document.getElementById('shipQ');i.value='Fleet Evil';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await sleep(200);
 r=await x.ev(`(()=>{const tr=document.querySelector('#rows tr[data-id="MV-FLEET-EVIL"]');const org=tr&&tr.querySelector('[data-org]');const opt=[...document.querySelectorAll('#org option')].find(o=>String(o.value).indexOf('Evil Owner')===0);return {has:!!tr,org:org?org.textContent:'',op:tr&&tr.cells[3]?tr.cells[3].textContent:'',own:tr&&tr.cells[4]?tr.cells[4].textContent:'',opt:opt?opt.textContent:'',html:(tr?tr.innerHTML:'')+(opt?opt.innerHTML:''),bad:!!((tr&&tr.querySelector('img,script'))||(opt&&opt.querySelector('img,script'))),pwn:window.__pwn||null}})()`);
 x.ok('xss: all-organizations view shows hostile owner and operator as plain text in the Organization column and the selector',r&&r.has&&r.pwn==null&&/<img/.test(r.org)&&/<img/.test(r.op)&&/<img/.test(r.own)&&/<img/.test(r.opt)&&!r.bad&&!/<img/i.test(r.html)&&x.T.dialogs.length===0,r);
 await x.nav('fleet.html?fleet=evil&org=all',4000);
 await waitEv(x,READY);
 r=await x.ev(`(()=>{const tr=document.querySelector('#rows tr[data-id="MV-FLEET-EVIL"]');const opt=[...document.querySelectorAll('#fleet option')].find(o=>o.value==='evil');const note=document.getElementById('fleetNote');return {has:!!tr,n:document.querySelectorAll('#rows tr').length,opt:opt?opt.textContent:'',note:note?note.textContent:'',html:(tr?tr.innerHTML:'')+(opt?opt.innerHTML:'')+(note?note.innerHTML:''),bad:!!((tr&&tr.querySelector('img,script'))||(opt&&opt.querySelector('img,script'))||(note&&note.querySelector('img,script'))),pwn:window.__pwn||null,fleet:document.getElementById('fleet')?.value,blank:document.querySelectorAll('a[target="_blank"]:not([rel~="noopener"])').length}})()`);
 x.ok('xss: a hostile fleet label and note stay plain text, and only that membership is listed',r&&r.has&&r.n===1&&r.pwn==null&&r.fleet==='evil'&&/<img/.test(r.opt)&&/<img/.test(r.note)&&!r.bad&&!/<img/i.test(r.html)&&r.blank===0&&x.T.dialogs.length===0,r);
 for(const c of x.R.checks)ok(c.name,c.pass,c.info);
 x.close();
}else t.close();
process.exit(t.done('fleet_filter_test')?1:0);
