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
const seen=new Set();
(data.categories||[]).forEach(c=>{
  ok((c&&c.key)+' is an equipment category',!!c&&catKeys.has(c.key),c&&c.key);
  ok((c&&c.key)+' is listed once',!!c&&!seen.has(c.key));
  if(c&&c.key)seen.add(c.key);
  ok((c&&c.key)+' has links',!!c&&Array.isArray(c.links)&&c.links.length>0);
  (c&&c.links||[]).forEach((i,n)=>checkLink((c.key||'?')+'['+n+']',i));
});
ok('every manuals category key exists in equipment_categories.json',(data.categories||[]).every(c=>c&&catKeys.has(c.key)));
ok('manuals categories are a subset of the equipment categories',seen.size===(data.categories||[]).length&&[...seen].every(k=>catKeys.has(k)));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('manuals_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
