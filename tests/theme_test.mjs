import {fileURLToPath as __f2p} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {start, sleep} from './lib.mjs';
const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8839/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,send,viewport}=t;

const DASH=/\u2013|\u2014/;
const themeJs=fs.readFileSync(path.join(__ROOT,'assets/theme.js'),'utf8');
const app=fs.readFileSync(path.join(__ROOT,'assets/app.js'),'utf8');
ok('theme.js is a small sync helper with no innerHTML and no dashes',
  themeJs.length<3500&&!/innerHTML/.test(themeJs)&&!DASH.test(themeJs)&&/data-bs-theme/.test(themeJs)&&/prefers-color-scheme/.test(themeJs)&&/beforeprint/.test(themeJs));
ok('app.js builds the Theme menu with createElement from a constant list',
  /const THEME_OPTS=Object\.freeze\(\[\['light','Light'\],\['dark','Dark'\],\['auto','Auto'\]\]\)/.test(app)
  &&/document\.createElement\('li'\)/.test(app)
  &&/data-rv-theme-value/.test(app)
  &&!/rvTheme[\s\S]{0,200}innerHTML/.test(app));

function htmlFiles(dir, out=[]){
  for(const name of fs.readdirSync(dir)){
    if(name==='node_modules'||name==='tests'||name==='archive'||name==='.git')continue;
    const p=path.join(dir,name);
    const st=fs.statSync(p);
    if(st.isDirectory())htmlFiles(p,out);
    else if(/\.(html|htm)$/i.test(name))out.push(p);
  }
  return out;
}
const rel=p=>path.relative(__ROOT,p).split(path.sep).join('/');
const missing=[], orderBad=[];
for(const f of htmlFiles(__ROOT)){
  const s=fs.readFileSync(f,'utf8');
  const name=rel(f);
  if(!/bootstrap@5\.3\.9\/dist\/css\/bootstrap\.min\.css/.test(s))continue;
  const theme=s.match(/<script src="(\/?assets\/theme\.js)"><\/script>/);
  if(!theme){missing.push(name);continue}
  const ti=s.indexOf(theme[0]);
  const bi=s.indexOf('bootstrap@5.3.9/dist/css/bootstrap.min.css');
  if(ti<0||bi<0||ti>bi)orderBad.push(name);
}
ok('every Bootstrap page loads assets/theme.js',missing.length===0,missing.slice(0,20));
ok('theme.js is in <head> before Bootstrap CSS (no white flash)',orderBad.length===0,orderBad.slice(0,20));
ok('theme.js and the Theme menu code have no em dash or en dash',!DASH.test(themeJs)&&!DASH.test(app.match(/THEME_OPTS[\s\S]{0,1800}/)[0]));

const JS_SCAN=['assets/equipment.js','assets/equipment-search.js','assets/core_profile.js','assets/app.js','assets/platforms.js','assets/resources.js','assets/adcp_cruises.js'];
const whiteJs=JS_SCAN.filter(f=>/bg-white|\bbg-light\b/.test(fs.readFileSync(path.join(__ROOT,f),'utf8')));
ok('hand-authored JS does not use bg-white or bg-light on generated markup',whiteJs.length===0,whiteJs);
const lightBadgeJs=JS_SCAN.filter(f=>/text-bg-light/.test(fs.readFileSync(path.join(__ROOT,f),'utf8')));
ok('hand-authored JS does not use text-bg-light badges',lightBadgeJs.length===0,lightBadgeJs);
const eqJs=fs.readFileSync(path.join(__ROOT,'assets/equipment.js'),'utf8');
ok('equipment underway boxes use body-tertiary and border-subtle tokens',
  /bg-body-tertiary/.test(eqJs)&&/border-subtle/.test(eqJs)&&/bg-body/.test(eqJs));

const CONTRAST=`(()=>{
  const parse=c=>{const m=String(c).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);return m?[+m[1],+m[2],+m[3]]:null};
  const lum=rgb=>{const p=rgb.map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*p[0]+0.7152*p[1]+0.0722*p[2]};
  const ratio=(a,b)=>{const L1=lum(a),L2=lum(b);return (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05)};
  const sample=(sel)=>{const el=document.querySelector(sel);if(!el)return null;const cs=getComputedStyle(el);const fg=parse(cs.color);const bg=parse(cs.backgroundColor);const body=parse(getComputedStyle(document.body).backgroundColor);const use=bg&&bg[0]+bg[1]+bg[2]>0?bg:body;return {sel,fg:cs.color,bg:cs.backgroundColor,use,r:fg&&use?ratio(fg,use):null,text:(el.innerText||'').slice(0,40)};};
  return {
    theme:document.documentElement.getAttribute('data-bs-theme'),
    pref:document.documentElement.getAttribute('data-rv-theme'),
    stored:localStorage.getItem('rv-theme'),
    body:sample('body'),
    main:sample('main'),
    h1:sample('h1, h1.h2, .h3'),
    p:sample('main p, main .lead, main .text-body-secondary'),
    a:sample('main a[href]'),
    table:sample('table, .table'),
    bar:sample('#barlab, .bars')
  };
})()`;

