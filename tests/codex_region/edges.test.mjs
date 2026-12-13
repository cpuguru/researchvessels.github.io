import test from 'node:test';
import assert from 'node:assert/strict';
import { assessGeometry as hit, checkBox, validDay, dateRange, search } from './reference.mjs';
import { loadYear } from './years.mjs';
const line=(...coordinates)=>({type:'LineString',coordinates});
const box=[-1,-1,1,1];
const wrapped=[179.5,-1,-179.5,1];
const fixture=year=>loadYear(year);

test('Both endpoints outside and the segment passes through',()=>{
  assert.equal(hit(line([-2,0],[2,0]),box),'segment');
  assert.equal(hit(line([0,2],[2,0]),box),'segment'); // touches one corner
  assert.equal(hit(line([0,2.01],[2,0.01]),box),null);
  assert.equal(hit(line([1,-1],[3,2]),box),'vertex');
});
test('No invented links between multipart lines or across invalid coordinates',()=>{
  assert.equal(hit({type:'MultiLineString',coordinates:[[[-3,0],[-2,0]],[[2,0],[3,0]]]},box),null);
  for (const bad of [null,[],['',0],[181,0],[NaN,0],[0,91]])
    assert.equal(hit(line([-2,0],bad,[2,0]),box),null);
});
test('Sparse published connector is a lead with a warning',()=>{
  assert.equal(hit(line([-4,0],[4,0]),box),'sparse-segment');
  assert.equal(hit(line([-4,0],[4,0],[0,0]),box),'vertex');
});
test('Antimeridian, both directions, Greenwich exclusion and unverified jumps',()=>{
  for (const g of [line([179,0],[-179,0]),line([-179,0],[179,0])]) {
    assert.equal(hit(g,wrapped),null);
    assert.equal(hit(g,wrapped,{continuousSeam:true}),'segment');
    assert.equal(hit(g,box,{continuousSeam:true}),null);
  }
  assert.equal(hit(line([-180,0],[-179,0]),[178,-1,180,1]),'vertex');
  assert.equal(hit(line([-179.6,2],[-179.4,0]),wrapped),'segment');
  assert.equal(hit(line([-179.6,4],[-179.4,0]),wrapped),null);
  assert.equal(hit(line([0,0],[1,0]),wrapped),null);
});
test('Use W,S,E,N and reject zero or illegal extents',()=>{
  for (const b of [[1,2,1,3],[180,-4,-180,4],[-3,1,3,1],[-181,0,1,1],[0,0,1,91],[0,0,Infinity,1],['0',1,2,3]])
    assert.throws(()=>checkBox(b));
  assert.deepEqual(checkBox([-180,-90,180,90]),[-180,-90,180,90]);
});
test('Calendar validation and titles containing numbers',()=>{
  assert.ok(validDay('2024-02-29'));
  assert.ok(!validDay('2023-02-29'));
  assert.equal(dateRange('2024-01-02 to 2024-01-01'),null);
  assert.equal(dateRange('unknown'),null);
  assert.deepEqual(dateRange('2024-05-14 to 2024-06-09 · EX2402'),['2024-05-14','2024-06-09']);
});
test('Inclusive endpoints and no evidence of an exact crossing date',()=>{
  const p=fixture(2024);
  const on=day=>search({box:[-157,15,-155,17],start:day,end:day},[p]).find(r=>r.key==='MV-0751/EX2402');
  assert.ok(on('2024-05-14').evidence[0].partialTime);
  assert.ok(on('2024-06-09'));
  assert.equal(on('2024-06-10'),undefined);
});
test('Missing date or year does not silently become an empty scientific answer',()=>{
  const q={box,start:'2023-01-01',end:'2024-12-31'};
  const p=fixture(2024);
  assert.throws(()=>search(q,[p]),/Missing annual input 2023/);
  Object.values(p.vessels)[0][0].features[0].properties.dates='';
  assert.throws(()=>search(q,[p]),/Date needs review/);
});
test('A two-year search retains both source records for one disputed lead',()=>{
  const hits=search({start:'2023-01-01',end:'2024-12-31',box:[-71.3,32.8,-55.8,41.9]},[fixture(2023),fixture(2024)]);
  assert.equal(hits.length,73);
  const ar79=hits.filter(x=>x.key==='MV-0690/AR79');
  assert.equal(ar79.length,1);
  assert.deepEqual(ar79[0].evidence.map(r=>r.year),['2023','2024']);
});
