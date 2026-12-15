/* Pure geometry from assets/map_prototype.js: cleanParts, segCrossesBox,
   trackLead, and drawSplit. No browser. The page search loads the same slices. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src=readFileSync(fileURLToPath(new URL('../assets/map_prototype.js',import.meta.url)),'utf8');
function slice(start,end){
  const a=src.indexOf(start);
  const b=src.indexOf(end,a+start.length);
  if(a<0||b<0)throw new Error('Could not read '+start);
  return src.slice(a,b);
}
const okLL=(lon,lat)=>typeof lon==='number'&&typeof lat==='number'&&isFinite(lon)&&isFinite(lat)&&Math.abs(lon)<=180&&Math.abs(lat)<=90;
const body=slice('function cleanParts','const ALL_LABEL')+'\n'+slice('const SEG_MAX','function cruiseLinks');
const api=new Function('okLL',body+'\nreturn {cleanParts,segCrossesBox,trackLead,trackCrossesBox,drawSplit,cut180};')(okLL);
const {cleanParts,segCrossesBox,trackLead,trackCrossesBox,drawSplit,cut180}=api;

const box={w:-1,s:-1,e:1,n:1};
const line=coords=>({type:'LineString',coordinates:coords});
const multi=coords=>({type:'MultiLineString',coordinates:coords});
const NOTE='Approximate straight connector between distant fixes. Not evidence the ship sailed that line.';

function rawSpan(parts){
  let greenwich=false,long=false,n=0;
  for(const line of parts||[]){
    for(let i=1;i<line.length;i++){
      n++;
      const raw=Math.abs(line[i][0]-line[i-1][0]);
      if(raw>180)greenwich=true;
      const d=raw>180?360-raw:raw;
      if(Math.hypot(d,Math.abs(line[i][1]-line[i-1][1]))>5)long=true;
    }
  }
  return {n,greenwich,long};
}

test('a gap or a bad coordinate is not searched across',()=>{
  for(const bad of [null,'gap',[181,0],[0,91],['0',0],[]]){
    const parts=cleanParts(line([[-2,0],bad,[2,0]]));
    assert.deepEqual(parts,[]);
    assert.equal(trackCrossesBox(line([[-2,0],bad,[2,0]]),box),false);
    assert.equal(trackLead(line([[-2,0],bad,[2,0]]),box),'');
  }
  const split=cleanParts(line([[-3,0],[-2,0],null,[2,0],[3,0]]));
  assert.deepEqual(split,[[[-3,0],[-2,0]],[[2,0],[3,0]]]);
  assert.equal(trackCrossesBox(multi(split),box),false);
});

test('separate parts are not joined',()=>{
  const parts=cleanParts(multi([[[-3,0],[-2,0]],[[2,0],[3,0]]]));
  assert.equal(parts.length,2);
  assert.equal(trackCrossesBox(multi(parts),box),false);
  const drawn=drawSplit(parts);
  const ends=drawn.solid.map(seg=>[seg[0],seg[seg.length-1]]);
  assert.deepEqual(ends,[[[-3,0],[-2,0]],[[2,0],[3,0]]]);
  assert.equal(drawn.join.length,0);
});

test('a renderer chunk keeps the last vertex for the next segment',()=>{
  const coords=[];
  for(let i=0;i<8001;i++)coords.push([(i%100)*0.01,0]);
  const parts=cleanParts(line(coords));
  assert.equal(parts.length,2);
  assert.equal(parts[0].length,8000);
  assert.deepEqual(parts[1][0],parts[0][7999]);
  assert.deepEqual(parts[1][1],coords[8000]);
  const exact=[];
  for(let i=0;i<8000;i++)exact.push([0,0]);
  exact[1]=[0.1,0];
  const one=cleanParts(line(exact));
  assert.equal(one.length,1);
  assert.equal(one[0].length,8000);
});

test('both-outside segments qualify, and only a long connector is sparse',()=>{
  assert.equal(segCrossesBox([-2,0],[2,0],box),true);
  assert.equal(trackLead(line([[-2,0],[2,0]]),box),'segment');
  assert.equal(trackCrossesBox(line([[-2,0],[2,0]]),box),true);
  assert.equal(trackLead(line([[-4,0],[4,0]]),box),'sparse');
  assert.equal(trackCrossesBox(line([[-4,0],[4,0]]),box),true);
  assert.equal(trackLead(line([[-4,0],[4,0],[0,0]]),box),'vertex');
  assert.equal(segCrossesBox([0,2],[2,0],box),true);
  assert.equal(trackLead(line([[0,2],[2,0]]),box),'segment');
  assert.equal(segCrossesBox([1,-2],[1,2],box),true);
  assert.equal(trackLead(line([[1,1]]),box),'vertex');
  assert.equal(segCrossesBox([0,2.01],[2,0.01],box),false);
  assert.equal(trackCrossesBox(line([[0,2.01],[2,0.01]]),box),false);
});

test('a date-line crossing stays off Greenwich',()=>{
  const wrapped={w:179.5,s:-1,e:-179.5,n:1};
  const greenwich={w:-1,s:-1,e:1,n:1};
  assert.equal(trackLead(line([[179,0],[-179,0]]),wrapped),'segment');
  assert.equal(trackCrossesBox(line([[179,0],[-179,0]]),wrapped),true);
  assert.equal(trackCrossesBox(line([[0,0],[1,0]]),wrapped),false);
  assert.equal(trackCrossesBox(line([[179,0],[-179,0]]),greenwich),false);
  assert.ok(cut180([180,0],[-179,0]));
  const short=drawSplit([[[179,0],[-179,0]]]);
  assert.equal(short.join.length,0);
  assert.equal(rawSpan(short.solid).greenwich,false);
  assert.equal(rawSpan(short.solid).n>0,true);
  const hop=drawSplit([[[100,0],[-100,0]]]);
  assert.equal(hop.solid.length,0);
  assert.equal(rawSpan(hop.join).greenwich,false);
  assert.equal(hop.join.length,2);
  assert.equal(short.solid.length,2);
});

test('a date-line touch or a run along +/-180 is one piece',()=>{
  const drawn=(coords)=>{
    const out=drawSplit([coords]);
    const parts=out.solid.concat(out.join);
    assert.equal(rawSpan(parts).greenwich,false);
    assert.equal(rawSpan(parts).n>0,true);
    return out;
  };
  const west=drawn([[-179,0],[180,1]]);
  assert.equal(west.join.length,0);
  assert.deepEqual(west.solid,[[[-179,0],[-180,1]]]);
  const westBack=drawn([[180,1],[-179,0]]);
  assert.equal(westBack.join.length,0);
  assert.deepEqual(westBack.solid,[[[-180,1],[-179,0]]]);
  const east=drawn([[179,0],[-180,1]]);
  assert.equal(east.join.length,0);
  assert.deepEqual(east.solid,[[[179,0],[180,1]]]);
  const eastBack=drawn([[-180,1],[179,0]]);
  assert.equal(eastBack.join.length,0);
  assert.deepEqual(eastBack.solid,[[[180,1],[179,0]]]);
  const along=drawn([[180,0],[-180,1]]);
  assert.equal(along.join.length,0);
  assert.deepEqual(along.solid,[[[180,0],[180,1]]]);
  const alongBack=drawn([[-180,1],[180,0]]);
  assert.equal(alongBack.join.length,0);
  assert.deepEqual(alongBack.solid,[[[-180,1],[-180,0]]]);
});

test('the CSV note is the approximate-connector warning and the dedupe columns stay put',()=>{
  assert.match(src,/cruise_id,vessel_id,source,dates,vessel_name,metadata_url,doi_url,vessel_page_url,also_in_url,chief_scientist,route,type,license,note,cchdo_url/);
  assert.match(src,/csvCell\(rec\.note\)/);
  assert.equal(src.includes("return String(rec.v||'')+'|'+String(rec.src||'')+'|'+id;"),true);
  const note=src.match(/const APPROX_NOTE='([^']*)'/)[1];
  assert.equal(note,NOTE);
  assert.equal(/[\u2013\u2014]/.test(note),false);
  assert.equal(note.includes(','),false);
});