await viewport(1280,900,false);
await ev(`localStorage.removeItem('rv-theme')`);
await nav('index.html',2500);
let st=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),pref:document.documentElement.getAttribute('data-rv-theme'),stored:localStorage.getItem('rv-theme'),btn:!!document.getElementById('rvTheme'),items:[...document.querySelectorAll('#rvThemeMenu [data-rv-theme-value]')].map(b=>b.getAttribute('data-rv-theme-value'))})`);
ok('default Auto is applied and the Theme menu is present',st&&st.pref==='auto'&&(st.stored==null||st.stored==='auto')&&(st.theme==='light'||st.theme==='dark')&&st.btn&&st.items.join(',')==='light,dark,auto',st);

await ev(`document.querySelector('#rvThemeMenu [data-rv-theme-value="dark"]').click()`);
await sleep(200);
st=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),pref:document.documentElement.getAttribute('data-rv-theme'),stored:localStorage.getItem('rv-theme')})`);
ok('Dark sets data-bs-theme=dark and persists rv-theme',st&&st.theme==='dark'&&st.pref==='dark'&&st.stored==='dark',st);
await shot('theme_index_dark.png',false);

await nav('fleet.html',2000);
st=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),stored:localStorage.getItem('rv-theme'),active:[...document.querySelectorAll('#rvThemeMenu .active')].map(b=>b.getAttribute('data-rv-theme-value'))})`);
ok('Dark persists across a later page load',st&&st.theme==='dark'&&st.stored==='dark'&&st.active.join()==='dark',st);
await shot('theme_fleet_dark.png',false);

const darkContrast=await ev(CONTRAST);
const aa=x=>x&&x.r!=null&&x.r>=4.5;
ok('dark mode body and heading contrast is WCAG AA',aa(darkContrast.body)&&aa(darkContrast.h1),darkContrast);
ok('dark mode main text contrast is WCAG AA',aa(darkContrast.p)||aa(darkContrast.main),darkContrast);

await ev(`document.querySelector('#rvThemeMenu [data-rv-theme-value="light"]').click()`);
await sleep(200);
await nav('index.html',1800);
st=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),stored:localStorage.getItem('rv-theme')})`);
ok('Light sets data-bs-theme=light and persists',st&&st.theme==='light'&&st.stored==='light',st);
await shot('theme_index_light.png',false);

await ev(`document.querySelector('#rvThemeMenu [data-rv-theme-value="auto"]').click()`);
await sleep(200);
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
await nav('about.html',1800);
st=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),pref:document.documentElement.getAttribute('data-rv-theme'),stored:localStorage.getItem('rv-theme'),mq:window.matchMedia('(prefers-color-scheme: dark)').matches})`);
ok('Auto follows prefers-color-scheme dark',st&&st.pref==='auto'&&st.stored==='auto'&&st.theme==='dark'&&st.mq===true,st);

await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
await nav('about.html',1500);
st=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),pref:document.documentElement.getAttribute('data-rv-theme'),mq:window.matchMedia('(prefers-color-scheme: dark)').matches})`);
ok('Auto follows prefers-color-scheme light',st&&st.pref==='auto'&&st.theme==='light'&&st.mq===false,st);

