import {fileURLToPath as __f2p} from 'node:url';const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Top navigation: Home, Ships, Map/Tracks, Schedules, then For scientists (Cruise schedules after Get ship time), For technicians, For operators (Submit or correct a vessel after Operator portal; hash is not aria-current), and About; keyboard open/close.
import { start, sleep } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8831/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport,send}=t;

const TOP_LABELS=['Home','Ships','Map/Tracks','Schedules','For scientists','For technicians','For operators','About'];
const TOP_HREFS=['index.html',null,'map.html','schedule.html',null,null,null,null];
const GROUPS={
  navShips:{menu:'navShipsMenu',items:[['Vessels','vessels.html'],['Fleet','fleet.html'],['Uncrewed','uncrewed.html'],['Platforms','platforms.html'],['Institutions','institutions.html'],['Lab vans','vans.html']]},
  navScientists:{menu:'navScientistsMenu',items:[['Get ship time','ship-time.html'],['Cruise schedules','schedule.html'],['Equipment search','equipment-search.html'],['Manuals','manuals.html']]},
  navTechnicians:{menu:'navTechniciansMenu',items:[['Manuals','manuals.html'],['Equipment search','equipment-search.html'],['Data standards','data-standards.html'],['Lab vans','vans.html'],['Uncrewed Vehicle Condition Form','vehicle_condition_form.html']]},
  navOperators:{menu:'navOperatorsMenu',items:[['Operator portal','operators.html'],['Submit or correct a vessel','operators.html#update-h'],['Uncrewed Vehicle Condition Form','vehicle_condition_form.html']]},
  navAbout:{menu:'navAboutMenu',items:[['About','about.html'],['How to use this site','guide.html'],['Resources','resources.html'],['Data standards','data-standards.html'],['FAQ','faq.html'],['Data freshness','data-freshness.html']]}
};
const GROUP_LABEL={navShips:'Ships',navScientists:'For scientists',navTechnicians:'For technicians',navOperators:'For operators',navAbout:'About'};
const PAGE_ALIAS={'platform.html':'platforms.html','institution.html':'institutions.html','vessel.html':'vessels.html'};
function pageFile(pg){const file=String(pg).split('#')[0].split('?')[0];return PAGE_ALIAS[file]||file}
function expectedActive(pg,current,child){
  const file=pageFile(pg);
  const groups=Object.entries(GROUPS).filter(([,g])=>g.items.some(([,h])=>h===file)).map(([id])=>GROUP_LABEL[id]);
  const topIdx=TOP_HREFS.indexOf(file);
  const topLabel=topIdx>=0?TOP_LABELS[topIdx]:null;
  if(!child)return [current];
  const out=[];
  if(topLabel)out.push(topLabel);
  for(const label of groups){if(!out.includes(label))out.push(label)}
  return out.length?out:[current];
}
const NAVINFO=`(()=>{
  const top=[...document.querySelectorAll('#mainNav .navbar-nav > .nav-item')].map(li=>{
    const btn=li.querySelector(':scope > a.nav-link, :scope > button.nav-link');
    const menu=li.querySelector(':scope > .dropdown-menu');
    const items=menu?[...menu.querySelectorAll('a.dropdown-item')].map(a=>({t:a.textContent.trim(),href:a.getAttribute('href'),active:a.classList.contains('active'),cur:a.getAttribute('aria-current')})):null;
    return {t:(btn?.textContent||'').trim(),href:btn?btn.getAttribute('href'):null,tag:btn?.tagName||null,id:btn?.id||null,expanded:btn?btn.getAttribute('aria-expanded'):null,controls:btn?btn.getAttribute('aria-controls'):null,toggle:btn?btn.getAttribute('data-bs-toggle'):null,type:btn?btn.getAttribute('type'):null,active:!!(btn&&btn.classList.contains('active')),cur:btn?btn.getAttribute('aria-current'):null,labelled:menu?menu.getAttribute('aria-labelledby'):null,menuId:menu?menu.id:null,menuDark:!!(menu&&menu.classList.contains('dropdown-menu-dark')),open:!!(menu&&menu.classList.contains('show')),items};
  });
  return {top,ids:top.map(x=>x.id).filter(Boolean),bs:typeof bootstrap!=='undefined'&&!!bootstrap.Dropdown,bundle:[...document.querySelectorAll('script[src]')].some(s=>/bootstrap\\.bundle/.test(s.src)),focusId:document.activeElement&&document.activeElement.id,focusTag:document.activeElement&&document.activeElement.tagName};
})()`;

