// Manuals and calibration data: schema, category keys, and https URLs.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const jsonPath=root+'data/manuals.json';
const jsPath=root+'data/manuals.js';
const raw=readFileSync(jsonPath,'utf8');
const data=JSON.parse(raw);
const jsRaw=readFileSync(jsPath,'utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'manuals.js'});
const fromJs=sandbox.window.RV_MANUALS;

const cats=JSON.parse(readFileSync(root+'data/equipment_categories.json','utf8'));
const catKeys=new Set();
(cats.groups||[]).forEach(g=>(g.categories||[]).forEach(c=>{if(c&&c.key)catKeys.add(c.key)}));

const html=readFileSync(root+'manuals.html','utf8');
const ui=readFileSync(root+'assets/manuals.js','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
const DASH=/\u2014|\u2013/;
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const KINDS=new Set(['manual','calibration','r2r']);

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

ok('schema is rv-manuals/1',data.schema==='rv-manuals/1');
ok('checked date is ISO',ISO.test(data.checked),data.checked);
ok('note says manuals are on the manufacturer site and are not hosted here',typeof data.note==='string'&&/manufacturers' own sites/.test(data.note)&&/may require a login/.test(data.note)&&/does not host manuals/.test(data.note));
ok('contact is ships@oceandata.org',data.contact==='ships@oceandata.org');
ok('generated js matches manuals.json',JSON.stringify(fromJs)===JSON.stringify(data));
ok('manuals json, js, page, and renderer have no em or en dash',!DASH.test(raw)&&!DASH.test(jsRaw)&&!DASH.test(html)&&!DASH.test(ui));
ok('renderer does not write data with innerHTML',!/innerHTML/.test(ui));
ok('page loads the data script and the renderer',html.includes('data/manuals.js')&&html.includes('assets/manuals.js')&&html.includes('data/equipment_categories.js'));
ok('page sets the note with textContent',/man-note'\)\.textContent/.test(html));
ok('sitemap lists manuals.html',sm.includes('https://researchvessels.org/manuals.html'));
ok('explore menu links manuals.html',/manuals\.html','Manuals'/.test(app));

function checkLink(where,i){
  ok(where+' has a kind',i&&KINDS.has(i.kind),i&&i.kind);
  ok(where+' has a title',!!i&&typeof i.title==='string'&&i.title.trim().length>0);
  ok(where+' has a publisher',!!i&&typeof i.publisher==='string'&&i.publisher.trim().length>0);
  ok(where+' url is https',!!i&&typeof i.url==='string'&&i.url.startsWith('https://')&&!/\s/.test(i.url),i&&i.url);
  ok(where+' checked date is ISO',!!i&&ISO.test(i.checked),i&&i.checked);
  if(i&&typeof i.note==='string')ok(where+' note has no em or en dash',!DASH.test(i.note));
}

ok('shared links are a non-empty array',Array.isArray(data.shared)&&data.shared.length>0);
(data.shared||[]).forEach((i,n)=>checkLink('shared['+n+']',i));

ok('categories are a non-empty array',Array.isArray(data.categories)&&data.categories.length>0);
const EQ_GROUPS=new Set((cats.groups||[]).map(g=>g&&g.key).filter(Boolean));
const pageGroups=Array.isArray(data.page_groups)?data.page_groups:[];
ok('page_groups is a non-empty array',pageGroups.length>0);
const pageKeys=new Set();
pageGroups.forEach(g=>{
  ok((g&&g.key)+' page group has a label',!!g&&typeof g.label==='string'&&g.label.trim().length>0&&!DASH.test(g.label),g&&g.label);
  ok((g&&g.key)+' page group key is not an equipment group',!!g&&!EQ_GROUPS.has(g.key),g&&g.key);
  ok((g&&g.key)+' page group lists categories',!!g&&Array.isArray(g.categories)&&g.categories.length>0);
  (g&&g.categories||[]).forEach(k=>{
    ok(k+' is listed in one page group',typeof k==='string'&&k&&!pageKeys.has(k));
    if(typeof k==='string'&&k)pageKeys.add(k);
  });
});
ok('renderer reads page_groups',/page_groups/.test(ui));
ok('renderer still builds cards and the text filter',/rv-man-card/.test(ui)&&/wireFilter/.test(ui)&&!/innerHTML/.test(ui));

const seen=new Set();
(data.categories||[]).forEach(c=>{
  const pageOnly=!!c&&pageKeys.has(c.key);
  if(pageOnly){
    ok(c.key+' is a manuals page category, not an equipment category',!catKeys.has(c.key));
    ok(c.key+' has a label',typeof c.label==='string'&&c.label.trim().length>0&&!DASH.test(c.label));
    ok(c.key+' has a description',typeof c.description==='string'&&c.description.trim().length>0&&!DASH.test(c.description));
  }else{
    ok((c&&c.key)+' is an equipment category',!!c&&catKeys.has(c.key),c&&c.key);
  }
  ok((c&&c.key)+' is listed once',!!c&&!seen.has(c.key));
  if(c&&c.key)seen.add(c.key);
  ok((c&&c.key)+' has links',!!c&&Array.isArray(c.links)&&c.links.length>0);
  (c&&c.links||[]).forEach((i,n)=>checkLink((c.key||'?')+'['+n+']',i));
});
ok('taxonomy manuals categories are a subset of the equipment categories',[...seen].filter(k=>!pageKeys.has(k)).every(k=>catKeys.has(k)));
ok('page group keys all exist as manuals categories',[...pageKeys].every(k=>seen.has(k)));
ok('page-only categories are absent from equipment_categories.json',[...pageKeys].every(k=>!catKeys.has(k)));

const all=[];
(data.categories||[]).forEach(c=>(c.links||[]).forEach(i=>all.push(i)));
const urls=all.map(i=>i&&i.url);
const titles=all.map(i=>i&&i.title);
const countUrl=u=>urls.filter(x=>x===u).length;
const CSTAR='https://www.seabird.com/hubfs/Product%20Assets/UBAT/C-Star/Manuals/TransmissometersRevG.pdf?hsLang=en';
const DATAGRAM='https://www.kongsberg.com/contentassets/47d7f3d5d4fa4c1b980d9861d1c70c12/160692_em_datagram_formats.pdf';
const KNUDSEN='https://knudseneng.com/files/manuals/3260/D101-04965-Rev3.pdf';
ok('C-Star entry is the revision G transmissometer manual',countUrl(CSTAR)===1&&all.some(i=>i.url===CSTAR&&/C-Star/.test(i.title)&&/revision G/.test(i.note)&&/not an operating manual|BAM/.test(i.note)));
ok('EM 120 and EM 122 share one datagram reference',countUrl(DATAGRAM)===1&&all.some(i=>i.url===DATAGRAM&&/EM 120/.test(i.title)&&/EM 122/.test(i.title)&&/datagram formats reference/.test(i.note)&&/not an operating manual/.test(i.note)));
ok('Knudsen 3260 manual is on the single-beam and sub-bottom cards',countUrl(KNUDSEN)===2);
ok('R.M. Young 05103 and 05106 are distinct entries',titles.some(t=>/05103/.test(t))&&titles.some(t=>/05106/.test(t))&&!titles.some(t=>/05103/.test(t)&&/05106/.test(t)));
ok('WETStar note says service is no longer available',all.some(i=>/WETStar/.test(i.title)&&/service is no longer available/.test(i.note)&&/not a downloadable manual/.test(i.note)));
ok('SBE 48 note says service is no longer available',all.some(i=>/SBE 48/.test(i.title)&&/service is no longer available/.test(i.note)&&/not a downloadable manual/.test(i.note)));
ok('SeaSPY entry is a technical application guide',all.some(i=>/SeaSPY/.test(i.title)&&/technical application guide/i.test(i.note)&&/not an operating manual/.test(i.note)));
ok('GP-90D entry is the GP-90 dual manual',all.some(i=>/GP-90D/.test(i.title)&&/dual manual/.test(i.note)&&/not a separate GP-90D-only manual/.test(i.note)));
ok('C-Nav 3050 entry names the legacy products page',all.some(i=>/C-Nav 3050/.test(i.title)&&/C-Nav3050/.test(i.note)&&/not a downloadable manual/.test(i.note)));
ok('41382 entry is the general temperature and humidity page',all.some(i=>/41382/.test(i.title)&&/names the 41382/.test(i.note)&&/not a model-specific manual/.test(i.note)));
const ek=all.find(i=>i&&i.url==='https://www.kongsberg.com/what-we-do/ocean-space/ocean-science/ek-scientific-echo-sounder/');
ok('EK family note does not claim EK60 coverage',!!ek&&!/EK60/.test(ek.note)&&/EK80/.test(ek.note)&&ek.checked==='2026-12-03',ek&&ek.note);
const added=all.filter(i=>i&&i.checked==='2026-12-14');
ok('new document links are kind manual and checked 2026-12-14',added.length===31&&added.every(i=>i.kind==='manual'));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('manuals_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