await ev(`RVTheme.set('dark')`);
await ev(`window.dispatchEvent(new Event('beforeprint'))`);
const printJs=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme')})`);
ok('beforeprint forces data-bs-theme=light for print and PDF',printJs&&printJs.theme==='light',printJs);
await ev(`window.dispatchEvent(new Event('afterprint'))`);
const afterJs=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),stored:localStorage.getItem('rv-theme')})`);
ok('afterprint restores the stored Dark choice',afterJs&&afterJs.theme==='dark'&&afterJs.stored==='dark',afterJs);
await send('Emulation.setEmulatedMedia',{media:'print'});
await sleep(200);
const printCs=await ev(`(()=>{const b=getComputedStyle(document.body);return {bg:b.backgroundColor,color:b.color}})()`);
ok('print stylesheet uses a white page background',printCs&&/rgb\(\s*255,\s*255,\s*255\s*\)/.test(printCs.bg),printCs);
await send('Emulation.setEmulatedMedia',{media:''});

const PAGES=[
  ['map.html',2500],
  ['fleet.html',2000],
  ['operators.html',1800],
  ['vehicle_condition_form.html',1800],
  ['equipment-search.html',1600],
  ['vessels.html',1800],
  ['vessel.html?id=MV-0423',2800],
  ['vessel.html?id=MV-0112',2800],
  ['vessels/MV-0112.html',2000],
  ['video/index.html',2000]
];
await ev(`RVTheme.set('dark')`);
for(const [pg,wait] of PAGES){
  await nav(pg,wait);
  const r=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),title:document.title,h1:(document.querySelector('h1')||{}).textContent||'',toggle:!!document.getElementById('rvTheme'),bare:document.documentElement.hasAttribute('data-rv-bare'),path:location.pathname})`);
  ok(pg+': dark theme is applied and the page has a heading',r&&r.theme==='dark'&&r.h1.length>0,r);
  ok(pg+': Theme toggle is present',r&&r.toggle,r);
}
await shot('theme_map_dark.png',false);
await shot('theme_vcf_dark.png',false);

const SURF=`(()=>{
  const parse=c=>{const m=String(c).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);return m?[+m[1],+m[2],+m[3]]:null};
  const lum=rgb=>{const p=rgb.map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*p[0]+0.7152*p[1]+0.0722*p[2]};
  const of=sel=>{const el=document.querySelector(sel);if(!el)return null;const cs=getComputedStyle(el);const raw=parse(cs.backgroundColor);const body=parse(getComputedStyle(document.body).backgroundColor);const use=raw&&raw[0]+raw[1]+raw[2]+(cs.backgroundColor.includes('0)')?0:1)>0?raw:body;return {sel,bg:cs.backgroundColor,lum:use?lum(use):null,cls:String(el.className||'')};};
  return {
    theme:document.documentElement.getAttribute('data-bs-theme'),
    results:of('#eq-results .list-group-item'),
    form:of('#eq-search.card, form.card'),
    eq:of('#eq-public'),
    uw:of('[data-uw-cat]'),
    adcp:of('#eq-adcp'),
    table:of('#eq-public .table-responsive')
  };
})()`;

await nav('equipment-search.html',2000);
const eqReady=await t.waitEv(`(()=>{const n=document.querySelectorAll('#eq-results .list-group-item').length;if(n<1)throw new Error('eq results');return n})()`);
ok('equipment search lists result cards',eqReady>=1,eqReady);
const eqDarkSurf=await ev(SURF);
ok('equipment search result cards are not white in dark mode',
  eqDarkSurf&&eqDarkSurf.theme==='dark'&&eqDarkSurf.results&&eqDarkSurf.results.lum!=null&&eqDarkSurf.results.lum<0.4&&!/bg-white/.test(eqDarkSurf.results.cls||''),eqDarkSurf);
ok('equipment search form card is not white in dark mode',
  eqDarkSurf&&eqDarkSurf.form&&eqDarkSurf.form.lum!=null&&eqDarkSurf.form.lum<0.4,eqDarkSurf);
await shot('theme_equipment_dark.png',false);
await ev(`document.getElementById('eq-results')&&document.getElementById('eq-results').scrollIntoView()`);
await sleep(200);
await shot('theme_equipment_results_dark.png',false);

await nav('vessel.html?id=MV-0112',2800);
const uwReady=await t.waitEv(`(()=>{const el=document.getElementById('eq-underway')||document.querySelector('[data-uw-cat]');if(!el)throw new Error('underway');return true})()`);
ok('Atlantis underway systems are on the vessel page',uwReady===true,uwReady);
const vesDarkSurf=await ev(SURF);
ok('Atlantis equipment card is not white in dark mode',
  vesDarkSurf&&vesDarkSurf.theme==='dark'&&((vesDarkSurf.eq&&vesDarkSurf.eq.lum<0.4)||(vesDarkSurf.table&&vesDarkSurf.table.lum<0.4)||(vesDarkSurf.uw&&vesDarkSurf.uw.lum<0.4)),vesDarkSurf);
ok('Atlantis underway system boxes are not white in dark mode',
  vesDarkSurf&&vesDarkSurf.uw&&vesDarkSurf.uw.lum!=null&&vesDarkSurf.uw.lum<0.4&&/bg-body-tertiary/.test(vesDarkSurf.uw.cls||''),vesDarkSurf);
