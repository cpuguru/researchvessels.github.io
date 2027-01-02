/* WOCE cruise sections on ship pages, from the oceandata.org cruise index. */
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

execFileSync('python3',['tools/build_woce_cruises.py','--self-test'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/build_woce_cruises.py','--check'],{cwd:root,stdio:'pipe'});
ok('generator self-test and check',true);

const doc=JSON.parse(read('data/woce/cruises.json'));
const jsText=read('data/woce/cruises.js');
const jsPayload=jsText.split('window.RV_WOCE_CRUISES=')[1].replace(/;\s*$/,'');
ok('overlay counts and twin',
  doc.schema==='rv-woce-cruises/1'
  &&doc.source_url==='https://www.oceandata.org/data/woce/cruises.json'
  &&doc.counts.index_cruises===1320
  &&doc.counts.linked===1288
  &&doc.counts.unlinked===32
  &&doc.counts.high===948
  &&doc.counts.probable===340
  &&doc.counts.ships===127
  &&JSON.stringify(JSON.parse(jsPayload))===JSON.stringify(doc)
  &&jsText.startsWith('/* Generated from data/woce/cruises.json'));

const moana=doc.vessels['MV-0051'];
ok('Moana Wave links to MV-0051 and keeps the index name',
  moana&&moana.display_ship_names.includes('Moana Wave')
  &&moana.cruises.length===68
  &&moana.cruises.every(c=>c.confidence==='high'&&c.display_ship_name==='Moana Wave')
  &&moana.cruises.some(c=>c.expocode==='32MW013_1'&&c.url==='https://www.oceandata.org/woce-data/cruise/32MW013_1/')
  &&moana.cruises.some(c=>c.expocode==='32MW080_1'&&c.end===null));

const bird=doc.vessels['MV-1133'];
ok('Weatherbird II BIOS cruises stay probable',
  bird&&bird.cruises.length===335
  &&bird.cruises.every(c=>c.confidence==='probable'&&c.probable_ship_label==='probable ship')
  &&bird.cruises.some(c=>c.expocode==='BIOS19900108'));

ok('canonical ids replace stale merged ids in the overlay',
  doc.vessels['MV-0851'].cruises.every(c=>c.index_vessel_id==='MV-0851')
  &&doc.vessels['MV-1345'].cruises.every(c=>c.index_vessel_id==='MV-1345')
  &&!doc.vessels['MV-0850']&&!doc.vessels['MV-0852']
  &&!JSON.stringify(doc).includes('MV-0850')
  &&!JSON.stringify(doc).includes('MV-0852')
  &&!jsText.includes('MV-0850')
  &&!jsText.includes('MV-0852'));

const belg=doc.vessels['MV-1215'];
ok('Belgica 2022 cruise is on MV-1215, not MV-1442',
  belg&&belg.cruises.some(c=>c.expocode==='11BG20220517'&&c.start==='2022-05-17'&&c.index_vessel_id==='MV-1215')
  &&!(doc.vessels['MV-1442']&&doc.vessels['MV-1442'].cruises.some(c=>c.expocode==='11BG20220517')));

const hatt=doc.vessels['MV-0177'];
ok('BIOS19930309 stays on Cape Hatteras with the relief note',
  hatt&&hatt.cruises.some(c=>c.expocode==='BIOS19930309'&&c.confidence==='probable'&&c.match_note==='Cape Hatteras relieved Weatherbird II in early 1993.'));

const tully=doc.vessels['MV-0476'];
ok('Tully 18DD20020630 uses Line P dates and notes the reversed CCHDO interval',
  tully&&tully.cruises.some(c=>c.expocode==='18DD20020630'&&c.start==='2002-06-30'&&c.end==='2002-07-07'&&c.match_note==='Line P section dates are 2002-06-30 to 2002-07-07. CCHDO lists the interval reversed, 2002-06-30 to 2002-06-07.')
  &&tully.cruises.filter(c=>c.expocode==='18DD20020630').length===1);

ok('build year flags are recorded and 45-year cases stay linked',
  Array.isArray(doc.build_year_flags)
  &&doc.build_year_flags.every(flag=>flag.expocode&&flag.vessel_id&&flag.start&&flag.built&&Array.isArray(flag.reasons))
  &&doc.build_year_flags.every(flag=>!flag.reasons.includes('start before build year'))
  &&doc.build_year_flags.every(flag=>doc.vessels[flag.vessel_id].cruises.some(c=>c.expocode===flag.expocode)));

const sogen=doc.vessels['MV-1573'];
ok('Sogen Maru cruise 49GD9101_1 links to MV-1573 from the live index',
  sogen&&sogen.cruises.some(c=>c.expocode==='49GD9101_1'&&c.confidence==='high'&&c.display_ship_name==='SOGEN MARU'&&c.url==='https://www.oceandata.org/woce-data/cruise/49GD9101_1/')
  &&!doc.unlinked.some(row=>row.expocode==='49GD9101_1')
  &&!(doc.vessels['MV-0391']&&doc.vessels['MV-0391'].cruises.some(c=>c.expocode==='49GD9101_1'))
  &&JSON.parse(read('data/vessels.json')).some(v=>v.id==='MV-1573'&&v.name==='Sogen Maru'&&v.cs==='JNQK'&&v.ices==='49GD'&&v.status==='Retired'));

const pages=fs.readdirSync(root+'vessels').filter(name=>/^MV-\d{4}\.html$/.test(name));
const withWoce=pages.filter(name=>read('vessels/'+name).includes('id="woce"'));
ok('127 live ship pages have a WOCE section',
  withWoce.length===127
  &&Object.keys(doc.vessels).every(id=>withWoce.includes(id+'.html')));

const moanaPage=read('vessels/MV-0051.html');
const birdPage=read('vessels/MV-1133.html');
const armstrong=read('vessels/MV-0690.html');
ok('static pages list expocode, dates, line, and match',
  moanaPage.includes('The index lists this ship as Moana Wave.')
  &&moanaPage.includes('href="https://www.oceandata.org/woce-data/cruise/32MW013_1/"')
  &&moanaPage.includes('32MW080_1')
  &&/32MW080_1<\/a><\/td><td class="text-nowrap" data-label="Start">1997-02-16<\/td><td class="text-nowrap" data-label="End">unknown<\/td>/.test(moanaPage)
  &&birdPage.includes('Probable')
  &&birdPage.includes('probable match')
  &&birdPage.includes('BIOS19900108')
  &&!armstrong.includes('id="woce"')
  &&!DASH.test(moanaPage.split('id="woce"')[1].split('</section>')[0]+birdPage.split('id="woce"')[1].split('</section>')[0]+jsText+read('assets/woce_cruises.js'))
  &&!/innerHTML/.test(read('assets/woce_cruises.js'))
  &&read('vessel.html').includes('src="data/woce/cruises.js"')
  &&read('vessel.html').includes('src="assets/woce_cruises.js"')
  &&read('vessels/MV-1215.html').includes('11BG20220517')
  &&!read('vessels/MV-1442.html').includes('11BG20220517')
  &&read('vessels/MV-0177.html').includes('Cape Hatteras relieved Weatherbird II in early 1993.')
  &&read('vessels/MV-0476.html').includes('18DD20020630')
  &&/18DD20020630<\/a><\/td><td class="text-nowrap" data-label="Start">2002-06-30<\/td><td class="text-nowrap" data-label="End">2002-07-07<\/td>/.test(read('vessels/MV-0476.html').split('id="woce"')[1].split('</section>')[0])
  &&read('vessels/MV-0476.html').split('id="woce"')[1].split('</section>')[0].includes('CCHDO lists the interval reversed, 2002-06-30 to 2002-06-07.')
  &&!read('vessels/MV-0476.html').split('id="woce"')[1].split('</section>')[0].includes('data-label="End">2002-06-07')
  &&read('vessels/MV-1573.html').includes('49GD9101_1')
  &&read('vessels/MV-1573.html').includes('href="https://www.oceandata.org/woce-data/cruise/49GD9101_1/"')
  &&!read('vessels/MV-0391.html').includes('49GD9101_1')
  &&!read('vessels/MV-0851.html').includes('MV-0850')
  &&!read('vessels/MV-1345.html').includes('MV-0852'));

if(process.env.BASE){
  const BASE=process.env.BASE;
  const t=await start({base:BASE,shots:process.env.SHOTS});
  const {ev,nav,ok:browserOk,viewport}=t;
  await viewport(1280,900,false);
  await nav('vessels/MV-0051.html',2500);
  let s=await waitEv(t,`(()=>{const sec=document.getElementById('woce');if(!sec)return null;const a=[...sec.querySelectorAll('a')].find(x=>(x.getAttribute('href')||'').includes('32MW013_1'));return {text:sec.innerText,href:a&&a.getAttribute('href'),sameTab:a&&!a.getAttribute('target')}})()`);
  browserOk('Moana Wave static page shows the WOCE section',
    s&&!s.__err&&/Moana Wave/.test(s.text)&&/32MW013_1/.test(s.text)&&s.href==='https://www.oceandata.org/woce-data/cruise/32MW013_1/'&&s.sameTab,s);

  await nav('vessels/MV-1133.html',2500);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('woce');if(!sec)return null;return {text:sec.innerText,probable:sec.querySelectorAll('.badge').length}})()`);
  browserOk('Weatherbird II static page labels probable matches',
    s&&!s.__err&&/Probable/.test(s.text)&&/BIOS19900108/.test(s.text)&&s.probable>=1,s);

  await nav('vessel.html?id=MV-0051',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('woce-cruises');if(!sec||sec.hidden)return null;const a=[...sec.querySelectorAll('a')].find(x=>(x.getAttribute('href')||'').includes('32MW013_1'));return {text:sec.innerText,href:a&&a.getAttribute('href')}})()`);
  browserOk('Moana Wave interactive page shows the WOCE section',
    s&&!s.__err&&/Moana Wave/.test(s.text)&&s.href==='https://www.oceandata.org/woce-data/cruise/32MW013_1/',s);

  await nav('vessel.html?id=MV-0850',3000);
  s=await waitEv(t,`(()=>{const h1=document.querySelector('h1');const sec=document.getElementById('woce-cruises');return {name:h1&&h1.textContent,text:sec&&!sec.hidden?sec.innerText:''}})()`);
  browserOk('retired alias MV-0850 opens the canonical ship with its WOCE cruise',
    s&&!s.__err&&/MULTANOVSKIY/i.test(s.name||'')&&/90CT40_1/.test(s.text||''),s);

  await nav('vessels/MV-1215.html',2500);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('woce');if(!sec)return null;return {text:sec.innerText}})()`);
  browserOk('Belgica 2020 page lists cruise 11BG20220517',
    s&&!s.__err&&/11BG20220517/.test(s.text),s);

  await nav('vessels/MV-0177.html',2500);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('woce');if(!sec)return null;return {text:sec.innerText}})()`);
  browserOk('Cape Hatteras page shows the BIOS relief note',
    s&&!s.__err&&/BIOS19930309/.test(s.text)&&/Cape Hatteras relieved Weatherbird II in early 1993/.test(s.text)&&/Probable/.test(s.text),s);

  await nav('vessels/MV-1573.html',2500);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('woce');if(!sec)return null;const a=[...sec.querySelectorAll('a')].find(x=>(x.getAttribute('href')||'').includes('49GD9101_1'));return {text:sec.innerText,href:a&&a.getAttribute('href')}})()`);
  browserOk('Sogen Maru static page lists WOCE cruise 49GD9101_1',
    s&&!s.__err&&/SOGEN MARU/.test(s.text)&&/49GD9101_1/.test(s.text)&&/High/.test(s.text)&&s.href==='https://www.oceandata.org/woce-data/cruise/49GD9101_1/',s);

  await nav('vessels/MV-0476.html#woce',2500);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('woce');if(!sec)return null;const row=[...sec.querySelectorAll('tbody tr')].find(tr=>(tr.innerText||'').includes('18DD20020630'));const cells=row?[...row.querySelectorAll('td')].map(td=>td.innerText.trim()):[];return {text:sec.innerText,start:cells[1]||'',end:cells[2]||''}})()`);
  browserOk('Tully WOCE section uses Line P dates for 18DD20020630',
    s&&!s.__err&&s.start==='2002-06-30'&&s.end==='2002-07-07'&&/CCHDO lists the interval reversed, 2002-06-30 to 2002-06-07/.test(s.text||''),s);

  await nav('vessel.html?id=MV-0476',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('woce-cruises');if(!sec||sec.hidden)return null;const row=[...sec.querySelectorAll('tbody tr')].find(tr=>(tr.innerText||'').includes('18DD20020630'));const cells=row?[...row.querySelectorAll('td')].map(td=>td.innerText.trim()):[];return {text:sec.innerText,start:cells[1]||'',end:cells[2]||''}})()`);
  browserOk('Tully interactive WOCE section uses Line P dates for 18DD20020630',
    s&&!s.__err&&s.start==='2002-06-30'&&s.end==='2002-07-07'&&/CCHDO lists the interval reversed, 2002-06-30 to 2002-06-07/.test(s.text||''),s);

  await viewport(320,800,true);
  await nav('vessels/MV-1133.html#woce',2500);
  s=await ev(`({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,text:(document.getElementById('woce')||{}).innerText||''})`);
  browserOk('Weatherbird II WOCE section fits a 320 px screen and shows Probable',
    s&&s.sw<=s.cw+1&&/Probable/.test(s.text)&&/BIOS19900108/.test(s.text)&&/ARS01/.test(s.text),s);
  t.close();
  t.R.checks.forEach(c=>checks.push(c));
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('woce_ship_sections_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
