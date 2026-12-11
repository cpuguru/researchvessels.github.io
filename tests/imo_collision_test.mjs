// IMO collision checks: duplicate IMO, check digit, same-name warn list. No browser.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const read=rel=>readFileSync(root+rel,'utf8');
const J=rel=>JSON.parse(read(rel));

const vessels=J('data/vessels.json');
const extra=J('data/vessel_extra.json');
const dupes=J('data/review/id_crosswalk_duplicates.json');
const coll=J('data/review/imo_collisions.json');
const cleanup=J('data/review/phase0_imo_cleanup.json');
const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
const ev=extra.vessels||{};

ok('review files dated 2026-12-08 and have no em or en dash',
  coll.as_of==='2026-12-08'&&cleanup.as_of==='2026-12-08'&&coll.schema==='rv-imo-collisions/2026-12'
  &&!DASH.test(read('data/review/imo_collisions.json'))&&!DASH.test(read('data/review/phase0_imo_cleanup.json'))
  &&!DASH.test(read('tests/imo_collision_test.mjs')));

const imoOk=s=>{
  if(!/^[0-9]{7}$/.test(String(s||'')))return false;
  const w=[7,6,5,4,3,2];
  return [...String(s)].slice(0,6).reduce((a,d,i)=>a+Number(d)*w[i],0)%10===Number(s[6]);
};
const exceptions=new Set((coll.imo_check_digit_exceptions||[]).map(r=>r.id+':'+r.imo));
const badDigit=vessels.filter(v=>v.imo&&!imoOk(v.imo)&&!exceptions.has(v.id+':'+v.imo));
ok('every IMO has 7 digits and a valid check digit, except the listed Sproul exception',
  badDigit.length===0&&exceptions.has('MV-0890:8128747')&&by['MV-0890'].imo==='8128747'&&!imoOk('8128747'),
  badDigit.map(v=>v.id+':'+v.imo));

const sameHull=new Map();
for(const [id,rec] of Object.entries(ev)){
  for(const rel of rec.relations||[]){
    const text=String(rel.text||'')+' '+String(rel.note||'');
    if(!/same hull/i.test(text)||!rel.id)continue;
    const a=id<rel.id?id:rel.id, b=id<rel.id?rel.id:id;
    sameHull.set(a+','+b, true);
  }
}
const listedDup=new Set();
for(const p of dupes.pairs||[]){
  const ids=(p.records||[]).map(r=>r.id).filter(Boolean).sort();
  if(ids.length===2)listedDup.add(ids.join(','));
}
const byImo=new Map();
for(const v of vessels){
  if(!v.imo)continue;
  if(!byImo.has(v.imo))byImo.set(v.imo,[]);
  byImo.get(v.imo).push(v);
}
const unlinked=[];
for(const [imo,recs] of byImo){
  if(recs.length<2)continue;
  const ids=recs.map(r=>r.id).sort();
  for(let i=0;i<ids.length;i++){
    for(let j=i+1;j<ids.length;j++){
      const key=ids[i]+','+ids[j];
      if(!sameHull.has(key)&&!listedDup.has(key))unlinked.push({imo,ids:[ids[i],ids[j]]});
    }
  }
}
ok('duplicate IMO is allowed only for Same hull relations or id_crosswalk_duplicates pairs',
  unlinked.length===0, unlinked);
ok('the four renamed hulls still share one IMO and a Same hull link',
  by['MV-0311'].imo==='7928677'&&by['MV-0345'].imo==='7928677'&&sameHull.has('MV-0311,MV-0345')
  &&by['MV-1003'].imo==='6909777'&&by['MV-0121'].imo==='6909777'&&sameHull.has('MV-0121,MV-1003')
  &&by['MV-0651'].imo==='6710932'&&by['MV-0772'].imo==='6710932'&&sameHull.has('MV-0651,MV-0772')
  &&by['MV-0302'].imo==='9114256'&&by['MV-0559'].imo==='9114256'&&sameHull.has('MV-0302,MV-0559'));
ok('Cape Hatteras duplicate IMO is the Same hull current-record pair',
  by['MV-0177'].imo==='8023541'&&by['MV-0178'].imo==='8023541'&&sameHull.has('MV-0177,MV-0178'));
ok('Arne Tiselius and Muikku stay in the unlinked-duplicates review file',
  listedDup.has('MV-0099,MV-0100')&&listedDup.has('MV-0657,MV-0658'));