await ev(`(document.getElementById('eq-underway')||document.getElementById('eq-public')).scrollIntoView()`);
await sleep(200);
await shot('theme_vessel_atlantis_dark.png',false);

await ev(`RVTheme.set('light')`);
await nav('equipment-search.html',1800);
await t.waitEv(`(()=>{const n=document.querySelectorAll('#eq-results .list-group-item').length;if(n<1)throw new Error('eq light');return n})()`);
const eqLightSurf=await ev(SURF);
ok('equipment search result cards stay light in light mode',
  eqLightSurf&&eqLightSurf.theme==='light'&&eqLightSurf.results&&eqLightSurf.results.lum!=null&&eqLightSurf.results.lum>0.7,eqLightSurf);
await shot('theme_equipment_light.png',false);
await ev(`document.getElementById('eq-results')&&document.getElementById('eq-results').scrollIntoView()`);
await sleep(200);
await shot('theme_equipment_results_light.png',false);

await nav('vessel.html?id=MV-0112',2500);
await t.waitEv(`(()=>{if(!document.querySelector('[data-uw-cat]'))throw new Error('uw light');return true})()`);
const vesLightSurf=await ev(SURF);
ok('Atlantis underway boxes stay light in light mode',
  vesLightSurf&&vesLightSurf.theme==='light'&&vesLightSurf.uw&&vesLightSurf.uw.lum!=null&&vesLightSurf.uw.lum>0.7,vesLightSurf);
await ev(`(document.getElementById('eq-underway')||document.getElementById('eq-public')).scrollIntoView()`);
await sleep(200);
await shot('theme_vessel_atlantis_light.png',false);
await ev(`RVTheme.set('dark')`);

await nav('vessels/MV-0112.html',2000);
const specDark=await ev(`(()=>{
  const parse=c=>{const m=String(c).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);return m?[+m[1],+m[2],+m[3]]:null};
  const lum=rgb=>{const p=rgb.map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*p[0]+0.7152*p[1]+0.0722*p[2]};
  const ratio=(a,b)=>{const L1=lum(a),L2=lum(b);return (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05)};
  const sample=el=>{if(!el)return null;const cs=getComputedStyle(el);const fg=parse(cs.color);const body=parse(getComputedStyle(document.body).backgroundColor);const bg=parse(cs.backgroundColor);const use=bg&&bg[0]+bg[1]+bg[2]>0?bg:body;return {text:(el.innerText||'').slice(0,60),fg:cs.color,r:fg&&use?ratio(fg,use):null};};
  const host=document.querySelector('.rv-sourced-specs');
  const src=host&&[...host.querySelectorAll('a')].find(a=>/source/i.test(a.textContent||''));
  const badge=host&&host.querySelector('.rv-spec-confirm');
  return {
    theme:document.documentElement.getAttribute('data-bs-theme'),
    host:!!host,
    rov:/ROV support/.test((host&&host.innerText)||''),
    confirm:/Sources differ; operator confirmation requested/.test((host&&host.innerText)||''),
    dt:sample(host&&host.querySelector('dt')),
    dd:sample(host&&host.querySelector('dd')),
    src:sample(src),
    badge:sample(badge)
  };
})()`);
ok('Atlantis sourced specs show in dark mode',specDark&&specDark.theme==='dark'&&specDark.host&&specDark.rov&&specDark.src,specDark);
ok('Atlantis sourced spec values and source links meet WCAG AA in dark mode',
  specDark&&specDark.dt&&specDark.dt.r>=4.5&&specDark.dd&&specDark.dd.r>=4.5&&specDark.src&&specDark.src.r>=4.5,specDark);
ok('Atlantis operator confirmation badge shows in dark mode',specDark&&specDark.confirm&&specDark.badge,specDark);
ok('Atlantis operator confirmation badge meets WCAG AA in dark mode',specDark&&specDark.badge&&specDark.badge.r>=4.5,specDark);

await nav('embed.html?id=DEMO-KAHUNA',1500);
const embed=await ev(`({theme:document.documentElement.getAttribute('data-bs-theme'),bare:document.documentElement.hasAttribute('data-rv-bare'),toggle:!!document.getElementById('rvTheme')})`);
ok('Core profile embed stays light and has no Theme toggle',embed&&embed.bare&&embed.theme==='light'&&!embed.toggle,embed);

const code=t.done('theme_test');
t.close();process.exit(code?1:0);
