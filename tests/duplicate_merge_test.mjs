// Approved duplicate hull merges. Old ids stay as aliases.
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../', import.meta.url));
const BASE=process.env.BASE||'';
const checks=[];
const ok=(name, pass, info)=>checks.push({name, pass:!!pass, info:info??null});
const DASH=/\u2014|\u2013/;
const read=rel=>readFileSync(root+rel, 'utf8');
const J=rel=>JSON.parse(read(rel));

const SETS=[
  {canon:'MV-0051', aliases:['MV-0642','MV-0643'], legacy:['708','77'], search:'Moana Wave'},
  {canon:'MV-0819', aliases:['MV-0818'], legacy:['164'], search:'Polar Star'},
  {canon:'MV-0851', aliases:['MV-0850'], legacy:['422'], search:'UJFO'},
  {canon:'MV-1345', aliases:['MV-0852'], legacy:['442'], search:'Shtockman'},
  {canon:'MV-1407', aliases:['MV-0265'], legacy:['419'], search:'Mendeleev'},
  {canon:'MV-1296', aliases:['MV-0927'], legacy:['283'], search:'Science 1'},
  {canon:'MV-1405', aliases:['MV-0530'], legacy:['128'], search:'Kolesnikov'},
  {canon:'MV-0049', aliases:['MV-0047'], legacy:['98'], search:'IALL'},
  {canon:'MV-1325', aliases:['MV-0833'], legacy:['69'], search:'Prince Madog'},
  {canon:'MV-0102', aliases:['MV-0577'], legacy:['301'], search:'Livonia'},
  {canon:'MV-1302', aliases:['MV-0970'], legacy:['287'], search:'Shi Yan No. 3'},
  {canon:'MV-0030', aliases:['MV-0031'], legacy:['441'], search:'Akademik Shokalsky'},
  {canon:'MV-1040', aliases:['MV-0983'], legacy:['370'], search:'Shoyo Maru'},
];
const NEW_MAP=[
  ['MV-0927','MV-1296'],
  ['MV-0530','MV-1405'],
  ['MV-0047','MV-0049'],
  ['MV-0833','MV-1325'],
  ['MV-0577','MV-0102'],
  ['MV-0970','MV-1302'],
  ['MV-0031','MV-0030'],
  ['MV-0983','MV-1040'],
];

const vessels=J('data/vessels.json');
const by=Object.fromEntries(vessels.map(v=>[v.id, v]));
const extra=J('data/vessel_extra.json');
const status=J('data/vessel_status.json').vessels||{};
const cruises=J('data/cruises.json').cruises||{};
const positions=J('data/positions.json').points||[];
const fleets=J('data/fleet_memberships.json').vessels||{};
const legacyText=read('data/legacy_shipids.js');
const legacy=JSON.parse(legacyText.slice(legacyText.indexOf('RV_LEGACY_SHIPIDS=')+18).trim().replace(/;$/, ''));

ok('directory has 1569 records after the thirteen merges, Sogen Maru, historic Coriolis, the 12 GLODAP CARINA ships, and the 3 Line P ships', vessels.length===1569 && new Set(vessels.map(v=>v.id)).size===1569);

for (const set of SETS) {
  ok(set.canon+' remains the canonical record', !!by[set.canon] && (by[set.canon].merged_ids||[]).join()===set.aliases.join());
  for (const alias of set.aliases) {
    const stub=root+'vessels/'+alias+'.html';
    ok(alias+' is an alias of '+set.canon+' and is not a live directory row',
      extra.aliases[alias]===set.canon
      && typeof extra.alias_notes[alias]==='string'
      && extra.alias_notes[alias].includes(set.canon)
      && !by[alias] && !extra.vessels[alias] && !status[alias]
      && !cruises[alias]
      && existsSync(stub)
      && read('vessels/'+alias+'.html').includes('merged into '+set.canon)
      && read('vessels/'+alias+'.html').includes('/vessels/'+set.canon+'.html')
      && read('vessels/'+alias+'.html').includes('noindex'));
  }
  for (const sid of set.legacy) {
    ok('legacy shipID '+sid+' points at '+set.canon, legacy[sid]===set.canon);
  }
}

