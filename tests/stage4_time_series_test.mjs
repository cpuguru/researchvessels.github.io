/* Stage 4 Line P ships and time series cruise sections. */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {start, waitEv} from './lib.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')+'/';
const checks=[];
const ok=(name,pass,info)=>{checks.push({name,pass:!!pass,info:info??null});if(!pass)console.error('FAIL',name,info??'')};
const read=p=>fs.readFileSync(root+p,'utf8');
const DASH=/\u2013|\u2014/;

execFileSync('python3',['tools/add_linep_ships.py','--check'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/build_stage4_cruises.py','--self-test'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/build_stage4_cruises.py','--check'],{cwd:root,stdio:'pipe'});
ok('generator self-test and check',true);

const vessels=JSON.parse(read('data/vessels.json'));
const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
const extra=JSON.parse(read('data/vessel_extra.json'));
ok('three Line P ships use MV-1587 through MV-1589',
  vessels.length===1569
  &&by['MV-1587']&&by['MV-1587'].name==='Vancouver'&&by['MV-1587'].ices==='18VV'&&by['MV-1587'].cs==='CGBR'&&!by['MV-1587'].built&&!by['MV-1587'].imo
  &&by['MV-1588']&&by['MV-1588'].name==='Quadra'&&by['MV-1588'].ices==='18QA'&&!by['MV-1588'].built&&!by['MV-1588'].imo&&!by['MV-1588'].cs
  &&by['MV-1589']&&by['MV-1589'].name==='St Catharines'&&by['MV-1589'].ices==='18SC'&&by['MV-1589'].cs==='CGGQ'&&by['MV-1589'].built==='1943'&&!by['MV-1589'].imo
  &&by['MV-0101'].built==='2003'
  &&by['MV-1575']&&by['MV-1586']
  &&!vessels.some(v=>/Arctic Ivik|Madornina|Shoyo Maru III/i.test(v.name)));

ok('conflicted build years are marked UNCONFIRMED and MV-1132 stays probable',
  JSON.stringify(extra.vessels['MV-1587'].specs).includes('UNCONFIRMED')
  &&JSON.stringify(extra.vessels['MV-1588'].specs).includes('UNCONFIRMED')
  &&JSON.stringify(extra.vessels['MV-1587'].identifiers).includes('18VC')
  &&/Probable identification/.test(extra.vessels['MV-1132'].status_note.text)
  &&!by['MV-1132'].imo
  &&JSON.stringify(extra.vessels['MV-1132']).includes('527918'));

const doc=JSON.parse(read('data/stage4/cruises.json'));
const jsText=read('data/stage4/cruises.js');
const jsPayload=jsText.split('window.RV_STAGE4_CRUISES=')[1].replace(/;\s*$/,'');
const glodap=JSON.parse(read('data/glodap_carina/cruises.json'));
ok('overlay counts and twin',
  doc.schema==='rv-stage4-cruises/1'
  &&doc.counts.linked===991
  &&doc.counts.high===912
  &&doc.counts.probable===79
  &&doc.counts.unlinked===13
  &&doc.counts.bermuda_high===658
  &&doc.counts.bermuda_probable===37
  &&doc.counts.linep_new_ships===84
  &&doc.counts.grouped_high===158
  &&doc.counts.grouped_probable===42
  &&JSON.stringify(JSON.parse(jsPayload))===JSON.stringify(doc));

