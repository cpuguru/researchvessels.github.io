/* CCHDO repeat hydrography sections on ship pages. */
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

execFileSync('python3',['tools/add_historic_coriolis.py','--check'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/build_cchdo_repeat_cruises.py','--self-test'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/build_cchdo_repeat_cruises.py','--check'],{cwd:root,stdio:'pipe'});
ok('generator self-test and check',true);

const doc=JSON.parse(read('data/cchdo_repeat/cruises.json'));
const jsText=read('data/cchdo_repeat/cruises.js');
const jsPayload=jsText.split('window.RV_CCHDO_REPEAT_CRUISES=')[1].replace(/;\s*$/,'');
ok('overlay counts and twin',
  doc.schema==='rv-cchdo-repeat-cruises/1'
  &&doc.counts.snapshot_cruises===71
  &&doc.counts.linked===67
  &&doc.counts.unlinked===4
  &&doc.counts.high===65
  &&doc.counts.probable===2
  &&doc.counts.ships===8
  &&JSON.stringify(JSON.parse(jsPayload))===JSON.stringify(doc)
  &&jsText.startsWith('/* Generated from data/cchdo_repeat/cruises.json'));

const vessels=JSON.parse(read('data/vessels.json'));
const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
ok('historic Coriolis is MV-1574 and stays separate from MV-1205',
  by['MV-1574']&&by['MV-1574'].name==='Coriolis (1964)'&&by['MV-1574'].ices==='35CO'
  &&by['MV-1574'].cs==='FNMZ'&&by['MV-1574'].wod==='4111'&&by['MV-1574'].built==='1963'
  &&by['MV-1574'].status==='Retired'&&by['MV-1574'].country==='France'
  &&!by['MV-1574'].imo
  &&by['MV-1205'].name==='CORIOLIS'&&by['MV-1205'].ices==='06FT'&&by['MV-1205'].built==='2024'
  &&!vessels.some(v=>v.ices==='76AD')
  &&by['MV-1154']&&by['MV-1154'].name==='Xiang Yang Hong No. 16');

const coriolis=doc.vessels['MV-1574'];
ok('35CO cruises link to MV-1574 and not MV-1205',
  coriolis&&coriolis.cruises.length===17
  &&coriolis.cruises.every(c=>c.confidence==='high'&&c.vessel_id==='MV-1574')
  &&coriolis.cruises.some(c=>c.expocode==='35COPREFIL_4'&&c.url==='https://cchdo.ucsd.edu/cruise/35COPREFIL_4')
  &&!doc.vessels['MV-1205']
  &&!JSON.stringify(doc.vessels).includes('MV-1205'));

ok('Xiang Yang Hong 16 cruises stay unlinked',
  doc.unlinked.length===4
  &&doc.unlinked.every(row=>String(row.expocode).startsWith('76AD'))
  &&!Object.values(doc.vessels).some(bucket=>bucket.cruises.some(c=>String(c.expocode).startsWith('76AD'))));

const cirolana=doc.vessels['MV-0210'];
ok('Cindy Elizabeth cruise stays probable on Cirolana',
  cirolana&&cirolana.cruises.some(c=>c.expocode==='74CZ88_6'&&c.confidence==='probable'&&/CINDY ELIZABETH/.test(c.match_note||''))
  &&cirolana.cruises.some(c=>c.expocode==='74CZ89_6'&&c.confidence==='high'));

const marion=doc.vessels['MV-1567'];
ok('Marion Dufresne 1989 cruise stays probable on MV-1567',
  marion&&marion.cruises.some(c=>c.expocode==='35MF62JADE_1'&&c.confidence==='probable'));

const ryofu=doc.vessels['MV-1561'];
ok('Ryofu Maru holds the 39 new repeat cruises and unknown dates stay unknown',
  ryofu&&ryofu.cruises.length===39
  &&ryofu.cruises.some(c=>c.expocode==='49RY67_1'&&c.start==='1967-01-11')
  &&ryofu.cruises.some(c=>c.start===null));

const page=read('vessels/MV-1574.html');
const ryofuPage=read('vessels/MV-1561.html');
const newer=read('vessels/MV-1205.html');
ok('static pages label the section as CCHDO repeat hydrography and link CCHDO',
  page.includes('id="cchdo-repeat"')
  &&page.includes('CCHDO repeat hydrography cruises')
  &&page.includes('href="https://cchdo.ucsd.edu/cruise/35COPREFIL_4"')
  &&page.includes('target="_blank"')
  &&!page.includes('WOCE cruises')
  &&ryofuPage.includes('id="cchdo-repeat"')
  &&ryofuPage.includes('49RY67_1')
  &&!newer.includes('35COPREFIL_4')
  &&!DASH.test(page.split('id="cchdo-repeat"')[1].split('</section>')[0]+jsText+read('assets/cchdo_repeat_cruises.js'))
  &&!/innerHTML/.test(read('assets/cchdo_repeat_cruises.js'))
  &&read('vessel.html').includes('src="data/cchdo_repeat/cruises.js"')
  &&read('vessel.html').includes('src="assets/cchdo_repeat_cruises.js"'));

