import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Top navigation: Explore dropdown, shortened labels, keyboard open/close, 2026-11-29.
import fs from 'node:fs';
import { start, sleep, AUDIT } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8831/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport,send}=t;

const TOP_LABELS=['Home','Explore','Map/Tracks','Fleet','Operators','Resources','About'];
const TOP_HREFS=['index.html',null,'map.html','fleet.html','operators.html','resources.html','about.html'];
const EXPLORE_ITEMS=[['Vessels','vessels.html'],['Platforms','platforms.html'],['Uncrewed','uncrewed.html'],['Institutions','institutions.html'],['Equipment','equipment-search.html'],['Manuals','manuals.html'],['Data standards','data-standards.html'],['Lab vans','vans.html']];
const NAVINFO=`(()=>{
  const top=[...document.querySelectorAll('#mainNav .navbar-nav > .nav-item')].map(li=>{
    const btn=li.querySelector(':scope > a.nav-link, :scope > button.nav-link');
    return {t:(btn?.textContent||'').trim(),href:btn?btn.getAttribute('href'):null,tag:btn?.tagName||null,id:btn?.id||null,expanded:btn?btn.getAttribute('aria-expanded'):null,controls:btn?btn.getAttribute('aria-controls'):null,toggle:btn?btn.getAttribute('data-bs-toggle'):null,type:btn?btn.getAttribute('type'):null,active:!!(btn&&btn.classList.contains('active')),cur:btn?btn.getAttribute('aria-current'):null};
  });
  const items=[...document.querySelectorAll('#navExploreMenu a.dropdown-item')].map(a=>({t:a.textContent.trim(),href:a.getAttribute('href'),active:a.classList.contains('active'),cur:a.getAttribute('aria-current')}));
  const menu=document.getElementById('navExploreMenu');
  return {top,items,menuId:menu&&menu.id,labelled:menu&&menu.getAttribute('aria-labelledby'),open:menu&&menu.classList.contains('show'),bs:typeof bootstrap!=='undefined'&&!!bootstrap.Dropdown,bundle:[...document.querySelectorAll('script[src]')].some(s=>/bootstrap\\.bundle/.test(s.src)),focusId:document.activeElement&&document.activeElement.id,focusTag:document.activeElement&&document.activeElement.tagName};
})()`;

function structureOk(n){
  if(!n||n.__err)return {ok:false,why:'eval',n};
  if(!n.bs||!n.bundle)return {ok:false,why:'bootstrap',n};
  if(n.top.length!==7||n.items.length!==8)return {ok:false,why:'counts',n};
  if(n.top.map(x=>x.t).join('|')!==TOP_LABELS.join('|'))return {ok:false,why:'top labels',n};
  if(n.top.some((x,i)=>x.href!==TOP_HREFS[i]))return {ok:false,why:'top hrefs',n};
  const ex=n.top[1];
  if(ex.tag!=='BUTTON'||ex.type!=='button'||ex.id!=='navExplore'||ex.toggle!=='dropdown'||ex.controls!=='navExploreMenu')return {ok:false,why:'explore button',n};
  if(n.menuId!=='navExploreMenu'||n.labelled!=='navExplore')return {ok:false,why:'menu attrs',n};
  if(EXPLORE_ITEMS.some(([t,h],i)=>n.items[i].t!==t||n.items[i].href!==h))return {ok:false,why:'explore items',n};
  return {ok:true,n};
}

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
  ['vessels.html','Explore','Vessels',2500],
  ['vessel.html?id=MV-0423','Explore','Vessels',6000],
  ['platforms.html','Explore','Platforms',2500],
  ['platform.html?id=ud_134','Explore','Platforms',2500],
  ['uncrewed.html','Explore','Uncrewed',2500],
  ['institutions.html','Explore','Institutions',2500],
  ['institution.html?id=whoi','Explore','Institutions',2500],
  ['equipment-search.html','Explore','Equipment',2500],
  ['manuals.html','Explore','Manuals',2500],
  ['data-standards.html','Explore','Data standards',2500],
  ['vans.html','Explore','Lab vans',2500],
  ['map.html','Map/Tracks',null,6000],
  ['fleet.html','Fleet',null,2500],
  ['operators.html','Operators',null,2500],
  ['vehicle_condition_form.html','Operators',null,2500],
  ['resources.html','Resources',null,2500],
  ['about.html','About',null,2500]
];

