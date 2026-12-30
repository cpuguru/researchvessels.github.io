// 2026-12-27 follow-up: 12 Unknown platform records changed to Active.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const plat=JSON.parse(readFileSync(root+'data/platforms.json','utf8'));
const byP=Object.fromEntries(plat.platforms.map(p=>[p.platform_id,p]));
const platJs=readFileSync(root+'data/platforms.js','utf8');
const runAll=readFileSync(root+'tests/run_all.sh','utf8');

const FOLLOWUP={
  'whoi-alvin':{date:'2026-06-20',sources:['whoi-alvin-recertified','whoi-deepventure-launch']},
  'whoi-slocum':{date:'2026-12-27',sources:['whoi-r4w-jb2612','whoi-r4w-gom2612','whoi-robots4whales']},
  'ifremer-nautile':{date:'2026-09-11',sources:['ifremer-momarsat2026-report']},
  'jamstec-shinkai6500':{date:'2026-06',sources:['geosocjp-yk26-06s']},
  'jamstec-deep-tow':{date:'2026-06',sources:['geosocjp-yk26-06s']},
  'jamstec-hyper-dolphin':{date:'2026-01-06',sources:['cao-nop-r7result']},
  'jamstec-km-rov':{date:'2026-01',sources:['cao-nop-r7result']},
  'mbari-ventana':{date:'2026-01-29',sources:['mbari-ventana-squid-2026']},
  'mbari-mola-auv':{date:'2026-10-16',sources:['mbari-mola-milos-2026']},
  'ndsc-jiaolong':{date:'2026-10-02',sources:['scio-jiaolong-2026']},
  'idsse-shenhaiyongshi':{date:'2026-12-14',sources:['ncsti-manned-deepsea-2026']},
  'idsse-fendouzhe':{date:'2026-12-14',sources:['ncsti-manned-deepsea-2026']},
};
const IDS=Object.keys(FOLLOWUP);

function parseAssign(js, name){
  const i=js.indexOf('window.'+name+'=');
  if(i<0)return null;
  let body=js.slice(i+('window.'+name+'=').length).trim();
  if(body.endsWith(';'))body=body.slice(0,-1);
  return JSON.parse(body);
}

ok('12 follow-up records are Active',IDS.length===12&&IDS.every(id=>byP[id]&&byP[id].status==='Active'),IDS.filter(id=>!byP[id]||byP[id].status!=='Active'));
ok('follow-up records keep the evidence date',IDS.every(id=>byP[id].status_date===FOLLOWUP[id].date),IDS.filter(id=>byP[id].status_date!==FOLLOWUP[id].date));
ok('follow-up records cite dated status_basis text',IDS.every(id=>/20\d\d/.test(byP[id].status_basis||'')));
ok('follow-up source_ids include the new evidence',IDS.every(id=>FOLLOWUP[id].sources.every(s=>(byP[id].source_ids||[]).includes(s)&&plat.sources[s])));
ok('follow-up records have last_verified 2026-12-27',IDS.every(id=>byP[id].provenance&&byP[id].provenance.last_verified==='2026-12-27'));
ok('KM-ROV status_basis records medium confidence',/Medium confidence/.test(byP['jamstec-km-rov'].status_basis||''));
ok('whoi-dsl120a stays Unknown',byP['whoi-dsl120a'].status==='Unknown');
ok('whoi-deepsea-challenger and otn-wave-gliders stay Unknown',byP['whoi-deepsea-challenger'].status==='Unknown'&&byP['otn-wave-gliders'].status==='Unknown');
ok('total Unknown is 38 after the 2026-12-30 follow-up',plat.platforms.filter(p=>p.status==='Unknown').length===38,plat.platforms.filter(p=>p.status==='Unknown').length);
ok('follow-up text has no em or en dashes',IDS.every(id=>!DASH.test(byP[id].status_basis||'')&&!DASH.test(byP[id].status_date||'')));
ok('platforms.js twin matches platforms.json',JSON.stringify(parseAssign(platJs,'RV_PLATFORMS'))===JSON.stringify(plat));
ok('run_all.sh runs platform_unknown_followup_test',/platform_unknown_followup_test/.test(runAll));

