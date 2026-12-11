// Cruise lines on map_classic.html: GeoJSON schema, id join, filter composition, layer wiring. No browser.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const sha=buf=>createHash('sha256').update(buf).digest('hex');
/* SHA-256 of lowercase words that must not appear. The words themselves are not stored. */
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

const linesBuf=readFileSync(path.join(root,'data/cruise_lines.json'));
const lines=JSON.parse(linesBuf.toString('utf8'));
const idx=JSON.parse(readFileSync(path.join(root,'data/cruise_index.json'),'utf8'));
const mapHtml=readFileSync(path.join(root,'map_classic.html'),'utf8');
const styleCss=readFileSync(path.join(root,'assets/style.css'),'utf8');
const guide=readFileSync(path.join(root,'guide.html'),'utf8');
const cruises=Array.isArray(idx.cruises)?idx.cruises:[];
const idxIds=cruises.map(c=>c.id);
const feats=Array.isArray(lines.features)?lines.features:[];
const allowed=new Set(['id','vessel_id','level','start','end']);
const forbiddenKey=/^(mmsi|imo|call|callsign|call_sign|time|timestamp|lat|lon|latitude|longitude)$/i;

ok('cruise_lines.json sha256 matches the attached file',
  sha(linesBuf)==='c09dd027f8d19693eb8e1a2169682194b63c65a51bbaf611d296ad107c6b114e',
  {bytes:linesBuf.length,sha:sha(linesBuf)});
ok('cruise_lines.json is a FeatureCollection whose feature count equals cruise_index.json',
  lines.type==='FeatureCollection'&&feats.length===928&&cruises.length===928&&feats.length===cruises.length,
  {features:feats.length,cruises:cruises.length});

const lineIds=[];
const extraKeys=[];
const badGeom=[];
const badLevel=[];
const badDates=[];
const badVid=[];
let multi=0,anti=0;
for(const f of feats){
  const pr=(f&&f.properties)||{};
  Object.keys(pr).forEach(k=>{
    if(!allowed.has(k))extraKeys.push(k);
    if(forbiddenKey.test(k))extraKeys.push('forbidden:'+k);
  });
  lineIds.push(pr.id);
  const g=f&&f.geometry;
  if(!g||(g.type!=='LineString'&&g.type!=='MultiLineString'))badGeom.push(pr.id);
  if(g&&g.type==='MultiLineString'){
    multi++;
    const sides=new Set();
    (g.coordinates||[]).forEach(line=>(line||[]).forEach(p=>{
      if(Array.isArray(p)&&p[0]>=170)sides.add('e');
      if(Array.isArray(p)&&p[0]<=-170)sides.add('w');
    }));
    if(sides.has('e')&&sides.has('w'))anti++;
  }
  if(pr.level!=='A'&&pr.level!=='B')badLevel.push(pr.id);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(pr.start||''))||!/^\d{4}-\d{2}-\d{2}$/.test(String(pr.end||'')))badDates.push(pr.id);
  if(!/^MV-[0-9]{4}$/.test(String(pr.vessel_id||'')))badVid.push(pr.id);
}
const lineSet=new Set(lineIds);
const idxSet=new Set(idxIds);
const missing=[...idxSet].filter(id=>!lineSet.has(id)).slice(0,8);
const extra=[...lineSet].filter(id=>!idxSet.has(id)).slice(0,8);
ok('each cruise line id matches cruise_index.json, unique, no extras',
  lineIds.length===928&&lineSet.size===928&&missing.length===0&&extra.length===0,
  {missing,extra,dup:lineIds.length-lineSet.size});
ok('cruise line properties are only id, vessel_id, level, start, end',
  extraKeys.length===0&&badLevel.length===0&&badDates.length===0&&badVid.length===0,
  {extraKeys:extraKeys.slice(0,8),badLevel:badLevel.slice(0,4),badDates:badDates.slice(0,4)});
ok('geometries are LineString or MultiLineString, with 15 antimeridian splits',
  badGeom.length===0&&anti===15,
  {multi,anti,badGeom:badGeom.slice(0,4)});
ok('the line file does not name a vendor and has no MMSI, IMO, or call-sign fields',
  !namesProvider(linesBuf.toString('utf8').slice(0,2000))&&extraKeys.length===0);

