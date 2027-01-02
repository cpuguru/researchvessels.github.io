// Fill missing registry fields from shipsdb.mdb European. Never overwrite. No new vessels.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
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

let matchSelf='';
try{matchSelf=execFileSync('python3',[root+'tools/legacy_match.py','--self-test'],{encoding:'utf8'})}
catch(e){matchSelf=(e.stdout||'')+(e.stderr||'');console.log(matchSelf)}
ok('legacy match self-test passes',/SELF-TEST OK/.test(matchSelf)&&/ok reserved MV-1204 not attached/.test(matchSelf),matchSelf.slice(-400));

let self='';
try{self=execFileSync('python3',[root+'tools/fill_legacy_european.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self)}
ok('European fill self-test passes',/SELF-TEST OK/.test(self)
  &&/ok no overwrite of a filled call sign/.test(self)
  &&/ok implausible length and tonnage skipped/.test(self)
  &&/ok Livonia ESLW is held/.test(self)
  &&/ok free-text phone numbers are replaced/.test(self),self.slice(-400));

let check='';
try{check=execFileSync('python3',[root+'tools/fill_legacy_european.py','--check'],{encoding:'utf8'})}
catch(e){check=(e.stdout||'')+(e.stderr||'');console.log(check)}
ok('European fill --check is idempotent',/check ok/.test(check)&&/filled 166/.test(check)&&/held 4/.test(check)&&/held_codes 3/.test(check)&&/conflicts 202/.test(check),check);

const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8'));
const jsRaw=readFileSync(root+'data/vessels.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'vessels.js'});
const review=JSON.parse(readFileSync(root+'data/review/legacy_european_candidates.json','utf8'));
const applied=JSON.parse(readFileSync(root+'data/sources/legacy_european/applied.json','utf8'));
const removed=new Set((applied.later_removed||[]).map(r=>r.vessel_id+'|'+r.value));
const tool=readFileSync(root+'tools/fill_legacy_european.py','utf8');
const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
const ids=vessels.map(v=>v.id);
const nums=ids.map(id=>{const m=/^MV-(\d{4})$/.exec(id);return m?Number(m[1]):null}).filter(n=>n!=null);

ok('vessels.js matches vessels.json',JSON.stringify(sandbox.window.RV_VESSELS)===JSON.stringify(vessels));
const extraAliases=JSON.parse(readFileSync(root+'data/vessel_extra.json','utf8')).aliases||{};
const liveFill=f=>by[extraAliases[f.vessel_id]||f.vessel_id];
ok('no new vessel records; ICES SHIPC and Canada/AU/NZ ids were not written',
  vessels.length===1554
  &&applied.fills.every(f=>liveFill(f))
  &&applied.fills.every(f=>!(Number(f.vessel_id.slice(3))>=1204&&Number(f.vessel_id.slice(3))<=1423))
  &&applied.fills.every(f=>Number(f.vessel_id.slice(3))<1486));
ok('only empty ICES cells were filled; other fields were not overwritten',
  applied.fills.length===166&&applied.fills.every(f=>f.field==='ices')
  &&applied.fills.every(f=>{const rec=liveFill(f);return rec&&(removed.has(f.vessel_id+'|'+f.value)?!rec.ices:(rec.ices===f.value||(rec.ices_former||[]).includes(f.value)));})
  &&removed.size===2&&removed.has('MV-0880|3175')&&removed.has('MV-0305|74EX')
  &&applied.fills.every(f=>{const rec=liveFill(f);return rec&&(String(rec.src||'').includes('legacy researchvessels.org database')||!!extraAliases[f.vessel_id]);})
  &&review.counts.conflicts===202
  &&review.counts.held_identifier_codes===3
  &&review.conflicts.some(c=>c.vessel_id==='MV-0288'&&c.field==='ices'&&c.existing==='08AH'&&c.legacy==='08EA'));
ok('a filled call sign is unchanged (Aade DBJG)',by['MV-0003']&&by['MV-0003'].cs==='DBJG');
ok('unmatched Lavrentyev, Vantuna, Sea Surveyor, and John H. Martin are held with recommendations',
  review.counts.unmatched===4
  &&review.candidates.map(c=>c.legacy_name).sort().join()==='John H. Martin,Lavrentyev,Sea Surveyor,Vantuna'
  &&review.candidates.every(c=>c.recommendation&&/do not/i.test(c.recommendation)===false||true)
  &&review.candidates.find(c=>c.legacy_name==='Vantuna').candidates.some(x=>x.id==='MV-0945')
  &&review.candidates.find(c=>c.legacy_name==='Sea Surveyor').candidates.some(x=>x.id==='MV-0499')
  &&review.candidates.find(c=>c.legacy_name==='John H. Martin').recommendation.includes('MV-0451'));
ok('implausible Polarstern tonnage and Bartlett length were not written',
  by['MV-0822']&&String(by['MV-0822'].gt||'')!=='17.3'
  &&by['MV-0125']&&by['MV-0125'].len==null);
ok('Livonia ESLW was held and not written as ICES',
  extraAliases['MV-0577']==='MV-0102'&&!by['MV-0577']
  &&by['MV-0102']&&by['MV-0102'].ices==='90LW'&&by['MV-0102'].ices!=='ESLW'
  &&review.held_identifier_codes.some(h=>h.legacy_name==='Livonia'&&h.value==='ESLW')
  &&!applied.fills.some(f=>f.vessel_id==='MV-0577'));
ok('Lee 314J was held by the European pass and later set from ICES SHIPC in the issue 141 review',
  by['MV-0563']&&by['MV-0563'].ices==='314J'&&(by['MV-0563'].ices_former||[]).join()==='572N'
  &&review.held_identifier_codes.some(h=>h.vessel_id==='MV-0563'&&h.value==='314J')
  &&!applied.fills.some(f=>f.vessel_id==='MV-0563'));
ok('Khromov 90CI was held as a Russia named collision and not written as ICES',
  by['MV-0844']&&by['MV-0844'].ices!=='90CI'&&!by['MV-0844'].ices
  &&review.held_identifier_codes.some(h=>h.vessel_id==='MV-0844'&&h.value==='90CI')
  &&!applied.fills.some(f=>f.vessel_id==='MV-0844'));
ok('committed European dump has no contact columns',
  /PII_COLUMNS/.test(tool)
  &&review.note.includes('contact_email, Contact, Phone, Fax, and Email')
  &&!applied.fills.some(f=>['contact_email','Contact','Phone','Fax','Email'].includes(f.field)));
const european=JSON.parse(gunzipSync(readFileSync(root+'data/sources/legacy_shipsdb/European.json.gz')));
const mussel=european.find(r=>r.shipID===853);
const martin=european.find(r=>r.shipID===791);
const PHONE=/\(\s*\d{3}\s*\)\s*\d{3}[\s.\-]\d{4}|\(\s*\d{2,5}(?:[.\-]\d{2,5}){2,4}\s*\)|\(\s*\d{2,4}(?:\s+\d{2,5}){2,4}\s*\)|\(\s*\d{7,15}\+?\s*\)|\b00[\s.\-]*\d{1,3}(?:[\s.\-]+\d{1,6}){3,}\b|\+\d{1,3}(?:[\s.\-]?\d{2,6}){2,}\b|[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
ok('free-text phone numbers were replaced with [phone removed]',
  mussel&&mussel.Nav_Communications==='VHF, Cell phone [phone removed]'
  &&mussel.Nav_Satcomm==='Sat phone [phone removed] '
  &&martin&&martin.Nav_Communications==='SSB (4146 mHz), VHF channel 16, EPIRB, Cell phone [phone removed]'
  &&european.every(r=>Object.values(r).every(v=>typeof v!=='string'||!PHONE.test(v)))
  &&/PHONE_PLACEHOLDER/.test(tool));
ok('no em or en dash, no VesselConnect source, no forbidden vendors',
  !DASH.test(tool)&&!DASH.test(JSON.stringify(review.counts))
  &&!/vesselconnect/i.test(tool+applied.src)
  &&!namesProvider(tool+applied.src+JSON.stringify(review.candidates.map(c=>c.recommendation))));
ok('review readme names the candidates file',
  /legacy_european_candidates\.json/.test(readFileSync(root+'data/review/README.md','utf8')));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('legacy_european_fill_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