ok('Moana Wave name, years, ICES 32MW and former call sign stay on MV-0051',
  (by['MV-0051'].former_names||[]).includes('Moana Wave')
  && by['MV-0051'].ices==='32MW'
  && by['MV-0051'].cs==='PQ3082'
  && by['MV-0051'].cs_former==='WUS9293'
  && by['MV-0051'].len===64
  && by['MV-0051'].built==='1974'
  && (extra.vessels['MV-0051'].name_history||[]).some(row=>row.name==='Moana Wave' && row.years==='1974-2012')
  && read('vessels/MV-0051.html').includes('Moana Wave')
  && read('vessels/MV-0051.html').includes('1974-2012'));

ok('Moana Wave cruise rows moved onto MV-0051 and Polar Star rows moved onto MV-0819',
  (cruises['MV-0051']||[]).length===247
  && (cruises['MV-0819']||[]).length===15
  && positions.filter(p=>p[0]==='MV-0819').length===37
  && positions.every(p=>p[0]!=='MV-0818')
  && (fleets['MV-0819']||[]).includes('uscg')
  && !fleets['MV-0818']);

ok('historical identifiers stay on the canonical records',
  by['MV-0819'].imo==='7367471' && by['MV-0819'].built==='1976' && by['MV-0819'].hull==='WAGB-10'
  && by['MV-0851'].cs_former==='UJFO' && by['MV-0851'].wod==='6362' && (by['MV-0851'].ices_former||[]).includes('90CT')
  && (by['MV-1345'].former_names||[]).includes('Professor Shtockman') && by['MV-1345'].cs_former==='UUOM' && (by['MV-1345'].ices_former||[]).includes('90P4')
  && (by['MV-1407'].former_names||[]).includes('Dmitry Mendeleev') && by['MV-1407'].status==='Retired');

ok('Science 1 and Kexue-I stay searchable on MV-1296',
  (by['MV-1296'].former_names||[]).includes('Science 1')
  && (by['MV-1296'].former_names||[]).includes('Kexue-I')
  && by['MV-1296'].imo==='8427034' && by['MV-1296'].cs==='BCCU' && by['MV-1296'].ices==='76SC'
  && by['MV-1296'].built==='1980' && by['MV-1296'].len===104
  && read('vessels/MV-1296.html').includes('Science 1')
  && read('vessels/MV-1296.html').includes('Kexue-I'));

ok('Kolesnikov stays searchable on MV-1405 and no conversion year was added',
  (by['MV-1405'].former_names||[]).includes('Kolesnikov')
  && (by['MV-1405'].former_names||[]).includes('Ay-Todor')
  && by['MV-1405'].imo==='6726084' && by['MV-1405'].cs==='USKQ' && by['MV-1405'].ices==='90CK'
  && by['MV-1405'].built==='1962' && by['MV-1405'].len===63.8
  && !by['MV-1405'].rebuilt_year
  && !JSON.stringify(extra.vessels['MV-1405']||{}).includes('1983'));

ok('NATO Alliance MV-0049 stays canonical and the US Alliance MV-0048 is unchanged',
  by['MV-0049'].imo==='8833752' && by['MV-0049'].cs==='IALL' && by['MV-0049'].ices==='06A4'
  && by['MV-0049'].len===93 && by['MV-0049'].berths==='24' && !by['MV-0049'].built
  && by['MV-0048'] && by['MV-0048'].name==='Alliance' && by['MV-0048'].len===32
  && by['MV-0048'].cs==='WDC8119' && by['MV-0048'].built==='1995'
  && extra.aliases['MV-0048']==null);