const helperBlock=(mapHtml.match(/\/\* cruise-match-helpers \*\/([\s\S]*?)\/\* \/cruise-match-helpers \*\//)||[])[1]||'';
ok('map_classic.html helpers include clVid, clTagCruise, twCompose, and pickLineClick',
  helperBlock.includes('clVid')&&helperBlock.includes('clTagCruise')&&helperBlock.includes('twCompose')
  &&helperBlock.includes('pr.vid||pr.vessel_id')&&helperBlock.includes('pickLineClick')&&helperBlock.includes('LINE_CLICK_ORDER'));
let H=null;
try{
  H=new Function(helperBlock+'; return {parseCruiseId,isoDay,datesOverlap,twParseYear,twInYear,twCompose,twCruiseHit,clVid,clTagCruise,LINE_CLICK_ORDER,pickLineClick,TW_D0,TW_D1,TW_YEARS,TW_YEAR_DEFAULT};')();
}catch(err){H={__err:String(err&&err.message||err)}}
const mab=[-76,36,-72,40];
const gulf=[-98,18,-80,31];
const line=(id,vid,day0,day1,coords,level)=>({type:'Feature',properties:{id,vessel_id:vid,level:level||'A',start:day0,end:day1},geometry:{type:'LineString',coordinates:coords}});
const clFeats=[
  line('C1','MV-0001','2022-03-01','2022-03-10',[[-74,38],[-73.5,38.2]],'A'),
  line('C2','MV-0001','2024-06-01','2024-06-10',[[-74,38],[-73.5,38.2]],'A'),
  line('C3','MV-0002','2022-06-01','2022-06-10',[[-90,25],[-89,25]],'B'),
  line('C4','MV-0004','2024-03-01','2024-03-08',[[-69,41],[-69.2,41.1]],'B')
];
const idsOf=list=>(list||[]).map(f=>f.properties.id).sort().join(',');
ok('twCompose filters cruise lines by year, bbox, and vessel_id',
  H&&!H.__err
  &&H.clVid({vessel_id:'MV-0001'})==='MV-0001'
  &&H.clVid({vid:'MV-0002'})==='MV-0002'
  &&idsOf(H.twCompose(clFeats,{year:'2022'}))==='C1,C3'
  &&idsOf(H.twCompose(clFeats,{year:'2024',bbox:mab}))==='C2'
  &&idsOf(H.twCompose(clFeats,{year:'2022',bbox:gulf}))==='C3'
  &&idsOf(H.twCompose(clFeats,{year:'2022',vid:'MV-0001'}))==='C1'
  &&idsOf(H.twCompose(clFeats,{year:'2024'}))==='C2,C4'
  &&H.twInYear('2021-12-15','2022-01-10','2022'),
  H&&H.__err?H: {year:idsOf(H&&H.twCompose?H.twCompose(clFeats,{year:'2022'}):[])});
const tagged=H&&H.clTagCruise?H.clTagCruise(H.twCompose(clFeats,{year:'2022',vid:'MV-0001'}),{id:'C1',vid:'MV-0001'}):[];
ok('selecting a cruise tags that line and leaves the ship filter to twCompose',
  idsOf(tagged)==='C1'
  &&tagged[0]&&tagged[0].properties&&tagged[0].properties.cm===1
  &&idsOf(H.clTagCruise(H.twCompose(clFeats,{year:'2022',vid:'MV-0001'}),null))==='C1'
  &&/clTagCruise\(twCompose\(CL\.features/.test(mapHtml)
  &&/vid:wwVid\(\)/.test(mapHtml)
  &&/function clFilter/.test(mapHtml));

const clStart=mapHtml.indexOf('function clThemeColors');
const clEnd=mapHtml.indexOf('function cmDayLines');
const clBlock=clStart>=0&&clEnd>clStart?mapHtml.slice(clStart,clEnd):'';
const layerStart=mapHtml.indexOf("id:'cruise-lines'");
const layerBlock=layerStart>=0?mapHtml.slice(layerStart,layerStart+900):'';
ok('map_classic.html draws a cruise-lines layer and hit layer from data/cruise_lines.json',
  /id:'cruise-lines'/.test(mapHtml)
  &&/id:'cruise-lines-hit'/.test(mapHtml)
  &&/addSource\('cruise-lines'/.test(mapHtml)
  &&/fetch\('data\/cruise_lines\.json',\{credentials:'same-origin'\}\)/.test(mapHtml)
  &&(mapHtml.match(/fetch\('data\/cruise_lines\.json'/g)||[]).length===1
  &&/function clLoad/.test(mapHtml)
  &&/about 700 KB raw/.test(mapHtml)
  &&/about 150 KB gzip/.test(mapHtml));
ok('cruise line popup and click handlers use textContent, not innerHTML, and open data links safely',
  clBlock.length>200
  &&!/innerHTML/.test(clBlock)
  &&/textContent/.test(clBlock)
  &&/createElement/.test(clBlock)
  &&/setDOMContent/.test(clBlock)
  &&/function clPopup/.test(mapHtml)
  &&/function clClick/.test(mapHtml)
  &&/twPickCruise/.test(clBlock)
  &&/data-cl-popup/.test(clBlock)
  &&/target','_blank'/.test(clBlock)
  &&/rel','noopener'/.test(clBlock)
  &&!/\.innerHTML\s*=/.test(mapHtml));
ok('cruise line paint uses theme tokens, not hard-coded hex colors',
  /--rv-cruise-a:var\(--rv-accent\)/.test(styleCss)
  &&/--rv-cruise-b:var\(--rv-brand\)/.test(styleCss)
  &&/getPropertyValue\('--rv-cruise-a'\)/.test(mapHtml)
  &&/getPropertyValue\('--rv-cruise-b'\)/.test(mapHtml)
  &&!/#[0-9a-fA-F]{3,8}/.test(clBlock)
  &&!/#[0-9a-fA-F]{3,8}/.test(layerBlock)
  &&/line-color':'transparent'/.test(mapHtml));
const feat=id=>({layer:{id},properties:{kind:id}});
ok('pickLineClick prefers a cruise line over a day line no matter the query order',
  H&&!H.__err
  &&H.LINE_CLICK_ORDER[0]==='cruise-lines-hit'&&H.LINE_CLICK_ORDER[1]==='cruise-lines'
  &&H.LINE_CLICK_ORDER.indexOf('aisg-hit')>H.LINE_CLICK_ORDER.indexOf('cruise-lines')
  &&H.pickLineClick([feat('aisg-hit'),feat('cruise-lines-hit')],H.LINE_CLICK_ORDER).layer.id==='cruise-lines-hit'
  &&H.pickLineClick([feat('aisg-pt'),feat('cruise-lines')],H.LINE_CLICK_ORDER).layer.id==='cruise-lines'
  &&H.pickLineClick([feat('cruise-lines-hit'),feat('aisg-hit')],H.LINE_CLICK_ORDER).layer.id==='cruise-lines-hit'
  &&H.pickLineClick([feat('aisg-hit')],H.LINE_CLICK_ORDER).layer.id==='aisg-hit'
  &&H.pickLineClick([feat('aisg-pt')],H.LINE_CLICK_ORDER).layer.id==='aisg-pt'
  &&H.pickLineClick([],H.LINE_CLICK_ORDER)==null
  &&H.pickLineClick([feat('dg')],H.LINE_CLICK_ORDER)==null,
  H&&H.__err?H:null);
ok('map click uses one queryRenderedFeatures call with LINE_CLICK_ORDER instead of per-layer handlers',
  /pickLineClick\(map\.queryRenderedFeatures\(ev\.point,\{layers\}\),LINE_CLICK_ORDER\)/.test(mapHtml)
  &&/map\.on\('click',lineClick\)/.test(mapHtml)
  &&!/map\.on\('click','cruise-lines-hit',clClick\)/.test(mapHtml)
  &&!/map\.on\('click',l,wwPopup\)/.test(mapHtml)
  &&/function clClick/.test(mapHtml)
  &&/const lineClick=ev=>/.test(mapHtml));
ok('hover cursor is pointer and ?cruise= still selects the cruise whose line is tagged',
  /style\.cursor='pointer'/.test(mapHtml)
  &&/wantCruiseMatch=parseCruiseId\(RV\.qs\('cruise'\)\)/.test(mapHtml)
  &&/clTagCruise\(twCompose\(CL\.features/.test(mapHtml));
ok('hidden proof-of-concept tools stay hidden and new copy has no em dash or en dash',
  /class="d-none" data-hidden-for-poc/.test(mapHtml)
  &&!DASH.test(clBlock)
  &&!DASH.test((mapHtml.match(/Cruise lines are one simplified[\s\S]{0,400}/)||[''])[0])
  &&!DASH.test((guide.match(/Each matched cruise is also drawn[\s\S]{0,500}/)||[''])[0]));
ok('guide and About this data mention simplified cruise lines, A and B levels, and click for details',
  /Each matched cruise is also drawn as one simplified cruise line \(level A or B\)/.test(guide)
  &&guide.includes('Click a line for the cruise id, ship name, dates, match badge')
  &&guide.includes('Positions are shown only as simplified lines. Raw positions are not redistributed.')
  &&/Cruise lines are one simplified line per matched cruise \(levels A and B\)/.test(mapHtml)
  &&mapHtml.includes('Click a line for the cruise id, ship name, dates, match badge, and data link')
  &&mapHtml.includes('Positions are shown only as simplified lines. Raw positions are not redistributed.')
  &&/Year defaults to 2024\. All years remains an option\. The year list is built from the years present in the imported cruise tracks\. Cruise tracks \(R2R \/ NCEI\) are on when the page opens\. Active uncrewed deployments are on when the page opens\. The uncrewed controls and the month window tools stay hidden while the proof of concept is refined\./.test(mapHtml));
ok('new map, guide, and test copy does not name a vendor',
  !namesProvider(clBlock)&&!namesProvider(guide.slice(guide.indexOf('id="map"'),guide.indexOf('id="schedules"')))
  &&!namesProvider(mapHtml.slice(mapHtml.indexOf('id="cm-win-help"'),mapHtml.indexOf('id="map-about"')+800)));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('cruise_lines_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
