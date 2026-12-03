// Portable laboratory vans: both UNOLS pools, each van's own page, and specs only where that page states them.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {start, AUDIT} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const shots=process.env.SHOTS||fileURLToPath(new URL('out/shots/',import.meta.url));
const html=readFileSync(root+'vans.html','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
const DASH=/\u2014|\u2013/;
const BASE=process.env.BASE||'http://127.0.0.1:8831/';

const VANS=[
 ['General Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Dry01/Dry01.html','','',''],
 ['General Lab #2','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Dry02/Dry02.html','','',''],
 ['General Lab #3','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/14ftGeneralPurpose03/14ftGeneralPurpose03.html','14 ft','',''],
 ['GP-1','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/GP-1','','','Estimated tare weight: 8,000 lbs'],
 ['GP-2','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/GP-2','','','Estimated tare weight: 8,200 lbs'],
 ['Wet Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Wet01/Wet01.html','','',''],
 ['Isotope Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Isotope01/Isotope01.html','','',''],
 ['Isotope Lab #2','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Isotope02/Isotope02.html','','',''],
 ['Isotope Lab #3','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Isotope03/Isotope03.html','','',''],
 ['Isotope Lab #4','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/10ftIsotope04/10ftIsotope04.html','10 ft','',''],
 ['R-3','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/R-3','','','Measured tare weight: 8,000 lbs'],
 ['R-4','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/R-4','','','Estimated tare weight: 8,500 lbs'],
 ['R-5','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/R-5','','','Estimated tare weight: 8,900 lbs'],
 ['Cold Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Cold01/Cold01.html','','',''],
 ['Cold Lab #2','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Cold02/Cold02.html','','',''],
 ['C-1','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/C-1','','','Estimated tare weight: 10,600 lbs'],
 ['C-2','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/C-2','','','Estimated tare weight: 10,700 lbs'],
 ['Clean Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/clean01/Clean01.html','','',''],
 ['Clean Lab #2','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/clean02/Clean02.html','','',''],
 ['AUV Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/AUV01/AUV01.html','','','']
];

const t=await start({base:BASE,shots});
const {ev,nav,shot,ok,viewport}=t;

ok('page has no em or en dash',!DASH.test(html));
ok('sitemap lists vans.html',sm.includes('https://researchvessels.org/vans.html'));
ok('explore menu links vans.html as Lab vans',/vans\.html','Lab vans'/.test(app));
ok('page uses Bootstrap 5.3 from the jsDelivr CDN with integrity',/bootstrap@5\.3\.\d+\/dist\/css\/bootstrap\.min\.css/.test(html)&&/integrity="sha384-/.test(html)&&/crossorigin="anonymous"/.test(html));
ok('beacon tag sits immediately before the closing body tag',html.includes(`<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "b7f10efd09864c59bd0b72598efd9e74"}'></script></body>`));
ok('intro names both pools and the Academic Research Fleet',/East Coast Van Pool/.test(html)&&/West Coast Van Pool/.test(html)&&/U\.S\. Academic Research Fleet/.test(html));
ok('scheduling note points at both pools and does not show availability',/id="scheduling"/.test(html)&&/does not show availability/.test(html)&&/href="https:\/\/marops\.ceoe\.udel\.edu\/UECVP" target="_blank" rel="noopener"/.test(html)&&/href="https:\/\/marineops\.oregonstate\.edu\/west-coast-van-pool" target="_blank" rel="noopener"/.test(html));
ok('page does not link a schedule calendar, a fee page, or a request form',!/Schedule CY|qualtrics|services-fees|calendar/i.test(html));

const rows=[...html.matchAll(/<tr>\s*<th scope="row"><a href="([^"]+)" target="_blank" rel="noopener">([^<]+)<\/a><\/th>\s*<td>([^<]+)<\/td>\s*<td data-spec="length">([^<]*)<\/td>\s*<td data-spec="power">([^<]*)<\/td>\s*<td data-spec="weight">([^<]*)<\/td>/g)].map(m=>[m[2],m[3],m[1],m[4],m[5],m[6]]);
ok('exactly twenty van rows',rows.length===VANS.length,rows.length);
const got=rows.map(r=>r.join('|')).sort();
const want=VANS.map(r=>r.join('|')).sort();
ok('each van name, pool, page, and spec matches the pool pages',JSON.stringify(got)===JSON.stringify(want),got.filter((g,i)=>g!==want[i]));
ok('power is blank on every van',rows.every(r=>r[4]==='')&&VANS.every(r=>r[4]===''));
ok('length is stated only for General Lab #3 and Isotope Lab #4',rows.filter(r=>r[3]).map(r=>r[0]+':'+r[3]).sort().join(',')==='General Lab #3:14 ft,Isotope Lab #4:10 ft');
ok('weight is stated only for the seven West Coast vans',rows.filter(r=>r[5]).length===7&&rows.filter(r=>r[5]).every(r=>r[1]==='West Coast Van Pool'));

await viewport(1280,900,false);
await nav('vans.html',2000);
const live=await ev(`(()=>{
  const rows=[...document.querySelectorAll('main tbody tr')].map(tr=>({
    name:tr.querySelector('th a')?.textContent||'',
    href:tr.querySelector('th a')?.href||'',
    pool:tr.querySelector('td')?.textContent||'',
    length:tr.querySelector('[data-spec=length]')?.textContent||'',
    power:tr.querySelector('[data-spec=power]')?.textContent||'',
    weight:tr.querySelector('[data-spec=weight]')?.textContent||''
  }));
  const sched=[...document.querySelectorAll('#scheduling a')].map(a=>({t:a.textContent.trim(),href:a.getAttribute('href'),target:a.target,rel:a.getAttribute('rel')}));
  const nav=document.querySelector('#navExploreMenu a[href="vans.html"]');
  return {h1:document.querySelector('h1')?.textContent,rows:rows.length,powerBlank:rows.every(r=>r.power===''),sched,active:!!(nav&&nav.classList.contains('active')&&nav.getAttribute('aria-current')==='page'),avail:document.body.innerText.includes('does not show availability')};
})()`);
ok('rendered page lists twenty vans, blank power, an active Lab vans item, and the scheduling note',live&&live.rows===20&&live.powerBlank&&live.active&&live.avail&&live.h1==='Portable laboratory vans',live);
await shot('vans_desktop.png');
const au=await ev(AUDIT);
ok('external van and pool links use target=_blank and rel=noopener',au&&au.ext>0&&au.ext===au.extOk&&au.intBad===0&&au.bad.length===0,au);
await viewport(375,800,true);
await nav('vans.html',1500);
const wide=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('vans.html reflows at 375px without a horizontal page scrollbar',typeof wide==='number'&&wide<=1,wide);
await viewport(1280,900,false);

const code=t.done('vans_test');
t.close();
process.exit(code?1:0);
