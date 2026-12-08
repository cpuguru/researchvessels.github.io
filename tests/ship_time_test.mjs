// Ship-time page: UNOLS first, no marketplace aggregator card, no related-resource one-liner.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const html=readFileSync(root+'ship-time.html','utf8');
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

ok('old related-resource one-liner is gone',!/A related resource for finding research vessels is/.test(html)&&!/related resource for finding/.test(html));
ok('page has no em dash or en dash',!DASH.test(html));
ok('page does not write data with innerHTML',!/innerHTML/.test(html));
ok('page does not name VesselConnect',!/vesselconnect/i.test(html));

const cards=[...html.matchAll(/<section class="card mb-4"(?: id="([^"]+)")?/g)].map(m=>m[1]||'');
ok('ship-time.html has 13 cards',cards.length===13,cards);
ok('UNOLS card is first',cards[0]==='us-academic',cards.slice(0,3));

ok('on-this-page nav lists U.S. academic fleet first',
  /<nav aria-label="On this page" class="mb-4"><ul class="nav nav-pills gap-2 flex-wrap">\s*<li class="nav-item"><a class="nav-link border" href="#us-academic">U\.S\. academic fleet<\/a><\/li>/.test(html));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('ship_time_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
