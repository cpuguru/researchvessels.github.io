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

const adcp=JSON.parse(fs.readFileSync(__ROOT+'data/adcp.json','utf8'));
const vessels=JSON.parse(fs.readFileSync(__ROOT+'data/vessels.json','utf8'));
const ids=new Set(vessels.map(v=>v&&v.id));
const js=fs.readFileSync(__ROOT+'data/adcp.js','utf8');
const ctx={window:{}};
vm.runInNewContext(js,ctx);
const fromJs=ctx.window.RV_ADCP;
const SRC='https://currents.soest.hawaii.edu/uhdas_fromships_static.html';
const JAS='https://uhslc.soest.hawaii.edu/sadcp/';
const R2R='https://www.rvdata.us/';
const ACQ=new Set(['UHDAS','VmDas','TRANSECT','mixed','unknown']);
const PROC=new Set(['CODAS','CASCADE','OSADCP','other','unknown']);
const LIST=new Set(['yes','no','unknown']);
const names=new Map(vessels.filter(Boolean).map(v=>[v.id,v.name]));
const phase1=new Set(Object.entries(adcp.vessels).filter(([,r])=>r.fleet==='UNOLS'||r.fleet==='NOAA'||r.fleet==='US academic').map(([id])=>id));
const blob=JSON.stringify(adcp);
let bad=0;
const problems=[];
for(const [id,rec] of Object.entries(adcp.vessels||{})){
  if(!ids.has(id)||rec.vessel_id!==id){bad++;problems.push('id '+id)}
  if(id!=='MV-0874'&&names.get(id)!==rec.vessel){bad++;problems.push('name '+id+' '+rec.vessel)}
  if(rec.as_of!=='2026-12-03'){bad++;problems.push('asof '+id)}
  if(rec.uhdas!=='yes'&&rec.uhdas!=='no'){bad++;problems.push('uhdas '+id)}
  if(!Array.isArray(rec.adcp_models)){bad++;problems.push('models '+id)}
  for(const m of rec.adcp_models||[]){
    if(typeof m==='string'){if(!m||m.includes('(')){bad++;problems.push('model '+id)}}
    else if(!m||m.secondary!==true||typeof m.model!=='string'||!m.model){bad++;problems.push('modelobj '+id)}
  }
  if(!ACQ.has(rec.adcp_acquisition)||!PROC.has(rec.adcp_processing)||!LIST.has(rec.uhdas_on_uh_list)){bad++;problems.push('vocab '+id)}
  if(rec.uhdas!==rec.uhdas_on_uh_list){bad++;problems.push('list '+id)}
  if(!Array.isArray(rec.source_urls)||!rec.source_urls.includes(rec.source_url)||!/^https:\/\//.test(rec.source_url||'')){bad++;problems.push('src '+id)}
  if(!Array.isArray(rec.adcp_data_portals)){bad++;problems.push('portals '+id)}
  for(const p of rec.adcp_data_portals||[]){
    if(!p||typeof p.name!=='string'||!p.name||typeof p.url!=='string'||!/^https:\/\//.test(p.url)||typeof p.what!=='string'||!p.what){bad++;problems.push('portal '+id)}
  }
  if(rec.adcp_processing_by!=null&&(typeof rec.adcp_processing_by!=='string'||!rec.adcp_processing_by)){bad++;problems.push('by '+id)}
  if(rec.historical===true){if(typeof rec.historical_text!=='string'||!rec.historical_text){bad++;problems.push('hist '+id)}}
  else if(rec.historical!=null){bad++;problems.push('histflag '+id)}
  if(phase1.has(id)){
    if(rec.source_url!==SRC){bad++;problems.push('p1src '+id)}
    if(rec.uhdas==='no'&&rec.adcp_models.length){bad++;problems.push('p1empty '+id)}
    if(rec.uhdas==='yes'&&!rec.adcp_models.length){bad++;problems.push('p1models '+id)}
    if(rec.uhdas==='yes'&&(rec.adcp_acquisition!=='UHDAS'||rec.adcp_processing!=='CODAS'||rec.adcp_processing_by!=='UH Currents Group (monitored)')){bad++;problems.push('p1uh '+id)}
    if(rec.uhdas==='no'&&(rec.adcp_acquisition!=='unknown'||rec.adcp_processing!=='unknown'||rec.adcp_data_portals.length||rec.adcp_processing_by)){bad++;problems.push('p1no '+id)}
    const portalNames=(rec.adcp_data_portals||[]).map(p=>p.name).join();
    if(rec.uhdas==='yes'&&rec.fleet==='NOAA'&&portalNames!=='JASADCP'){bad++;problems.push('noaa '+id)}
    if(rec.uhdas==='yes'&&rec.fleet!=='NOAA'&&portalNames!=='JASADCP,R2R'){bad++;problems.push('acad '+id)}
    if(rec.uhdas==='yes'&&rec.fleet==='NOAA'&&rec.source_urls.join()!==[SRC,JAS].join()){bad++;problems.push('noaa src '+id)}
    if(rec.uhdas==='yes'&&rec.fleet!=='NOAA'&&rec.source_urls.join()!==[SRC,JAS,R2R].join()){bad++;problems.push('acad src '+id)}
  }
}
const sec=id=>((adcp.vessels[id]||{}).adcp_models||[]).filter(m=>m&&m.secondary).map(m=>m.model);
const hist=Object.entries(adcp.vessels).filter(([,r])=>r.historical===true).map(([id])=>id).sort().join();
const skipped=['MV-1004','MV-0623','MV-0545','MV-1052','MV-0046','MV-0401','MV-0999'];
ok('adcp.json matches adcp.js and only lists real vessel ids',
  adcp.as_of==='2026-12-03'&&adcp.source_url===SRC
  &&Object.keys(adcp.vessels).length===62&&phase1.size===33&&bad===0
  &&JSON.stringify(fromJs)===JSON.stringify(adcp)
  &&!blob.includes('\u2014')&&!blob.includes('\u2013')
  &&sec('MV-0893').join()==='OS75'&&sec('MV-0923').join()==='WH300'&&sec('MV-0988').join()==='OS75'
  &&adcp.vessels['MV-0423'].adcp_models.join()==='WH300'
  &&adcp.vessels['MV-0112'].adcp_models.join()==='WH300,OS75'
  &&adcp.vessels['MV-0310'].adcp_models.length===0&&adcp.vessels['MV-0310'].uhdas==='no'
  &&adcp.vessels['MV-0310'].adcp_acquisition==='unknown'&&adcp.vessels['MV-0310'].adcp_processing==='unknown'
  &&adcp.vessels['MV-0874'].vessel.includes('University of Washington')
  &&!adcp.vessels['MV-0873']
  &&hist==='MV-0311,MV-0334,MV-0538,MV-0562,MV-1005'
  &&skipped.every(id=>!adcp.vessels[id])
  &&!Object.values(adcp.vessels).some(r=>/Attenborough|METEOR IV|L'Europe|Solander/.test(r.vessel||''))
  &&adcp.vessels['MV-0437'].adcp_acquisition==='UHDAS'&&adcp.vessels['MV-0437'].uhdas_on_uh_list==='no'
  &&adcp.vessels['MV-0437'].adcp_processing==='CODAS'&&adcp.vessels['MV-0437'].adcp_processing_by==='CSIRO NCMI DAP'
  &&adcp.vessels['MV-0437'].adcp_models.length===0
  &&adcp.vessels['MV-0544'].adcp_acquisition==='VmDas'&&adcp.vessels['MV-0544'].adcp_processing==='CASCADE'
  &&adcp.vessels['MV-0544'].adcp_processing_by==='SISMER'&&adcp.vessels['MV-0544'].adcp_models.length===0
  &&adcp.vessels['MV-0562'].adcp_models.join()==='BB150'&&adcp.vessels['MV-0562'].historical===true
  &&adcp.vessels['MV-0190'].adcp_models.join()==='OS75'&&adcp.vessels['MV-0190'].adcp_processing==='unknown'
  &&adcp.vessels['MV-0190'].adcp_data_portals.length===0&&adcp.vessels['MV-0190'].uhdas_on_uh_list==='yes'
  &&adcp.vessels['MV-0312'].adcp_acquisition==='UHDAS'&&adcp.vessels['MV-0312'].uhdas_on_uh_list==='no'
  &&adcp.vessels['MV-0632'].adcp_processing==='other'&&adcp.vessels['MV-0632'].adcp_processing_by==='JAMSTEC DMO'
  &&adcp.vessels['MV-0056'].adcp_acquisition==='VmDas'&&adcp.vessels['MV-0056'].adcp_processing==='CODAS'
  &&adcp.vessels['MV-0334'].adcp_acquisition==='unknown'&&adcp.vessels['MV-0334'].adcp_processing==='unknown'
  &&adcp.vessels['MV-1005'].adcp_processing==='unknown'&&adcp.vessels['MV-1424'].uhdas_on_uh_list==='yes'
  &&adcp.vessels['MV-0458'].adcp_acquisition==='UHDAS'&&/VmDas/.test(adcp.vessels['MV-0458'].notes)
  &&adcp.vessels['MV-1003'].vessel==='Sonne'&&!adcp.vessels['MV-1004'],
  {n:Object.keys(adcp.vessels).length,bad,problems,phase1:phase1.size,hist});

const read=`()=>{
  const box=document.getElementById('eq-adcp');
  if(!box)return {absent:true,menu:[...document.querySelectorAll('#rv-pagemenu a')].map(a=>a.textContent)};
  const clean=s=>String(s||'').replace(/ \\(opens in a new tab\\)/g,'');
  const textOf=sel=>clean((box.querySelector(sel)||{}).textContent||'');
  const a=box.querySelector('[data-adcp="source"] a');
  const links=[...box.querySelectorAll('a')].map(x=>({href:x.getAttribute('href'),target:x.getAttribute('target'),rel:x.getAttribute('rel'),text:clean(x.textContent)}));
  return {
    absent:false,
    models:textOf('[data-adcp="models"]'),
    acq:textOf('[data-adcp="acquisition"]'),
    notes:textOf('[data-adcp="notes"]'),
    proc:textOf('[data-adcp="processing"]'),
    data:textOf('[data-adcp="data"]'),
    hist:textOf('[data-adcp="historical"]'),
    uh:textOf('[data-adcp="uh-list"]')+' '+textOf('[data-adcp="uh-table"]'),
    href:a&&a.getAttribute('href'),
    target:a&&a.getAttribute('target'),
    rel:a&&a.getAttribute('rel'),
    text:box.textContent||'',
    imgs:box.querySelectorAll('img,script').length,
    dash:(box.textContent||'').includes('\\u2014')||(box.textContent||'').includes('\\u2013'),
    menu:[...document.querySelectorAll('#rv-pagemenu a')].map(a=>a.textContent),
    links
  };
}`;

await viewport(1280,900,false);
await nav('vessel.html?id=MV-0423',2500);
let s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.models)throw new Error('adcp not ready');return x})()`);
ok('Hugh R. Sharp shows WH300, UHDAS, and a new-tab source, with the 600 kHz note off the model line',
  s&&s.models==='Hull ADCP: WH300'&&s.acq==='Acquisition: UHDAS'
  &&s.proc==='Processing: CODAS, by UH Currents Group (monitored)'
  &&s.data==='Data: JASADCP, R2R'
  &&s.href===SRC&&s.target==='_blank'&&/noopener/.test(s.rel||'')&&!/noreferrer/.test(s.rel||'')
  &&s.links.every(L=>L.target==='_blank'&&/noopener/.test(L.rel||'')&&!/noreferrer/.test(L.rel||''))
  &&/as of 2026-12-03/.test(s.text)&&/600 kHz/.test(s.notes)&&!/600 kHz/.test(s.models)
  &&s.imgs===0&&s.dash===false&&s.menu.includes('Equipment')&&!s.hist,
  s);
await shot('adcp-hugh-sharp.png');

await nav('vessel.html?id=MV-0893',2500);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.models)throw new Error('revelle not ready');return x})()`);
ok('Roger Revelle keeps the UH secondary OS75 in parentheses and leaves R2R history in the notes',
  s&&s.models==='Hull ADCP: OS150, (OS75)'&&s.acq==='Acquisition: UHDAS'
  &&/secondary or intermittent/.test(s.notes)&&!/R2R/.test(s.models)&&!/OS-150/.test(s.models),
  s);

