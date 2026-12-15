/* CCHDO GO-SHIP overlay: exact R2R id or DOI, cruise page links, license credit. */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')+'/';
const checks=[];
const ok=(name,pass,info)=>{checks.push({name,pass:!!pass,info:info??null});if(!pass)console.error('FAIL',name,info??'')};
const read=p=>fs.readFileSync(root+p,'utf8');
const DASH=/\u2013|\u2014/;

execFileSync('python3',['tools/import_cchdo_links.py','--self-test'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/import_cchdo_links.py','--check'],{cwd:root,stdio:'pipe'});
ok('importer self-test and check',true);

const doc=JSON.parse(read('data/sources/cchdo_links.json'));
const jsText=read('data/sources/cchdo_links.js');
const jsPayload=jsText.split('window.RV_CCHDO_LINKS=')[1].replace(/;\s*$/,'');
const expected={
 MGL2402:['MV-0600','33H320240201','10.7284/910510'],
 MGL2605:['MV-0600','33H320260511','10.7284/911491'],
 NBP1706:['MV-0677','320620170703','10.7284/907630'],
 NBP1707:['MV-0677','320620170820','10.7284/907631'],
 NBP1802:['MV-0677','320620180309','10.7284/907943'],
 RR1603:['MV-0893','33RR20160208','10.7284/906649'],
 RR2204:['MV-0893','33RR20220430','10.7284/909546'],
 RR2205:['MV-0893','33RR20220613','10.7284/909668'],
 RR2308:['MV-0893','33RR20230722','10.7284/910409'],
 TN389:['MV-1063','325020210316','10.7284/909397'],
 TN390:['MV-1063','325020210420','10.7284/909400'],
 TN430:['MV-1063','325020240221','10.7284/910578'],
 TN443:['MV-1063','325020250321','10.7284/910868']
};
const by=Object.fromEntries(doc.links.map(row=>[row.r2r_id,row]));
const matchOk=Object.entries(expected).every(([id,triple])=>{
 const row=by[id];
 return row&&row.vessel_id===triple[0]&&row.expocode===triple[1]&&row.doi===triple[2]
  &&row.url==='https://cchdo.ucsd.edu/cruise/'+triple[1]
  &&row.license==='CC0'&&row.license_source==='cchdo_default'
  &&row.matched_by.join()==='r2r_id,doi'&&row.checked==='2026-12-15'
  &&!/[?#]/.test(row.url);
});
ok('thirteen GO-SHIP cruises match by R2R id and DOI, with CC0 cruise pages',
 doc.schema==='rv-cchdo-links/1'&&doc.license==='CC0'&&doc.checked==='2026-12-15'
 &&doc.counts.goship===14&&doc.counts.matched===13&&doc.counts.unmatched===1
 &&matchOk&&Object.keys(by).length===13
 &&JSON.stringify(JSON.parse(jsPayload))===JSON.stringify(doc)
 &&jsText.startsWith('/* Generated from data/sources/cchdo_links.json'));
ok('RR2602 is listed unmatched and is not linked',
 doc.unmatched.length===1&&doc.unmatched[0].r2r_id==='RR2602'&&doc.unmatched[0].vessel_id==='MV-0893'
 &&doc.unmatched[0].doi==='10.7284/911452'&&!by.RR2602
 &&/No CCHDO cruise lists this R2R cruise id or this DOI/.test(doc.unmatched[0].reason));
ok('date differences are MGL2605 start and TN390 end',
 JSON.stringify(doc.date_differences)===JSON.stringify([
  {r2r_id:'MGL2605',vessel_id:'MV-0600',field:'start',r2r:'2026-05-10',cchdo:'2026-05-11'},
  {r2r_id:'TN390',vessel_id:'MV-1063',field:'end',r2r:'2021-05-17',cchdo:'2021-05-16'}
 ]));
const blob=JSON.stringify(doc);
ok('overlay keeps cruise pages only',
 !DASH.test(blob+jsText+read('assets/cchdo_links.js'))
 &&!/geometry|coordinates|@|X-Amz-|AWSAccessKeyId|vesselconnect|innerHTML|addLayer|addSource/i.test(blob)
 &&!/innerHTML|addLayer|addSource/.test(read('assets/cchdo_links.js')));

class Node {}
class TextNode extends Node {
 constructor(text){super();this.nodeType=3;this.data=String(text)}
 get textContent(){return this.data}
}
class Element extends Node {
 constructor(tag){super();this.nodeType=1;this.tagName=String(tag).toUpperCase();this.attrs={};this.childNodes=[];this.className='';this._hidden=false;this.parent=null}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==='class')this.className=String(v);if(k==='hidden')this._hidden=true}
 getAttribute(k){return Object.prototype.hasOwnProperty.call(this.attrs,k)?this.attrs[k]:null}
 hasAttribute(k){return Object.prototype.hasOwnProperty.call(this.attrs,k)}
 removeAttribute(k){delete this.attrs[k];if(k==='hidden')this._hidden=false}
 append(...xs){xs.flat(Infinity).forEach(x=>{if(x==null||x===false||x==='')return;const node=typeof x==='string'||typeof x==='number'?new TextNode(String(x)):x;if(node instanceof Node)node.parent=this;this.childNodes.push(node)})}
 replaceChildren(...xs){this.childNodes=[];this.append(...xs)}
 remove(){if(!this.parent)return;const i=this.parent.childNodes.indexOf(this);if(i>=0)this.parent.childNodes.splice(i,1);this.parent=null}
 get previousSibling(){if(!this.parent)return null;const i=this.parent.childNodes.indexOf(this);return i>0?this.parent.childNodes[i-1]:null}
 get nextSibling(){if(!this.parent)return null;const i=this.parent.childNodes.indexOf(this);return i>=0&&i<this.parent.childNodes.length-1?this.parent.childNodes[i+1]:null}
 querySelectorAll(sel){const out=[];const walk=n=>{if(!(n instanceof Element))return;if(sel==='a'?n.tagName==='A':n.hasAttribute(sel.replace(/[\[\]]/g,'')))out.push(n);n.childNodes.forEach(walk)};this.childNodes.forEach(walk);return out}
 querySelector(sel){return this.querySelectorAll(sel)[0]||null}
 get textContent(){return this.childNodes.map(c=>c instanceof TextNode?c.data:(c&&c.textContent)||'').join('')}
 set textContent(v){this.childNodes=[new TextNode(String(v))]}
 get hidden(){return this._hidden}
 set hidden(v){this._hidden=!!v;if(v)this.attrs.hidden='';else delete this.attrs.hidden}
}
const document={
 addEventListener(){},
 createElement(tag){return new Element(tag)},
 createTextNode(t){return new TextNode(t)},
 getElementById(){return null},
 querySelector(){return null},
 documentElement:{hasAttribute(){return false}},
 body:new Element('body')
};
const ctx={window:{},document,location:{pathname:'/vessel.html',href:'http://127.0.0.1/vessel.html',hostname:'127.0.0.1',search:''},URL,Node};
ctx.window=ctx;
vm.createContext(ctx);
vm.runInContext(read('assets/app.js'),ctx);
vm.runInContext(read('assets/cchdo_links.js'),ctx);
vm.runInContext(jsText,ctx);
const api=ctx.window.RV_CCHDO;
const h=ctx.window.RV.h;
ok('renderer rejects signed, script, and off-site urls',
 api.cruiseHref({expocode:'33RR20160208',url:'https://cchdo.ucsd.edu/cruise/33RR20160208?X-Amz-Signature=abc'})===''
 &&api.cruiseHref({expocode:'X',url:'javascript:alert(1)'})===''
 &&api.cruiseHref({expocode:'33RR20160208',url:'https://evil.example/cruise/33RR20160208'})===''
 &&api.cruiseHref(by.RR1603)==='https://cchdo.ucsd.edu/cruise/33RR20160208');
ok('match keeps an R2R id or a DOI and drops a disagreement',
 api.match('MGL2605','10.7284/911491').expocode==='33H320260511'
 &&api.match('MGL2605','').expocode==='33H320260511'
 &&api.match('NO-SUCH','10.7284/911491').expocode==='33H320260511'
 &&api.match('MGL2605','10.7284/910510')===null
 &&api.match('RR2602','10.7284/911452')===null
 &&api.dateNote(api.match('MGL2605','10.7284/911491'))==='CCHDO lists 2026-05-11 to 2026-07-05. This row uses the R2R dates.');

const dup=h('td');
dup.append(h('a',{href:'https://osprey.bco-dmo.org/dataset/1'},'BCO-DMO'),h('br'),h('a',{href:'https://cchdo.ucsd.edu/cruise/320620170703'},'CCHDO'));
ok('attach keeps the other repository link and uses one CCHDO cruise page',
 api.attach(dup,'NBP1706')===true
 &&dup.querySelectorAll('a').map(a=>a.textContent).join('|')==='BCO-DMO|CCHDO hydrographic data'
 &&dup.querySelector('[data-cchdo-cruise]').getAttribute('href')==='https://cchdo.ucsd.edu/cruise/320620170703'
 &&dup.querySelector('[data-cchdo-cruise]').getAttribute('target')==='_blank'
 &&dup.querySelector('[data-cchdo-cruise]').getAttribute('rel')==='noopener');
const same=h('td');
api.attach(same,'MGL2402');
ok('a cruise whose dates agree has no date note',!/CCHDO lists/.test(same.textContent)&&same.querySelector('[data-cchdo-dates]')==null);
const diff=h('td');
api.attach(diff,'MGL2605');
ok('a cruise whose dates differ keeps the R2R row and names the CCHDO dates',
 /CCHDO lists 2026-05-11 to 2026-07-05\. This row uses the R2R dates\./.test(diff.textContent));
const endDiff=h('td');
api.attach(endDiff,'TN390');
ok('TN390 names the CCHDO end date',/CCHDO lists 2021-04-20 to 2021-05-16/.test(endDiff.textContent));
ok('an unmatched cruise draws no link',api.attach(h('td'),'RR2602')===false);
const cite=api.creditNode();
const citeText=api.fillCredit(cite,['RR1603','RR2602','MGL2402']);
ok('credit names CCHDO and CC0',
 citeText==='Hydrographic data: CCHDO (CC0). Checked 2026-12-15.'&&cite.hidden===false
 &&cite.querySelector('a').getAttribute('href')==='https://cchdo.ucsd.edu/'
 &&cite.querySelector('a').getAttribute('target')==='_blank');
ctx.window.RV_CCHDO_LINKS.links.push({
 r2r_id:'CCBYTEST',expocode:'EXCC',url:'https://cchdo.ucsd.edu/cruise/EXCC',license:'CC BY 4.0',
 checked:'2026-12-15',r2r_start:'2020-07-01',r2r_end:'2020-07-02',cchdo_start:'2020-07-01',cchdo_end:'2020-07-02'
});
const mixed=api.creditNode();
ok('a cruise license other than CC0 is named',
 api.fillCredit(mixed,['MGL2402','CCBYTEST'])==='Hydrographic data: CCHDO (CC0, CC BY 4.0). Checked 2026-12-15.');
const byCell=h('td');
api.attach(byCell,'CCBYTEST');
ok('the cruise cell shows that license',byCell.querySelector('[data-cchdo-license]').getAttribute('data-cchdo-license')==='CC BY 4.0'&&/CC BY 4.0/.test(byCell.textContent));
ctx.window.RV_CCHDO_LINKS.links.pop();

if(process.env.BASE){
 const {start}=await import('./lib.mjs');
 const ui=await start({base:process.env.BASE});
 const plain=`el=>{if(!el)return '';const c=el.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove());return c.textContent.trim()}`;
 await ui.nav('/vessel.html?id=MV-0893',400);
 const rev=await ui.waitEv(`(()=>{
  const row=id=>{const a=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(x=>(x.getAttribute('href')||'').endsWith('/'+id));return a&&a.closest('tr')};
  const cell=id=>{const tr=row(id);if(!tr)return null;const tds=[...tr.querySelectorAll('td.rv-r2r-link')];return tds[tds.length-1]||null};
  const plain=${plain};
  const a1603=cell('RR1603');
  const cite=document.querySelector('#r2r-cr [data-cchdo-cite]');
  if(!a1603||!cite||cite.hidden)return null;
  const links=[...a1603.querySelectorAll('a')].map(a=>({t:plain(a),h:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel')}));
  const row2602=row('RR2602');
  const id2602=row2602&&[...row2602.querySelectorAll('a.fw-semibold')].find(a=>(a.getAttribute('href')||'').includes('/RR2602'));
  const cchdo2602=cell('RR2602');
  return {links,bare:links.some(a=>a.t==='CCHDO'),cite:plain(cite),map:!!document.querySelector('[data-cchdo-layer],.cchdo-track'),
   rr2602:id2602&&id2602.getAttribute('href'),catalog:row2602&&row2602.getAttribute('data-catalog'),
   cchdo2602:cchdo2602?cchdo2602.querySelectorAll('[data-cchdo-link]').length:-1};
 })()`,{timeout:40000});
 ok('Revelle RR1603 shows one CCHDO hydrographic data link and RR2602 has the R2R page without a CCHDO link',
  rev&&!rev.__err&&rev.links.length===1&&rev.links[0].t==='CCHDO hydrographic data'
  &&rev.links[0].h==='https://cchdo.ucsd.edu/cruise/33RR20160208'
  &&rev.links[0].target==='_blank'&&rev.links[0].rel==='noopener'&&rev.bare===false
  &&rev.rr2602==='https://www.rvdata.us/search/cruise/RR2602'&&rev.catalog==='1'&&rev.cchdo2602===0
  &&rev.cite==='Hydrographic data: CCHDO (CC0). Checked 2026-12-15.'&&rev.map===false,
  JSON.stringify(rev));

 await ui.nav('/vessel.html?id=MV-0677',400);
 const palmer=await ui.waitEv(`(()=>{
  const a=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(x=>(x.getAttribute('href')||'').endsWith('/NBP1706'));
  if(!a)return null;
  const tr=a.closest('tr');
  const tds=[...tr.querySelectorAll('td.rv-r2r-link')];
  const cell=tds[tds.length-1];
  const plain=${plain};
  const links=[...cell.querySelectorAll('a')].map(el=>({t:plain(el),h:el.getAttribute('href'),target:el.getAttribute('target'),rel:el.getAttribute('rel')}));
  return {links};
 })()`,{timeout:25000});
 ok('Palmer NBP1706 keeps BCO-DMO and one CCHDO cruise page',
  palmer&&!palmer.__err&&palmer.links.map(a=>a.t).join('|')==='BCO-DMO|CCHDO hydrographic data'
  &&palmer.links[1].h==='https://cchdo.ucsd.edu/cruise/320620170703'
  &&palmer.links.every(a=>a.target==='_blank'&&(a.rel||'').includes('noopener')),
  JSON.stringify(palmer));

 await ui.nav('/vessel.html?id=MV-0600',400);
 const langseth=await ui.waitEv(`(()=>{
  const row=id=>{const a=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(x=>(x.getAttribute('href')||'').endsWith('/'+id));return a&&a.closest('tr')};
  const plain=${plain};
  const note=tr=>plain(tr&&tr.querySelector('[data-cchdo-dates]'));
  const a2402=row('MGL2402'),a2605=row('MGL2605');
  if(!a2402||!a2605)return null;
  return {same:note(a2402),diff:note(a2605)};
 })()`,{timeout:25000});
 ok('Langseth shows the CCHDO date only where it differs',
  langseth&&!langseth.__err&&langseth.same===''&&langseth.diff==='CCHDO lists 2026-05-11 to 2026-07-05. This row uses the R2R dates.',
  JSON.stringify(langseth));

 await ui.nav('/vessel.html?id=MV-1063',400);
 const thompson=await ui.waitEv(`(()=>{
  const a=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(x=>(x.getAttribute('href')||'').endsWith('/TN390'));
  if(!a)return null;
  const plain=${plain};
  return {note:plain(a.closest('tr').querySelector('[data-cchdo-dates]'))};
 })()`,{timeout:25000});
 ok('Thompson TN390 shows the CCHDO end date',
  thompson&&!thompson.__err&&thompson.note==='CCHDO lists 2021-04-20 to 2021-05-16. This row uses the R2R dates.',
  JSON.stringify(thompson));

 const hiddenYear=await ui.ev(`(()=>{
  const sel=document.getElementById('r2rlinkyr')||document.getElementById('r2ryr');
  if(!sel)return {missing:true};
  const year=[...sel.options].map(o=>o.value).find(v=>/^\\d{4}$/.test(v)&&v!=='2021'&&v!=='2024'&&v!=='2025');
  if(!year)return {year:''};
  sel.value=year;
  sel.dispatchEvent(new Event('input',{bubbles:true}));
  const cite=document.querySelector('#r2r-cr [data-cchdo-cite]');
  const links=document.querySelectorAll('#r2r-cr [data-cchdo-link]').length;
  return {year,hidden:cite?cite.hidden:null,links};
 })()`);
 ok('a year with no matched cruise hides the CCHDO credit',
  hiddenYear&&hiddenYear.year&&hiddenYear.hidden===true&&hiddenYear.links===0,
  JSON.stringify(hiddenYear));

 await ui.nav('/vessel.html?id=MV-0112',400);
 const atl=await ui.waitEv(`(()=>{
  const h=document.getElementById('r2rcr-h');
  if(!h)return null;
  const cite=document.querySelector('#r2r-cr [data-cchdo-cite]');
  return {links:document.querySelectorAll('#r2r-cr [data-cchdo-link]').length,hidden:cite?cite.hidden:null,text:(cite&&cite.textContent)||''};
 })()`,{timeout:25000});
 ok('a ship with no GO-SHIP match shows no CCHDO link',
  atl&&!atl.__err&&atl.links===0&&atl.hidden===true&&atl.text.trim()==='',
  JSON.stringify(atl));
 ui.close();
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('cchdo_links_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
