// Uncrewed catalog Stage 2: Unknown status triage.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const plat=JSON.parse(readFileSync(root+'data/platforms.json','utf8'));
const byP=Object.fromEntries(plat.platforms.map(p=>[p.platform_id,p]));
const apply=readFileSync(root+'tools/apply_platform_stage_5.py','utf8');
const schema=readFileSync(root+'data/schema/Platform_Uncrewed_Stage_2_2026-12-24.md','utf8');
const runAll=readFileSync(root+'tests/run_all.sh','utf8');

const ACTIVE=['whoi-jason','whoi-spray','whoi-remus-600','ifremer-ariane','ifremer-ulyx','noc-autosub5','noc-gliders','bas-marine-robotics','geomar-phoca','marum-squid','anfog-slocum','noaa-deep-discoverer','noaa-seirios','mbari-doc-ricketts','mbari-minirov','mbari-lrauv','cssf-ropos'];
const DORMANT=['anfog-seaglider'];
const SCOPE=['whoi-jason','whoi-ndsf-waveglider','whoi-remus-100','whoi-remus-600','whoi-remus-6000','whoi-mesobot','whoi-nui','whoi-deep-venture','whoi-spray','whoi-slocum','whoi-dsl120a','whoi-towcam','ifremer-victor6000','ifremer-ariane','ifremer-ulyx','ifremer-asterx-idefx','noc-autosub5','noc-isis','noc-hybis','noc-gliders','sams-seagliders','sams-freya','sams-remus','bas-marine-robotics','geomar-kiel6000','geomar-phoca','geomar-abyss','marum-squid','marum-seal','anfog-slocum','anfog-seaglider','jamstec-kaiko','jamstec-jinbei','jamstec-km-rov','noaa-deep-discoverer','noaa-seirios','navy-mk18-mod2','whoi-deep-see','whoi-stingray-isiis','whoi-seasoar','mbari-ventana','mbari-doc-ricketts','mbari-minirov','mbari-mapping-auv','mbari-i2map','mbari-gulper','mbari-lrauv','mbari-mola-auv','mbari-benthic-rover','geomar-anton-luise','marum-mebo70','marum-mebo200','jamstec-hyper-dolphin','jamstec-deep-tow','imr-aglantha','niwa-dtis','niot-rosub6000','cssf-ropos','rutgers-remus','rutgers-wasteshark','rutgers-yuco'];
const CHANGED=new Set([...ACTIVE,...DORMANT]);
const KEPT=SCOPE.filter(id=>!CHANGED.has(id));
const HOV=['whoi-alvin','ifremer-nautile','jamstec-shinkai6500','whoi-deepsea-challenger','ndsc-jiaolong','idsse-shenhaiyongshi','idsse-fendouzhe'];
const FOLLOWUP=['whoi-alvin','whoi-slocum','ifremer-nautile','jamstec-shinkai6500','jamstec-deep-tow','jamstec-hyper-dolphin','jamstec-km-rov','mbari-ventana','mbari-mola-auv','ndsc-jiaolong','idsse-shenhaiyongshi','idsse-fendouzhe','geomar-anton-luise','whoi-deep-venture'];
const KEPT_NOW=KEPT.filter(id=>!FOLLOWUP.includes(id));
const HOV_NOW=HOV.filter(id=>!FOLLOWUP.includes(id));