await viewport(1280,900,false);
for(const [pg,current,child,wait] of PAGES){
  await nav(pg,wait);
  const n=await ev(NAVINFO);
  const s=structureOk(n);
  ok(pg+': shared nav structure, Explore dropdown, Bootstrap bundle',s.ok,s);
  if(!s.ok)continue;
  if(current==='Explore'){
    ok(pg+': Explore trigger is active and '+child+' is aria-current=page',n.top[1].active&&!n.top[1].cur&&n.items.some(i=>i.t===child&&i.active&&i.cur==='page'),n);
  }else{
    ok(pg+': '+current+' is aria-current=page and Explore is not active',n.top.some(x=>x.t===current&&x.active&&x.cur==='page')&&!n.top[1].active&&n.items.every(i=>!i.active&&!i.cur),n);
  }
}

// Keyboard: Enter opens, Escape closes and returns focus (desktop)
await nav('index.html',3000);
await ev(`document.getElementById('navExplore').focus()`);
await sleep(100);
await key('Enter');
await sleep(400);
let n=await ev(NAVINFO);
ok('desktop: Enter on Explore opens the dropdown (aria-expanded true, menu shown)',n.top[1].expanded==='true'&&n.open,n);
await shot('nav_desktop_explore_open.png',false);
await key('Escape');
await sleep(400);
n=await ev(NAVINFO);
ok('desktop: Escape closes the dropdown and returns focus to Explore',n.top[1].expanded==='false'&&!n.open&&n.focusId==='navExplore',n);

// Space also opens
await key(' ');
await sleep(400);
n=await ev(NAVINFO);
ok('desktop: Space on Explore opens the dropdown',n.top[1].expanded==='true'&&n.open,n);
await key('Escape');
await sleep(400);
n=await ev(NAVINFO);
ok('desktop: Escape closes after Space open',n.top[1].expanded==='false'&&!n.open&&n.focusId==='navExplore',n);

// Mobile collapsed navbar
await viewport(375,800,true);
await nav('index.html',3000);
n=await ev(NAVINFO);
ok('mobile 375px: Explore starts closed and the toggler is visible',n.top[1].expanded==='false'&&!n.open&&(await ev(`(()=>{const t=document.querySelector('.navbar-toggler');return t&&getComputedStyle(t).display!=='none'})()`)),n);
await ev(`document.querySelector('.navbar-toggler').click()`);
await sleep(700);
await ev(`document.getElementById('navExplore').focus()`);
await sleep(100);
await key('Enter');
await sleep(400);
n=await ev(NAVINFO);
const vis=await ev(`(()=>{const a=document.querySelector('#navExploreMenu a[href="platforms.html"]');const b=document.getElementById('navExplore');const ra=a.getBoundingClientRect();const rb=b.getBoundingClientRect();return {platforms:ra.height>0&&ra.width>0,explore:rb.height>0&&rb.width>0,expanded:b.getAttribute('aria-expanded')}})()`);
ok('mobile: Enter on Explore (after opening the hamburger) shows dropdown items',n.top[1].expanded==='true'&&n.open&&vis.platforms&&vis.explore, {n,vis});
await shot('nav_mobile_explore_open.png',false);
await key('Escape');
await sleep(400);
n=await ev(NAVINFO);
ok('mobile: Escape closes the Explore dropdown and returns focus to Explore',n.top[1].expanded==='false'&&!n.open&&n.focusId==='navExplore',n);

await viewport(1280,900,false);
const code=t.done('nav_test');
t.close();process.exit(code?1:0);
