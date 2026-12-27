// Data standards and tools: schema, https URLs, generated twin, and site links.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const jsonPath=root+'data/data_standards.json';
const jsPath=root+'data/data_standards.js';
const raw=readFileSync(jsonPath,'utf8');
const data=JSON.parse(raw);
const jsRaw=readFileSync(jsPath,'utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'data_standards.js'});
const fromJs=sandbox.window.RV_DATA_STANDARDS;

const html=readFileSync(root+'data-standards.html','utf8');
const ui=readFileSync(root+'assets/data-standards.js','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const resources=readFileSync(root+'resources.html','utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
const DASH=/\u2014|\u2013/;
const ISO=/^\d{4}-\d{2}-\d{2}$/;

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

ok('schema is rv-data-standards/1',data.schema==='rv-data-standards/1');
ok('checked date is ISO',ISO.test(data.checked),data.checked);
ok('note says pages are on the publisher site and are not hosted here',typeof data.note==='string'&&/publisher's own page/.test(data.note)&&/does not host/.test(data.note));
ok('contact is ships@oceandata.org',data.contact==='ships@oceandata.org');
ok('generated js matches data_standards.json',JSON.stringify(fromJs)===JSON.stringify(data));
ok('json, js, page, and renderer have no em or en dash',!DASH.test(raw)&&!DASH.test(jsRaw)&&!DASH.test(html)&&!DASH.test(ui));
ok('renderer does not write data with innerHTML',!/innerHTML/.test(ui));
ok('page loads the data script and the renderer',html.includes('data/data_standards.js')&&html.includes('assets/data-standards.js'));
ok('page sets the note with textContent',/std-note'\)\.textContent/.test(html));
ok('page title is Data standards and tools',/<title>Data standards and tools · ResearchVessels\.org<\/title>/.test(html));
ok('sitemap lists data-standards.html',sm.includes('https://researchvessels.org/data-standards.html'));
ok('about menu links data-standards.html',/\['data-standards\.html','Data standards'\]/.test(app));
ok('footer links data-standards.html',/\['data-standards\.html','Data standards and tools'\]/.test(app));
ok('footer site links include About, License, Cite this, and ships@oceandata.org',
  /\['about\.html','About'\]/.test(app)
  &&/\['about\.html#license','License'\]/.test(app)
  &&/\['about\.html#license','Cite this'\]/.test(app)
  &&/FT_MAIL='ships@oceandata\.org'/.test(app)
  &&/mailto:ships@oceandata\.org/.test(app));
ok('footer is built with createElement, not innerHTML',
  /const mountFooter=/.test(app)&&/document\.createTextNode/.test(app)&&!/insertAdjacentHTML\('beforeend'/.test(app));
ok('footer has a quiet PayPal support link',
  /FT_PAYPAL='https:\/\/paypal\.me\/theCPUGuru'/.test(app)
  &&/If you find this site useful, you can /.test(app)
  &&/ftLink\(FT_PAYPAL,'support it on PayPal'\)/.test(app)
  &&!/buy me a beer/i.test(app));
ok('resources page links data-standards.html',/href="data-standards\.html">Data standards and tools/.test(resources));

function checkLink(where,i){
  ok(where+' has a title',!!i&&typeof i.title==='string'&&i.title.trim().length>0&&!i.title.includes('\n'));
  ok(where+' has a publisher',!!i&&typeof i.publisher==='string'&&i.publisher.trim().length>0);
  ok(where+' url is https',!!i&&typeof i.url==='string'&&i.url.startsWith('https://')&&!/\s/.test(i.url),i&&i.url);
  ok(where+' note is one plain line',!!i&&typeof i.note==='string'&&i.note.trim().length>0&&!/[\r\n]/.test(i.note)&&!DASH.test(i.note||''));
  ok(where+' checked date is ISO',!!i&&ISO.test(i.checked),i&&i.checked);
}

ok('categories are a non-empty array',Array.isArray(data.categories)&&data.categories.length>0);
const seen=new Set();
const urls=new Set();
(data.categories||[]).forEach(c=>{
  ok((c&&c.key)+' has a key',!!c&&typeof c.key==='string'&&/^[a-z0-9_]+$/.test(c.key));
  ok((c&&c.key)+' is listed once',!!c&&!seen.has(c.key));
  if(c&&c.key)seen.add(c.key);
  ok((c&&c.key)+' has a title',!!c&&typeof c.title==='string'&&c.title.trim().length>0&&!DASH.test(c.title));
  ok((c&&c.key)+' has a one-line description',!!c&&typeof c.description==='string'&&c.description.trim().length>0&&!/[\r\n]/.test(c.description)&&!DASH.test(c.description));
  ok((c&&c.key)+' has links',!!c&&Array.isArray(c.links)&&c.links.length>0);
  (c&&c.links||[]).forEach((i,n)=>{
    checkLink((c.key||'?')+'['+n+']',i);
    if(i&&i.url){
      ok((c.key||'?')+'['+n+'] url is unique',!urls.has(i.url),i.url);
      urls.add(i.url);
    }
  });
});

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('data_standards_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