ok('Prince Madog stays searchable on MV-1325 and the 2001 successor MV-0832 is unchanged',
  (by['MV-1325'].former_names||[]).includes('Prince Madog')
  && by['MV-1325'].imo==='6615467' && by['MV-1325'].cs==='V4DR' && by['MV-1325'].built==='1967'
  && by['MV-1325'].ices==='KNO4' && (by['MV-1325'].ices_former||[]).includes('74PD')
  && !by['MV-1325'].len
  && by['MV-0832'] && by['MV-0832'].imo==='9229611' && by['MV-0832'].built==='2001'
  && extra.aliases['MV-0832']==null
  && !read('vessels/MV-1325.html').includes('became Madog in 2009'));

ok('Livonia stays searchable on MV-0102 and ESLW is not an ICES code',
  (by['MV-0102'].former_names||[]).includes('Livonia')
  && by['MV-0102'].imo==='8119027' && by['MV-0102'].mmsi==='265837000'
  && by['MV-0102'].ices==='90LW' && by['MV-0102'].cs==='SGFQ'
  && by['MV-0102'].built==='1984' && by['MV-0102'].len===71.6
  && by['MV-0102'].berths==='28'
  && by['MV-0102'].ices!=='ESLW'
  && !(by['MV-0102'].ices_former||[]).includes('ESLW')
  && !read('vessels/MV-0102.html').includes('ESLW')
  && legacy['182']==='MV-0102');

ok('retired ids in the second batch have no cruise, position or fleet rows left behind',
  ['MV-0927','MV-0530','MV-0047','MV-0833','MV-0577'].every(id=>
    !cruises[id] && positions.every(p=>p[0]!==id) && !fleets[id]));

ok('Shi Yan 3 keeps IMO 8427046 and does not take 50 berths as complement',
  by['MV-1302'].imo==='8427046' && by['MV-1302'].ices==='76WJ' && by['MV-1302'].built==='1981'
  && by['MV-1302'].operator==='South China Sea Institute of Oceanology'
  && by['MV-1302'].gt==='2609' && !by['MV-1302'].berths
  && (by['MV-1302'].former_names||[]).includes('Shi Yan No. 3')
  && (extra.vessels['MV-1302'].specs||[]).some(row=>row.label==='Complement' && row.value==='94')
  && read('vessels/MV-1302.html').includes('Shi Yan No. 3')
  && !read('vessels/MV-1302.html').includes('Science berths'));

ok('Akademik Shokalskiy keeps IMO 8010336, length 71.06 m and gross tonnage 1764',
  by['MV-0030'].imo==='8010336' && by['MV-0030'].len===71.06 && by['MV-0030'].gt==='1764'
  && by['MV-0030'].berths==='56' && by['MV-0030'].gt!=='2140'
  && (by['MV-0030'].former_names||[]).includes('Akademik Shokalsky')
  && by['MV-1553'] && by['MV-1553'].ices==='90TJ'
  && read('vessels/MV-0030.html').includes('71.06')
  && read('vessels/MV-0030.html').includes('1764')
  && read('vessels/MV-0030.html').includes('2140 tonnes'));

ok('Syoyo Maru keeps the 1972 hull and drops the wrong identifiers',
  by['MV-1040'].name==='Syoyo Maru' && by['MV-1040'].built==='1972' && by['MV-1040'].len===72
  && by['MV-1040'].cs==='JDRD' && by['MV-1040'].ices==='49SY'
  && !by['MV-1040'].mmsi && !by['MV-1040'].wikidata && by['MV-1040'].cs!=='7JWX'
  && (by['MV-1040'].former_names||[]).includes('Shoyo Maru')
  && (cruises['MV-1040']||[]).length===3
  && positions.every(p=>p[0]!=='MV-0983' && p[0]!=='MV-1040')
  && by['MV-1568'] && by['MV-1568'].cs==='JCOD' && by['MV-1568'].ices==='492S'
  && !!by['MV-0982']
  && read('vessels/MV-1040.html').includes('JDRD')
  && read('vessels/MV-1040.html').includes('were not copied'));