await nav('vessel.html?id=MV-0112',2200);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.models)throw new Error('atlantis not ready');return x})()`);
ok('Atlantis primary line is the UH pair, and the R2R OS-150 stays in the notes',
  s&&s.models==='Hull ADCP: WH300, OS75'&&!/OS-150|OS-38|VM-150/.test(s.models)
  &&/OS-150/.test(s.notes)&&s.acq==='Acquisition: UHDAS',
  s);

await nav('vessel.html?id=MV-0310',2200);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.models)throw new Error('fairweather not ready');return x})()`);
ok('Fairweather is Unknown, acquisition unknown, and not on the public UHDAS list',
  s&&s.models==='Hull ADCP: Unknown'&&s.acq==='Acquisition: unknown'
  &&s.proc==='Processing: unknown'&&s.data==='Data: not confirmed'
  &&/Not on the public UHDAS list/.test(s.uh)&&!/UHDAS/.test(s.acq)
  &&s.href===SRC&&/OMAO/.test(s.notes)&&s.menu.includes('Equipment'),
  s);
await shot('adcp-fairweather.png');

await nav('vessel.html?id=MV-0873',2000);
s=await ev(`(${read})()`);
ok('MBARI Rachel Carson has no hull ADCP block',s&&s.absent===true&&!/Hull ADCP/.test((s.menu||[]).join()),s);

