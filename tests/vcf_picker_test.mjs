import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
import fs from 'node:fs';
import { start, sleep, AUDIT } from './lib.mjs';
const SITE=__ROOT;
const BASE=process.env.BASE||'http://127.0.0.1:8821/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T}=t;
const HOST='<img src=x onerror="window.__pwn=1"></script><script>window.__pwn=2</script>"&\'';

await nav('vehicle_condition_form.html',1800);
ok('picker is labelled, combobox-linked, and the add-vehicle control is present',await ev(`(()=>{
 const inp=document.getElementById('vcf-find'), lab=document.querySelector('label[for="vcf-find"]');
 const list=document.getElementById('vcf-find-list'), add=document.getElementById('vcf-add-new');
 const old=document.querySelector('#vcf-start a[href="platforms.html?autonomy=uncrewed"]');
 return !!(inp&&lab&&/uncrewed vehicle/i.test(lab.textContent)&&inp.getAttribute('role')==='combobox'
  &&inp.getAttribute('aria-autocomplete')==='list'&&inp.getAttribute('aria-controls')==='vcf-find-list'
  &&inp.getAttribute('aria-expanded')==='false'&&list&&list.getAttribute('role')==='listbox'
  &&add&&/Add a vehicle not listed/.test(add.textContent)&&old&&/Find a vehicle to pre-fill from/.test(old.textContent)
  &&document.getElementById('vcf-suggest-card').hidden);
})()`));
ok('page title and h1 use Uncrewed Vehicle Condition Form',await ev(`document.title.startsWith('Uncrewed Vehicle Condition Form')&&!document.title.includes('(draft)')&&document.querySelector('h1').textContent.includes('Uncrewed Vehicle Condition Form')&&!/draft/i.test(document.querySelector('h1').textContent)`));

const sr=await ev(`(()=>{
 const ids=RV_VCF.searchVehicles('sentry').map(p=>p.platform_id);
 const alvin=RV_VCF.searchVehicles('alvin').map(p=>p.platform_id);
 const sofs=RV_VCF.searchVehicles('sofs').map(p=>p.platform_id);
 const all=RV_VCF.uncrewedForVcf();
 return {ids,alvin,sofs,n:all.length,moor:all.some(p=>p.platform_class==='mooring'),crew:all.some(p=>p.platform_id==='whoi-alvin'),empty:RV_VCF.searchVehicles('').length>0};
})()`);
ok('search finds Sentry among uncrewed vehicles and omits Alvin (crewed) and SOFS (mooring)',sr&&sr.ids.includes('whoi-sentry')&&!sr.alvin.includes('whoi-alvin')&&!sr.sofs.includes('imos-sots-sofs')&&!sr.moor&&!sr.crew&&sr.n>0,sr);

