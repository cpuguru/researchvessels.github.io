// Fleet group tags (navy, noaa, soi, uscg, nsf) in data/fleet_memberships.json.
// No browser. The unols set stays the current 15-ship membership.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2014|\u2013/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const jsonRaw=readFileSync(root+'data/fleet_memberships.json','utf8');
const jsRaw=readFileSync(root+'data/fleet_memberships.js','utf8');
const html=readFileSync(root+'fleet.html','utf8');
const doc=JSON.parse(jsonRaw);
const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8'));
const byId=Object.fromEntries(vessels.map(v=>[v.id,v]));
const idsOf=gid=>Object.keys(doc.vessels||{}).filter(id=>(doc.vessels[id]||[]).includes(gid)).sort();
const count=gid=>idsOf(gid).length;

let pyOk=false, pyErr='';
try{
  execFileSync('python3',['tools/build_fleet_memberships.py','--self-test'],{cwd:root,stdio:'pipe'});
  execFileSync('python3',['tools/build_fleet_memberships.py','--check'],{cwd:root,stdio:'pipe'});
  pyOk=true;
}catch(err){
  pyErr=String(err.stderr||err.stdout||err.message||err);
}
ok('generator self-test and --check pass',pyOk,pyErr.slice(0,500));

const jsPayload=jsRaw.slice(jsRaw.indexOf('window.RV_FLEETS=')+'window.RV_FLEETS='.length).replace(/;\s*$/,'');
ok('fleet_memberships.js matches fleet_memberships.json',JSON.stringify(JSON.parse(jsPayload))===JSON.stringify(doc));
ok('membership order',doc.memberships.map(m=>m.id).join()==='unols,navy,noaa,soi,uscg,nsf');
ok('unols object is unchanged in shape',JSON.stringify(doc.memberships[0])===JSON.stringify({id:'unols',label:'UNOLS fleet',description:'Ships scheduled through UNOLS as the U.S. Academic Research Fleet. UNOLS is a consortium of operating institutions and does not own or operate these ships.'}));
ok('soi is Schmidt Ocean Institute, not a Scripps slug',doc.memberships.some(m=>m.id==='soi'&&m.label==='Schmidt Ocean Institute')&&!doc.memberships.some(m=>m.id==='sio'));
ok('each new membership notes the vessels.json rule',['navy','noaa','soi','uscg','nsf'].every(id=>{
  const m=doc.memberships.find(x=>x.id===id);
  return m&&typeof m.note==='string'&&m.note.includes('data/vessels.json')&&m.description.length<=400;
}));
ok('top note names owner and operator fields',typeof doc.note==='string'&&doc.note.includes('owner and operator')&&doc.note.includes('data/vessels.json'));

const unols=['MV-0110','MV-0112','MV-0152','MV-0309','MV-0423','MV-0524','MV-0600','MV-0690','MV-0789','MV-0890','MV-0893','MV-0913','MV-0923','MV-0988','MV-1063'];
ok('unols is still the 15-ship set',idsOf('unols').join()===unols.join(),String(count('unols')));
ok('counts',count('navy')===31&&count('noaa')===41&&count('soi')===2&&count('uscg')===4&&count('nsf')===11,{navy:count('navy'),noaa:count('noaa'),soi:count('soi'),uscg:count('uscg'),nsf:count('nsf')});

const navyUnols=['MV-0112','MV-0524','MV-0690','MV-0893','MV-0913','MV-1063'];
ok('navy and unols overlap',navyUnols.every(id=>doc.vessels[id].includes('navy')&&doc.vessels[id].includes('unols'))&&idsOf('navy').filter(id=>unols.includes(id)).join()===navyUnols.join());
ok('unols and nsf overlap is Sikuliaq',idsOf('nsf').filter(id=>unols.includes(id)).join()==='MV-0988'&&doc.vessels['MV-0988'].includes('nsf'));
ok('tag order follows membership order',Object.values(doc.vessels).every(tags=>{
  const rank={unols:0,navy:1,noaa:2,soi:3,uscg:4,nsf:5};
  return tags.every((t,i)=>i===0||rank[tags[i-1]]<rank[t]);
}));

const excluded=['MV-0054','MV-0324','MV-0613','MV-0796','MV-0804','MV-0805','MV-1112'];
ok('navy exclusions stay out',excluded.every(id=>!(doc.vessels[id]||[]).includes('navy')));
ok('Erline is in navy (operator has no trailing period)',(doc.vessels['MV-0301']||[]).includes('navy')&&byId['MV-0301'].operator==='Naval Underwater Sys. Ctr');
ok('sanctuary boats stay out of noaa',['MV-0341','MV-0965','MV-1022'].every(id=>!(doc.vessels[id]||[]).includes('noaa')));
ok('duplicate records are tagged separately',
  ['MV-0163','MV-0164','MV-0606','MV-0607'].every(id=>(doc.vessels[id]||[]).includes('navy'))
  &&['MV-0818','MV-0819'].every(id=>(doc.vessels[id]||[]).includes('uscg'))
  &&['MV-0177','MV-0178'].every(id=>(doc.vessels[id]||[]).includes('nsf')));
ok('Schmidt ships are soi and Gaia Blu is not',(doc.vessels['MV-0311']||[]).includes('soi')&&(doc.vessels['MV-0312']||[]).includes('soi')&&!(doc.vessels['MV-0345']||[]).includes('soi'));
ok('Healy is uscg and not unols',JSON.stringify(doc.vessels['MV-0398'])==='["uscg"]');

let missing=0, keyword=0;
const order=['unols','navy','noaa','soi','uscg','nsf'];
for(const [id,tags] of Object.entries(doc.vessels)){
  if(!byId[id]||!/^MV-\d{4}$/.test(id))missing++;
  if(!Array.isArray(tags)||tags.some(t=>!order.includes(t)))missing++;
}
for(const v of vessels){
  const tags=doc.vessels[v.id]||[];
  const owner=v.owner||'', op=v.operator||'';
  if(/Oceanic Research Services/.test(owner)||/Oceanic Research Services/.test(op)){
    if(tags.includes('noaa'))keyword++;
  }
  if(owner==='Japan Coast Guard'||op==='Japan Coast Guard'||owner==='Canadian Coast Guard'||op==='Canadian Coast Guard'){
    if(tags.includes('uscg'))keyword++;
  }
  if(owner==='Brazilian Navy'||owner==='National Oceanography Centre (NOC)'){
    if(tags.includes('navy')||tags.includes('noaa'))keyword++;
  }
}
ok('every membership id exists in data/vessels.json',missing===0,String(missing));
ok('no keyword false positives',keyword===0,String(keyword));
ok('Oceanic Research Services ship is not NOAA',!(doc.vessels['MV-0063']||[]).includes('noaa')&&/Oceanic Research Services/.test(byId['MV-0063'].owner||''));
ok('a Japan Coast Guard ship is not USCG',!(doc.vessels['MV-0501']||[]).includes('uscg')&&byId['MV-0501'].owner==='Japan Coast Guard');

ok('fleet.html builds the selector from memberships',/memberships/.test(html)&&/m\.id/.test(html)&&!html.includes('value="navy"')&&!html.includes('value="soi"'));
const touched=[jsonRaw,jsRaw,readFileSync(root+'tools/build_fleet_memberships.py','utf8'),readFileSync(root+'tests/fleet_groups_test.mjs','utf8')];
ok('new fleet files have no em or en dash',touched.every(t=>!DASH.test(t)));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('fleet_groups_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