ok('El Austral keeps one record with built 1931 and no gross tonnage',
  by['MV-0288'].built==='1931' && !by['MV-0288'].gt
  && by['MV-0288'].ices==='08AH' && by['MV-0288'].cs==='L2EF'
  && (extra.vessels['MV-0288'].specs||[]).some(row=>row.label==='Launched' && row.value==='31 December 1930')
  && (extra.vessels['MV-0288'].specs||[]).some(row=>row.label==='Displacement' && row.value==='490 tons')
  && (extra.vessels['MV-0288'].specs||[]).some(row=>row.label==='Built' && row.value==='1931')
  && /extensively rebuilt in the 2000s/.test(JSON.stringify(extra.vessels['MV-0288']))
  && read('vessels/MV-0288.html').includes('1931')
  && read('vessels/MV-0288.html').includes('Displacement')
  && !read('vessels/MV-0288.html').includes('Gross tonnage'));

ok('retired ids in the third batch have no leftover position or fleet rows',
  ['MV-0970','MV-0031','MV-0983'].every(id=>
    !cruises[id] && positions.every(p=>p[0]!==id) && !fleets[id]));

ok('alias notes and the new test have no em or en dash',
  SETS.every(set=>set.aliases.every(alias=>!DASH.test(extra.alias_notes[alias]||'')))
  && !DASH.test(read('tests/duplicate_merge_test.mjs')));

