// OceanBytes sister-site links on the guide, Resources, and About pages.
// Same-tab links, Shipboard technology listing, archived tech-notes pointer, no em or en dash.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const guide=readFileSync(root+'guide.html','utf8');
const resourcesHtml=readFileSync(root+'resources.html','utf8');
const about=readFileSync(root+'about.html','utf8');
const resJson=JSON.parse(readFileSync(root+'data/resources.json','utf8'));
const resJs=readFileSync(root+'data/resources.js','utf8');
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const tech=guide.slice(guide.indexOf('id="technicians"'),guide.indexOf('id="operators"'));
ok('guide technicians intro mentions OceanBytes articles',
  /OceanBytes shipboard technology articles/.test(tech));
ok('guide OceanBytes card matches the technician card pattern',
  /<section class="card mb-3" aria-labelledby="g-ob-h"><div class="card-body">/.test(tech)
  &&/<h3 id="g-ob-h" class="h5 card-title"><a href="https:\/\/oceanbytes\.org\/">OceanBytes<\/a><\/h3>/.test(tech)
  &&tech.includes('serial communications, fiber optics, Wi-Fi at sea, and internet at sea')
  &&tech.includes('href="https://oceanbytes.org/equipment-index/"'));
ok('guide OceanBytes links stay in the same tab',
  !/href="https:\/\/oceanbytes\.org\/[^"]*"[^>]*target=/.test(guide)
  &&!/href="https:\/\/oceanbytes\.org\/[^"]*"[^>]*>[\s\S]{0,80}opens in (?:a )?new tab/.test(guide));

const ship=(resJson.research_links||[]).find(g=>g&&g.group==='Shipboard technology');
const ob=ship&&Array.isArray(ship.items)?ship.items.find(i=>i&&i.url==='https://oceanbytes.org/'):null;
ok('resources.json lists OceanBytes in Shipboard technology with the 2026-12-20 check',
  !!ob
  &&ob.title==='OceanBytes'
  &&/serial communications/.test(ob.desc||'')
  &&/Equipment Index/.test(ob.desc||'')
  &&ob.check&&ob.check.result==='live'&&ob.check.status===200&&ob.check.date==='2026-12-20',
  ob);
ok('resources.js matches resources.json',(()=>{
  const prefix='window.RV_RESOURCES=';
  const lines=resJs.replace(/\n$/,'').split('\n');
  if(lines[0]!=='/* Generated from data/resources.json by tools/build_resources.py. Do not edit. */')return false;
  const body=lines[1]||'';
  if(!body.startsWith(prefix)||!body.endsWith(';'))return false;
  try{return JSON.stringify(JSON.parse(body.slice(prefix.length,-1)))===JSON.stringify(resJson)}catch{return false}
})());
ok('resources.html points from archived shipboard tech notes to OceanBytes',
  /id="res-tech-note"/.test(resourcesHtml)
  &&/id="res-oceanbytes"/.test(resourcesHtml)
  &&/Active shipboard technology articles and the Equipment Index live at <a href="https:\/\/oceanbytes\.org\/">OceanBytes<\/a>/.test(resourcesHtml)
  &&!/id="res-oceanbytes"[\s\S]{0,240}target="_blank"/.test(resourcesHtml));
ok('about.html names OceanBytes as a sister site beside the oceandata.org history',
  about.includes('oceandata.org')
  &&/<a href="https:\/\/oceanbytes\.org\/">OceanBytes<\/a>/.test(about)
  &&/sister site/.test(about)
  &&/personal blog series started by Doug White with graduate students/.test(about)
  &&/not a University of Delaware institutional series/.test(about)
  &&!/href="https:\/\/oceanbytes\.org\/"[^>]*target=/.test(about));
ok('new OceanBytes copy has no em dash or en dash',
  !DASH.test(tech)&&!DASH.test(resourcesHtml.match(/id="res-oceanbytes"[\s\S]*?<\/p>/)?.[0]||'')
  &&!DASH.test(about.match(/A sister site[\s\S]*?institutional series\./)?.[0]||'')
  &&!DASH.test(JSON.stringify(ob||{})));

if(process.env.BASE){
  const t=await start({base:process.env.BASE,shots:process.env.SHOTS||''});
  for(const c of checks) t.ok(c.name,c.pass,c.info);
  const {ev,nav}=t;
  await nav('guide.html#technicians',800);
  const g=await ev(`(()=>{
    const links=[...document.querySelectorAll('#technicians a[href*="oceanbytes.org"]')].map(a=>({href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel'),text:a.textContent,hint:!!a.querySelector('.rv-newtab-sr')}));
    return {n:links.length,links,card:!!document.getElementById('g-ob-h')};
  })()`);
  t.ok('guide technicians OceanBytes links render in the same tab',
    g&&g.card&&g.n>=3&&g.links.every(a=>!a.target&&!a.hint&&/oceanbytes\.org/.test(a.href)),g);

  await nav('resources.html',2500);
  const r=await ev(`(()=>{
    const pointer=document.getElementById('res-oceanbytes');
    const a=pointer&&pointer.querySelector('a[href="https://oceanbytes.org/"]');
    const listed=[...document.querySelectorAll('#res-research a[href="https://oceanbytes.org/"]')].map(x=>({href:x.getAttribute('href'),target:x.getAttribute('target'),hint:!!x.querySelector('.rv-newtab-sr'),title:x.textContent}));
    const group=document.getElementById('grp-shipboard-technology');
    return {pointer:pointer&&pointer.textContent,target:a&&a.getAttribute('target'),hint:!!(a&&a.querySelector('.rv-newtab-sr')),listed,group:!!group,note:document.getElementById('res-tech-note')?.textContent||''};
  })()`);
  t.ok('resources page lists OceanBytes under Shipboard technology and keeps the archive pointer same-tab',
    r&&r.group&&r.listed.length>=1&&r.listed.every(a=>!a.target&&!a.hint)
    &&r.pointer&&/OceanBytes/.test(r.pointer)&&!r.target&&!r.hint
    &&/Archived from the original researchvessels.org/.test(r.note),r);

  await nav('about.html',800);
  const ab=await ev(`(()=>{
    const a=[...document.querySelectorAll('a[href="https://oceanbytes.org/"]')][0];
    return a?{href:a.getAttribute('href'),target:a.getAttribute('target'),hint:!!a.querySelector('.rv-newtab-sr'),text:document.body.innerText}:null;
  })()`);
  t.ok('about page OceanBytes sister-site link stays in the same tab',
    ab&&!ab.target&&!ab.hint&&/personal blog series started by Doug White with graduate students/.test(ab.text)
    &&/not a University of Delaware institutional series/.test(ab.text),ab&&{href:ab.href,target:ab.target,hint:ab.hint});
  const code=t.done('oceanbytes_test');
  t.close();
  process.exit(code?1:0);
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('oceanbytes_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