const regen=spawnSync('python3',['-c',`
import copy, importlib.util, json
from pathlib import Path
root = Path(${JSON.stringify(root)})

def load(name):
    spec = importlib.util.spec_from_file_location(name, root/'tools'/f'{name}.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

plat = json.loads((root/'data/platforms.json').read_text())
inst = json.loads((root/'data/institutions.json').read_text())
mfr = json.loads((root/'data/manufacturers.json').read_text())
extra = json.loads((root/'data/vessel_extra.json').read_text())
vessels = json.loads((root/'data/vessels.json').read_text())
want = {
    'whoi-alvin': ('Active', '2026-06-20', ['whoi-alvin-recertified', 'whoi-deepventure-launch']),
    'whoi-slocum': ('Active', '2026-12-27', ['whoi-r4w-jb2612', 'whoi-r4w-gom2612', 'whoi-robots4whales']),
    'ifremer-nautile': ('Active', '2026-09-11', ['ifremer-momarsat2026-report']),
    'jamstec-shinkai6500': ('Active', '2026-06', ['geosocjp-yk26-06s']),
    'jamstec-deep-tow': ('Active', '2026-06', ['geosocjp-yk26-06s']),
    'jamstec-hyper-dolphin': ('Active', '2026-01-06', ['cao-nop-r7result']),
    'jamstec-km-rov': ('Active', '2026-01', ['cao-nop-r7result']),
    'mbari-ventana': ('Active', '2026-01-29', ['mbari-ventana-squid-2026']),
    'mbari-mola-auv': ('Active', '2026-10-16', ['mbari-mola-milos-2026']),
    'ndsc-jiaolong': ('Active', '2026-10-02', ['scio-jiaolong-2026']),
    'idsse-shenhaiyongshi': ('Active', '2026-12-14', ['ncsti-manned-deepsea-2026']),
    'idsse-fendouzhe': ('Active', '2026-12-14', ['ncsti-manned-deepsea-2026']),
    'cnrs-ping-gliders': ('Active', '2026-11-16', ['ir-ilico-ping', 'cnrs-mission6-2026', 'oceangliders-data']),
    'geomar-anton-luise': ('Active', '2026-01-09', ['geomar-m215-anton-2026', 'geomar-m215-limassol-2026']),
    'whoi-deep-venture': ('Active', '2026-06', ['whoi-deepventure-launch', 'whoi-alvin-recertified', 'whoi-media-tip-2026-12']),
}
stage2_ids = [
    'mbari-ventana', 'mbari-mola-auv', 'jamstec-hyper-dolphin', 'jamstec-deep-tow',
    'ndsc-jiaolong', 'idsse-shenhaiyongshi', 'idsse-fendouzhe', 'geomar-anton-luise',
]
errors = []

s2 = load('apply_platform_stage_2')
p2 = copy.deepcopy(plat)
s2.apply(p2, copy.deepcopy(inst), copy.deepcopy(mfr), copy.deepcopy(extra), copy.deepcopy(vessels))
by2 = {r['platform_id']: r for r in p2['platforms']}
stored = {r['platform_id']: r for r in plat['platforms']}
for pid in stage2_ids:
    if by2[pid] != stored[pid]:
        errors.append('stage 2 apply changed ' + pid)

s3 = load('apply_platform_stage_3')
p3 = copy.deepcopy(plat)
s3.apply(p3, copy.deepcopy(inst), copy.deepcopy(mfr), copy.deepcopy(extra), copy.deepcopy(vessels))

s4 = load('apply_platform_stage_4')
p4 = copy.deepcopy(plat)
s4.apply(p4, copy.deepcopy(inst), copy.deepcopy(mfr))

s5 = load('apply_platform_stage_5')
p5 = copy.deepcopy(plat)
s5.apply(p5)

s6 = load('apply_platform_stage_6')
p6 = copy.deepcopy(plat)
s6.apply(p6, copy.deepcopy(inst), copy.deepcopy(mfr))

lf = load('apply_platform_pr100_leftovers')
pL = copy.deepcopy(plat)
lf.apply(pL, copy.deepcopy(inst))

for label, blob in (('stage2', p2), ('stage3', p3), ('stage4', p4), ('stage5', p5), ('stage6', p6), ('leftovers', pL)):
    by = {r['platform_id']: r for r in blob['platforms']}
    for pid, (status, date, sources) in want.items():
        rec = by[pid]
        if rec.get('status') != status or rec.get('status_date') != date:
            errors.append(f'{label} {pid} status {rec.get("status")} {rec.get("status_date")}')
        missing = [s for s in sources if s not in (rec.get('source_ids') or [])]
        if missing:
            errors.append(f'{label} {pid} missing sources {missing}')

print(json.dumps({'ok': not errors, 'errors': errors}))
`], {encoding:'utf8'});
let regenInfo=null;
try { regenInfo=JSON.parse(regen.stdout||'{}'); } catch { regenInfo={ok:false, errors:[regen.stdout, regen.stderr]}; }
ok('generators keep the 12 PR 300 and 3 PR 301 Active records', regen.status===0 && regenInfo && regenInfo.ok, regenInfo);

const failed=checks.filter(c=>!c.pass);
for(const c of checks)console.log((c.pass?'ok ':'FAIL ')+c.name+(c.pass||c.info==null?'':' '+JSON.stringify(c.info)));
console.log(failed.length?failed.length+' failed':checks.length+' passed');
process.exit(failed.length?1:0);