await nav('vessel.html?id=MV-1077',2000);
s=await ev(`(${read})()`);
ok('a ship absent from the UH list shows no hull ADCP block',s&&s.absent===true,s);

await nav('vessel.html?id=MV-0874',2000);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.models)throw new Error('uw rachel not ready');return x})()`);
ok('University of Washington Rachel Carson shows WH300 and UHDAS even without an R2R list',
  s&&s.models==='Hull ADCP: WH300'&&s.acq==='Acquisition: UHDAS'&&/MV-0873/.test(s.notes)&&s.menu.includes('Equipment'),
  s);

const xss=await ev(`(()=>{
  window.__pwn=0;
  RV_ADCP.vessels['MV-0874']={
    adcp_models:['<img src=x onerror="window.__pwn=1">',{model:'<b>m</b>',secondary:true}],
    uhdas:'yes',source_url:'javascript:alert(1)',as_of:'2026-12-03',notes:'<script>no</script>'
  };
  RV_EQ.renderPublic('MV-0874', RV.byId()['MV-0874'], document.getElementById('r2r-eq'), {});
  const box=document.getElementById('eq-adcp');
  return {
    pwn:window.__pwn,
    imgs:box.querySelectorAll('img,script').length,
    text:box.textContent.includes('<img')&&box.textContent.includes('<script>')&&box.textContent.includes('(<b>m</b>)'),
    html:box.innerHTML.includes('<img')||box.innerHTML.includes('<script'),
    link:!!box.querySelector('a')
  };
})()`);
ok('hostile model, note, and javascript URL render as text with no link',
  xss&&xss.pwn===0&&xss.imgs===0&&xss.text===true&&xss.html===false&&xss.link===false,xss);

const xss2=await ev(`(()=>{
  window.__pwn=0;
  RV_ADCP.vessels['MV-0874']={
    adcp_models:[],uhdas:'no',uhdas_on_uh_list:'no',fleet:'France',
    adcp_acquisition:'VmDas',adcp_processing:'other',
    adcp_processing_by:'<img src=x onerror="window.__pwn=1">',
    adcp_data_portals:[{name:'<script>no</script>',url:'javascript:alert(1)',what:'<b>x</b>'}],
    historical:true,historical_text:'<i>past</i>',
    source_url:'javascript:alert(2)',source_name:'<b>src</b>',
    as_of:'2026-12-03',notes:'<script>no</script>'
  };
  RV_EQ.renderPublic('MV-0874', RV.byId()['MV-0874'], document.getElementById('r2r-eq'), {});
  const box=document.getElementById('eq-adcp');
  const acq=box.querySelector('[data-adcp="acquisition"]').textContent;
  const proc=box.querySelector('[data-adcp="processing"]').textContent;
  return {
    pwn:window.__pwn,
    imgs:box.querySelectorAll('img,script,b,i').length,
    html:box.innerHTML.includes('<img')||box.innerHTML.includes('<script')||box.innerHTML.includes('<b>')||box.innerHTML.includes('<i>'),
    text:box.textContent.includes('<img')&&box.textContent.includes('<script>')&&box.textContent.includes('<i>past</i>'),
    link:!!box.querySelector('a'),
    acq,proc
  };
})()`);
ok('hostile processing, portal, and historical text render as text with no link',
  xss2&&xss2.pwn===0&&xss2.imgs===0&&xss2.html===false&&xss2.text===true&&xss2.link===false
  &&xss2.acq==='Acquisition: VmDas'&&xss2.proc==='Processing: other, by <img src=x onerror="window.__pwn=1">',xss2);

await nav('vessel.html?id=MV-0437',2500);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(x.absent||!x.proc)throw new Error('investigator not ready');return x})()`);
ok('Investigator shows UHDAS and CODAS by CSIRO, with no Unknown hull line',
  s&&s.models===''&&!/Hull ADCP: Unknown/.test(s.text)&&!/Not on the public UHDAS list/.test(s.text)
  &&s.acq==='Acquisition: UHDAS not on the UH static installation table'
  &&s.proc==='Processing: CODAS, by CSIRO NCMI DAP'
  &&s.data==='Data: CSIRO Data Trawler'&&!s.hist
  &&s.links.some(L=>L.href==='https://www.marine.csiro.au/data/trawler/overview.cfm?data_type=adcp'&&L.target==='_blank'&&/noopener/.test(L.rel||'')&&!/noreferrer/.test(L.rel||''))
  &&s.dash===false&&s.menu.includes('Equipment'),
  s);
