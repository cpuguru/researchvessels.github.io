/* Optional. Checks the public matched overlay against the frozen annual Atlantic IDs. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { assessGeometry, validDay } from './reference.mjs';
if (!process.argv[2]) throw new Error('Pass the path to data/cruise_lines.json from your checkout.');
const data=readFileSync(process.argv[2]);
const hashes=JSON.parse(readFileSync(new URL('./source-snapshot.json',import.meta.url),'utf8'));
const target=hashes['https://researchvessels.org/data/cruise_lines.json'];
if (createHash('sha256').update(data).digest('hex')!==target)
  throw new Error('The overlay revision differs. Inspect changes and rebaseline separately, preserving the reviewed data.');
const {box,start,end,expected}=JSON.parse(readFileSync(new URL('./cases.json',import.meta.url),'utf8')).find(x=>x.name==='Atlantic');
const matches=new Set();
for (const {properties:p,geometry:g} of JSON.parse(data.toString('utf8')).features) {
  if (!validDay(p.start)||!validDay(p.end)||p.start>end||p.end<start) continue;
  if (assessGeometry(g,box)) matches.add(p.vessel_id+'/'+p.id);
}
const shared=expected.filter(k=>matches.has(k));
const extra=[...matches].filter(k=>!expected.includes(k));
const union=new Set([...expected,...matches]);
assert.equal(matches.size,36);
assert.equal(shared.length,35);
assert.equal(union.size,41);
assert.equal(new Set([...union].map(k=>k.split('/')[0])).size,6);
assert.deepEqual(extra,['MV-0423/HRS2401']);
console.log('PASS Atlantic: 40 imported, 36 matched, 35 shared, 41 distinct, 6 vessels. Matched only: '+extra[0]);
