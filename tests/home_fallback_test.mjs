// No-JS fallbacks: baked home counts, noscript notes, loading timeouts, footer.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const read=rel=>readFileSync(root+rel,'utf8');

const pySelf=spawnSync('python3',[root+'tools/build_home.py','--self-test'],{encoding:'utf8'});
ok('home stats builder self-test passes',pySelf.status===0,{status:pySelf.status,out:(pySelf.stdout||'').slice(-400),err:(pySelf.stderr||'').slice(-300)});
const pyCheck=spawnSync('python3',[root+'tools/build_home.py','--check'],{encoding:'utf8'});
ok('home stats builder --check passes',pyCheck.status===0,{status:pyCheck.status,out:(pyCheck.stdout||'').slice(-200),err:(pyCheck.stderr||'').slice(-200)});

const index=read('index.html');
const vessels=read('vessels.html');
const map=read('map_classic.html');
const mapNew=read('map.html');
const vessel=read('vessel.html');
const globe=read('globe-anim.html');
const globeJs=read('assets/globe-anim.js');
const app=read('assets/app.js');
const gen=read('tools/build_home.py');

ok('home asks where research ships went and what they studied',/Research ships of the world: where they went and what they studied/.test(index)&&!/Which research vessels were there, and what data did they collect\?/.test(index));
ok('home bakes registry counts as real text',
  /id="stat-vessels"[\s\S]*<div class="rv-stat">[\d,]+<\/div>/.test(index)
  &&/id="stat-platforms"[\s\S]*<div class="rv-stat">[\d,]+<\/div>/.test(index)
  &&/id="stat-countries"/.test(index)&&/id="stat-cruises"/.test(index)&&/id="stat-ais"/.test(index)
  &&/<!-- rv-home-stats -->/.test(index));
ok('home bakes a last-updated date',
  /id="home-updated-date"/.test(index)&&/datetime="\d{4}-\d{2}-\d{2}"/.test(index)&&/Last updated <time id="home-updated-date"/.test(index));
ok('home JS updates counts with textContent, not innerHTML',
  /el\.textContent=RV\.fmt\(n\)/.test(index)&&!/getElementById\('stats'\)\.innerHTML/.test(index)&&!/innerHTML/.test(index));
ok('home page does not download the cruise records file',
  !/<script src="data\/cruises\.js"><\/script>/.test(index)&&!/RV_CRUISES/.test(index)
  &&/id="stat-cruises"[\s\S]*<div class="rv-stat">[\d,]+<\/div>/.test(index)
  &&/<script src="data\/cruises\.js"><\/script>/.test(vessel));
ok('Upcoming events and Ships shown stay hidden until they have content',
  /id="home-events-sec"[^>]*\bhidden\b/.test(index)&&/id="anim-ships"[^>]*\bhidden\b/.test(index)
  &&/id="anim-ships-block"[^>]*\bhidden\b/.test(globe)
  &&/if\(eventsSec\)eventsSec\.hidden=!nEv/.test(index)
  &&/if\(det\)det\.hidden=false/.test(globeJs)&&/anim-ships-block/.test(globeJs));