await ev(`(()=>{const i=document.getElementById('vcf-find');i.value='sentry';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
await sleep(200);
const list=await ev(`({open:document.getElementById('vcf-find').getAttribute('aria-expanded'),n:document.querySelectorAll('#vcf-find-list [role="option"]').length,ids:[...document.querySelectorAll('#vcf-find-list [role="option"]')].map(e=>e.getAttribute('data-id')),text:document.getElementById('vcf-find-list').innerText,inj:document.querySelectorAll('#vcf-find-list img, #vcf-find-list script, #vcf-find-list [onerror]').length})`);
ok('typing sentry opens an accessible listbox that includes whoi-sentry as text',list&&list.open==='true'&&list.ids.includes('whoi-sentry')&&/Sentry/i.test(list.text)&&list.inj===0,list);
await ev(`document.getElementById('vcf-find').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
await sleep(300);
const keyed=await ev(`({name:document.getElementById('f-vname').value,pid:document.getElementById('vcf-form').getAttribute('data-platform')})`);
ok('keyboard Enter on the first match prefills via the same registry path',keyed&&/Sentry/i.test(keyed.name)&&keyed.pid==='whoi-sentry',keyed);
await shot('vcf_search_sentry.png',false);
await nav('vehicle_condition_form.html',1500);
await ev(`(()=>{const i=document.getElementById('vcf-find');i.value='sentry';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
await sleep(200);

await ev(`document.querySelector('#vcf-find-list [data-id="whoi-sentry"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))`);
await sleep(300);
const pf=await ev(`({name:document.getElementById('f-vname').value,cls:document.getElementById('f-vclass').value,aut:document.getElementById('f-autonomy').value,op:document.getElementById('f-operator').value,sens:document.querySelectorAll('#vcf-sensors tr').length,note:document.getElementById('vcf-note').innerText,pid:document.getElementById('vcf-form').getAttribute('data-platform'),q:location.search,sel:document.getElementById('vcf-selected').innerText})`);
ok('choosing Sentry from search uses the registry prefill path (name, class, autonomy, operator, sensors, ?platform=)',/Sentry/i.test(pf.name)&&pf.cls==='AUV'&&pf.aut==='supervised autonomous'&&pf.op&&pf.sens>0&&pf.pid==='whoi-sentry'&&/platform=whoi-sentry/.test(pf.q)&&/Check every value/.test(pf.note)&&/Sentry/i.test(pf.sel),pf);

await nav('vehicle_condition_form.html?platform=whoi-sentry',1800);
const urlPf=await ev(`({name:document.getElementById('f-vname').value,cls:document.getElementById('f-vclass').value,aut:document.getElementById('f-autonomy').value,op:document.getElementById('f-operator').value,sens:document.querySelectorAll('#vcf-sensors tr').length,pid:document.getElementById('vcf-form').getAttribute('data-platform')})`);
await ev(`(()=>{const i=document.getElementById('vcf-find');i.value='jason';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
await sleep(200);
await ev(`document.querySelector('#vcf-find-list [data-id="whoi-jason"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))`);
await sleep(300);
const switched=await ev(`({name:document.getElementById('f-vname').value,pid:document.getElementById('vcf-form').getAttribute('data-platform'),dlg:0})`);
ok('URL prefill of Sentry matches the search-prefill fields, and switching to Jason via search changes the filled vehicle',urlPf.pid==='whoi-sentry'&&/Sentry/i.test(urlPf.name)&&/Jason/i.test(switched.name)&&switched.pid==='whoi-jason',{urlPf,switched});

T.dialogs.length=0;
await ev(`(()=>{const e=document.getElementById('f-inspector');e.value='edited';e.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
await sleep(100);
await ev(`(()=>{const i=document.getElementById('vcf-find');i.value='sentry';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
await sleep(200);
await ev(`document.querySelector('#vcf-find-list [data-id="whoi-sentry"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))`);
await sleep(200);
ok('switching vehicles after an edit asks for confirmation',T.dialogs.length>=1&&T.dialogs.some(m=>/Switch to a different vehicle/.test(m)),T.dialogs);

await nav('vehicle_condition_form.html',1500);
await ev(`document.getElementById('vcf-add-new').click()`);
await sleep(200);
const sug=await ev(`({shown:!document.getElementById('vcf-suggest-card').hidden,name:!!document.getElementById('f-sug_name'),type:document.getElementById('f-sug_type')&&document.getElementById('f-sug_type').tagName,url:!!document.getElementById('f-sug_url'),notes:!!document.getElementById('f-sug_notes'),mail:document.getElementById('vcf-suggest-mail')&&document.getElementById('vcf-suggest-mail').textContent,dl:document.getElementById('vcf-suggest-json')&&document.getElementById('vcf-suggest-json').textContent,help:document.getElementById('vcf-suggest').innerText,hull:!!document.getElementById('i-hull_structure-ok')})`);
ok('Add a vehicle not listed reveals identity fields, Send suggestion, Download as file, review/privacy wording, and leaves condition checks usable',sug.shown&&sug.name&&sug.type==='SELECT'&&sug.url&&sug.notes&&/Send suggestion/.test(sug.mail)&&/Download as file/.test(sug.dl)&&/Nothing here is added to the site until it is reviewed/.test(sug.help)&&/unless you send the e-mail yourself/.test(sug.help)&&sug.hull,sug);
await shot('vcf_add_vehicle.png',false);

const jsUrl=await ev(`({js:RV_VCF.httpUrl('javascript:alert(1)'),data:RV_VCF.httpUrl('data:text/html,x'),rel:RV_VCF.httpUrl('/x'),proto:RV_VCF.httpUrl('//evil.example'),ok:RV_VCF.httpUrl('https://example.com/a'),okh:RV_VCF.httpUrl('http://example.com/a')})`);
ok('source URL helper keeps only absolute http/https',jsUrl&&jsUrl.js===''&&jsUrl.data===''&&jsUrl.rel===''&&jsUrl.proto===''&&jsUrl.ok==='https://example.com/a'&&jsUrl.okh==='http://example.com/a',jsUrl);

await ev(`(()=>{
 const H=${JSON.stringify(HOST)};
 const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};
 set('f-sug_name',H);set('f-sug_maker',H);set('f-sug_model','M1');set('f-sug_operator',H);
 set('f-sug_url','javascript:alert(1)');
 document.getElementById('f-sug_notes').value=H;
 document.getElementById('f-sug_notes').dispatchEvent(new Event('input',{bubbles:true}));
 document.getElementById('f-sug_type').value='AUV';
 document.getElementById('f-sug_type').dispatchEvent(new Event('change',{bubbles:true}));
 return 1})()`);
await sleep(300);
const mail=await ev(`({href:document.getElementById('vcf-suggest-mail').getAttribute('href'),prev:document.getElementById('vcf-sug-url-prev').hidden,inj:document.querySelectorAll('#vcf-suggest img, #vcf-suggest script, #vcf-suggest [onerror]').length,pwn:window.__pwn||null,text:document.getElementById('vcf-suggest').innerText})`);
const body=decodeURIComponent((mail.href.split('&body=')[1]||''));
const subj=decodeURIComponent((mail.href.split('?subject=')[1]||'').split('&')[0]);
ok('suggestion mailto is encoded, length-capped, addressed to ships@oceandata.org, keeps XSS text as text, and drops javascript: URLs',
 /^mailto:ships@oceandata\.org\?subject=/.test(mail.href)&&mail.href.length<4000&&!/[<>]/.test(mail.href.replace(/^mailto:/,''))
 &&subj.startsWith('New vehicle suggestion:')&&subj.includes('<img src=x')
 &&body.includes('<img src=x')&&/not added to the site until reviewed/i.test(body)
 &&mail.prev===true&&mail.inj===0&&!mail.pwn,{len:mail.href.length,subj:subj.slice(0,80),prev:mail.prev,inj:mail.inj});

await ev(`(()=>{const e=document.getElementById('f-sug_url');e.value='https://example.com/vehicle';e.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
await sleep(200);
const link=await ev(`(()=>{const a=document.querySelector('#vcf-sug-url-prev a');return a?{href:a.getAttribute('href'),t:a.getAttribute('target'),rel:a.getAttribute('rel')}:null})()`);
ok('https source URL becomes an external link with target=_blank and rel=noopener',link&&link.href==='https://example.com/vehicle'&&link.t==='_blank'&&/\bnoopener\b/.test(link.rel||'')&&!/\bnoreferrer\b/.test(link.rel||''),link);

await ev(`window.__blob=null;const o=URL.createObjectURL;URL.createObjectURL=b=>{window.__blob=b;return o.call(URL,b)};document.getElementById('vcf-suggest-json').click()`);
await sleep(400);
const jtxt=await ev(`window.__blob?window.__blob.text():null`);let jj=null;try{jj=JSON.parse(jtxt)}catch{}
ok('Download as file writes JSON with the suggestion identity and condition form, hostile name as a string',jj&&jj.form==='New vehicle suggestion'&&jj.vehicle.name===HOST&&jj.vehicle.source_url==='https://example.com/vehicle'&&jj.condition&&jj.condition.header,jj&&{n:jj.vehicle&&jj.vehicle.name});

const au=await ev(AUDIT);
ok('VCF picker page external links use noopener',au.bad.length===0,au.bad.slice(0,3));
ok('no console errors on picker flows',T.errors.length===0,T.errors);

const code=t.done('VCF-PICKER');
fs.writeFileSync(__OUT+'vcf_picker_out.json',JSON.stringify(t.R,null,1));
t.close();process.exit(code?1:0);
