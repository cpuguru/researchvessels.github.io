// Resources listings: Vessel tracking shape, OceanGliders successor URL, JSON/JS parity.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const resJson=JSON.parse(readFileSync(root+'data/resources.json','utf8'));
const resJs=readFileSync(root+'data/resources.js','utf8');
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const httpsUrl=u=>{
  try{
    const x=new URL(u);
    return x.protocol==='https:'&&x.hostname.includes('.');
  }catch{return false}
};
const sections=[...(resJson.research_links||[]),...(resJson.other_sites||[])];
const items=sections.flatMap(g=>Array.isArray(g.items)?g.items.map(i=>({group:g.group,...i})) : []);
const urls=items.map(i=>i.url||'');
const archiveItems=(resJson.tech_notes_archive&&Array.isArray(resJson.tech_notes_archive.groups)?resJson.tech_notes_archive.groups:[]).flatMap(g=>Array.isArray(g.items)?g.items:[]);
const downloads=Array.isArray(resJson.archive_downloads)?resJson.archive_downloads:[];
const gliders=items.filter(i=>i.title==='OceanGliders');
const og=gliders[0]||null;
const tracking=sections.find(g=>g.group==='Vessel tracking');
const one=tracking&&Array.isArray(tracking.items)&&tracking.items.length===1?tracking.items[0]:null;
const liveCheck=c=>!!(c&&c.result==='live'&&c.status===200&&/^\d{4}-\d{2}-\d{2}$/.test(c.date||''));

ok('research and other-site listings have 153 https entries',
  items.length===153&&items.every(i=>typeof i.title==='string'&&i.title.trim()!==''&&httpsUrl(i.url)));
ok('archived tech-note links are https and archived downloads stay on archive paths',
  archiveItems.length>0&&archiveItems.every(i=>httpsUrl(i.url))
  &&downloads.length>0&&downloads.every(d=>typeof d.file==='string'&&/^archive\/[A-Za-z0-9_.-]+$/.test(d.file)));
ok('Vessel tracking has one https listing with a live check',
  !!one&&httpsUrl(one.url)&&typeof one.title==='string'&&one.title.trim()!==''
  &&typeof one.region==='string'&&one.region.trim()!==''
  &&typeof one.desc==='string'&&one.desc.trim()!==''
  &&liveCheck(one.check)&&Object.keys(one.check).length===3,
  one&&{keys:Object.keys(one),checkKeys:one.check&&Object.keys(one.check)});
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
const oceania=items.filter(i=>/Oceania/.test(i.title||'')&&i.region==='Poland');
ok('IO PAN Oceania listing uses the old.iopan.pl vessel page',
  oceania.length===1&&oceania[0].url==='https://old.iopan.pl/oceania.php',
  oceania.map(i=>({title:i.title,url:i.url})));
const usgs=archiveItems.filter(i=>i.title==='USGS ADCP tools');
ok('USGS ADCP tools listing uses the hydroacoustics software page',
  usgs.length===1&&usgs[0].url==='https://www.usgs.gov/hydroacoustics/software',
  usgs.map(i=>({title:i.title,url:i.url,desc:i.desc})));
ok('HHD Accurate Network Monitor is absent from archived tech notes',
  !archiveItems.some(i=>/smartcode\.com/i.test(i.url||'')||/smartcode\.com/i.test((i.check&&i.check.old_url)||'')||i.title==='HHD Accurate Network Monitor')
  &&!/smartcode\.com/i.test(resJs)
  &&!/smartcode\.com/i.test(JSON.stringify(resJson)));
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
    const links=[...document.querySelectorAll('#res-research a.fw-semibold, #res-other a.fw-semibold')].map(a=>({href:a.getAttribute('href')||'',target:a.getAttribute('target'),rel:a.getAttribute('rel')||'',text:a.textContent.trim()}));
    const og=links.filter(a=>a.href==='https://oceangliders.github.io/');
    const group=document.getElementById('grp-vessel-tracking');
    const tracked=group?[...group.querySelectorAll('a.fw-semibold')].map(a=>({
      https:/^https:\\/\\//.test(a.getAttribute('href')||''),
      target:a.getAttribute('target'),
      rel:a.getAttribute('rel')||'',
      titled:(a.textContent||'').trim().length>0
    })):[];
    const badge=group&&group.querySelector('.rv-res-count')?group.querySelector('.rv-res-count').textContent:null;
    return {listed:links.length,og,tracked,badge};
  })()`);
  t.ok('resources page shows OceanGliders at the successor URL in a new tab with noopener',
    r&&r.og&&r.og.length===1&&r.og[0].target==='_blank'&&/noopener/.test(r.og[0].rel)&&!/noreferrer/.test(r.og[0].rel)&&/^OceanGliders\b/.test(r.og[0].text)&&/opens in a new tab/.test(r.og[0].text),r&&r.og);
  t.ok('resources page renders one https Vessel tracking link in a new tab with noopener',
    r&&r.listed===153&&r.badge==='1'&&Array.isArray(r.tracked)&&r.tracked.length===1&&r.tracked[0].https&&r.tracked[0].titled&&r.tracked[0].target==='_blank'&&/noopener/.test(r.tracked[0].rel)&&!/noreferrer/.test(r.tracked[0].rel),
    r&&{listed:r.listed,badge:r.badge,tracked:r.tracked});
  const code=t.done('resources_links_test');
  t.close();
  process.exit(code?1:0);
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('resources_links_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