ok('loading areas have aria-live and a timeout',
  /id="anim-status"[^>]*aria-live="polite"/.test(index)
  &&/data-anim-msg aria-live="polite"/.test(index)
  &&/id="anim-status"[^>]*aria-live="polite"/.test(globe)
  &&/id="v-loading"[^>]*aria-live="polite"/.test(vessel)
  &&/id="aisg-status"[^>]*aria-live="polite"/.test(map)
  &&/const LOAD_MS=30000/.test(globeJs)&&/ctrl\.abort\(\)/.test(globeJs)
  &&/did not finish loading/.test(vessel)
  &&/setTimeout\(\(\)=>\{if\(my!==WW\.gen\|\|WW\.ready\)return/.test(map));
ok('vessels.html noscript links to static vessel pages and the data download',
  /<noscript>/.test(vessels)&&vessels.includes('href="vessels/MV-0423.html"')
  &&vessels.includes('Hugh R. Sharp')&&vessels.includes('href="data/vessels.json"')
  &&vessels.includes('href="sitemap.xml"'));
ok('map_classic.html and vessel.html noscript notes point at static pages and downloads',
  map.includes('The map needs JavaScript')&&map.includes('href="vessels/MV-0423.html"')
  &&map.includes('href="data/vessels.json"')&&map.includes('href="data/cruises.json"')
  &&vessel.includes('This interactive page needs JavaScript')&&vessel.includes('href="vessels/MV-0423.html"')
  &&vessel.includes('href="data/vessels.json"'));
ok('map.html noscript says the interactive map needs JavaScript',
  /<noscript>[\s\S]*The interactive map needs JavaScript\. The list above links every ship with a published position\.[\s\S]*<\/noscript>/.test(mapNew)
  &&!DASH.test((mapNew.match(/<noscript>[\s\S]*?<\/noscript>/)||[''])[0]));
ok('JS-built pages have a small noscript footer',
  [index,vessels,map,vessel,globe].every(h=>/<noscript>\s*<footer class="bg-dark text-white-50 py-4 mt-auto">/.test(h)
    &&h.includes('mailto:ships@oceandata.org')&&h.includes('Contact:')
    &&h.includes('https://paypal.me/theCPUGuru')&&h.includes('support it on PayPal')
    &&/href="https:\/\/paypal\.me\/theCPUGuru" target="_blank" rel="noopener"/.test(h)));
ok('app.js still builds the footer in JS',
  /rv-beta-note/.test(app)&&app.includes('ships@oceandata.org')
  &&(/const footer=`<footer/.test(app)||/mountFooter/.test(app))
  &&app.includes('https://paypal.me/theCPUGuru')&&app.includes('support it on PayPal'));
ok('Home stays first in the nav',/const TOP=\[\s*\['index\.html','Home'\]/.test(app));
ok('new fallback text has no em dash, en dash, or blocked source names',(()=>{
  const chunks=[gen,
    (index.match(/<noscript>[\s\S]*?<\/noscript>/g)||[]).join('\n'),
    (vessels.match(/<noscript>[\s\S]*?<\/noscript>/g)||[]).join('\n'),
    (map.match(/The map needs JavaScript[\s\S]{0,400}/)||[''])[0],
    (vessel.match(/This interactive page needs JavaScript[\s\S]{0,400}/)||[''])[0],
    (index.match(/Last updated[\s\S]{0,200}/)||[''])[0],
    'LOAD_MS Daily positions could not be loaded.'];
  // AIS vendor-name screening happens in the private pre-merge review.
  return chunks.every(t=>!DASH.test(t)&&!/vesselconnect/i.test(t));
})());
const tasksAt=index.indexOf('id="home-tasks"');
const globeAt=index.indexOf('id="home-anim"');
const taskHtml=tasksAt>=0&&globeAt>tasksAt?index.slice(tasksAt,globeAt):'';
ok('home task links for the ship map, ships, schedules, and data precede the globe',
  tasksAt>0&&globeAt>tasksAt
  &&/href="map.html"[\s\S]*Explore the ship map/.test(taskHtml)
  &&/href="vessels.html"[\s\S]*Find a ship/.test(taskHtml)
  &&/href="schedule.html"[\s\S]*Schedules/.test(taskHtml)
  &&/href="uncrewed.html"[\s\S]*Uncrewed platforms/.test(taskHtml)
  &&/href="data.html"[\s\S]*Data downloads/.test(taskHtml)
  &&/class="col-12 col-lg-5 order-1"/.test(index)
  &&/class="col-12 col-lg-7 order-3 order-lg-2"/.test(index)
  &&index.indexOf('class="col-12 col-lg-5 order-1"')<index.indexOf('class="col-12 col-lg-7 order-3 order-lg-2"'));
ok('audience cards sit above the globe on phones and below it on large screens',
  /class="col-12 order-2 order-lg-3"/.test(index)
  &&index.indexOf('class="col-12 col-lg-7 order-3 order-lg-2"')<index.indexOf('class="col-12 order-2 order-lg-3"')
  &&index.indexOf('Start with what you need')>index.indexOf('id="home-anim"')
  &&/<section class="mb-5" id="home-events-sec"/.test(index)
  &&/<h2 class="h3 mb-3">What's in the registry today<\/h2>/.test(index));
ok('operator card offers the email and PDF route without an account',(()=>{
  const card=index.match(/Ship operators[\s\S]*?Send a correction<\/a>/);
  const text=card?card[0]:'';
  return /Correct a ship's record/.test(text)
    &&/mailto:ships@oceandata.org/.test(text)
    &&/href="operators.html#specform-op-body"/.test(text)
    &&/fillable PDF form/.test(text)
    &&/You do not need an account/.test(text)
    &&/Every change is reviewed before it is published/.test(text)
    &&/href="operators.html">Send a correction/.test(text)
    &&!/Update once, use everywhere/.test(index)
    &&!/Get it back as an API/.test(index)
    &&!/JSON feed/.test(index)
    &&!/widgets for your own site/.test(index)
    &&!DASH.test(text);
})());
ok('external links that set target=_blank also set rel=noopener',(()=>{
  const bad=[];
  for(const [name,html] of [['index',index],['vessels',vessels],['map',map],['map.html',mapNew],['vessel',vessel],['globe',globe]]){
    const tags=html.match(/<a\b[^>]*>/g)||[];
    for(const t of tags){
      if(/target="_blank"/.test(t)&&!/\brel="noopener"/.test(t))bad.push(name+' '+t);
    }
  }
  return bad.length===0;
})());

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('home_fallback_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