function normName(n){
  return String(n||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/^(r\/?v|rrs|noaa ship|ccgs|b\/o|rv|uscg|uscgc)\s+/,'')
    .replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
}
const groups=new Map();
for(const v of vessels){
  const key=normName(v.name);
  if(!key)continue;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(v);
}
const live=[];
for(const [key,recs] of [...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
  if(recs.length<2)continue;
  const imos=recs.map(r=>r.imo?String(r.imo):'');
  const nonempty=new Set(imos.filter(Boolean));
  if(nonempty.size===1&&imos.every(x=>x===imos[0]))continue;
  live.push({key,ids:recs.map(r=>r.id),imos:recs.map(r=>r.imo||null)});
}
const known=coll.known_same_name_groups||[];
const knownKeys=new Set(known.map(g=>g.key+'|'+g.ids.join(',')));
const liveKeys=new Set(live.map(g=>g.key+'|'+g.ids.join(',')));
const unexpected=live.filter(g=>!knownKeys.has(g.key+'|'+g.ids.join(',')));
const missing=known.filter(g=>!liveKeys.has(g.key+'|'+g.ids.join(',')));
console.log('same-name different-or-missing IMO warn list ('+live.length+' groups):');
for(const g of live) console.log('  '+g.key+' '+g.ids.join(',')+' imos='+(g.imos.map(x=>x||'-').join(',')));
ok('same-name different-IMO groups match the known warn list (not a failure list)',
  unexpected.length===0&&missing.length===0,
  {unexpected,missing,live:live.length,known:known.length,intl_claimed:coll.issue_140_international_count_claimed,intl_live:coll.international_same_name_group_count});

ok('Discovery 1962 is out of service on IMO 5090660 and the 2013 hull is MV-1424',
  by['MV-0263'].legacy_status==='out of service'&&by['MV-0263'].status==='Retired'&&by['MV-0263'].imo==='5090660'&&by['MV-0263'].cs==='GLNE'&&by['MV-0263'].ices==='74E3'
  &&by['MV-1424']&&by['MV-1424'].legacy_status==='active'&&by['MV-1424'].status==='Listed'&&by['MV-1424'].imo==='9588029'&&by['MV-1424'].cs==='2FGX5'&&by['MV-1424'].ices==='74EQ'
  &&cleanup.new_id.id==='MV-1424'&&!/same hull/i.test(JSON.stringify(ev['MV-0263'].relations))
  &&!/same hull/i.test(JSON.stringify(ev['MV-1424'].relations)));
ok('Alis is out of service and the Ifremer 2023 source is stored',
  by['MV-0045'].legacy_status==='out of service'&&by['MV-0045'].status==='Retired'&&/Ifremer/.test(JSON.stringify(ev['MV-0045'])));
ok('MV-0060 is Angeles Alvarino with the old spelling as a name variant',
  by['MV-0060'].name==='Ángeles Alvariño'&&(by['MV-0060'].name_variants||[]).includes('Angeles Anvarino')
  &&by['MV-0060'].imo==='9524645'&&by['MV-0060'].cs==='EASE'&&by['MV-0060'].ices==='29AJ');
ok('new Discovery id is after the ICES PR 142 range MV-1204 to MV-1423',
  cleanup.new_id.id==='MV-1424'&&Number(by['MV-1424'].id.split('-')[1])>1423);

const phase=J('data/review/core_europe_phase1a.json');
ok('Phase 1A review file is dated 2026-12-08, schema rv-core-europe-phase1a/2026-12, and has no em or en dash',
  phase.as_of==='2026-12-08'&&phase.schema==='rv-core-europe-phase1a/2026-12'
  &&phase.new_id_first==='MV-1425'&&phase.new_id_last==='MV-1442'
  &&!DASH.test(read('data/review/core_europe_phase1a.json'))
  &&!DASH.test(read('tests/core_europe_test.mjs')));
const newIds=phase.new_ids||[];
ok('Phase 1A ids are MV-1425 to MV-1442 in order after MV-1424 on main and the #142 reserved range',
  newIds.length===18&&newIds[0]==='MV-1425'&&newIds[17]==='MV-1442'
  &&newIds.every((id,i)=>id==='MV-'+(1425+i).toString().padStart(4,'0'))
  &&newIds.every(id=>by[id])
  &&by['MV-1424']&&Number(by['MV-1424'].id.split('-')[1])===1424);
const newImos=newIds.map(id=>by[id].imo).filter(Boolean);
ok('new Phase 1A IMOs are unique, valid, and not in the #142 reserved IMO set or Discovery 9588029',
  (phase.reserved_imos_pr142||[]).length>=200
  &&newImos.length===2&&new Set(newImos).size===2
  &&newImos.every(imoOk)
  &&!newImos.some(imo=>(phase.reserved_imos_pr142||[]).includes(imo))
  &&!newImos.includes('9588029')
  &&by['MV-1426'].imo==='9186247'&&by['MV-1431'].imo==='6908709');
ok('Atair (IV) MV-0108 fill is IMO 9835496 and ICES 067I, not a #142 id',
  by['MV-0108'].imo==='9835496'&&imoOk('9835496')&&by['MV-0108'].ices==='067I'
  &&!(phase.reserved_imos_pr142||[]).includes('9835496'));
ok('same-name different-hull groups for Alkor, Atair, Komet, Meteor, Belgica, Sepia and Mya are present as separate records',
  by['MV-0046'].name==='Alkor'&&by['MV-1429'].name==='Alkor (1966)'
  &&/Atair/.test(by['MV-0107'].name)&&by['MV-0108'].name==='Atair (IV)'&&by['MV-1430'].name==='Atair (1962)'
  &&/Komet/.test(by['MV-0532'].name)&&by['MV-1431'].name==='Komet (1969)'
  &&by['MV-0622'].name==='Meteor'&&by['MV-1433'].name==='Meteor (1915)'
  &&by['MV-1442'].name==='Belgica (1884)'&&by['MV-0155'].name==='Borys Aleksandrov'
  &&by['MV-0958'].name==='Sepia'&&by['MV-1437'].name==='MBA Sepia'
  &&by['MV-0664'].name==='Mya'&&by['MV-1427'].name==='Mya II');
ok('those hull links are different-hull, not Same hull',
  !/same hull/i.test(JSON.stringify((ev['MV-1429']||{}).relations))
  &&!/same hull/i.test(JSON.stringify((ev['MV-1430']||{}).relations))
  &&!/same hull/i.test(JSON.stringify((ev['MV-1431']||{}).relations))
  &&!/same hull/i.test(JSON.stringify((ev['MV-1433']||{}).relations))
  &&!/same hull/i.test(JSON.stringify((ev['MV-1442']||{}).relations))
  &&(ev['MV-0046'].relations||[]).some(r=>r.id==='MV-1429')
  &&(ev['MV-0107'].relations||[]).some(r=>r.id==='MV-1430'));
ok('IMO 9524645 is owned by MV-0060 only; Phase 1A does not add PR #142 MV-1249',
  by['MV-0060'].imo==='9524645'
  &&vessels.filter(v=>v.imo==='9524645').map(v=>v.id).join()==='MV-0060'
  &&!by['MV-1249']&&!newIds.includes('MV-1249')
  &&!newImos.includes('9524645')
  &&(phase.skips_pr142_pr143_or_same_hull||[]).some(s=>s.id==='MV-1249'&&/alias of MV-0060/.test(s.reason)&&/owned by MV-0060/.test(s.reason)));

const phase1b=J('data/review/europe_phase1b.json');
const new1b=phase1b.new_ids||[];
ok('Phase 1B review file is dated 2026-12-08 and has no em or en dash',
  phase1b.as_of==='2026-12-08'&&phase1b.schema==='rv-europe-phase1b/2026-12'
  &&phase1b.new_id_first==='MV-1443'&&phase1b.new_id_last==='MV-1485'
  &&!DASH.test(read('data/review/europe_phase1b.json'))
  &&!DASH.test(read('tests/europe_phase1b_test.mjs')));
ok('Phase 1B ids are MV-1443 to MV-1485 in order and present',
  new1b.length===43&&new1b[0]==='MV-1443'&&new1b[42]==='MV-1485'
  &&new1b.every((id,i)=>id==='MV-'+(1443+i).toString().padStart(4,'0'))
  &&new1b.every(id=>by[id]));
const newImos1b=new1b.map(id=>by[id].imo).filter(Boolean);
ok('new Phase 1B IMOs are unique, valid, and not in the #142 reserved IMO set or Phase 1A IMOs',
  (phase1b.reserved_imos_pr142||[]).length>=200
  &&newImos1b.length===2&&new Set(newImos1b).size===2
  &&newImos1b.every(imoOk)
  &&!newImos1b.some(imo=>(phase1b.reserved_imos_pr142||[]).includes(imo))
  &&!newImos1b.some(imo=>newImos.includes(imo))
  &&by['MV-1443'].imo==='5085897'&&by['MV-1453'].imo==='6604121');

const phaseCanz=J('data/review/canada_au_nz.json');
const newCanz=phaseCanz.new_ids||[];
ok('Canada/AU/NZ review file is dated 2026-12-08 and has no em or en dash',
  phaseCanz.as_of==='2026-12-08'&&phaseCanz.schema==='rv-canada-au-nz/2026-12'
  &&phaseCanz.new_id_first==='MV-1486'&&phaseCanz.new_id_last==='MV-1514'
  &&!DASH.test(read('data/review/canada_au_nz.json'))
  &&!DASH.test(read('tests/canada_au_nz_test.mjs')));
ok('Canada/AU/NZ ids are MV-1486 to MV-1514 in order and present',
  newCanz.length===29&&newCanz[0]==='MV-1486'&&newCanz[28]==='MV-1514'
  &&newCanz.every((id,i)=>id==='MV-'+(1486+i).toString().padStart(4,'0'))
  &&newCanz.every(id=>by[id]));
const newImosCanz=newCanz.map(id=>by[id].imo).filter(Boolean);
ok('new Canada/AU/NZ IMOs are unique, valid, and not in the #142 reserved IMO set or Europe IMOs',
  (phaseCanz.reserved_imos_pr142||[]).length>=200
  &&newImosCanz.length===3&&new Set(newImosCanz).size===3
  &&newImosCanz.every(imoOk)
  &&!newImosCanz.some(imo=>(phaseCanz.reserved_imos_pr142||[]).includes(imo))
  &&!newImosCanz.some(imo=>newImos.includes(imo)||newImos1b.includes(imo))
  &&by['MV-1496'].imo==='5000392'&&by['MV-1502'].imo==='5405279'&&by['MV-1512'].imo==='5142645');
ok('Franklin and Northern Franklin share IMO 8301797 with a Same hull link',
  by['MV-0334'].imo==='8301797'&&by['MV-0708'].imo==='8301797'
  &&sameHull.has('MV-0334,MV-0708'));

const phaseLa=J('data/review/latin_america_africa.json');
const newLa=phaseLa.new_ids||[];
ok('Latin America/Africa review file is dated 2026-12-09 and has no em or en dash',
  phaseLa.as_of==='2026-12-09'&&phaseLa.schema==='rv-latin-america-africa/2026-12'
  &&phaseLa.new_id_first==='MV-1515'&&phaseLa.new_id_last==='MV-1528'
  &&!DASH.test(read('data/review/latin_america_africa.json'))
  &&!DASH.test(read('tests/latin_america_africa_test.mjs')));
ok('Latin America/Africa ids are MV-1515 to MV-1528 in order and present',
  newLa.length===14&&newLa[0]==='MV-1515'&&newLa[13]==='MV-1528'
  &&newLa.every((id,i)=>id==='MV-'+(1515+i).toString().padStart(4,'0'))
  &&newLa.every(id=>by[id]));
const newImosLa=newLa.map(id=>by[id].imo).filter(Boolean);
ok('new Latin America/Africa IMOs are unique, valid, and not in the #142 reserved IMO set or earlier issue 140 IMOs',
  (phaseLa.reserved_imos_pr142||[]).length>=200
  &&newImosLa.length===1&&new Set(newImosLa).size===1
  &&newImosLa.every(imoOk)
  &&!newImosLa.some(imo=>(phaseLa.reserved_imos_pr142||[]).includes(imo))
  &&!newImosLa.some(imo=>newImos.includes(imo)||newImos1b.includes(imo)||newImosCanz.includes(imo))
  &&by['MV-1524'].imo==='8819483');
ok('fill IMOs 8003802 and 7813901 are unique and valid',
  by['MV-0087'].imo==='8003802'&&imoOk('8003802')
  &&by['MV-0937'].imo==='7813901'&&imoOk('7813901')
  &&vessels.filter(v=>v.imo==='8003802').map(v=>v.id).join()==='MV-0087'
  &&vessels.filter(v=>v.imo==='7813901').map(v=>v.id).join()==='MV-0937');

const phaseRu=J('data/review/russia.json');
const newRu=phaseRu.new_ids||[];
ok('Russia review file is dated 2026-12-09 and has no em or en dash',
  phaseRu.as_of==='2026-12-09'&&phaseRu.schema==='rv-russia/2026-12'
  &&phaseRu.new_id_first==='MV-1529'&&phaseRu.new_id_last==='MV-1556'
  &&!DASH.test(read('data/review/russia.json'))
  &&!DASH.test(read('tests/russia_test.mjs')));
ok('Russia ids are MV-1529 to MV-1556 in order and present',
  newRu.length===28&&newRu[0]==='MV-1529'&&newRu[27]==='MV-1556'
  &&newRu.every((id,i)=>id==='MV-'+(1529+i).toString().padStart(4,'0'))
  &&newRu.every(id=>by[id]));
const newImosRu=newRu.map(id=>by[id].imo).filter(Boolean);
ok('new Russia IMOs are unique, valid, and not in the #142 reserved IMO set or earlier issue 140 IMOs',
  (phaseRu.reserved_imos_pr142||[]).length>=200
  &&newImosRu.length===3&&new Set(newImosRu).size===3
  &&newImosRu.every(imoOk)
  &&!newImosRu.some(imo=>(phaseRu.reserved_imos_pr142||[]).includes(imo))
  &&!newImosRu.some(imo=>newImos.includes(imo)||newImos1b.includes(imo)||newImosCanz.includes(imo)||newImosLa.includes(imo))
  &&by['MV-1530'].imo==='8928715'&&by['MV-1554'].imo==='7031371'&&by['MV-1555'].imo==='6854489');
ok('fill IMOs 8227238, 8326204 and 7826312 are unique and valid',
  by['MV-0017'].imo==='8227238'&&imoOk('8227238')
  &&by['MV-0742'].imo==='8326204'&&imoOk('8326204')
  &&by['MV-0018'].imo==='7826312'&&imoOk('7826312')
  &&vessels.filter(v=>v.imo==='8227238').map(v=>v.id).join()==='MV-0017'
  &&vessels.filter(v=>v.imo==='8326204').map(v=>v.id).join()==='MV-0742'
  &&vessels.filter(v=>v.imo==='7826312').map(v=>v.id).join()==='MV-0018');

const phaseAs=J('data/review/asia.json');
const newAs=phaseAs.new_ids||[];
ok('Asia review file is dated 2026-12-09 and has no em or en dash',
  phaseAs.as_of==='2026-12-09'&&phaseAs.schema==='rv-asia/2026-12'
  &&phaseAs.new_id_first==='MV-1557'&&phaseAs.new_id_last==='MV-1566'
  &&!DASH.test(read('data/review/asia.json'))
  &&!DASH.test(read('tests/asia_test.mjs')));
ok('Asia ids are MV-1557 to MV-1566 in order and present, China last',
  newAs.length===10&&newAs[0]==='MV-1557'&&newAs[9]==='MV-1566'
  &&newAs.every((id,i)=>id==='MV-'+(1557+i).toString().padStart(4,'0'))
  &&newAs.every(id=>by[id])
  &&by['MV-1566'].country==='China'&&by['MV-1566'].ices==='76XA');
const newImosAs=newAs.map(id=>by[id].imo).filter(Boolean);
ok('new Asia IMOs are unique, valid, and not in the #142 reserved IMO set or earlier issue 140 IMOs',
  (phaseAs.reserved_imos_pr142||[]).length>=200
  &&newImosAs.length===6&&new Set(newImosAs).size===6
  &&newImosAs.every(imoOk)
  &&!newImosAs.some(imo=>(phaseAs.reserved_imos_pr142||[]).includes(imo))
  &&!newImosAs.some(imo=>newImos.includes(imo)||newImos1b.includes(imo)||newImosCanz.includes(imo)||newImosLa.includes(imo)||newImosRu.includes(imo))
  &&by['MV-1559'].imo==='6723135'&&by['MV-1560'].imo==='8401365'&&by['MV-1561'].imo==='6619530'
  &&by['MV-1562'].imo==='9054157'&&by['MV-1563'].imo==='9293090'&&by['MV-1564'].imo==='9157454');
ok('fill IMOs 6400496, 8420036 and 9065998 are unique and valid',
  by['MV-0350'].imo==='6400496'&&imoOk('6400496')
  &&by['MV-0126'].imo==='8420036'&&imoOk('8420036')
  &&by['MV-0129'].imo==='9065998'&&imoOk('9065998')
  &&vessels.filter(v=>v.imo==='6400496').map(v=>v.id).join()==='MV-0350'
  &&vessels.filter(v=>v.imo==='8420036').map(v=>v.id).join()==='MV-0126'
  &&vessels.filter(v=>v.imo==='9065998').map(v=>v.id).join()==='MV-0129');

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('imo_collision_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