if(process.env.BASE){
  const BASE=process.env.BASE;
  const t=await start({base:BASE,shots:process.env.SHOTS});
  const {ev,nav,ok:browserOk,viewport}=t;
  await viewport(1280,900,false);
  await nav('vessels/MV-1574.html',2500);
  let s=await waitEv(t,`(()=>{const sec=document.getElementById('cchdo-repeat');if(!sec)return null;const a=[...sec.querySelectorAll('a')].find(x=>(x.getAttribute('href')||'').includes('35COPREFIL_4'));return {text:sec.innerText,href:a&&a.getAttribute('href'),blank:a&&a.getAttribute('target')==='_blank'}})()`);
  browserOk('historic Coriolis static page shows the CCHDO repeat section',
    s&&!s.__err&&/CCHDO repeat hydrography/.test(s.text)&&/35COPREFIL_4/.test(s.text)&&s.href==='https://cchdo.ucsd.edu/cruise/35COPREFIL_4'&&s.blank,s);

  await nav('vessels/MV-0210.html',2500);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('cchdo-repeat');if(!sec)return null;return {text:sec.innerText,probable:sec.querySelectorAll('.badge').length}})()`);
  browserOk('Cirolana page labels the Cindy Elizabeth cruise Probable',
    s&&!s.__err&&/74CZ88_6/.test(s.text)&&/Probable/.test(s.text)&&/CINDY ELIZABETH/.test(s.text)&&s.probable>=1,s);

  await nav('vessel.html?id=MV-1574',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('cchdo-repeat-cruises');if(!sec||sec.hidden)return null;const a=[...sec.querySelectorAll('a')].find(x=>(x.getAttribute('href')||'').includes('35COPREFIL_4'));return {text:sec.innerText,href:a&&a.getAttribute('href'),blank:a&&a.getAttribute('target')==='_blank'}})()`);
  browserOk('historic Coriolis interactive page shows the CCHDO repeat section',
    s&&!s.__err&&/35COPREFIL_4/.test(s.text)&&s.href==='https://cchdo.ucsd.edu/cruise/35COPREFIL_4'&&s.blank,s);

  await nav('vessel.html?id=MV-1205',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('cchdo-repeat-cruises');return {hidden:!sec||sec.hidden,text:sec?sec.innerText:''}})()`);
  browserOk('2024 Coriolis interactive page has no 35CO cruise section',
    s&&!s.__err&&s.hidden&&!/35COPREFIL_4/.test(s.text||''),s);

  await viewport(320,800,true);
  await nav('vessels/MV-1561.html#cchdo-repeat',2500);
  s=await ev(`({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,text:(document.getElementById('cchdo-repeat')||{}).innerText||''})`);
  browserOk('Ryofu Maru CCHDO repeat section fits a 320 px screen',
    s&&s.sw<=s.cw+1&&/CCHDO repeat hydrography/.test(s.text)&&/49RY67_1/.test(s.text),s);

  await nav('vessels/MV-1574.html#cchdo-repeat',2500);
  s=await ev(`(()=>{
    const sec=document.getElementById('cchdo-repeat');
    const table=sec&&sec.querySelector('.rv-cchdo-repeat-table');
    const row=table&&[...table.querySelectorAll('tbody tr')].find(tr=>(tr.innerText||'').includes('35COPREFIL_4'));
    const labels=row?[...row.querySelectorAll('td')].map(td=>getComputedStyle(td,'::before').content.replace(/["']/g,'')):[];
    const cells=row?[...row.querySelectorAll('td')].map(td=>(td.innerText||'').trim()):[];
    return {
      sw:document.documentElement.scrollWidth,
      cw:document.documentElement.clientWidth,
      display:table?getComputedStyle(table).display:'',
      labels,cells,
      text:sec?sec.innerText:''
    };
  })()`);
  browserOk('Coriolis CCHDO repeat table stacks labeled rows at 320 px',
    s&&s.sw<=s.cw+1&&s.display==='block'
    &&s.labels.join('|')==='Expocode|Start|End|Line|Match'
    &&s.cells[0]==='35COPREFIL_4'&&s.cells[1]==='1983-01-24'&&s.cells[2]==='1983-02-08'
    &&s.cells[3]==='PR15'&&s.cells[4]==='High',s);
  t.close();
  t.R.checks.forEach(c=>checks.push(c));
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('cchdo_repeat_ship_sections_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