ok('scope has 61 records',SCOPE.length===61&&new Set(SCOPE).size===61,SCOPE.length);
ok('17 records changed to Active',ACTIVE.length===17&&ACTIVE.every(id=>byP[id]&&byP[id].status==='Active'),ACTIVE.filter(id=>!byP[id]||byP[id].status!=='Active'));
ok('anfog-seaglider changed to Dormant',byP['anfog-seaglider']&&byP['anfog-seaglider'].status==='Dormant'&&byP['anfog-seaglider'].status_date==='2018-03-10');
ok('43 scope records were kept Unknown in Stage 2',KEPT.length===43,KEPT.length);
ok('scope records still Unknown after the 2026-12-27 follow-up stay Unknown',KEPT_NOW.every(id=>byP[id]&&byP[id].status==='Unknown'),KEPT_NOW.filter(id=>!byP[id]||byP[id].status!=='Unknown'));
ok('whoi-deep-venture is Active after the 2026-12-30 follow-up and whoi-dsl120a stays Unknown',byP['whoi-deep-venture'].status==='Active'&&byP['whoi-dsl120a'].status==='Unknown');
ok('crewed HOV records outside the 2026-12-27 follow-up stay Unknown',HOV_NOW.every(id=>byP[id]&&byP[id].status==='Unknown'),HOV_NOW.filter(id=>!byP[id]||byP[id].status!=='Unknown'));
ok('otn-wave-gliders stays Unknown',byP['otn-wave-gliders']&&byP['otn-wave-gliders'].status==='Unknown');
ok('total Unknown is 38',plat.platforms.filter(p=>p.status==='Unknown').length===38,plat.platforms.filter(p=>p.status==='Unknown').length);
ok('no platform uses Listed',[...SCOPE].every(id=>byP[id].status!=='Listed'));
ok('changed records cite a dated status_basis',[...CHANGED].every(id=>/20\d\d/.test(byP[id].status_basis||'')&&/20\d\d/.test(byP[id].status_date||'')));
ok('changed records have last_verified 2026-12-24',[...CHANGED].every(id=>byP[id].provenance&&byP[id].provenance.last_verified==='2026-12-24'));
ok('changed record source_ids resolve',[...CHANGED].every(id=>(byP[id].source_ids||[]).every(s=>plat.sources[s])));
ok('new Stage 2 sources exist',['rca-visions26-goodbye','ioos-dac-whoi-spray','ooi-expedition-remus600','ifremer-redecor26','ifremer-momarsat2026-report','bodc-glider-catalogue','polomints-robots-2026','fdir-msm145-report','marum-msm146-ships-log','imos-gliders-chari-2026','noaa-d2-deployed-ex2605','noaa-seirios-launch-ex2603','mbari-rough-seas-2026','mbari-submarine-volcano-2026','mbari-lrauv-nowrdc-2026','ropos-adelie-2026'].every(s=>plat.sources[s]));
ok('marum-squid cites the MSM146 ship log dive count',byP['marum-squid'].status==='Active'&&byP['marum-squid'].status_date==='2026-09-23'&&/12 successful ROV dives with the MARUM SQUID/.test(byP['marum-squid'].status_basis||'')&&(byP['marum-squid'].source_ids||[]).includes('marum-msm146-ships-log')&&plat.sources['marum-msm146-ships-log']&&plat.sources['marum-msm146-ships-log'].url==='https://www.marum.de/en/Ship-s-log-MSM146.html'&&!(byP['marum-squid'].source_ids||[]).includes('marum-expeditions-2026'));
ok('platforms note records uncrewed Stage 2',/uncrewed Stage 2/.test(plat.note||''));
ok('Stage 2 text written by this stage has no em or en dashes',[...CHANGED].every(id=>!DASH.test(byP[id].status_basis||''))&&!DASH.test(schema)&&!DASH.test(apply));
ok('run_all.sh runs platform_stage_5_test',/platform_stage_5_test/.test(runAll));

const v=spawnSync('python3',['tools/apply_platform_stage_5.py','--validate'],{cwd:root,encoding:'utf8'});
ok('apply_platform_stage_5.py --validate passes',v.status===0,v.stdout+v.stderr);
const c=spawnSync('python3',['tools/apply_platform_stage_5.py','--check'],{cwd:root,encoding:'utf8'});
ok('apply_platform_stage_5.py --check reports no stale output',c.status===0,c.stdout+c.stderr);

const failed=checks.filter(c=>!c.pass);
for(const c of checks)console.log((c.pass?'ok ':'FAIL ')+c.name+(c.pass||c.info==null?'':' '+JSON.stringify(c.info)));
console.log(failed.length?failed.length+' failed':checks.length+' passed');
process.exit(failed.length?1:0);