if (BASE) {
  const t=await start({base:BASE});
  const {ev, nav, ok:okb, close}=t;
  for (const set of SETS) {
    for (const alias of set.aliases) {
      await nav('vessel.html?id='+alias, 2200);
      let live=null;
      for (let i=0;i<16;i++) {
        live=await ev(`(()=>({href:location.href, text:document.querySelector('main')?document.querySelector('main').innerText.slice(0,800):''}))()`);
        if (live && live.href && live.href.includes(set.canon)) break;
        await new Promise(r=>setTimeout(r, 200));
      }
      okb(alias+' interactive page resolves to '+set.canon,
        live && live.href.includes('id='+set.canon) && String(live.text||'').includes(alias+' was merged into '+set.canon), live);

      await nav('vessels/'+alias+'.html', 1800);
      let stub=null;
      for (let i=0;i<16;i++) {
        stub=await ev(`(()=>{const can=document.querySelector('link[rel="canonical"]'); return {href:location.href, canonical:can?can.getAttribute('href'):''}})()`);
        if (stub && ((stub.href||'').includes(set.canon) || (stub.canonical||'').includes(set.canon))) break;
        await new Promise(r=>setTimeout(r, 200));
      }
      okb(alias+' static stub opens '+set.canon,
        stub && ((stub.href||'').includes('/vessels/'+set.canon+'.html') || (stub.canonical||'').includes('/vessels/'+set.canon+'.html')), stub);
    }
    for (const sid of set.legacy) {
      await nav('ship_details.html?shipID='+sid, 1800);
      let legacyLive=null;
      for (let i=0;i<16;i++) {
        legacyLive=await ev(`(()=>({href:location.href}))()`);
        if (legacyLive && (legacyLive.href||'').includes(set.canon)) break;
        await new Promise(r=>setTimeout(r, 200));
      }
      okb('legacy shipID '+sid+' opens '+set.canon,
        legacyLive && (legacyLive.href||'').includes('/vessels/'+set.canon+'.html'), legacyLive);
    }
  }

  const searchFind=async(q, canon, absent)=>{
    await nav('vessels.html?q='+encodeURIComponent(q)+'&status=all', 2500);
    let found=null;
    for (let i=0;i<16;i++) {
      found=await ev(`(()=>{const rows=[...document.querySelectorAll('#rows tr[data-id]')].map(tr=>tr.getAttribute('data-id')); return {rows, text:document.querySelector('#rows')?document.querySelector('#rows').innerText:''}})()`);
      if (found && found.rows && found.rows.length) break;
      await new Promise(r=>setTimeout(r, 200));
    }
    return found && found.rows.includes(canon) && absent.every(id=>!found.rows.includes(id));
  };

  okb('search for Moana Wave finds Alpha Crucis MV-0051',
    await searchFind('Moana Wave', 'MV-0051', ['MV-0642','MV-0643']));
  okb('search for Science 1 finds Ke Xue Yi Hao MV-1296',
    await searchFind('Science 1', 'MV-1296', ['MV-0927']));
  okb('search for Kexue-I finds Ke Xue Yi Hao MV-1296',
    await searchFind('Kexue-I', 'MV-1296', ['MV-0927']));
  okb('search for Kolesnikov finds PROFESSOR KOLESNIKOV MV-1405',
    await searchFind('Kolesnikov', 'MV-1405', ['MV-0530']));
  okb('search for Prince Madog finds Madog MV-1325 and not the retired duplicate',
    await searchFind('Prince Madog', 'MV-1325', ['MV-0833']));
  okb('search for Livonia finds Arnold Veimer MV-0102',
    await searchFind('Livonia', 'MV-0102', ['MV-0577']));
  okb('search for IALL finds NATO Alliance MV-0049 and not MV-0047',
    await searchFind('IALL', 'MV-0049', ['MV-0047']));

  const mapAlias=async(alias,canon)=>{
    await nav('map.html?ship='+alias, 2500);
    let live=null;
    for (let i=0;i<20;i++) {
      live=await ev(`(()=>{const P=window.RV_MAP_PROTOTYPE;const title=document.getElementById('mp-panel-title');return {search:location.search,share:P&&P.S?P.S.shareShip:'',panel:!!(document.getElementById('mp-panel')&&!document.getElementById('mp-panel').hidden),title:title?title.textContent:'',want:P&&P.S&&P.S.byId&&P.S.byId['${canon}']?P.S.byId['${canon}'].n:''}})()`);
      if (live && live.panel && live.share===canon && live.title && live.title===live.want && String(live.search||'').includes('ship='+canon)) break;
      await new Promise(r=>setTimeout(r, 250));
    }
    return live;
  };
  const polar=await mapAlias('MV-0818','MV-0819');
  okb('map.html?ship=MV-0818 opens Polar Star MV-0819',
    polar && polar.panel && polar.share==='MV-0819' && polar.title===polar.want && /ship=MV-0819/.test(polar.search||'') && !/MV-0818/.test(polar.search||''), polar);
  const cosmo=await mapAlias('MV-0869','MV-0235');
  okb('map.html?ship=MV-0869 opens Cosmo MV-0235',
    cosmo && cosmo.panel && cosmo.share==='MV-0235' && cosmo.title===cosmo.want && /ship=MV-0235/.test(cosmo.search||'') && !/MV-0869/.test(cosmo.search||''), cosmo);
  for (const [alias, canon] of NEW_MAP) {
    const live=await mapAlias(alias, canon);
    okb('map.html?ship='+alias+' opens '+canon,
      live && live.panel && live.share===canon && live.title===live.want && String(live.search||'').includes('ship='+canon) && !String(live.search||'').includes(alias), live);
  }

  const classicAlias=async(url,alias,canon)=>{
    await nav(url, 2500);
    let live=null;
    for (let i=0;i<24;i++) {
      live=await ev(`(()=>{const share=window.__rvMapShare?window.__rvMapShare():null;return {path:location.pathname,search:location.search,ship:share&&share.ship||'',want:share&&share.want||'',known:window.__rvMapParse&&window.__rvMapParse.knownVessel?window.__rvMapParse.knownVessel('${alias}'):''}})()`);
      if (live && String(live.path||'').endsWith('map_classic.html') && live.ship===canon && /ship=/.test(live.search||'') && String(live.search||'').includes('ship='+canon)) break;
      await new Promise(r=>setTimeout(r, 250));
    }
    return live;
  };
  const polarClassic=await classicAlias('map.html?ship=MV-0818&bbox=-180,-85,180,85','MV-0818','MV-0819');
  okb('map.html?ship=MV-0818&bbox= redirects to the classic map on MV-0819',
    polarClassic && String(polarClassic.path||'').endsWith('map_classic.html') && polarClassic.ship==='MV-0819' && polarClassic.known==='MV-0819'
    && /bbox=/.test(polarClassic.search||'') && /ship=MV-0819/.test(polarClassic.search||'') && !/MV-0818/.test(polarClassic.search||''), polarClassic);
  const cosmoClassic=await classicAlias('map.html?ship=MV-0869&bbox=-180,-85,180,85','MV-0869','MV-0235');
  okb('map.html?ship=MV-0869&bbox= redirects to the classic map on MV-0235',
    cosmoClassic && String(cosmoClassic.path||'').endsWith('map_classic.html') && cosmoClassic.ship==='MV-0235' && cosmoClassic.known==='MV-0235'
    && /bbox=/.test(cosmoClassic.search||'') && /ship=MV-0235/.test(cosmoClassic.search||'') && !/MV-0869/.test(cosmoClassic.search||''), cosmoClassic);
  const polarDirect=await classicAlias('map_classic.html?ship=MV-0818&bbox=-180,-85,180,85','MV-0818','MV-0819');
  okb('map_classic.html?ship=MV-0818 selects Polar Star MV-0819',
    polarDirect && polarDirect.ship==='MV-0819' && polarDirect.known==='MV-0819'
    && /ship=MV-0819/.test(polarDirect.search||'') && !/MV-0818/.test(polarDirect.search||''), polarDirect);
  const cosmoDirect=await classicAlias('map_classic.html?ship=MV-0869&bbox=-180,-85,180,85','MV-0869','MV-0235');
  okb('map_classic.html?ship=MV-0869 selects Cosmo MV-0235',
    cosmoDirect && cosmoDirect.ship==='MV-0235' && cosmoDirect.known==='MV-0235'
    && /ship=MV-0235/.test(cosmoDirect.search||'') && !/MV-0869/.test(cosmoDirect.search||''), cosmoDirect);
  for (const [alias, canon] of NEW_MAP) {
    const redirected=await classicAlias('map.html?ship='+alias+'&bbox=-180,-85,180,85', alias, canon);
    okb('map.html?ship='+alias+'&bbox= redirects to the classic map on '+canon,
      redirected && String(redirected.path||'').endsWith('map_classic.html') && redirected.ship===canon && redirected.known===canon
      && /bbox=/.test(redirected.search||'') && String(redirected.search||'').includes('ship='+canon) && !String(redirected.search||'').includes(alias), redirected);
    const direct=await classicAlias('map_classic.html?ship='+alias+'&bbox=-180,-85,180,85', alias, canon);
    okb('map_classic.html?ship='+alias+' selects '+canon,
      direct && direct.ship===canon && direct.known===canon
      && String(direct.search||'').includes('ship='+canon) && !String(direct.search||'').includes(alias), direct);
  }

  for (const set of SETS) {
    if (set.search==='Moana Wave' || set.canon==='MV-1296' || set.canon==='MV-1405' || set.canon==='MV-0049' || set.canon==='MV-1325' || set.canon==='MV-0102') continue;
    await nav('vessels.html?q='+encodeURIComponent(set.search)+'&status=all', 2200);
    let hit=null;
    for (let i=0;i<12;i++) {
      hit=await ev(`(()=>[...document.querySelectorAll('#rows tr[data-id]')].map(tr=>tr.getAttribute('data-id')))()`);
      if (hit && hit.length) break;
      await new Promise(r=>setTimeout(r, 200));
    }
    okb('search for '+set.search+' finds '+set.canon, Array.isArray(hit) && hit.includes(set.canon) && set.aliases.every(id=>!hit.includes(id)), hit);
  }
  checks.push(...t.R.checks);
  close();
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails, null, 1));
console.log('duplicate_merge_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
