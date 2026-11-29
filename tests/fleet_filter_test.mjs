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
  const rows=[...document.querySelectorAll('#rows tr')].map(tr=>({id:tr.getAttribute('data-id'),name:tr.querySelector('a')?.textContent,cruises:tr.querySelector('[data-cruises]')?.getAttribute('data-cruises'),total:tr.querySelector('[data-cruises]')?.getAttribute('data-total'),cell:tr.querySelector('[data-cruises]')?.textContent}));
  const q=new URL(location.href).searchParams;
  return {
    bars,rows,
    nBars:bars.length,nBtn:bars.filter(b=>b.tag==='BUTTON'&&b.type==='button').length,
    nPressed:bars.filter(b=>b.pressed==='true').length,
    pressedYears:bars.filter(b=>b.pressed==='true').map(b=>b.y),
    from:document.getElementById('fromYear')?.value,
    to:document.getElementById('toYear')?.value,
    org:document.getElementById('org')?.value,
    role:document.getElementById('role')?.value,
    agency:document.getElementById('agency')?.value,
    live:document.getElementById('shipLive')?.textContent,
    livePolite:document.getElementById('shipLive')?.getAttribute('aria-live'),
    col:document.getElementById('cruiseCol')?.textContent,
    clearDisabled:document.getElementById('clearYears')?.disabled,
    fromLabel:(document.querySelector('label[for="fromYear"]')||{}).textContent,
    toLabel:(document.querySelector('label[for="toYear"]')||{}).textContent,
    clearText:document.getElementById('clearYears')?.textContent,
    group:document.getElementById('bars')?.getAttribute('role'),
    url:{from:q.get('from'),to:q.get('to'),org:q.get('org'),agency:q.get('agency'),role:q.get('role')},
    ids:rows.map(r=>r.id)
  };
})()`;

const EXPECT=`(()=>{
  const V=RV.vessels(),C=RV_CRUISES.cruises,ai=RV_CRUISES.fields.indexOf('agency');
  const yearOf=r=>+String(r[0]||'').slice(0,4);
  const match=(v,agency,from,to,active)=>(C[v.id]||[]).filter(r=>(!agency||r[ai]===agency)&&(!active||(yearOf(r)>=from&&yearOf(r)<=to)));
  return (org,role,agency,from,to)=>{
    const active=from!=null&&to!=null;
    const base=agency?V.filter(v=>(C[v.id]||[]).some(r=>r[ai]===agency)):V.filter(v=>v[role]===org);
    const ships=base.filter(v=>!active||match(v,agency,from,to,true).length>0).sort((a,b)=>a.name.localeCompare(b.name));
    return {n:ships.length,ids:ships.map(v=>v.id),counts:Object.fromEntries(ships.map(v=>[v.id,match(v,agency,from,to,active).length])),total:base.length};
  };
})()`;

await viewport(1280,900,false);
let ready0=await navFleet('fleet.html',3000);
ok('fleet.html year bars and cruise data are ready',ready0===25,ready0);
let s=await ev(STATE);
ok('fleet.html loads a 1991-2015 bar group of 25 year buttons with aria-labels',s&&s.nBars===25&&s.nBtn===25&&s.group==='group'&&s.bars[0].y==='1991'&&s.bars[24].y==='2015'&&s.bars.every(b=>b.label&&b.label.startsWith(b.y+': ')&&b.pressed==='false'&&(b.tab===0||b.tab===-1||b.tab==null)),s&&{nBars:s.nBars,nBtn:s.nBtn,first:s.bars[0],last:s.bars[24]});
ok('From year and To year selects are labelled, start empty (Any), and Clear date filter is present and disabled',s&&/From year/i.test(s.fromLabel||'')&&/To year/i.test(s.toLabel||'')&&s.from===''&&s.to===''&&/Clear date filter/i.test(s.clearText||'')&&s.clearDisabled===true,s);
ok('default organization is NOAA (owner) with no date filter in the URL',s&&s.org==='NOAA'&&s.role==='owner'&&s.agency===''&&s.livePolite==='polite'&&s.col==='Legacy cruises'&&!s.url.from&&!s.url.to,s);
const all0=await ev(`(${EXPECT})('NOAA','owner','',null,null)`);
ok('unfiltered ship list is every NOAA-owned vessel',s&&all0&&s.ids.length===all0.n&&s.ids.join()===all0.ids.join(), {got:s&&s.ids.length,exp:all0&&all0.n});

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
  'fleet.html?agency='+encodeURIComponent(agency)+'&from=2003&to=2003'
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
 for(const c of x.R.checks)ok(c.name,c.pass,c.info);
 x.close();
}else t.close();
process.exit(t.done('fleet_filter_test')?1:0);
