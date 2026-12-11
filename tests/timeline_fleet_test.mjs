// Ownership and operator timelines for the current UNOLS fleet and the current NOAA fleet.
// No browser. Checks the records added in this batch only. Older timelines are left as they were.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const raw=readFileSync(root+'data/vessel_extra.json','utf8');
const extra=JSON.parse(raw);
const jsRaw=readFileSync(root+'data/vessel_extra.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'vessel_extra.js'});
const fromJs=sandbox.window.RV_EXTRA;
const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8').replace(/:NaN/g,':null'));
const byId=Object.fromEntries(vessels.map(v=>[v.id,v]));
const fleets=JSON.parse(readFileSync(root+'data/fleet_memberships.json','utf8'));
const unols=Object.keys(fleets.vessels).filter(id=>(fleets.vessels[id]||[]).includes('unols')).sort();
const noaaSrc=readFileSync(root+'tests/noaa_test.mjs','utf8');
const noaaMatch=noaaSrc.match(/const FLEET=\{([^}]+)\}/);
const noaa=Object.keys(vm.runInNewContext('({'+noaaMatch[1].replace(/'/g,'"')+'})',{}));
const already=new Set(['MV-0751','MV-0894']);
const batch=[...new Set([...unols,...noaa])].filter(id=>!already.has(id)).sort();
const conflictsRaw=readFileSync(root+'data/review/timeline_conflicts.json','utf8');
const conflicts=JSON.parse(conflictsRaw);
const self=readFileSync(root+'tests/timeline_fleet_test.mjs','utf8');
const DASH=/\u2014|\u2013/;
const YEAR=/\d{4}/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

ok('generated js matches vessel_extra.json',JSON.stringify(fromJs)===JSON.stringify(extra));
ok('UNOLS membership is the 15-ship Academic Research Fleet set',unols.length===15&&!unols.includes('MV-0398')&&!unols.includes('MV-0812'),String(unols.length));
ok('NOAA test fleet is the 15 current hulls',noaa.length===15,String(noaa.length));
ok('this batch covers every current UNOLS and NOAA ship that had no timeline',batch.length===28,batch.join(','));
ok('Okeanos Explorer timeline was left in place',((extra.vessels['MV-0751']||{}).timeline||[]).length===10);
ok('Ronald H. Brown timeline was left in place',((extra.vessels['MV-0894']||{}).timeline||[]).length===4);

const agor=new Set(['MV-0112','MV-0524','MV-0690','MV-0893','MV-0913','MV-1063']);
const table='https://www.unols.org/vessel-schedules/cruise-planning-information/us-academic-research-fleet-cruise-planning-websites';
let events=0;
batch.forEach(id=>{
  const rec=extra.vessels[id]||{};
  const tl=Array.isArray(rec.timeline)?rec.timeline:[];
  ok(id+' has a timeline',tl.length>0,byId[id]&&byId[id].name);
  events+=tl.length;
  tl.forEach((t,n)=>{
    const where=id+'['+n+']';
    ok(where+' has a year',!!t&&typeof t.date==='string'&&YEAR.test(t.date),t&&t.date);
    ok(where+' has an event',!!t&&typeof t.event==='string'&&t.event.trim().length>0);
    ok(where+' source is https',!!t&&typeof t.source_url==='string'&&t.source_url.startsWith('https://')&&!/\s/.test(t.source_url),t&&t.source_url);
    ok(where+' has no em or en dash',!!t&&!DASH.test(t.date||'')&&!DASH.test(t.event||'')&&!DASH.test(t.source_url||''));
  });
  ['formerly','name_history','name_history_source','relations'].forEach(k=>{
    if(rec[k]!=null)ok(id+' '+k+' has no em or en dash',!DASH.test(JSON.stringify(rec[k])));
  });
  (rec.relations||[]).forEach((r,n)=>{
    ok(id+' relation '+n+' points at a registry ship',!!r&&byId[r.id],r&&r.id);
    ok(id+' relation '+n+' is predecessor or successor',!!r&&(r.rel==='predecessor'||r.rel==='successor'));
  });
  const blob=tl.map(t=>t.event).join('\n');
  if(agor.has(id)){
    ok(id+' is Navy or ONR owned in the timeline',/Navy|ONR|Office of Naval Research/.test(blob));
    ok(id+' names an operating institution',/operated by|operates/.test(blob));
    ok(id+' does not say the operating institution owns it',!/owned by (Woods Hole|Scripps|the University of Hawaii|the University of Washington)/i.test(blob));
  }
  if(id==='MV-0988')ok('Sikuliaq timeline names NSF and the University of Alaska',/National Science Foundation/.test(blob)&&/University of Alaska/.test(blob));
  if(id==='MV-0600')ok('Langseth timeline names NSF and Lamont-Doherty',/National Science Foundation/.test(blob)&&/Lamont-Doherty/.test(blob));
  if(id==='MV-0398'||id==='MV-0812')ok(id+' is not given a current UNOLS-table listing',tl.every(t=>t.source_url!==table));
  if(noaa.includes(id))ok(id+' NOAA timeline does not use the UNOLS owner table',tl.every(t=>t.source_url!==table));
  ok(id+' new text does not mention Spire',!/spire/i.test(JSON.stringify({timeline:rec.timeline,formerly:rec.formerly,name_history:rec.name_history,relations:rec.relations})));
});

const reviewed=['MV-0398','MV-0812','MV-0600','MV-0527'];
reviewed.forEach(id=>{
  const rec=extra.vessels[id]||{};
  const tl=rec.timeline||[];
  const blob=tl.map(t=>t&&t.event).join('\n');
  ok(id+' timeline events are sourced',tl.length>0&&tl.every(t=>t&&YEAR.test(t.date)&&typeof t.event==='string'&&t.event&&typeof t.source_url==='string'&&t.source_url.startsWith('https://')&&!/\s/.test(t.source_url)));
  ok(id+' timeline has no em or en dash',!DASH.test(JSON.stringify({timeline:tl,formerly:rec.formerly,name_history:rec.name_history,relations:rec.relations})));
  ok(id+' text does not mention Spire',!/spire/i.test(blob));
});
const healy=extra.vessels['MV-0398'].timeline.map(t=>t.event).join('\n');
ok('Healy timeline keeps Coast Guard ownership and the sourced fire',/Coast Guard/.test(healy)&&/2020-08-18/.test(extra.vessels['MV-0398'].timeline.map(t=>t.date).join())&&/not officially part of the U\.S\. Academic Research Fleet/.test(healy));
ok('Point Sur year built is the owner page year',byId['MV-0812'].built==='1980');
ok('Point Sur timeline keeps the 1985 rename and the 2015 purchase',extra.vessels['MV-0812'].timeline.some(t=>t.date==='1985')&&extra.vessels['MV-0812'].timeline.some(t=>t.date==='2015-02'&&/San Jose State/.test(t.event)));
const lang=extra.vessels['MV-0600'].timeline.map(t=>t.event).join('\n');
ok('Langseth timeline names Western Legend and keeps LDEO as the current owner statement',/Western Legend/.test(lang)&&/owned and operated by Lamont-Doherty/.test(lang));
ok('Knorr directory status is out of service and the timeline names Rio Tecolutla',byId['MV-0527'].legacy_status==='out of service'&&byId['MV-0527'].status==='Retired'&&/Rio Tecolutla/.test(extra.vessels['MV-0527'].timeline.map(t=>t.event).join('\n')));
const st=JSON.parse(readFileSync(root+'data/vessel_status.json','utf8'));
ok('Knorr checked status is Retired',st.vessels['MV-0527'].status==='Retired');
ok('Healy keeps a UNOLS schedule link and has no class letter',st.vessels['MV-0398'].schedule&&st.vessels['MV-0398'].schedule.kind==='unols'&&!st.vessels['MV-0398'].unols_class);
ok('Point Sur has no current UNOLS schedule link',!st.vessels['MV-0812'].schedule&&!st.vessels['MV-0812'].unols_class);

ok('conflicts file has no em or en dash',!DASH.test(conflictsRaw));
ok('this test has no em or en dash',!DASH.test(self));
ok('conflicts count matches the rows',conflicts.count===conflicts.conflicts.length,String(conflicts.count));
const allowed=new Set([...batch,...reviewed]);
ok('every conflict names a reviewed ship and an https source',conflicts.conflicts.every(c=>allowed.has(c.id)&&typeof c.source_url==='string'&&c.source_url.startsWith('https://')&&c.conflict&&c.resolution));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('timeline_fleet_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed; ships '+batch.length+'; events '+events+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
