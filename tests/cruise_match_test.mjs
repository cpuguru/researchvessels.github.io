// Cruise-match proof of concept: index schema, map_classic.html guards, deep-link parser. No browser.
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const idx=JSON.parse(readFileSync(path.join(root,'data/cruise_index.json'),'utf8'));
const mapHtml=readFileSync(path.join(root,'map_classic.html'),'utf8');
const styleCss=readFileSync(path.join(root,'assets/style.css'),'utf8');
const about=readFileSync(path.join(root,'about.html'),'utf8');
const guide=readFileSync(path.join(root,'guide.html'),'utf8');
const app=readFileSync(path.join(root,'assets/app.js'),'utf8');
const man=JSON.parse(readFileSync(path.join(root,'data/ais_tracks/manifest.json'),'utf8'));
const method='Matched automatically by comparing the scheduled dates and ports with vessel position reports. Position sources: the 2021-2025 worldwide AIS set (hourly, 2021-08-09 to 2025-04-17) and US coastal AIS (Marine Cadastre, public domain). A means positions cover the cruise window, show the ship underway, and show departure and arrival near the scheduled ports. B means part of that is confirmed. A match is evidence that the ship was probably on this cruise, not proof that any data were collected. Positions are shown only as simplified lines. Raw positions are not redistributed.';

ok('cruise index has a meta block with the method note and the 2021-08-09 to 2025-04-17 period',
  idx.meta&&idx.meta.method_note===method
  &&idx.meta.period&&idx.meta.period.start==='2021-08-09'&&idx.meta.period.end==='2025-04-17');

const cruises=Array.isArray(idx.cruises)?idx.cruises:[];
const ids=new Set();
const levels={A:0,B:0,other:0};
const forbidden=[];
const geoRe=/^(lat|lon|latitude|longitude|mmsi|time|timestamp|coord|coords|coordinates|geometry)$/i;
function walk(v,p){
  if(v&&typeof v==='object'){
    if(Array.isArray(v)){v.forEach((x,i)=>walk(x,p+'['+i+']'));return}
    Object.keys(v).forEach(k=>{
      if(geoRe.test(k))forbidden.push(p+'.'+k);
      walk(v[k],p+'.'+k);
    });
  }
}
walk(idx,'index');
let dup=0;
for(const c of cruises){
  if(ids.has(c.id))dup++;
  ids.add(c.id);
  if(c.level==='A')levels.A++;
  else if(c.level==='B')levels.B++;
  else levels.other++;
}
ok('index has 928 cruises, unique ids, and levels A 522 / B 406 only',
  cruises.length===928&&ids.size===928&&dup===0&&levels.A===522&&levels.B===406&&levels.other===0,
  {n:cruises.length,unique:ids.size,dup,levels});
ok('index has no lat, lon, time, or MMSI fields',forbidden.length===0,forbidden.slice(0,8));

const manIds=new Set(Object.keys(man.by_vessel_id||{}));
const ships=new Set(cruises.map(c=>c.rvorg_vessel_id));
const unmatched=[...ships].filter(id=>!manIds.has(id));
ok('every cruise ship id is an AIS-manifest rvorg_vessel_id',unmatched.length===0&&ships.size>0,unmatched.slice(0,8));

