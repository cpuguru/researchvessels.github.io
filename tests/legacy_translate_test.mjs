// Non-English legacy free-text: keep originals, skip proper nouns, machine-translate the rest.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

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

let self='';
try{self=execFileSync('python3',[root+'tools/legacy_translate.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self)}
ok('translate self-test passes',/SELF-TEST OK/.test(self)
  &&/ok vessel, person, and institution names are not translated/.test(self)
  &&/ok repeats become one pair/.test(self)
  &&/ok entirely non-English columns are flagged/.test(self),self.slice(-400));

let check='';
try{check=execFileSync('python3',[root+'tools/legacy_translate.py','--check'],{encoding:'utf8'})}
catch(e){check=(e.stdout||'')+(e.stderr||'');console.log(check)}
ok('translate --check is idempotent',/check ok/.test(check)&&/translated 0 unique strings/.test(check),check);

const pairs=JSON.parse(readFileSync(root+'data/review/legacy_translation_pairs.json','utf8'));
const textEn=JSON.parse(readFileSync(root+'data/sources/legacy_european/text_en.json','utf8'));
const tool=readFileSync(root+'tools/legacy_translate.py','utf8');
const applied=JSON.parse(readFileSync(root+'data/sources/legacy_european/applied.json','utf8'));
const readme=readFileSync(root+'data/review/README.md','utf8');

ok('European table was scanned and no column is entirely non-English',
  pairs.tables.includes('European')
  &&pairs.counts.european_rows===923
  &&pairs.counts.translated_unique===0
  &&pairs.counts.non_english_values===0
  &&pairs.counts.entirely_non_english_tables===0
  &&pairs.counts.entirely_non_english_columns===0
  &&Array.isArray(pairs.flags.entirely_non_english_tables)
  &&pairs.flags.entirely_non_english_tables.length===0
  &&pairs.flags.entirely_non_english_columns.length===0);
ok('institution names were skipped and not given an English pair',
  pairs.counts.skipped_proper_noun_unique===8
  &&pairs.skipped_proper_nouns.every(s=>s.reason==='institution'||s.reason==='person')
  &&pairs.skipped_proper_nouns.some(s=>/IFREMER/i.test(s.original))
  &&pairs.skipped_proper_nouns.some(s=>/IMARPE/i.test(s.original))
  &&pairs.skipped_proper_nouns.some(s=>s.reason==='person'&&s.column==='chief_scientist')
  &&pairs.pairs.length===0);
ok('optional *_en sidecar exists and is empty because nothing was translated',
  Array.isArray(textEn.rows)&&textEn.rows.length===0
  &&/European\.json\.gz/.test(textEn.source));
ok('each pair would carry machine translation metadata',
  pairs.translation_default.method==='machine'
  &&pairs.translation_default.reviewed===false
  &&pairs.pairs.every(p=>p.translation&&p.translation.method==='machine'
    &&typeof p.translation.lang==='string'
    &&p.translation.reviewed===false
    &&p.original&&p.en&&p.original!==p.en));
ok('ICES fills were not changed by the translation pass',
  applied.fills.length===166&&applied.fills.every(f=>f.field==='ices'));
ok('review readme names the pairs file',
  /legacy_translation_pairs\.json/.test(readme));
ok('no em or en dash, no VesselConnect source, no forbidden vendors',
  !DASH.test(tool)&&!DASH.test(JSON.stringify(pairs.note)+JSON.stringify(textEn.note)+readme)
  &&!/vesselconnect/i.test(tool+pairs.note+textEn.note)
  &&!namesProvider(tool+pairs.note+textEn.note));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('legacy_translate_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
