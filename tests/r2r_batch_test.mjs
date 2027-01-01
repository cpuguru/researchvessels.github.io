import {fileURLToPath as __f2p} from 'node:url';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {start, vesselRecords} from './lib.mjs';
const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8861/';
const SHOTS=process.env.SHOTS||__OUT+'shots/r2r/';
const axePath=path.join(path.dirname(__f2p(import.meta.url)),'node_modules','axe-core','axe.min.js');
if(!fs.existsSync(axePath)){console.error('axe-core is missing. Run: npm install --prefix tests');process.exit(1)}
const axeSrc=fs.readFileSync(axePath,'utf8');
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));

let self='';
try{self=execFileSync('python3',[__ROOT+'tools/r2r_import.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
const selfOk=/SELF-TEST OK/.test(self)&&/ok no overwrite/.test(self)&&/ok mmsi 9/.test(self)&&/ok healy imo/.test(self);

const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json'),ST=J('data/vessel_status.json').vessels;
const B=Object.fromEntries(VES.map(v=>[v.id,v]));
const spec=(id,label)=>(EX.vessels[id]&&EX.vessels[id].specs||[]).find(s=>s.label===label);
const imoOk=s=>{if(!/^[0-9]{7}$/.test(String(s||'')))return false;const w=[7,6,5,4,3,2];return [...s].slice(0,6).reduce((a,d,i)=>a+Number(d)*w[i],0)%10===Number(s[6])};

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,ok,send}=t;
ok('import self-test: IMO check digit, MMSI format, no overwrite, ambiguous joins',selfOk,self.trim().split('\n').slice(-3));
const badImo=VES.filter(v=>v.imo&&!imoOk(v.imo));
ok('directory size matches data/vessels.json ('+vesselRecords(__ROOT).raw+' records) and every IMO has 7 digits and a valid check digit, except Sproul 8128747 which Scripps publishes and whose check digit does not match',
 VES.length===vesselRecords(__ROOT).raw&&badImo.length===1&&badImo[0].id==='MV-0890'&&badImo[0].imo==='8128747',badImo.map(v=>v.id+':'+v.imo));
ok('every MMSI is 9 digits',VES.every(v=>!v.mmsi||/^[0-9]{9}$/.test(v.mmsi)));
ok('Healy keeps MMSI 303902000 and call sign NEPP; empty IMO, ICES and hull were filled from R2R',
 B['MV-0398'].mmsi==='303902000'&&B['MV-0398'].cs==='NEPP'&&B['MV-0398'].len===128&&B['MV-0398'].imo==='9083380'&&B['MV-0398'].ices==='33HQ'&&B['MV-0398'].hull==='WAGB-20'&&/R2R/.test(B['MV-0398'].src));
ok('Healy speed and draft are in More specifications, in knots and metres, with the R2R page as the source',
 spec('MV-0398','Max speed')&&spec('MV-0398','Max speed').value==='17.1 kn'&&/rvdata\.us\/search\/vessel\/Healy/.test(spec('MV-0398','Max speed').source_url)&&spec('MV-0398','Max draft').value==='11.0 m');
ok('Rachel Carson (UW) gained IMO 9261463 and ICES 33IY; call sign WDJ7333 was not overwritten; VQNK9 is the former call sign',
 B['MV-0874'].imo==='9261463'&&B['MV-0874'].ices==='33IY'&&B['MV-0874'].cs==='WDJ7333'&&B['MV-0874'].cs_former==='VQNK9'&&B['MV-0874'].mmsi==='368005670');
ok('MBARI Rachel Carson was not given the UW ship identifiers',B['MV-0873'].imo==='8983210'&&B['MV-0873'].cs==='WDF9370'&&B['MV-0873'].mmsi==='338415000');
ok('Alpha Crucis keeps 64.0 m and its Brazilian MMSI; former name Moana Wave was filled because that field was empty',
 B['MV-0051'].len===64&&B['MV-0051'].mmsi==='710000435'&&B['MV-0051'].former_names.join()==='Moana Wave'&&!B['MV-0051'].owner);
ok('Ocean Geograph IMO is the 7-digit Gardline number 9267388',B['MV-0726'].imo==='9267388',B['MV-0726'].imo);
ok('seven unconfirmed bad IMOs stay blank; Onnuri 9011583 is left as stored for owner review',
 ['MV-0207','MV-0264','MV-0341','MV-0466','MV-0698','MV-1133','MV-1156'].every(i=>!B[i].imo),['MV-0754'].map(i=>B[i].imo));
ok('Hokko Maru MMSI comes from the AIS index; Kairei was not given Kaiyo Maru\'s MMSI',B['MV-0414'].mmsi==='431800050'&&!B['MV-0498'].mmsi);
ok('Moana Wave alias MV-0642 is merged into Alpha Crucis; Thuwal II has no built year and is Under Construction; Phantom 300 is an ROV',
 !B['MV-0642']&&EX.aliases['MV-0642']==='MV-0051'&&B['MV-0051'].len===64&&!B['MV-1067'].built&&ST['MV-1067'].status==='Under Construction'&&B['MV-0795'].vehicle_class==='ROV'&&B['MV-0795'].autonomy==='remotely operated');
ok('Mtafiti aliases point at MV-0655, which now has call sign 5ZZI, keeps ORBB as the former call sign, and holds IMO 8424903',
 !B['MV-0653']&&!B['MV-0654']&&EX.aliases['MV-0653']==='MV-0655'&&EX.aliases['MV-0654']==='MV-0655'&&B['MV-0655'].imo==='8424903'&&B['MV-0655'].cs==='5ZZI'&&B['MV-0655'].cs_former==='ORBB'&&B['MV-0655'].mmsi==='634124000');

for(const id of ['MV-0653','MV-0654']){
 await nav('vessel.html?id='+id,2500);
 const s=await ev(`({u:location.search,t:document.querySelector('main').innerText.slice(0,1500)})`);
 ok(id+' still opens the canonical Mtafiti page',/id=MV-0655/.test(s.u)&&s.t.includes(id+' was merged into MV-0655'),s.u);
}

const AXE=`axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']}).then(res=>({n:res.violations.reduce((a,v)=>a+v.nodes.length,0),rules:res.violations.map(v=>v.id+':'+(v.nodes[0]&&v.nodes[0].target||[]).join(' '))}))`;
for(const id of ['MV-0398','MV-0874']){
 await nav('vessel.html?id='+id,3500);
 const ready=await ev('typeof axe==="function"||typeof axe==="object"');
 if(!ready||ready.__err)await send('Runtime.evaluate',{expression:axeSrc,returnByValue:true});
 const r=await send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
 const val=r.result&&r.result.result&&r.result.result.value;
 const page=await ev(`({h:document.querySelector('h1').textContent,imo:[...document.querySelectorAll('#specs-dl dd')].some(d=>d.textContent.includes('9083380')||d.textContent.includes('9261463')),ices:[...document.querySelectorAll('#specs-dl a')].some(a=>/vocab\\.nerc\\.ac\\.uk\\/collection\\/C17/.test(a.href)&&a.target==='_blank'&&/noopener/.test(a.rel))})`);
 ok(id+' axe WCAG 2.2 AA has 0 violations',val&&val.n===0,val);
 ok(id+' shows its IMO and an ICES link that opens in a new tab',page.imo&&page.ices,page);
}
const fails=t.done('r2r');
t.close();
process.exit(fails?1:0);