function structureOk(n){
  if(!n||n.__err)return {ok:false,why:'eval',n};
  if(!n.bs||!n.bundle)return {ok:false,why:'bootstrap',n};
  if(n.top.length!==8)return {ok:false,why:'counts',n};
  if(n.top.map(x=>x.t).join('|')!==TOP_LABELS.join('|'))return {ok:false,why:'top labels',n};
  if(n.top.some((x,i)=>x.href!==TOP_HREFS[i]))return {ok:false,why:'top hrefs',n};
  const ids=Object.keys(GROUPS);
  if(n.ids.join('|')!==ids.join('|')||new Set(n.ids).size!==ids.length)return {ok:false,why:'dropdown ids',n};
  for(const row of n.top){
    if(!row.items)continue;
    const g=GROUPS[row.id];
    if(!g)return {ok:false,why:'unknown dropdown',n};
    if(row.tag!=='BUTTON'||row.type!=='button'||row.toggle!=='dropdown'||row.controls!==g.menu||row.menuId!==g.menu||row.labelled!==row.id||!row.menuDark)return {ok:false,why:'dropdown attrs '+row.id,n};
    if(g.items.some(([t,h],i)=>!row.items[i]||row.items[i].t!==t||row.items[i].href!==h))return {ok:false,why:'dropdown items '+row.id,n};
  }
  return {ok:true,n};
}

function groupRow(n,label){return n.top.find(x=>x.t===label)}

async function key(k){
  const map={Enter:{code:'Enter',key:'Enter',windowsVirtualKeyCode:13,text:'\r'},Escape:{code:'Escape',key:'Escape',windowsVirtualKeyCode:27},' ':{code:'Space',key:' ',text:' ',windowsVirtualKeyCode:32},ArrowDown:{code:'ArrowDown',key:'ArrowDown',windowsVirtualKeyCode:40}};
  const m=map[k];
  const base={key:m.key,code:m.code,windowsVirtualKeyCode:m.windowsVirtualKeyCode,nativeVirtualKeyCode:m.windowsVirtualKeyCode};
  await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...base});
  if(m.text)await send('Input.dispatchKeyEvent',{type:'char',...base,text:m.text,unmodifiedText:m.text});
  await send('Input.dispatchKeyEvent',{type:'keyUp',...base});
}

const PAGES=[
  ['index.html','Home',null,6000],
  ['vessels.html','Ships','Vessels',2500],
  ['vessel.html?id=MV-0423','Ships','Vessels',6000],
  ['platforms.html','Ships','Platforms',2500],
  ['platform.html?id=ud_134','Ships','Platforms',2500],
  ['uncrewed.html','Ships','Uncrewed',2500],
  ['institutions.html','Ships','Institutions',2500],
  ['institution.html?id=whoi','Ships','Institutions',2500],
  ['fleet.html','Ships','Fleet',2500],
  ['vans.html','Ships','Lab vans',2500],
  ['schedule.html','Schedules','Cruise schedules',2500],
  ['equipment-search.html','For scientists','Equipment search',2500],
  ['manuals.html','For scientists','Manuals',2500],
  ['ship-time.html','For scientists','Get ship time',2500],
  ['data-standards.html','About','Data standards',2500],
  ['resources.html','About','Resources',2500],
  ['about.html','About','About',2500],
  ['guide.html','About','How to use this site',2500],
  ['data-freshness.html','About','Data freshness',2500],
  ['map.html','Map/Tracks',null,6000],
  ['operators.html','For operators','Operator portal',2500],
  ['operators.html#update-h','For operators','Operator portal',2500],
  ['vehicle_condition_form.html','For operators','Uncrewed Vehicle Condition Form',2500]
];

await viewport(1280,900,false);
for(const [pg,current,child,wait] of PAGES){
  await nav(pg,wait);
  const n=await ev(NAVINFO);
  const s=structureOk(n);
  ok(pg+': shared nav structure, unique dropdown ids, Bootstrap bundle',s.ok,s);
  if(!s.ok)continue;
  const want=expectedActive(pg,current,child);
  const got=n.top.filter(x=>x.active).map(x=>x.t);
  if(child){
    const marks=want.every(label=>{
      const r=groupRow(n,label);
      if(!r||!r.active)return false;
      if(!r.items)return r.cur==='page';
      return !r.cur&&r.items.some(i=>i.t===child&&i.active&&i.cur==='page');
    });
    ok(pg+': '+want.join(' and ')+' trigger(s) active and '+child+' is aria-current=page',marks&&got.length===want.length&&want.every(l=>got.includes(l)),{want,got,n});
    if(pg==='operators.html'||pg==='operators.html#update-h'){
      const ops=groupRow(n,'For operators');
      const submit=ops&&ops.items.find(i=>i.href==='operators.html#update-h');
      ok(pg+': Submit hash link is in the Operators menu and is not aria-current',submit&&submit.t==='Submit or correct a vessel'&&!submit.active&&!submit.cur,submit);
    }
  }else{
    const row=groupRow(n,current);
    ok(pg+': '+current+' is aria-current=page and no dropdown is active',row&&row.active&&row.cur==='page'&&!row.items&&got.join('|')===current&&n.top.filter(x=>x.items).every(x=>x.items.every(i=>!i.active&&!i.cur)),n);
  }
  const theme=await ev(`(()=>{const b=document.getElementById('rvTheme');const m=document.getElementById('rvThemeMenu');const items=m?[...m.querySelectorAll('[data-rv-theme-value]')].map(x=>x.getAttribute('data-rv-theme-value')+'|'+(x.textContent||'').trim()):[];return {btn:!!b,tag:b&&b.tagName,type:b&&b.getAttribute('type'),toggle:b&&b.getAttribute('data-bs-toggle'),items,navLink:!!(b&&b.classList.contains('nav-link')),inList:!!(b&&b.closest('.navbar-nav > .nav-item'))}})()`);
  ok(pg+': Theme control is a dropdown with Light, Dark, Auto beside the link list',theme&&theme.btn&&theme.tag==='BUTTON'&&theme.type==='button'&&theme.toggle==='dropdown'&&theme.items.join(',')==='light|Light,dark|Dark,auto|Auto'&&!theme.navLink&&!theme.inList,theme);
}