await shot('adcp-investigator.png');

await nav('vessel.html?id=MV-0544',2500);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(x.absent||!x.proc)throw new Error('atalante not ready');return x})()`);
ok("L'Atalante shows VmDas, CASCADE by SISMER, and SISMER plus SeaDataNet links",
  s&&s.models===''&&!/Hull ADCP: Unknown/.test(s.text)
  &&s.acq==='Acquisition: VmDas'&&/Not on the public UHDAS list/.test(s.uh)
  &&s.proc==='Processing: CASCADE, by SISMER'
  &&s.data==='Data: SISMER campagnes, SeaDataNet'&&!s.hist
  &&s.links.filter(L=>L.text==='SISMER campagnes'||L.text==='SeaDataNet').every(L=>L.target==='_blank'&&/noopener/.test(L.rel||''))
  &&s.dash===false,
  s);
await shot('adcp-atalante.png');

await nav('vessel.html?id=MV-0312',2200);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(x.absent||!x.proc)throw new Error('falkor too not ready');return x})()`);
ok('Falkor (too) is UHDAS and not on the static table, without the public-list sentence',
  s&&s.models===''&&s.acq==='Acquisition: UHDAS not on the UH static installation table'
  &&!/Not on the public UHDAS list/.test(s.text)
  &&s.proc==='Processing: CODAS, by SOI with UH hosting'
  &&s.links.some(L=>L.href==='https://currents.soest.hawaii.edu/falkortoo/index.html'&&L.target==='_blank'),
  s);

