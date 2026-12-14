import {fileURLToPath as __f2p} from 'node:url';
import fs from 'node:fs';
import vm from 'node:vm';
import { start } from './lib.mjs';
const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8841/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

const adcp=JSON.parse(fs.readFileSync(__ROOT+'data/adcp_cruises.json','utf8'));
const js=fs.readFileSync(__ROOT+'data/adcp_cruises.js','utf8');
const ctx={window:{}};
vm.runInNewContext(js,ctx);
const fromJs=ctx.window.RV_ADCP_CRUISES;
const blob=JSON.stringify(adcp);
const C=adcp.cruises||{};
let bad=0,jas=0,r2r=0,served=0,unserved=0;
for(const [id,rec] of Object.entries(C)){
  if(id!==id.toLowerCase()||/:/.test(id)||/_leg\d+$/.test(id))bad++;
  if(rec.jasadcp_url){
    jas++;
    if(!Array.isArray(rec.sac_ids)||!Array.isArray(rec.sonar)||rec.sac_ids.length!==rec.sonar.length||rec.sac_ids.length!==rec.jasadcp_url.length)bad++;
    rec.jasadcp_url.forEach((u,i)=>{
      if(!/^https:\/\/uhslc\.soest\.hawaii\.edu\/sadcp\/DATABASE\/\d+\.html$/.test(u))bad++;
      if(!u.endsWith('/'+rec.sac_ids[i]+'.html'))bad++;
    });
  }
  if(rec.r2r_url){
    r2r++;
    if(rec.served===true){served++;if(!/^https:\/\/service\.rvdata\.us\/data\/cruise\//.test(rec.r2r_url))bad++}
    else if(rec.served===false){unserved++;if(!/^https:\/\/www\.rvdata\.us\/search\/cruise\//.test(rec.r2r_url)||/fileset/.test(rec.r2r_url))bad++}
    else bad++;
  }
  if(!rec.jasadcp_url&&!rec.r2r_url)bad++;
}
ok('adcp_cruises.json matches the js binding, joins only normalized ids, and keeps fileset URLs off unserved cruises',
  adcp.as_of==='2026-12-04'&&adcp.doi==='10.25921/g961-ya97'&&adcp.r2r_format_id===100036
  &&adcp.citation==='JASADCP data: Caldwell, Firing, Hummon (2001), NCEI DOI 10.25921/g961-ya97, CC0.'
  &&JSON.stringify(fromJs)===JSON.stringify(adcp)&&bad===0
  &&!blob.includes('\u2014')&&!blob.includes('\u2013')
  &&jas===1744&&r2r===4498&&served===29&&unserved===4469
  &&!/codas|javascript:/i.test(JSON.stringify(C))
  &&C['at21-04'].sonar.join()==='OS75BB,OS75NB,WH300'
  &&C['at21-04'].sac_ids.join()==='02352,02353,02354'
  &&C['at21-04'].served===false&&C['at21-04'].r2r_url==='https://www.rvdata.us/search/cruise/AT21-04'
  &&C['hrs2601'].served===true&&C['hrs2601'].r2r_url==='https://service.rvdata.us/data/cruise/HRS2601/fileset/171620'
  &&!C['hrs2601'].jasadcp_url
  &&C['hly1701'].sonar.join()==='OS150NB,OS75NB'&&C['hly1701'].sac_ids.join()==='02336,02337'
  &&!C['rb0901']&&!(C['at21-05'].sac_ids||[]).includes('02352'),
  {jas,r2r,served,unserved,bad,n:Object.keys(C).length});

const row=`(id)=>{
  const plain=el=>{if(!el)return '';const c=el.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove());return c.textContent};
  const a=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(x=>{const h=x.getAttribute('href')||'';return h.endsWith('/'+id)||h.endsWith('/'+encodeURIComponent(id))});
  if(!a)return null;
  const td=a.closest('td');
  const links=[...td.querySelectorAll('a[data-adcp-cruise]')].map(el=>({t:plain(el),h:el.getAttribute('href'),target:el.getAttribute('target'),rel:el.getAttribute('rel'),imgs:el.querySelectorAll('img,script').length}));
  const cite=document.querySelector('#r2r-cr [data-adcp-cite]');
  const doi=cite&&cite.querySelector('a');
  return {links,cite:plain(cite),hidden:cite?cite.hidden:null,doi:doi&&doi.getAttribute('href'),doiTarget:doi&&doi.getAttribute('target'),doiRel:doi&&doi.getAttribute('rel'),dash:/[\\u2014\\u2013]/.test(plain(cite))};
}`;

await viewport(1280,900,false);
await nav('vessel.html?id=MV-0112',2000);
let s=await t.waitEv(`(()=>{const r=${row};const x=r('AT21-04');if(!x||x.links.length<4)return null;return x})()`,{timeout:25000});
ok('Atlantis AT21-04 lists three JASADCP sonars, then the unserved UHDAS cruise page, with the citation',
  s&&s.links.map(l=>l.t).join('|')==='ADCP (JASADCP OS75BB)|ADCP (JASADCP OS75NB)|ADCP (JASADCP WH300)|UHDAS raw (R2R)'
  &&s.links[0].h==='https://uhslc.soest.hawaii.edu/sadcp/DATABASE/02352.html'
  &&s.links[2].h==='https://uhslc.soest.hawaii.edu/sadcp/DATABASE/02354.html'
  &&s.links[3].h==='https://www.rvdata.us/search/cruise/AT21-04'
  &&s.links.every(l=>l.target==='_blank'&&l.rel==='noopener'&&l.imgs===0)
  &&s.cite==='JASADCP data: Caldwell, Firing, Hummon (2001), NCEI DOI 10.25921/g961-ya97, CC0.'
  &&s.hidden===false&&s.doi==='https://doi.org/10.25921/g961-ya97'&&s.doiTarget==='_blank'&&s.doiRel==='noopener'&&s.dash===false,
  s);
const atRow=await ev(`(()=>{const a=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(x=>(x.getAttribute('href')||'').endsWith('/AT21-04'));if(a&&a.scrollIntoView)a.scrollIntoView({block:'center'});return !!a})()`);
ok('AT21-04 row is on the cruise table',atRow===true,atRow);
await shot('adcp-cruise-atlantis-at21-04.png');

await nav('vessel.html?id=MV-0423',2000);
s=await t.waitEv(`(()=>{const r=${row};const x=r('HRS2601');if(!x||!x.links.length)return null;return x})()`,{timeout:20000});
ok('Hugh R. Sharp HRS2601 links the served UHDAS fileset and does not call it a download',
  s&&s.links.length===1&&s.links[0].t==='UHDAS raw (R2R)'
  &&s.links[0].h==='https://service.rvdata.us/data/cruise/HRS2601/fileset/171620'
  &&s.links[0].target==='_blank'&&s.links[0].rel==='noopener'
  &&!/download/i.test(s.links[0].t),
  s);
const hrs=await ev(`(()=>{const r=${row};return r('HRS1414')})()`);
ok('Hugh R. Sharp HRS1414 is JASADCP WH600 with no UHDAS link',
  hrs&&hrs.links.length===1&&hrs.links[0].t==='ADCP (JASADCP WH600)'
  &&hrs.links[0].h==='https://uhslc.soest.hawaii.edu/sadcp/DATABASE/02128.html',
  hrs);

await nav('vessel.html?id=MV-0894',2000);
s=await t.waitEv(`(()=>{const r=${row};const x=r('RB0801');if(!x||x.links.length<2)return null;return x})()`,{timeout:20000});
ok('Ronald H. Brown RB0801 has JASADCP links and no forced R2R UHDAS link',
  s&&s.links.map(l=>l.t).join('|')==='ADCP (JASADCP OS75BB)|ADCP (JASADCP OS75NB)'
  &&s.links.every(l=>l.h.startsWith('https://uhslc.soest.hawaii.edu/sadcp/DATABASE/')),
  s);
const miss=await ev(`(()=>{const r=${row};const x=r('RB0901');return x?x.links.map(l=>l.t):null})()`);
ok('RB0901 is not joined to the inventory cell that also names AB0904',miss&&miss.length===0,miss);

const xss=await ev(`(()=>{
  window.__pwn=0;
  RV_ADCP_CRUISES.cruises['xss-test']={
    sac_ids:['00001'],
    sonar:['<img src=x onerror="window.__pwn=1">'],
    jasadcp_url:['https://uhslc.soest.hawaii.edu/sadcp/DATABASE/00001.html'],
    r2r_url:'javascript:alert(2)',
    served:false
  };
  const box=RV_ADCP_CRUISE.box(['XSS-TEST_leg2','XSS-TEST:OS75NB','XSS-TESTX']);
  const cite=RV_ADCP_CRUISE.citation();
  return {
    pwn:window.__pwn,
    norm:RV_ADCP_CRUISE.normCruiseId('HLY1701_leg2:OS150NB'),
    other:RV_ADCP_CRUISE.normCruiseId('AT21-04')!==RV_ADCP_CRUISE.normCruiseId('AT21-05'),
    box:box?{html:box.innerHTML.includes('<img')||box.innerHTML.includes('<script'),text:box.textContent,n:box.querySelectorAll('a').length,hrefs:[...box.querySelectorAll('a')].map(a=>a.getAttribute('href'))}:null,
    cite:cite.textContent
  };
})()`);
ok('a hostile sonar and javascript URL stay text, and _leg plus sonar still match',
  xss&&xss.pwn===0&&xss.norm==='hly1701'&&xss.other===true
  &&xss.box&&xss.box.html===false&&xss.box.n===1
  &&xss.box.hrefs[0]==='https://uhslc.soest.hawaii.edu/sadcp/DATABASE/00001.html'
  &&xss.box.text.includes('<img src=x onerror="window.__pwn=1">')
  &&xss.cite==='JASADCP data: Caldwell, Firing, Hummon (2001), NCEI DOI 10.25921/g961-ya97, CC0.',
  xss);

await nav('map_classic.html?tracks=on',1500);
const recent=await t.waitEv(`(()=>{
  const box=document.getElementById('trk-recent');
  if(!box||box.hidden)return null;
  const text=box.innerText||'';
  if(!/Hugh R\\. Sharp/.test(text)||!/Atlantis/.test(text))return null;
  const plain=el=>{const c=el.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove());return c.textContent};
  const uh=[...box.querySelectorAll('a[data-adcp-cruise="r2r"]')].map(a=>({t:plain(a),h:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel')}));
  if(uh.length<2)return null;
  const ox=[...box.querySelectorAll('li')].find(li=>/Okeanos Explorer/.test(li.textContent));
  return {uh,oxHas:ox?/UHDAS/.test(ox.textContent):null};
})()`,{timeout:40000});
ok('map recent cruises add UHDAS raw links beside R2R and leave Okeanos without one',
  recent&&recent.uh.length>=2&&recent.uh.every(l=>l.t==='UHDAS raw (R2R)'&&l.target==='_blank'&&l.rel==='noopener'
    &&(l.h.startsWith('https://www.rvdata.us/search/cruise/')||l.h.startsWith('https://service.rvdata.us/data/cruise/')))
  &&recent.oxHas===false,
  recent);

t.close();
process.exit(t.done('adcp_cruises_test')?1:0);