// Keyboard: Enter opens, Escape closes and returns focus (desktop)
await nav('index.html',3000);
await ev(`document.getElementById('navShips').focus()`);
await sleep(100);
await key('Enter');
await sleep(400);
let n=await ev(NAVINFO);
const ships=groupRow(n,'Ships');
ok('desktop: Enter on Ships opens the dropdown (aria-expanded true, menu shown)',ships&&ships.expanded==='true'&&ships.open,n);
await shot('nav_desktop_ships_open.png',false);
await key('Escape');
await sleep(400);
n=await ev(NAVINFO);
ok('desktop: Escape closes the dropdown and returns focus to Ships',groupRow(n,'Ships').expanded==='false'&&!groupRow(n,'Ships').open&&n.focusId==='navShips',n);

// Space also opens
await key(' ');
await sleep(400);
n=await ev(NAVINFO);
ok('desktop: Space on Ships opens the dropdown',groupRow(n,'Ships').expanded==='true'&&groupRow(n,'Ships').open,n);
await key('Escape');
await sleep(400);
n=await ev(NAVINFO);
ok('desktop: Escape closes after Space open',groupRow(n,'Ships').expanded==='false'&&!groupRow(n,'Ships').open&&n.focusId==='navShips',n);

// A second dropdown has its own id and opens independently
await ev(`document.getElementById('navScientists').focus()`);
await sleep(100);
await key('Enter');
await sleep(400);
n=await ev(NAVINFO);
ok('desktop: Enter on For scientists opens that menu, Ships stays closed',groupRow(n,'For scientists').expanded==='true'&&groupRow(n,'For scientists').open&&groupRow(n,'Ships').expanded==='false'&&!groupRow(n,'Ships').open,n);
await key('Escape');
await sleep(400);

await ev(`document.getElementById('navTechnicians').focus()`);
await sleep(100);
await key('Enter');
await sleep(400);
n=await ev(NAVINFO);
ok('desktop: Enter on For technicians opens that menu, Ships stays closed',groupRow(n,'For technicians').expanded==='true'&&groupRow(n,'For technicians').open&&groupRow(n,'Ships').expanded==='false'&&!groupRow(n,'Ships').open,n);
await key('Escape');
await sleep(400);

// Mobile collapsed navbar
await viewport(375,800,true);
await nav('index.html',3000);
n=await ev(NAVINFO);
ok('mobile 375px: Ships starts closed and the toggler is visible',groupRow(n,'Ships').expanded==='false'&&!groupRow(n,'Ships').open&&(await ev(`(()=>{const t=document.querySelector('.navbar-toggler');return t&&getComputedStyle(t).display!=='none'})()`)),n);
await ev(`document.querySelector('.navbar-toggler').click()`);
await sleep(700);
await ev(`document.getElementById('navShips').focus()`);
await sleep(100);
await key('Enter');
await sleep(400);
n=await ev(NAVINFO);
const vis=await ev(`(()=>{const a=document.querySelector('#navShipsMenu a[href="platforms.html"]');const b=document.getElementById('navShips');const ra=a.getBoundingClientRect();const rb=b.getBoundingClientRect();return {platforms:ra.height>0&&ra.width>0,ships:rb.height>0&&rb.width>0,expanded:b.getAttribute('aria-expanded')}})()`);
ok('mobile: Enter on Ships (after opening the hamburger) shows dropdown items',groupRow(n,'Ships').expanded==='true'&&groupRow(n,'Ships').open&&vis.platforms&&vis.ships, {n,vis});
await shot('nav_mobile_ships_open.png',false);
await key('Escape');
await sleep(400);
n=await ev(NAVINFO);
ok('mobile: Escape closes the Ships dropdown and returns focus to Ships',groupRow(n,'Ships').expanded==='false'&&!groupRow(n,'Ships').open&&n.focusId==='navShips',n);

await viewport(1280,900,false);
const code=t.done('nav_test');
t.close();process.exit(code?1:0);
