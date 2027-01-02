/* GLODAP and CARINA ships and cruise sections. */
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

execFileSync('python3',['tools/add_glodap_carina_ships.py','--check'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/build_glodap_carina_cruises.py','--self-test'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/build_glodap_carina_cruises.py','--check'],{cwd:root,stdio:'pipe'});
ok('generator self-test and check',true);

const vessels=JSON.parse(read('data/vessels.json'));
const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
const extra=JSON.parse(read('data/vessel_extra.json'));
const status=JSON.parse(read('data/vessel_status.json'));
ok('twelve ships use MV-1575 through MV-1586',
  vessels.length===1566
  &&by['MV-1575']&&by['MV-1575'].name==='Hakurei Maru'&&by['MV-1575'].imo==='7353999'&&by['MV-1575'].cs==='JBHT'&&by['MV-1575'].ices==='49HG'
  &&by['MV-1576']&&by['MV-1576'].name==='Hokko Maru II'&&by['MV-1576'].imo==='7527617'&&by['MV-1576'].cs==='8LRY'
  &&by['MV-1577']&&by['MV-1577'].built==='1986'&&by['MV-1577'].len===99.8&&by['MV-1577'].gt==='6166.5'
  &&by['MV-1578']&&by['MV-1578'].name==='Thomas G. Thompson (AGOR-9)'&&!by['MV-1578'].imo&&!by['MV-1578'].gt&&by['MV-1578'].ices==='31TT'
  &&by['MV-1579']&&by['MV-1579'].imo==='5358830'&&!by['MV-1579'].gt
  &&by['MV-1580']&&by['MV-1580'].cs==='NERO'&&!by['MV-1580'].built
  &&by['MV-1581']&&by['MV-1581'].ices==='49FA'&&!by['MV-1581'].gt&&!by['MV-1581'].mmsi
  &&by['MV-1582']&&by['MV-1582'].ices==='77OP'&&by['MV-1582'].ices!=='58A1'
  &&by['MV-1583']&&by['MV-1583'].imo==='7043518'&&by['MV-1583'].gt==='2798'
  &&by['MV-1584']&&by['MV-1584'].status==='Listed'&&by['MV-1584'].imo==='7505346'
  &&by['MV-1585']&&by['MV-1585'].gt==='293'&&by['MV-1586']&&by['MV-1586'].ices==='46AN'&&by['MV-1586'].ices!=='46FR'
  &&by['MV-0101'].built==='2003'
  &&!vessels.some(v=>/Arctic Ivik|Madornina|Shoyo Maru III/i.test(v.name)));

ok('tonnage labels and held ships stay out of extra records',
  JSON.stringify(extra.vessels['MV-1575'].specs).includes('1821.6 gross')
  &&JSON.stringify(extra.vessels['MV-1578'].specs).includes('1370 tons full-load displacement')
  &&JSON.stringify(extra.vessels['MV-1579'].specs).includes('Tonnage')===false
  &&(extra.vessels['MV-1586'].former_names||[]).includes('Mars Chaser')
  &&status.vessels['MV-1584'].status==='Listed');

const doc=JSON.parse(read('data/glodap_carina/cruises.json'));
const jsText=read('data/glodap_carina/cruises.js');
const jsPayload=jsText.split('window.RV_GLODAP_CARINA_CRUISES=')[1].replace(/;\s*$/,'');
ok('overlay counts and twin',
  doc.schema==='rv-glodap-carina-cruises/1'
  &&doc.counts.ships===12
  &&doc.counts.linked===62
  &&doc.counts.high===56
  &&doc.counts.probable===6
  &&doc.counts.unlinked===12
  &&JSON.stringify(JSON.parse(jsPayload))===JSON.stringify(doc));

ok('1985 Thompson cruises move to the 1965 record',
  doc.vessels['MV-1578'].cruises.some(c=>c.cruise_id==='31TTTPS24_2'&&(c.aliases||[]).includes('325019850504'))
  &&!doc.vessels['MV-1063']
  &&doc.vessels['MV-1581'].cruises.some(c=>c.cruise_id==='49FA20000509')
  &&doc.unlinked.some(row=>row.cruise_id==='49H520060510')
  &&doc.unlinked.some(row=>row.cruise_id==='18AW19860910')
  &&doc.vessels['MV-1586'].cruises.filter(c=>c.confidence==='probable').length===4
  &&doc.vessels['MV-1575'].cruises.filter(c=>c.confidence==='probable').length===2);

const page=read('vessels/MV-1578.html');
const later=read('vessels/MV-1063.html');
ok('static pages label GLODAP and CARINA cruises and keep 320 px table class',
  page.includes('id="glodap-carina"')
  &&page.includes('GLODAP and CARINA cruises')
  &&page.includes('31TTTPS24_2')
  &&page.includes('325019850504')
  &&page.includes('rv-glodap-carina-table')
  &&!later.includes('31TTTPS24_2')
  &&!DASH.test(page.split('id="glodap-carina"')[1].split('</section>')[0]+jsText+read('assets/glodap_carina_cruises.js'))
  &&!/innerHTML/.test(read('assets/glodap_carina_cruises.js'))
  &&read('vessel.html').includes('src="data/glodap_carina/cruises.js"')
  &&read('vessel.html').includes('src="assets/glodap_carina_cruises.js"'));

if(process.env.BASE){
  const BASE=process.env.BASE;
  const t=await start({base:BASE,shots:process.env.SHOTS});
  const {ev,nav,ok:browserOk,viewport}=t;
  await viewport(1280,900,false);
  await nav('vessels/MV-1578.html',2500);
  let s=await waitEv(t,`(()=>{const sec=document.getElementById('glodap-carina');if(!sec)return null;return {text:sec.innerText}})()`);
  browserOk('1965 Thompson static page shows the 1985 cruises',
    s&&!s.__err&&/31TTTPS24_2/.test(s.text)&&/325019850504/.test(s.text)&&/GLODAP and CARINA/.test(s.text),s);

  await nav('vessel.html?id=MV-1578',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('glodap-carina-cruises');if(!sec||sec.hidden)return null;return {text:sec.innerText}})()`);
  browserOk('1965 Thompson interactive page shows the 1985 cruises',
    s&&!s.__err&&/31TTTPS24_2/.test(s.text),s);

  await nav('vessel.html?id=MV-1063',3000);
  s=await waitEv(t,`(()=>{const sec=document.getElementById('glodap-carina-cruises');return {hidden:!sec||sec.hidden,text:sec?sec.innerText:''}})()`);
  browserOk('1991 Thompson interactive page has no 1985 cruise section',
    s&&!s.__err&&s.hidden&&!/31TTTPS24_2/.test(s.text||''),s);

  await viewport(320,800,true);
  await nav('vessels/MV-1578.html#glodap-carina',2500);
  s=await ev(`(()=>{
    const sec=document.getElementById('glodap-carina');
    const table=sec&&sec.querySelector('.rv-glodap-carina-table');
    const row=table&&[...table.querySelectorAll('tbody tr')].find(tr=>(tr.innerText||'').includes('31TTTPS24_2'));
    const labels=row?[...row.querySelectorAll('td')].map(td=>getComputedStyle(td,'::before').content.replace(/["']/g,'')):[];
    return {sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,display:table?getComputedStyle(table).display:'',labels};
  })()`);
  browserOk('Thompson GLODAP table stacks labeled rows at 320 px',
    s&&s.sw<=s.cw+1&&s.display==='block'&&s.labels.join('|')==='Cruise|Start|End|Program|Match',s);
  t.close();
  t.R.checks.forEach(c=>checks.push(c));
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('glodap_carina_ships_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
