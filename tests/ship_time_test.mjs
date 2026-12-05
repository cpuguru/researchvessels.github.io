// Ship-time page: VesselConnect card above UNOLS, no related-resource one-liner.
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

const cards=[...html.matchAll(/<section class="card mb-4"(?: id="([^"]+)")?/g)].map(m=>m[1]||'');
ok('ship-time.html has 14 cards',cards.length===14,cards);
ok('VesselConnect card is immediately above the UNOLS card',cards[0]==='vesselconnect'&&cards[1]==='us-academic',cards.slice(0,3));

const vc=html.match(/<section class="card mb-4" id="vesselconnect" aria-labelledby="vesselconnect-h"><div class="card-body">([\s\S]*?)<\/div><\/section>/);
ok('VesselConnect card uses the same section markup as the other program cards',!!vc);
const body=vc?vc[1]:'';
ok('VesselConnect heading is an h2.h4.card-title',/<h2 id="vesselconnect-h" class="h4 card-title">VesselConnect<\/h2>/.test(body));
ok('VesselConnect description is the published sentences',
  /<p>VesselConnect helps researchers find boats of all sizes\. Search by location, equipment, availability, or berths, and communicate with vessel operators\. VesselConnect brings researchers, vessel operators, and research fleets together\.<\/p>/.test(body));
ok('VesselConnect source link is vesselconnect.org with target=_blank rel=noopener',
  /<p class="small text-body-secondary mb-0">Source: <a href="https:\/\/vesselconnect\.org" target="_blank" rel="noopener">VesselConnect<\/a>\.<\/p>/.test(body));
ok('VesselConnect is not described as a data source or affiliate',
  !/ResearchVessels\.org data|affiliated|partner|courtesy|credit/i.test(body));
ok('on-this-page nav lists VesselConnect first',
  /<nav aria-label="On this page" class="mb-4"><ul class="nav nav-pills gap-2 flex-wrap">\s*<li class="nav-item"><a class="nav-link border" href="#vesselconnect">VesselConnect<\/a><\/li>\s*<li class="nav-item"><a class="nav-link border" href="#us-academic">U\.S\. academic fleet<\/a><\/li>/.test(html));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('ship_time_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
