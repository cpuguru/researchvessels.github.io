// Data freshness page: generator --check, static HTML, sitemap and About links, no vendor names.
import {readFileSync, readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const html=readFileSync(root+'data-freshness.html','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const about=readFileSync(root+'about.html','utf8');
const resources=readFileSync(root+'resources.html','utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
const tool=readFileSync(root+'tools/build_data_freshness.py','utf8');
const DASH=/\u2013|\u2014/;
const NAME_HASHES=new Set([
 '8aa27f40201f446bbbc28266c61fc3ada12522422ef34f51ce733bd65960cf54',
 'bccba6a7c818a6d0c31a71542312dc7816cbf799d5e185b4ce9a96ec833ce6f7',
 '4e541aceede37c32519ea5177dd6f3c562a2408073f6038ffda9be09e121aac4',
 '9e08b457f4d95a6ac558cf1a3fae6d4ad46fcd8a2f10ce13c32fda042cd5845a',
 '45a4148ff1628ee7d2ca96d451ea70a86f8e3706d561266e7c14748685f942e9',
 '9bc0dd34691d17fa9ee26006712eb3acffa645cca675b0a67754fa3cd5fc722e',
 '0bb52a44f3f30f7ef78363829103e2e9d7f93f9e4e3ecb1a9814937dba1d013b',
 '93c6715134f201b699f443cf8c3a485143b1ee7aec20d6945c538a7ccb05eda7',
 '8420d30b644564f4d7bff4a9d5ce2fa7c10cd07b1e0149b75c5b55fce1181b25']);
function namesProvider(text){
 const words=String(text).toLowerCase().match(/[a-z]+/g)||[];
 for(const w of words){if(NAME_HASHES.has(createHash('sha256').update(w).digest('hex')))return true}
 return false;
}

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

let self='';
let selfCode=1;
try{
 self=execFileSync('python3',[root+'tools/build_data_freshness.py','--self-test'],{encoding:'utf8'});
 selfCode=0;
}catch(err){
 self=String(err&&err.stdout||'')+String(err&&err.stderr||err);
 selfCode=err&&err.status!=null?err.status:1;
}
ok('generator --self-test passes',selfCode===0&&/SELF-TEST OK/.test(self),self.slice(-400));

let chk='';
let chkCode=1;
try{
 chk=execFileSync('python3',[root+'tools/build_data_freshness.py','--check'],{encoding:'utf8'});
 chkCode=0;
}catch(err){
 chk=String(err&&err.stdout||'')+String(err&&err.stderr||err);
 chkCode=err&&err.status!=null?err.status:1;
}
ok('generator --check matches the committed page',chkCode===0&&/ok data freshness/.test(chk),chk.slice(-400));

ok('page titles Data freshness',/<title>Data freshness · ResearchVessels\.org<\/title>/.test(html)&&/<h1 class="mb-2">Data freshness<\/h1>/.test(html));
ok('platform and institution covers drop the all-caps DRAFT label and keep schema versions',
  /id="platforms"[\s\S]*?<dd class="col-sm-9">Prototype of non-ship/.test(html)
  &&/id="institutions"[\s\S]*?<dd class="col-sm-9">List of institutions/.test(html)
  &&!/>DRAFT /.test(html)
  &&html.includes('Schema 0.5-draft')
  &&html.includes('Schema 0.2-draft'));
ok('page has no em dash or en dash',!DASH.test(html)&&!DASH.test(tool));
ok('page does not write data with innerHTML',!/innerHTML/.test(html));
ok('generator and page omit forbidden vendor names',!namesProvider(html)&&!namesProvider(tool)&&!namesProvider(about.slice(about.indexOf('Data freshness')-80,about.indexOf('Data freshness')+80)));
ok('page names the 2021-2025 worldwide AIS set',html.includes('the 2021-2025 worldwide AIS set'));
ok('legacy cruise coverage is 1990-2015 from cruises.json',html.includes('1990-2015')&&html.includes('1990 to 2015')&&html.includes('data/cruises.json'));
ok('page does not claim NOAA counts stop or thin',!/NOAA counts (stop|thin)/i.test(html));
ok('compiled dates come from generated or retrieved fields',html.includes('generated')&&html.includes('Not stored in this file'));
ok('US-waters AIS credits Marine Cadastre with noopener',
  /href="https:\/\/marinecadastre\.gov\/" target="_blank" rel="noopener"/.test(html));
ok('external links that set target=_blank also set rel=noopener',(()=>{
  const tags=html.match(/<a\b[^>]*>/g)||[];
  const bad=tags.filter(t=>/target="_blank"/.test(t)&&!/\brel="noopener"/.test(t));
  return bad.length===0;
})());
ok('theme.js is in head before Bootstrap CSS',(()=>{
  const ti=html.indexOf('assets/theme.js');
  const bi=html.indexOf('bootstrap@5.3.9/dist/css/bootstrap.min.css');
  return ti>=0&&bi>ti;
})());
ok('page lists the required datasets',
  ['Vessel registry','Vessel status overlay','Platforms','Institutions','Legacy cruises','Compiled schedules','Matched cruises','Cruise tracks','US-waters AIS','the 2021-2025 worldwide AIS set'].every(t=>html.includes('>'+t+'<')));
ok('page content is in the HTML so it reads without JavaScript',
  html.includes('id="vessels"')&&html.includes('id="ais_tracks"')&&html.includes('<noscript>')===false);
ok('about menu lists Data freshness after FAQ and Home stays first',
  /\['faq\.html','FAQ'\],\['data-freshness\.html','Data freshness'\]/.test(app)
  &&/const TOP=\[\s*\['index\.html','Home'\]/.test(app));
ok('about page and resources page link to data-freshness.html',
  /href="data-freshness\.html">Data freshness</.test(about)
  &&/href="data-freshness\.html">Data freshness</.test(resources));
ok('sitemap lists data-freshness.html',sm.includes('https://researchvessels.org/data-freshness.html'));
ok('footer is unchanged in this change',!/data-freshness/.test(app.split('const footer=')[1]||''));

const cruises=JSON.parse(readFileSync(root+'data/cruises.json','utf8'));
const fields=cruises.fields||[];
const si=fields.indexOf('start');
const years=[];
let rows=0;
for(const recs of Object.values(cruises.cruises||{})){
  for(const r of recs||[]){
    rows++;
    const start=Array.isArray(r)?r[si]:null;
    if(typeof start==='string'&&/^\d{4}-/.test(start))years.push(+start.slice(0,4));
  }
}
ok('cruises.json start dates are 1990-2015',years.length>0&&Math.min(...years)===1990&&Math.max(...years)===2015, {min:Math.min(...years),max:Math.max(...years),rows});
ok('page reports the cruise row count from the file',html.includes(String(rows).replace(/\B(?=(\d{3})+(?!\d))/g,','))||html.includes(String(rows)));

const diskTrackFiles=readdirSync(root+'data').filter(n=>/^tracks_MV-\d{4}\.js$/.test(n)).sort();
const listedTrackFiles=[...html.matchAll(/<code>(data\/tracks_MV-\d{4}\.js)<\/code>/g)].map(m=>m[1]);
ok('cruise track files sit in a closed native details toggle',
  diskTrackFiles.length>0
  &&html.includes('<details class="mt-2"><summary>Show all '+diskTrackFiles.length+' cruise track files</summary>')
  &&!/<details\b[^>]*\sopen\b/.test(html)
  &&html.includes('<code>data/track_index.json</code>')
  &&listedTrackFiles.length===diskTrackFiles.length
  &&diskTrackFiles.every(n=>html.includes('<code>data/'+n+'</code>'))
  &&!/\son[a-z]+\s*=/i.test(html)
  &&!/innerHTML/.test(html),
  {disk:diskTrackFiles.length,listed:listedTrackFiles.length});

const tracksBlock=(html.match(/id="tracks"[\s\S]*?<\/section>/)||[''])[0];
const compiledDd=(tracksBlock.match(/Last compiled<\/dt><dd class="col-sm-9">([\s\S]*?)<\/dd>/)||['',''])[1];
const compiledInline=compiledDd.replace(/<details[\s\S]*?<\/details>/,'');
ok('cruise track compiled dates sit in a closed native details toggle',
  diskTrackFiles.length>0
  &&html.includes('<details class="mt-2"><summary>Show all '+diskTrackFiles.length+' cruise track file dates</summary>')
  &&(tracksBlock.match(/<details\b/g)||[]).length===3
  &&!/<details\b[^>]*\sopen\b/.test(html)
  &&/Per-file generated dates:/.test(compiledInline)
  &&!/tracks_MV-/.test(compiledInline)
  &&diskTrackFiles.every(n=>compiledDd.includes(n+' '))
  &&diskTrackFiles.every(n=>{
    const head=readFileSync(root+'data/'+n,'utf8').slice(0,4000);
    const m=head.match(/"generated"\s*:\s*"(\d{4}-\d{2}-\d{2})/);
    return m&&compiledDd.includes(n+' '+m[1]);
  })
  &&!/\son[a-z]+\s*=/i.test(html)
  &&!/innerHTML/.test(html),
  {inline:compiledInline.slice(0,180),files:diskTrackFiles.length});

const trackIndex=JSON.parse(readFileSync(root+'data/track_index.json','utf8'));
const trackEntries=Object.entries(trackIndex.tracks||{});
const coversDd=(tracksBlock.match(/Covers<\/dt><dd class="col-sm-9">([\s\S]*?)<\/dd>/)||['',''])[1];
const coversInline=coversDd.replace(/<details[\s\S]*?<\/details>/,'');
const coversDetails=(coversDd.match(/<details[\s\S]*?<\/details>/)||[''])[0];
const escHtml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
ok('cruise track source notes sit in a closed native details toggle',
  trackEntries.length>0
  &&coversDd.includes('<details class="mt-2"><summary>Show all '+trackEntries.length+' cruise track sources</summary>')
  &&(tracksBlock.match(/<details\b/g)||[]).length===3
  &&!/<details\b[^>]*\sopen\b/.test(coversDd)
  &&!/<details\b[^>]*\sopen\b/.test(html)
  &&/Vessel pages and the map load tracks only from this list\./.test(coversInline)
  &&!/MV-\d{4}/.test(coversInline)
  &&trackEntries.every(([vid,rec])=>coversDetails.includes(escHtml(vid)+' ('+escHtml(String((rec&&rec.label)||''))+')'))
  &&trackEntries.every(([vid],i)=>i===0||coversDetails.indexOf(trackEntries[i-1][0])<coversDetails.indexOf(vid))
  &&!/\son[a-z]+\s*=/i.test(html)
  &&!/innerHTML/.test(html),
  {inline:coversInline.slice(0,180),sources:trackEntries.length,details:(tracksBlock.match(/<details\b/g)||[]).length});

const idx=JSON.parse(readFileSync(root+'data/cruise_index.json','utf8'));
ok('matched cruises use the index generated date and period',
  html.includes(idx.meta.generated)&&html.includes(idx.meta.period.start)&&html.includes(idx.meta.period.end));
ok('h1 is unique and each dataset is an h2',
  (html.match(/<h1\b/g)||[]).length===1&&
  (html.match(/<h2\b/g)||[]).length>=10);

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('data_freshness_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
