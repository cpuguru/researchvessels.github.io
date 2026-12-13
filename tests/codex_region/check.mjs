import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { loadYear } from './years.mjs';
const read = file => JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
const tests=read('./cases.json');
/* Year packs are the repo files, decoded the same way the map reads them.
   The handoff fixtures matched these files and are not stored again. */
const packs=[2019,2023,2024].map(y=>loadYear(y));
const args=process.argv.slice(2);
let knownPath='';
const rest=[];
for (const a of args){
  if(a.startsWith('--known='))knownPath=a.slice('--known='.length);
  else rest.push(a);
}
const known=knownPath?JSON.parse(readFileSync(resolve(knownPath),'utf8')):null;
const entry=rest[0] ? pathToFileURL(resolve(rest[0])).href : new URL('./reference.mjs',import.meta.url).href;
const {search}=await import(entry);
assert.equal(typeof search,'function','Export named search(query, packs)');
console.log('Testing '+entry);
let failures=0, knownFail=0, unexpected=0, passed=0;
for (const {name,box,start,end,expected} of tests) {
  const gap=known&&Object.prototype.hasOwnProperty.call(known,name)?String(known[name]):'';
  try {
    const inputs=packs.filter(p=>p.year>=start.slice(0,4) && p.year<=end.slice(0,4));
    const rows = await search({box,start,end},structuredClone(inputs));
    assert.ok(Array.isArray(rows),'Return an array of keys or rows with .key');
    const actual = rows.map(r=>typeof r==='string'?r:r.key).sort();
    assert.deepEqual(actual,expected,'missing ['+expected.filter(k=>!actual.includes(k)).join(', ')+
      '] unexpected ['+actual.filter(k=>!expected.includes(k)).join(', ')+
      '] duplicate count '+(actual.length-new Set(actual).size));
    if(gap){
      unexpected++;
      console.error('UNEXPECTED',name,'matched, but it is recorded as a known gap:',gap);
    }else{
      passed++;
      console.log('PASS',name,actual.length,'candidates on',new Set(actual.map(k=>k.split('/')[0])).size,'vessels');
    }
  } catch(error) {
    if(gap){
      knownFail++;
      console.log('KNOWN',name,gap);
    }else{
      failures++;
      console.error('FAIL',name,error.message);
    }
  }
}
console.log(passed+'/'+tests.length+' geographic and date cases passed'+(knownFail?', '+knownFail+' known gaps':'')+'.');
console.log('SUMMARY: '+passed+'/'+tests.length+' passed'+(knownFail?', '+knownFail+' known gaps':'')+(failures?', '+failures+' failed':'')+(unexpected?', '+unexpected+' unexpected':'')+'.');
if (failures||unexpected) process.exitCode=1;
