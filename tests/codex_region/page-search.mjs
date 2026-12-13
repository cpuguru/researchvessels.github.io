/* Current ship-map area search, for the Codex cases.
   Uses cleanParts and trackCrossesBox from assets/map_prototype.js.
   Does not import the reference oracle or the expected case list.
   One hit per year-file feature. No date window inside a year, and no
   collapse when the same cruise is stored in two year files. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src=readFileSync(fileURLToPath(new URL('../../assets/map_prototype.js',import.meta.url)),'utf8');
function slice(start,end){
  const a=src.indexOf(start);
  const b=src.indexOf(end,a+start.length);
  if(a<0||b<0)throw new Error('Could not read '+start+' from assets/map_prototype.js');
  return src.slice(a,b);
}
if(src.indexOf('const SEG_MAX=')<0)throw new Error('Could not find SEG_MAX in assets/map_prototype.js');
const okLL=(lon,lat)=>typeof lon==='number'&&typeof lat==='number'&&isFinite(lon)&&isFinite(lat)&&Math.abs(lon)<=180&&Math.abs(lat)<=90;
const body=slice('function cleanParts','const ALL_LABEL')+'\n'+slice('const SEG_MAX','function cruiseLinks');
const load=new Function('okLL',body+'\nreturn {cleanParts, trackCrossesBox};');
const {cleanParts,trackCrossesBox}=load(okLL);

export function search(query, packs){
  const [w,s,e,n]=query.box;
  const box={w,s,e,n};
  const y0=String(query.start).slice(0,4), y1=String(query.end).slice(0,4);
  const keys=[];
  for(const pack of packs){
    const year=String(pack&&pack.year||'');
    if(year<y0||year>y1)continue;
    const vessels=pack.vessels&&typeof pack.vessels==='object'?pack.vessels:{};
    for(const vid of Object.keys(vessels)){
      const slices=Array.isArray(vessels[vid])?vessels[vid]:[vessels[vid]];
      for(const sliceRow of slices){
        const features=sliceRow&&Array.isArray(sliceRow.features)?sliceRow.features:[];
        for(const f of features){
          const parts=cleanParts(f&&f.geometry);
          if(!parts.length)continue;
          if(!trackCrossesBox({type:'MultiLineString',coordinates:parts},box))continue;
          const cid=String((f.properties||{}).cruise_id||'');
          keys.push(vid+'/'+cid);
        }
      }
    }
  }
  return keys;
}