ok('approved links, holds, and reversed dates',
  doc.vessels['MV-1587'].cruises.length===42
  &&doc.vessels['MV-1588'].cruises.length===38
  &&doc.vessels['MV-1589'].cruises.length===4
  &&doc.vessels['MV-1132'].cruises.length===21
  &&doc.vessels['MV-0524'].cruises.some(c=>c.cruise_id==='33KB20170122'&&c.confidence==='high'&&/KA'IMIKAI-O-KANALOA/.test(c.match_note||''))
  &&doc.vessels['MV-1569'].cruises.some(c=>c.cruise_id==='35LU19890509'&&/35LU/.test(c.match_note||''))
  &&!doc.vessels['MV-0562']
  &&doc.vessels['MV-0028'].cruises.some(c=>c.cruise_id==='90AV20041104')
  &&doc.vessels['MV-0285'].cruises.some(c=>c.cruise_id==='33LKETAMBOT2_1')
  &&doc.vessels['MV-0729'].cruises.filter(c=>/^74AB/.test(c.cruise_id)).length===6
  &&doc.vessels['MV-1133'].cruises.some(c=>c.cruise_id==='BIOS20030122'&&c.start==='2003-01-22'&&c.end==='2003-01-04')
  &&doc.vessels['MV-1587'].cruises.some(c=>c.cruise_id==='18VC19730531'&&c.start==='1973-05-31'&&c.end==='1973-05-16')
  &&doc.vessels['MV-0460'].cruises.some(c=>c.cruise_id==='OMEX1NS JM8'&&c.confidence==='probable')
  &&doc.vessels['MV-0155'].cruises.length===14
  &&doc.unlinked.some(row=>row.cruise_id==='BIOS19891019')
  &&doc.unlinked.some(row=>/Madornina/.test(row.display_ship_name||''))
  &&doc.unlinked.some(row=>/16 unresolved Irminger Sea/.test(row.reason||''))
  &&glodap.vessels['MV-1586'].cruises.length===27
  &&glodap.counts.linked===62);

const page=read('vessels/MV-1587.html');
const weather=read('vessels/MV-1133.html');
const kilo=read('vessels/MV-0524.html');
ok('static pages label programs and keep 320 px table class',
  page.includes('id="time-series"')
  &&page.includes('Hydrostation S, BATS, Line P, HOT, and CARINA cruises')
  &&page.includes('18VC19730531')
  &&page.includes('rv-stage4-table')
  &&weather.includes('BIOS20030122')
  &&weather.includes('2003-01-04')
  &&kilo.includes('33KB20170122')
  &&!DASH.test(page.split('id="time-series"')[1].split('</section>')[0]+jsText+read('assets/stage4_cruises.js'))
  &&!/innerHTML/.test(read('assets/stage4_cruises.js'))
  &&read('vessel.html').includes('src="data/stage4/cruises.js"')
  &&read('vessel.html').includes('src="assets/stage4_cruises.js"'));

if(process.env.BASE){
  const BASE=process.env.BASE;
  const t=await start({base:BASE,shots:process.env.SHOTS});
  const {ev,nav,ok:browserOk,viewport}=t;
  await viewport(1280,900,false);
  await nav('vessels/MV-1587.html',2500);
  let s=await waitEv(t,`(()=>{const sec=document.getElementById('time-series');if(!sec)return null;return {text:sec.innerText}})()`);
  browserOk('Vancouver static page shows Line P cruises',
    s&&!s.__err&&/18VC19730531/.test(s.text)&&/Line P/.test(s.text),s);

  await nav('vessel.html?id=MV-1587',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('stage4-cruises');if(!sec||sec.hidden)return null;return {text:sec.innerText}})()`);
  browserOk('Vancouver interactive page shows Line P cruises',
    s&&!s.__err&&/18VC19700223/.test(s.text),s);

  await nav('vessel.html?id=MV-0524',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('stage4-cruises');if(!sec||sec.hidden)return null;return {text:sec.innerText}})()`);
  browserOk('Kilo Moana interactive page shows HOT 33KB20170122',
    s&&!s.__err&&/33KB20170122/.test(s.text)&&/Kilo Moana/.test(s.text),s);

  await nav('vessel.html?id=MV-0497',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('stage4-cruises');return {hidden:!sec||sec.hidden,text:sec?sec.innerText:''}})()`);
  browserOk('Ka imikai page does not take HOT 33KB20170122',
    s&&!s.__err&&s.hidden&&!/33KB20170122/.test(s.text||''),s);

  await viewport(320,800,true);
  await nav('vessels/MV-1133.html#time-series',2500);
  s=await ev(`(()=>{
    const sec=document.getElementById('time-series');
    const table=sec&&sec.querySelector('.rv-stage4-table');
    const row=table&&[...table.querySelectorAll('tbody tr')].find(tr=>(tr.innerText||'').includes('BIOS20030122'));
    const labels=row?[...row.querySelectorAll('td')].map(td=>getComputedStyle(td,'::before').content.replace(/["']/g,'')):[];
    return {sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,display:table?getComputedStyle(table).display:'',labels,text:row?row.innerText:''};
  })()`);
  browserOk('Weatherbird II time series table stacks labeled rows at 320 px',
    s&&s.sw<=s.cw+1&&s.display==='block'&&s.labels.join('|')==='Cruise|Start|End|Program|Match'&&/2003-01-04/.test(s.text||''),s);
  t.close();
  t.R.checks.forEach(c=>checks.push(c));
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('stage4_time_series_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