const helperBlock=(mapHtml.match(/\/\* cruise-match-helpers \*\/([\s\S]*?)\/\* \/cruise-match-helpers \*\//)||[])[1]||'';
ok('map_classic.html exposes extractable cruise-match helpers',helperBlock.includes('parseCruiseId')&&helperBlock.includes('usableScheduleBbox')&&helperBlock.includes('twDataUrl')&&helperBlock.includes('twYearsNeeded')&&helperBlock.includes('twCompose')&&helperBlock.includes('twParseYear')&&helperBlock.includes('twCruiseHit'));
let H=null;
try{H=new Function(helperBlock+'; return {parseCruiseId,isoDay,datesOverlap,scheduleLonSpan,usableScheduleBbox,cmSourceLabel,twParseYear,twWantYear,twYearSpan,twInYear,twYearsNeeded,twFeatureHitsBbox,twCruiseHit,twCompose,twCruiseId,twPorts,twDataUrl,twMatchLevel,twCsvHeader,twCsvForbidden,scheduleCruiseCandidate,TW_CSV,TW_D0,TW_D1,TW_YEARS,TW_YEAR_DEFAULT};')()}catch(err){H={__err:String(err&&err.message||err)}}
ok('deep-link parser accepts cruise ids and drops hostile values',
  H&&!H.__err
  &&H.parseCruiseId('TN440')==='TN440'
  &&H.parseCruiseId('HLY2202')==='HLY2202'
  &&H.parseCruiseId('AE2115')==='AE2115'
  &&H.parseCruiseId(' map.html?cruise=x ')===''
  &&H.parseCruiseId('<img src=x>')===''
  &&H.parseCruiseId('javascript:alert(1)')===''
  &&H.parseCruiseId('MV-0423:HRS2510')===''
  &&H.parseCruiseId('')===''
  &&/RV\.qs\('cruise'\)/.test(mapHtml)
  &&/RV\.qs\('ship'\)/.test(mapHtml)
  &&/RV\.qs\('year'\)/.test(mapHtml)
  &&!/RV\.qs\('d0'\)/.test(mapHtml)
  &&!/RV\.qs\('d1'\)/.test(mapHtml),
  H&&H.__err?H:null);
ok('date overlap is inclusive on YYYY-MM-DD',
  H&&H.datesOverlap('2022-01-01T00:00Z','2022-01-10T12:00Z','2022-01-10','2022-01-20')
  &&H.datesOverlap('2022-01-10','2022-01-20','2022-01-01','2022-01-10')
  &&!H.datesOverlap('2022-01-01','2022-01-09','2022-01-10','2022-01-20')
  &&H.cmSourceLabel('worldwide+coastal')==='both'
  &&H.cmSourceLabel('worldwide')==='worldwide'
  &&H.cmSourceLabel('coastal')==='coastal');

const wide=[];
const world=[];
const byId=new Map();
for(const name of readdirSync(path.join(root,'data/schedules'))){
  if(!name.endsWith('.json'))continue;
  const j=JSON.parse(readFileSync(path.join(root,'data/schedules',name),'utf8'));
  for(const e of j.entries||[]){
    const b=e.bbox;
    if(!Array.isArray(b)||b.length<4)continue;
    const span=H.scheduleLonSpan(b);
    const cid=e.r2r_cruise_id||e.id;
    if(span>=340){
      wide.push({id:cid,span,bbox:b});
      byId.set(cid,{span,bbox:b});
    }
    if(span>=359)world.push(cid);
  }
}
ok('schedule JSON has 142 cruise ids whose longitude box spans the whole world, including HLY2202, NBP1501, and NA166',
  new Set(world).size===142
  &&['HLY2202','NBP1501','NA166'].every(id=>byId.has(id)&&byId.get(id).span>=340),
  {world:new Set(world).size,wide:wide.length});
ok('bbox guard skips schedule boxes spanning 340 deg lon and keeps a regional box',
  H&&H.usableScheduleBbox(byId.get('HLY2202').bbox)===null
  &&H.usableScheduleBbox(byId.get('NBP1501').bbox)===null
  &&H.usableScheduleBbox(byId.get('NA166').bbox)===null
  &&H.usableScheduleBbox([-76,36,-72,40])
  &&JSON.stringify(H.usableScheduleBbox([-76,36,-72,40]))==='[-76,36,-72,40]'
  &&H.usableScheduleBbox([-180,-90,180,90])===null
  &&/span>=340/.test(mapHtml)
  &&/function fitScheduleBbox/.test(mapHtml)
  &&/function drawScheduleBbox/.test(mapHtml)
  &&/usableScheduleBbox\(box\)/.test(mapHtml)
  &&/SCHEDULE_LON_MAX:340/.test(mapHtml));

const panelStart=mapHtml.indexOf('id="cm-panel"');
const panel=panelStart>=0?mapHtml.slice(panelStart,mapHtml.indexOf('id="map-about-btn"')):'';
const helperToEnd=mapHtml.slice(mapHtml.indexOf('/* cruise-match-helpers */'),mapHtml.indexOf('window.__rvCruiseMatch'));
ok('new cruise-match markup and helpers do not use innerHTML',
  panel.length>200&&!/innerHTML/.test(panel)&&!/innerHTML/.test(helperToEnd)
  &&/textContent/.test(helperToEnd)&&/createElement/.test(helperToEnd)
  &&/replaceChildren/.test(helperToEnd));
ok('new cruise-match text has no em dash or en dash',
  !DASH.test(panel)&&!DASH.test(helperToEnd)&&!DASH.test(method)
  &&!DASH.test(guide.slice(guide.indexOf('id="map"'),guide.indexOf('id="schedules"')))
  &&!DASH.test(about.slice(about.indexOf('data/cruise_index.json'),about.indexOf('data/cruise_index.json')+800)));
ok('Worldwide AIS layer is on by default with no cruise selected',
  /id="aisg-on"[^>]*\bchecked\b/.test(mapHtml)
  &&/wantAisg=true/.test(mapHtml)
  &&/id="cm-ship"[^>]*>\s*<option value="">Choose a ship<\/option>/.test(mapHtml)
  &&/CM=\{sel:null/.test(mapHtml));
ok('cruise match panel has accessible labels, a Year select, and a Clear button',
  /<label[^>]+for="cm-ship">Ship<\/label>/.test(mapHtml)
  &&/<label[^>]+for="cm-cruise">Cruise<\/label>/.test(mapHtml)
  &&/<label[^>]+for="cm-year">Year<\/label>/.test(mapHtml)
  &&/<select[^>]*id="cm-year"/.test(mapHtml)
  &&/<option value="">All years<\/option>/.test(mapHtml)
  &&!/<option value="" selected>/.test(mapHtml)
  &&/<option value="2021">2021 \(from 9 Aug\)<\/option>/.test(mapHtml)
  &&/<option value="2022">2022<\/option>/.test(mapHtml)
  &&/<option value="2023">2023<\/option>/.test(mapHtml)
  &&/<option value="2024" selected>2024<\/option>/.test(mapHtml)
  &&/<option value="2025">2025 \(to 17 Apr\)<\/option>/.test(mapHtml)
  &&!/id="cm-d0"/.test(mapHtml)
  &&!/id="cm-d1"/.test(mapHtml)
  &&!/<input[^>]*type="date"/.test(panel)
  &&/id="cm-clear"[^>]*aria-label="Clear cruise match"/.test(mapHtml)
  &&/Ships and cruises in this year/.test(mapHtml)
  &&/id="cm-csv"/.test(mapHtml)
  &&/ships-cruises-all-years\.csv/.test(mapHtml)
  &&/ships-cruises-'\+TW\.year\+'/.test(mapHtml));
ok('Home stays first in the top nav',/const TOP=\[\s*\['index\.html','Home'\]/.test(app));
ok('guide map section mentions the Ship map year, drawn box, ?year=, ?ship=, and the previous-map ?cruise= link',
  guide.includes('>Ship map<')&&guide.includes('?cruise=')&&guide.includes('?ship=')&&guide.includes('?year=2022')&&guide.includes('?bbox=')&&guide.includes('the 2021-2025 worldwide AIS set')&&guide.includes('Download list saves a CSV')&&guide.includes('2026 is the default')&&guide.includes('All years remains an option')&&guide.includes('A drawn box')&&guide.includes('Enter Lat/Lon opens the same form')&&guide.includes('Clear area drops the box')&&guide.includes('cruise-tracks-2024.csv')&&guide.includes('map_classic.html?cruise=TN440')&&guide.includes('Cruise tracks (R2R / NCEI) are on when the page opens')&&guide.includes('Vessel position markers are off')&&!guide.includes('Ships and cruises in this year')&&!guide.includes('ships-cruises-2024.csv'));
ok('About data credits note data/cruise_index.json next to Marine Cadastre with the method note',
  about.includes('data/cruise_index.json')
  &&about.includes('Marine Cadastre')
  &&about.includes(method)
  &&about.includes('AIS data: U.S. Bureau of Ocean Energy Management and NOAA Office for Coastal Management,'));
ok('about page describes cruise tracks on by default and AIS day lines omitted when an R2R track exists',
  about.includes('The Ship map shows cruise tracks (R2R / NCEI) and the 2021-2025 worldwide AIS set when it opens.')
  &&about.includes('A ship with an R2R track in the selected year is drawn from that track, and its AIS day lines are not drawn on top.')
  &&about.includes('Uncrewed platforms start off and can be turned on in Layers.')
  &&about.includes('A month window is not on the Ship map.')
  &&!about.includes('Imported R2R / NCEI cruise tracks stay on the map but are hidden for now'));
ok('new copy uses the 2021-2025 worldwide AIS set',
  /the 2021-2025 worldwide AIS set/.test(method)
  &&guide.includes('the 2021-2025 worldwide AIS set')
  &&about.includes('the 2021-2025 worldwide AIS set'));
ok('Clear restores saved worldwide AIS paint instead of a hard-coded color or width',
  /function cmSavePaint/.test(helperToEnd)
  &&/getPaintProperty\('aisg','line-color'\)/.test(helperToEnd)
  &&/getPaintProperty\('aisg','line-width'\)/.test(helperToEnd)
  &&/getPaintProperty\('aisg','line-opacity'\)/.test(helperToEnd)
  &&/getPaintProperty\('aisg-pt','circle-color'\)/.test(helperToEnd)
  &&/id:'aisg-hi'/.test(mapHtml)
  &&/cmThemeColor\(\)/.test(helperToEnd)
  &&!/#1d4ed8/.test(helperToEnd)
  &&!/setPaintProperty\('aisg','line-width',1\.6\)/.test(helperToEnd)
  &&!/setPaintProperty\('aisg-hi','line-color','#/.test(mapHtml));

const hidStart=mapHtml.indexOf('data-hidden-for-poc');
const hid=hidStart>=0?mapHtml.slice(hidStart,mapHtml.indexOf('id="cm-panel"')):'';
ok('other right-column tools are hidden for the proof of concept and stay in the DOM',
  /data-hidden-for-poc/.test(mapHtml)
  &&/class="d-none" data-hidden-for-poc/.test(mapHtml)
  &&/Restore by removing class="d-none"/.test(mapHtml)
  &&hid.includes('id="time-panel"')
  &&hid.includes('id="ais-panel"')
  &&!hid.includes('id="trk-panel"')
  &&mapHtml.indexOf('id="trk-panel"')<mapHtml.indexOf('data-hidden-for-poc')
  &&/id="trk-on"[^>]*\bchecked\b/.test(mapHtml)
  &&/wantTracks=true/.test(mapHtml)
  &&hid.includes('id="dep-panel"')
  &&hid.includes('id="y0"')
  &&!hid.includes('id="draw"')
  &&!hid.includes('id="copy-link"')
  &&!hid.includes('id="cm-bbox-tools"')
  &&!hid.includes('id="cm-panel"')
  &&mapHtml.indexOf('id="cm-bbox-tools"')>mapHtml.indexOf('class="rv-map-tools"')
  &&mapHtml.indexOf('id="cm-bbox-tools"')<mapHtml.indexOf('data-hidden-for-poc')
  &&mapHtml.indexOf('id="draw"')<mapHtml.indexOf('data-hidden-for-poc')
  &&mapHtml.indexOf('data-hidden-for-poc')<mapHtml.indexOf('id="cm-panel"')
  &&mapHtml.indexOf('id="cm-panel"')>mapHtml.indexOf('</div>',mapHtml.indexOf('data-hidden-for-poc')));
const toolsRule=(styleCss.match(/@media\(min-width:992px\)\{[\s\S]*?\}/)||[])[0]||'';
ok('right-hand map tools column is not height-matched to the map and the ships list has no inner max-height',
  /class="rv-map-tools"/.test(mapHtml)
  &&!/\.rv-map-tools\{[^}]*max-height/.test(styleCss)
  &&!/\.rv-map-tools\{[^}]*overflow:\s*auto/.test(styleCss)
  &&!/#cm-win\{[^}]*max-height/.test(styleCss)
  &&!/#cm-win\{[^}]*overflow:\s*auto/.test(styleCss)
  &&/div#map:not\(\.rv-map-sm\)\{height:clamp\(360px,calc\(100vh - 19rem\),640px\)\}/.test(toolsRule)
  &&!/innerHTML/.test(styleCss),
  {toolsRule});

const r2rSample={id:'r2r:TN440',r2r_cruise_id:'TN440',source:{type:'r2r',url:'https://www.rvdata.us/search/cruise/TN440'},ports:{depart:{raw:'San Diego'},arrive:{raw:'San Diego'}}};
const wcvpSample={id:'wcvp:abc',source:{type:'wcvp',url:'https://marineops.oregonstate.edu/west-coast-van-pool'}};
const mfpSample={id:'mfp:noaa:1',source:{type:'mfp',url:'https://www.mfp.us/programme/gridtimeline'}};
ok('year overlap is inclusive and year shards include the previous year',
  H&&!H.__err
  &&H.datesOverlap('2022-03-01','2022-03-10','2022-03-10','2022-03-20')
  &&!H.datesOverlap('2022-03-01','2022-03-09','2022-03-10','2022-03-20')
  &&H.TW_D0==='2021-08-09'&&H.TW_D1==='2025-04-17'
  &&JSON.stringify(H.TW_YEARS)==='["2021","2022","2023","2024","2025"]'
  &&H.twParseYear('2022')==='2022'
  &&H.twParseYear('all')===''
  &&H.twParseYear('2019')===''
  &&H.twParseYear('2022-01-01')===''
  &&H.TW_YEAR_DEFAULT==='2024'
  &&H.twWantYear(null)==='2024'
  &&H.twWantYear('')==='2024'
  &&H.twWantYear('all')===''
  &&H.twWantYear('2022')==='2022'
  &&H.twWantYear('2019')===''
  &&/twWantYear\(RV\.qs\('year'\)\)/.test(mapHtml)
  &&/\$\('cm-year'\)\.value=wantYear/.test(mapHtml)
  &&!/if\(wantYear&&\$\('cm-year'\)\)/.test(mapHtml)
  &&JSON.stringify(H.twYearSpan('2021'))==='["2021-08-09","2021-12-31"]'
  &&JSON.stringify(H.twYearSpan('2025'))==='["2025-01-01","2025-04-17"]'
  &&H.twInYear('2021-08-09','2021-08-09','2021')
  &&!H.twInYear('2021-08-08','2021-08-08','2021')
  &&H.twInYear('2021-12-15','2022-01-10','2022')
  &&JSON.stringify(H.twYearsNeeded('2022'))==='[2021,2022]'
  &&H.twYearsNeeded('').indexOf(2020)>=0
  &&H.twYearsNeeded('').indexOf(2025)>=0);
ok('schedule data links use stored R2R repository URLs and never invent other hosts',
  H&&H.twDataUrl(r2rSample)==='https://www.rvdata.us/search/cruise/TN440'
  &&H.twDataUrl(wcvpSample)===''
  &&H.twDataUrl(mfpSample)===''
  &&H.twDataUrl({source:{type:'r2r',url:'javascript:alert(1)'}})===''
  &&H.twCruiseId(r2rSample)==='TN440'
  &&H.twPorts(r2rSample)==='San Diego'
  &&H.twMatchLevel({level:'A',strict:true})==='strict A'
  &&H.twMatchLevel({level:'B'})==='B'
  &&H.twMatchLevel(null)==='not matched');
const csvHead=H&&H.twCsvHeader?H.twCsvHeader():'';
const csvKeys=H&&H.TW_CSV?H.TW_CSV:[];
ok('CSV header is ids, dates, ports, level, and link only, with no coordinate, time, or MMSI columns',
  csvHead==='ship_id,ship_name,ais_days,cruise_id,start,end,ports,level,data_url'
  &&csvKeys.length===9
  &&csvKeys.every(k=>!H.twCsvForbidden(k))
  &&['lat','lon','mmsi','time','timestamp','coordinates'].every(k=>H.twCsvForbidden(k))
  &&/Download list \(CSV\)/.test(panel)
  &&/twCsvText/.test(helperToEnd)
  &&!/innerHTML/.test(helperToEnd));

const mab=[-76,36,-72,40];
const drawn=[-70,40,-68,42];
const gulf=[-98,18,-80,31];
const feat=(vid,day,coords)=>({type:'Feature',properties:{vid,kind:'track',start:day,end:day},geometry:{type:'MultiLineString',coordinates:[coords]}});
const feats=[
  feat('MV-0001','2022-03-01',[[-74,38],[-73.5,38.2]]),
  feat('MV-0001','2024-06-01',[[-74,38],[-73.5,38.2]]),
  feat('MV-0002','2022-06-01',[[-90,25],[-89,25]]),
  feat('MV-0003','2021-08-10',[[-75,37],[-74.5,37.2]]),
  feat('MV-0004','2024-03-01',[[-69,41],[-69.2,41.1]]),
  feat('MV-0004','2022-03-01',[[-69,41],[-69.2,41.1]]),
  feat('MV-0005','2024-03-01',[[-90,25],[-89,25]])
];
const featIds=list=>(list||[]).map(f=>f.properties.vid+'@'+f.properties.start).sort().join(',');
const regionThenAll=H&&H.twCompose?H.twCompose(feats,{year:'',bbox:mab}):[];
const regionThenYear=H&&H.twCompose?H.twCompose(feats,{year:'2022',bbox:mab}):[];
const yearThenNone=H&&H.twCompose?H.twCompose(feats,{year:'2022'}):[];
const yearThenRegion=H&&H.twCompose?H.twCompose(feats,{year:'2022',bbox:mab}):[];
const backToAll=H&&H.twCompose?H.twCompose(feats,{year:'all',bbox:mab}):[];
ok('region and year compose in either order and All years restores the region set',
  H&&!H.__err&&typeof H.twCompose==='function'
  &&featIds(regionThenAll)==='MV-0001@2022-03-01,MV-0001@2024-06-01,MV-0003@2021-08-10'
  &&featIds(regionThenYear)==='MV-0001@2022-03-01'
  &&featIds(yearThenNone)==='MV-0001@2022-03-01,MV-0002@2022-06-01,MV-0004@2022-03-01'
  &&featIds(yearThenRegion)==='MV-0001@2022-03-01'
  &&featIds(backToAll)==='MV-0001@2022-03-01,MV-0001@2024-06-01,MV-0003@2021-08-10'
  &&featIds(H.twCompose(feats,{year:'2024',bbox:mab,cruise:{vid:'MV-0002',start:'2022-06-01',end:'2022-06-01'}}))===''
  &&/function wwList\(\)/.test(mapHtml)
  &&/twCompose\(WW\.features/.test(mapHtml)
  &&/function refresh\(\)\{[\s\S]*?wwTimeFilter\(\)/.test(mapHtml)
  &&/wwTimeFilter\(\);if\(bbox\)\{areaHead\(\);trkResults\(\);aisResults\(\);depResults\(\)\}twDebounce\(twRefresh,200\)\}/.test(mapHtml)
  &&/setLayoutProperty\(l,'visibility','visible'\)/.test(mapHtml)
  &&!/list\.length\?'visible':'none'/.test(mapHtml),
  {regionThenAll:featIds(regionThenAll),regionThenYear:featIds(regionThenYear),yearThenNone:featIds(yearThenNone),yearThenRegion:featIds(yearThenRegion),backToAll:featIds(backToAll),err:H&&H.__err});
const drawThenYear=H&&H.twCompose?H.twCompose(feats,{year:'2024',bbox:drawn}):[];
const yearThenDraw=H&&H.twCompose?H.twCompose(feats,{year:'2022',bbox:drawn}):[];
const drawThenClear=H&&H.twCompose?H.twCompose(feats,{year:'2024',bbox:null}):[];
const drawThenPreset=H&&H.twCompose?H.twCompose(feats,{year:'2024',bbox:gulf}):[];
const presetThenDraw=H&&H.twCompose?H.twCompose(feats,{year:'2024',bbox:drawn}):[];
ok('drawn box composes with year like a preset; Clear drops the box; a preset replaces the drawn box',
  featIds(drawThenYear)==='MV-0004@2024-03-01'
  &&featIds(yearThenDraw)==='MV-0004@2022-03-01'
  &&featIds(drawThenClear)==='MV-0001@2024-06-01,MV-0004@2024-03-01,MV-0005@2024-03-01'
  &&featIds(drawThenPreset)==='MV-0005@2024-03-01'
  &&featIds(presetThenDraw)==='MV-0004@2024-03-01'
  &&featIds(H.twCompose(feats,{year:'2024'}))===featIds(drawThenClear)
  &&/id="cm-bbox-tools"/.test(mapHtml)
  &&/id="draw"/.test(mapHtml)&&/id="clear"/.test(mapHtml)&&/id="copy-link"/.test(mapHtml)
  &&/function fillRegionPresets/.test(mapHtml)
  &&/bbox:bbox/.test(mapHtml)
  &&!/bbox:CM\.sel\?null:bbox/.test(mapHtml)
  &&/if\(bbox&&!twFeatureHitsBbox\(f,bbox\)\)return/.test(mapHtml),
  {drawThenYear:featIds(drawThenYear),yearThenDraw:featIds(yearThenDraw),drawThenClear:featIds(drawThenClear),drawThenPreset:featIds(drawThenPreset)});
const shipOnly=H&&H.twCompose?H.twCompose(feats,{year:'2024',vid:'MV-0001'}):[];
const shipBox=H&&H.twCompose?H.twCompose(feats,{year:'2024',bbox:mab,vid:'MV-0001'}):[];
const shipYear=H&&H.twCompose?H.twCompose(feats,{year:'2022',vid:'MV-0001'}):[];
const shipCruise=H&&H.twCompose?H.twCompose(feats,{year:'2022',vid:'MV-0001',cruise:{vid:'MV-0001',start:'2022-03-01',end:'2022-03-01'}}):[];
const cruiseWrongYear=H&&H.twCompose?H.twCompose(feats,{year:'2024',vid:'MV-0002',cruise:{vid:'MV-0002',start:'2022-06-01',end:'2022-06-01'}}):[];
const cruiseWrongBox=H&&H.twCompose?H.twCompose(feats,{year:'2022',bbox:mab,vid:'MV-0002',cruise:{vid:'MV-0002',start:'2022-06-01',end:'2022-06-01'}}):[];
const cruiseComposed=H&&H.twCompose?H.twCompose(feats,{year:'2022',bbox:gulf,vid:'MV-0002',cruise:{vid:'MV-0002',start:'2022-06-01',end:'2022-06-01'}}):[];
const shipRest=H&&H.twCompose?H.twCompose(feats,{year:'2022',vid:'MV-0001'}):[];
ok('ship-only and ship+cruise compose with year and region via twCompose',
  featIds(shipOnly)==='MV-0001@2024-06-01'
  &&featIds(shipBox)==='MV-0001@2024-06-01'
  &&featIds(shipYear)==='MV-0001@2022-03-01'
  &&featIds(shipCruise)==='MV-0001@2022-03-01'
  &&featIds(cruiseWrongYear)===''
  &&featIds(cruiseWrongBox)===''
  &&featIds(cruiseComposed)==='MV-0002@2022-06-01'
  &&featIds(shipRest)==='MV-0001@2022-03-01'
  &&H.twCruiseHit({vid:'MV-0001',start:'2022-03-01',end:'2022-03-01'},{vid:'MV-0001',start:'2022-03-01',end:'2022-03-01'})
  &&!H.twCruiseHit({vid:'MV-0001',start:'2024-06-01',end:'2024-06-01'},{vid:'MV-0001',start:'2022-03-01',end:'2022-03-01'})
  &&!H.twCruiseHit({vid:'MV-0002',start:'2022-03-01',end:'2022-03-01'},{vid:'MV-0001',start:'2022-03-01',end:'2022-03-01'})
  &&/function twTagCruise/.test(mapHtml)
  &&/function twExpandShip/.test(mapHtml)
  &&/function wwVid\(\)/.test(mapHtml)
  &&/u\.set\('ship',TW\.vid\)/.test(mapHtml)
  &&/RV\.qs\('ship'\)/.test(mapHtml)
  &&/twSyncTimeFromYear\(\)/.test(mapHtml.slice(mapHtml.indexOf('function cmSelect'),mapHtml.indexOf('function cmRefresh'))),
  {shipOnly:featIds(shipOnly),shipCruise:featIds(shipCruise),cruiseComposed:featIds(cruiseComposed)});

ok('scheduleCruiseCandidate rejects shipyard and keeps a cruise',
  H&&H.scheduleCruiseCandidate
  &&H.scheduleCruiseCandidate({entry_kind:'cruise'})===true
  &&H.scheduleCruiseCandidate({})===true
  &&H.scheduleCruiseCandidate({entry_kind:'shipyard'})===false
  &&H.scheduleCruiseCandidate({entry_kind:'transit'})===false
  &&H.scheduleCruiseCandidate({entry_kind:'maintenance'})===false
  &&/if\(!scheduleCruiseCandidate\(row\)\)return null/.test(mapHtml));
function shipyardLeak(){
  let yards=0,leaked=0,ifremer=0;
  for(const dir of ['data/schedules','data/schedules/intl']){
    const abs=path.join(root,dir);
    let names=[];
    try{names=readdirSync(abs);}catch(err){continue;}
    for(const name of names){
      if(!/^[0-9]{4}\.json$/.test(name))continue;
      const doc=JSON.parse(readFileSync(path.join(abs,name),'utf8'));
      for(const row of doc.entries||[]){
        if(row.entry_kind!=='shipyard')continue;
        yards++;
        if(String(row.id||'').startsWith('ifremer:'))ifremer++;
        if(H.scheduleCruiseCandidate(row))leaked++;
      }
    }
  }
  return {yards,leaked,ifremer};
}
const yardScan=H&&H.scheduleCruiseCandidate?shipyardLeak():{yards:0,leaked:1,ifremer:0};
ok('every shipyard schedule row is rejected as a map cruise track',yardScan.leaked===0&&yardScan.ifremer===115&&yardScan.yards>=115,yardScan);

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('cruise_match_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
