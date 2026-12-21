// Resources listings: vendor-neutral Vessel tracking, OceanGliders successor URL, JSON/JS parity.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const resJson=JSON.parse(readFileSync(root+'data/resources.json','utf8'));
const resJs=readFileSync(root+'data/resources.js','utf8');
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const sections=[...(resJson.research_links||[]),...(resJson.other_sites||[])];
const items=sections.flatMap(g=>Array.isArray(g.items)?g.items.map(i=>({group:g.group,...i})) : []);
const urls=items.map(i=>i.url||'');
const marine=items.filter(i=>/marinetraffic/i.test(i.title||'')||/marinetraffic\.com/i.test(i.url||''));
const gliders=items.filter(i=>i.title==='OceanGliders');
const og=gliders[0]||null;
const tracking=sections.find(g=>g.group==='Vessel tracking');

ok('the removed AIS tracker host is absent from research and other-site listings',marine.length===0&&!/marinetraffic/i.test(JSON.stringify(resJson)),marine.map(i=>i.url));
ok('Vessel tracking still lists VesselFinder only',
  !!tracking&&Array.isArray(tracking.items)&&tracking.items.length===1&&tracking.items[0].title==='VesselFinder'&&tracking.items[0].url==='https://www.vesselfinder.com/',
  tracking&&tracking.items&&tracking.items.map(i=>i.title));
ok('one OceanGliders entry points at the successor URL',
  gliders.length===1&&og.url==='https://oceangliders.github.io/'&&og.group==='Uncrewed platforms: gliders, data and community',
  gliders.map(i=>({group:i.group,url:i.url})));
ok('OceanGliders check is live 200 on 2026-12-21 and keeps the previous URL',
  !!og&&og.check&&og.check.result==='live'&&og.check.status===200&&og.check.date==='2026-12-21'&&og.check.old_url==='https://www.oceangliders.org/',
  og&&og.check);
ok('OceanGliders data management URL is unchanged',
  urls.filter(u=>u==='https://oceangliders.github.io/data/').length===1);
ok('the old OceanGliders host is not a current listing URL',
  !urls.some(u=>/oceangliders\.org/i.test(u)));
ok('resources.js matches resources.json',(()=>{
  const prefix='window.RV_RESOURCES=';
  const lines=resJs.replace(/\n$/,'').split('\n');
  if(lines[0]!=='/* Generated from data/resources.json by tools/build_resources.py. Do not edit. */')return false;
  const body=lines[1]||'';
  if(!body.startsWith(prefix)||!body.endsWith(';'))return false;
  try{return JSON.stringify(JSON.parse(body.slice(prefix.length,-1)))===JSON.stringify(resJson)}catch{return false}
})());
ok('OceanGliders record has no em dash or en dash',!DASH.test(JSON.stringify(og||{})));

if(process.env.BASE){
  const t=await start({base:process.env.BASE,shots:process.env.SHOTS||''});
  for(const c of checks) t.ok(c.name,c.pass,c.info);
  const {ev,nav}=t;
  await nav('resources.html',2500);
  const r=await ev(`(()=>{
    const links=[...document.querySelectorAll('#res-research a[href], #res-other a[href], main a[href]')].map(a=>({href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel')||'',text:a.textContent.trim()}));
    const og=links.filter(a=>a.href==='https://oceangliders.github.io/');
    const marine=links.filter(a=>/marinetraffic/i.test(a.href||'')||/MarineTraffic/.test(a.text));
    const vf=links.filter(a=>a.href==='https://www.vesselfinder.com/');
    const group=document.getElementById('grp-vessel-tracking');
    return {og,marine,vf,group:group?group.textContent.slice(0,180):''};
  })()`);
  t.ok('resources page shows OceanGliders at the successor URL in a new tab with noopener',
    r&&r.og&&r.og.length===1&&r.og[0].target==='_blank'&&/noopener/.test(r.og[0].rel)&&!/noreferrer/.test(r.og[0].rel)&&/^OceanGliders\b/.test(r.og[0].text)&&/opens in new tab/.test(r.og[0].text),r&&r.og);
  t.ok('resources page does not list the removed AIS tracker',r&&r.marine&&r.marine.length===0,r&&r.marine);
  t.ok('resources page still lists VesselFinder under Vessel tracking',
    r&&r.vf&&r.vf.length===1&&/Vessel tracking/.test(r.group||'')&&/VesselFinder/.test(r.group||''),r&&{vf:r.vf,group:r.group});
  const code=t.done('resources_links_test');
  t.close();
  process.exit(code?1:0);
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('resources_links_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