await nav('vessel.html?id=MV-0562',2200);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(x.absent||!x.hist)throw new Error('suroit not ready');return x})()`);
ok('Le Suroit is marked historical and keeps the BB150 model',
  s&&s.hist==='Historical: BB150 and CASCADE processing on a decommissioned ship'
  &&s.models==='Hull ADCP: BB150'&&s.acq==='Acquisition: VmDas'
  &&s.proc==='Processing: CASCADE, by SISMER',
  s);

await nav('vessel.html?id=MV-0334',2200);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(x.absent||!x.hist)throw new Error('franklin not ready');return x})()`);
ok('Franklin is historical with unknown processing and no Unknown hull line',
  s&&s.models===''&&!/Hull ADCP: Unknown/.test(s.text)&&!/UHDAS/.test(s.acq)
  &&s.hist==='Historical: CSIRO warehouse holdings, processing software not confirmed'
  &&s.acq==='Acquisition: unknown'&&s.proc==='Processing: unknown'
  &&/Not on the public UHDAS list/.test(s.uh)&&/JASADCP/.test(s.data),
  s);

await nav('vessel.html?id=MV-0190',2200);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(x.absent||!x.models)throw new Error('celtic not ready');return x})()`);
ok('Celtic Explorer shows OS75 and UHDAS, and leaves the data portal unconfirmed',
  s&&s.models==='Hull ADCP: OS75'&&s.acq==='Acquisition: UHDAS'
  &&!/not on the UH static installation table/.test(s.acq)
  &&s.proc==='Processing: unknown'&&s.data==='Data: not confirmed',
  s);

t.close();
process.exit(t.done('adcp_test')?1:0);
