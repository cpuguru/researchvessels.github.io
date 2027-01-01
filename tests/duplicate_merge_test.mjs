// Five approved duplicate hull merges, 2027-01-01. Old ids stay as aliases.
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

ok('directory has 1560 records after the five merges', vessels.length===1560 && new Set(vessels.map(v=>v.id)).size===1560);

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
  }

  await nav('vessels.html?q=Moana%20Wave&status=all', 2500);
  let found=null;
  for (let i=0;i<16;i++) {
    found=await ev(`(()=>{const rows=[...document.querySelectorAll('#rows tr[data-id]')].map(tr=>tr.getAttribute('data-id')); return {rows, text:document.querySelector('#rows')?document.querySelector('#rows').innerText:''}})()`);
    if (found && found.rows && found.rows.length) break;
    await new Promise(r=>setTimeout(r, 200));
  }
  okb('search for Moana Wave finds Alpha Crucis MV-0051',
    found && found.rows.includes('MV-0051') && !found.rows.includes('MV-0642') && !found.rows.includes('MV-0643')
    && /Moana Wave/.test(found.text||''), found);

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

  for (const set of SETS) {
    if (set.search==='Moana Wave') continue;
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
