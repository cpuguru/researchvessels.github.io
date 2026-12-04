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
const blob=JSON.stringify(adcp);
let bad=0;
for(const [id,rec] of Object.entries(adcp.vessels||{})){
  if(!ids.has(id)||rec.vessel_id!==id)bad++;
  if(rec.uhdas!=='yes'&&rec.uhdas!=='no')bad++;
  if(rec.source_url!==SRC||rec.as_of!=='2026-12-03')bad++;
  if(!Array.isArray(rec.adcp_models))bad++;
  for(const m of rec.adcp_models||[]){
    if(typeof m==='string'){if(!m||m.includes('('))bad++;}
    else if(!m||m.secondary!==true||typeof m.model!=='string'||!m.model)bad++;
    else bad+=0;
  }
  if(rec.uhdas==='no'&&rec.adcp_models.length)bad++;
  if(rec.uhdas==='yes'&&!rec.adcp_models.length)bad++;
}
const sec=id=>((adcp.vessels[id]||{}).adcp_models||[]).filter(m=>m&&m.secondary).map(m=>m.model);
ok('adcp.json matches adcp.js and only lists real vessel ids',
  adcp.as_of==='2026-12-03'&&adcp.source_url===SRC
  &&Object.keys(adcp.vessels).length===33&&bad===0
  &&JSON.stringify(fromJs)===JSON.stringify(adcp)
  &&!blob.includes('\u2014')&&!blob.includes('\u2013')
  &&sec('MV-0893').join()==='OS75'&&sec('MV-0923').join()==='WH300'&&sec('MV-0988').join()==='OS75'
  &&adcp.vessels['MV-0423'].adcp_models.join()==='WH300'
  &&adcp.vessels['MV-0112'].adcp_models.join()==='WH300,OS75'
  &&adcp.vessels['MV-0310'].adcp_models.length===0&&adcp.vessels['MV-0310'].uhdas==='no'
  &&adcp.vessels['MV-0874'].vessel.includes('University of Washington')
  &&!adcp.vessels['MV-0873'],
  {n:Object.keys(adcp.vessels).length,bad});

const read=`()=>{
  const box=document.getElementById('eq-adcp');
  if(!box)return {absent:true,menu:[...document.querySelectorAll('#rv-pagemenu a')].map(a=>a.textContent)};
  const a=box.querySelector('a');
  const models=(box.querySelector('[data-adcp="models"]')||{}).textContent||'';
  const acq=(box.querySelector('[data-adcp="acquisition"]')||{}).textContent||'';
  const notes=(box.querySelector('[data-adcp="notes"]')||{}).textContent||'';
  return {
    absent:false,
    models,acq,notes,
    href:a&&a.getAttribute('href'),
    target:a&&a.getAttribute('target'),
    rel:a&&a.getAttribute('rel'),
    text:box.textContent||'',
    imgs:box.querySelectorAll('img,script').length,
    dash:(box.textContent||'').includes('\\u2014')||(box.textContent||'').includes('\\u2013'),
    menu:[...document.querySelectorAll('#rv-pagemenu a')].map(a=>a.textContent)
  };
}`;

await viewport(1280,900,false);
await nav('vessel.html?id=MV-0423',2500);
let s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.models)throw new Error('adcp not ready');return x})()`);
ok('Hugh R. Sharp shows WH300, UHDAS, and a new-tab source, with the 600 kHz note off the model line',
  s&&s.models==='Hull ADCP: WH300'&&s.acq==='Acquisition: UHDAS'
  &&s.href===SRC&&s.target==='_blank'&&/noopener/.test(s.rel||'')&&!/noreferrer/.test(s.rel||'')
  &&/as of 2026-12-03/.test(s.text)&&/600 kHz/.test(s.notes)&&!/600 kHz/.test(s.models)
  &&s.imgs===0&&s.dash===false&&s.menu.includes('Equipment'),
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
ok('Fairweather is Unknown and not on the public UHDAS list',
  s&&s.models==='Hull ADCP: Unknown'&&s.acq==='Not on the public UHDAS list'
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

t.close();
process.exit(t.done('adcp_test')?1:0);
