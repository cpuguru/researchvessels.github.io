import {fileURLToPath as __f2p} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {start, sleep} from './lib.mjs';

const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8845/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

const DASH=/\u2013|\u2014/;
const submitJs=fs.readFileSync(path.join(__ROOT,'assets/submit.js'),'utf8');
const operatorsHtml=fs.readFileSync(path.join(__ROOT,'operators.html'),'utf8');
const vesselHtml=fs.readFileSync(path.join(__ROOT,'vessel.html'),'utf8');
const genHtml=fs.readFileSync(path.join(__ROOT,'vessels/MV-0112.html'),'utf8');
const indexHtml=fs.readFileSync(path.join(__ROOT,'index.html'),'utf8');
const appJs=fs.readFileSync(path.join(__ROOT,'assets/app.js'),'utf8');

ok('submit.js has no innerHTML and no em or en dash',
  !/innerHTML/.test(submitJs)&&!DASH.test(submitJs)&&!/\.innerHTML\s*=/.test(submitJs));
ok('submit.js keeps the Worker origin in one CONFIG constant',
  submitJs.includes("API_BASE:'https://researchvessels-api.dougwhite.workers.dev'")
  &&submitJs.includes("TURNSTILE_SITE_KEY:'0x4AAAAAAGe4gPQv-SuH6BY-'")
  &&submitJs.includes("TURNSTILE_ACTION:'submit'")
  &&submitJs.includes("ENTITY_KIND:'ship'")
  &&submitJs.includes('SUBMISSIONS_OPEN:false')
  &&submitJs.includes("CONFIG.API_BASE+'/api/submit'")
  &&!/0x4AAAAAAGe4gPQv-SuH6BY-.{0,40}secret/i.test(submitJs));
ok('submit.js posts JSON with Turnstile token, honeypot, and form_opened_at field names from the Worker',
  submitJs.includes('turnstile_token')
  &&submitJs.includes('company_website')
  &&submitJs.includes('form_opened_at')
  &&submitJs.includes('authority_confirmed')
  &&submitJs.includes('license_consent')
  &&submitJs.includes('claim_text')
  &&submitJs.includes('contact_name')
  &&submitJs.includes('contact_email')
  &&submitJs.includes("kind:kind")
  &&submitJs.includes("kindValue()==='new'?'new':'update'")
  &&submitJs.includes('VESSEL_ID_RE')
  &&submitJs.includes('submissions_closed')
  &&submitJs.includes('try_later')
  &&submitJs.includes('textContent')
  &&/createElement\('a'\)/.test(submitJs));
ok('operators page hosts the hidden online form, the PDF card, and the closed notice',
  operatorsHtml.includes('id="submit"')
  &&/id="submit"[^>]*\bhidden\b/.test(operatorsHtml)
  &&operatorsHtml.includes('id="rv-submit-form"')
  &&operatorsHtml.includes('id="specform-op-body"')
  &&operatorsHtml.includes('id="rv-submit-closed"')
  &&operatorsHtml.includes('href="#specform-op-body"')
  &&operatorsHtml.includes('assets/submit.js')
  &&operatorsHtml.includes('https://challenges.cloudflare.com')
  &&operatorsHtml.includes('https://researchvessels-api.dougwhite.workers.dev')
  &&operatorsHtml.includes('https://api.researchvessels.org')
  &&operatorsHtml.includes('ships@oceandata.org')
  &&operatorsHtml.includes('id="rv-submit-kind-listed"')
  &&operatorsHtml.includes('value="update"')
  &&operatorsHtml.includes('id="rv-submit-send"')
  &&/id="rv-submit-send"[^>]*\bdisabled\b/.test(operatorsHtml)
  &&operatorsHtml.includes('aria-disabled="true"')
  &&operatorsHtml.includes("Correct or update a ship's record")
  &&operatorsHtml.includes('Three ways to send a change')
  &&operatorsHtml.includes('This page does not send anything for you. Online submission is not open yet.')
  &&operatorsHtml.includes('You can choose any ship. Your edits are suggestions until an editor approves them.')
  &&operatorsHtml.includes('What happens after you write to us')
  &&operatorsHtml.includes('Ideas for later (not available now)')
  &&!operatorsHtml.includes('The Core profile and spec builder stay on your device')
  &&!operatorsHtml.includes('The online form below sends what you submit')
  &&!/Nothing you enter here is sent/.test(operatorsHtml)
  &&!DASH.test(operatorsHtml)
  &&!/submit[\s\S]{0,200}innerHTML/.test(operatorsHtml));
ok('Turnstile and the Worker origin stay off pages that do not host the form',
  !/challenges\.cloudflare\.com/.test(indexHtml)
  &&!/researchvessels-api\.dougwhite\.workers\.dev/.test(indexHtml)
  &&!/assets\/submit\.js/.test(indexHtml)
  &&!/challenges\.cloudflare\.com/.test(genHtml)
  &&!/assets\/submit\.js/.test(vesselHtml));
ok('interactive and generated vessel pages have a Suggest a correction link',
  vesselHtml.includes("id=\"rv-submit-correct\"")
  &&vesselHtml.includes('RV.submitHref(id)')
  &&appJs.includes("submitHref=id=>'operators.html?vessel='")
  &&genHtml.includes('id="rv-submit-correct"')
  &&genHtml.includes('href="/operators.html?vessel=MV-0112#update-h"')
  &&genHtml.includes('Suggest a correction'));

fs.mkdirSync(SHOTS,{recursive:true});
await viewport(1280,800,false);
await ev(`localStorage.setItem('rv-theme','light')`);
await nav('operators.html',3000);
const landing=await ev(`(()=>{
  const ways=document.getElementById('ways-h');
  const pdf=document.getElementById('specform-op-body');
  const update=document.getElementById('update-h');
  const submit=document.getElementById('submit');
  const review=document.getElementById('submit-review');
  const missing=[...document.querySelectorAll('[aria-label="What to do with this vessel"] a')].find(a=>a.textContent==='Add a missing vessel');
  const pdfBox=pdf?pdf.getBoundingClientRect():null;
  const updateBox=update?update.getBoundingClientRect():null;
  const waysBox=ways?ways.getBoundingClientRect():null;
  const hidden=el=>!!(el&&(el.hidden||el.getClientRects().length===0));
  return {
    title:document.title,
    h1:(document.querySelector('main h1')||{}).textContent||'',
    ways:ways?ways.textContent:'',
    mail:!!document.querySelector('#ways-h')&&/ships@oceandata\\.org/.test((ways&&ways.parentElement&&ways.parentElement.textContent)||''),
    pdfBeforeEditor:!!(pdfBox&&updateBox&&pdfBox.top<updateBox.top),
    waysBeforePdf:!!(waysBox&&pdfBox&&waysBox.top<pdfBox.top),
    submitHidden:hidden(submit),
    reviewHidden:hidden(review),
    missingHref:missing?missing.getAttribute('href'):'',
    overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
    home:(document.querySelector('#mainNav .navbar-nav > .nav-item a.nav-link')||{}).textContent||''
  };
})()`);
ok('operators landing puts email and the PDF form first, and hides the closed submit controls',
  landing&&landing.title==="Correct or update a ship's record · ResearchVessels.org"
  &&landing.h1==="Correct or update a ship's record"
  &&landing.ways==='Three ways to send a change'&&landing.mail
  &&landing.pdfBeforeEditor&&landing.waysBeforePdf
  &&landing.submitHidden&&landing.reviewHidden
  &&landing.missingHref==='#specform-op-body'
  &&typeof landing.overflow==='number'&&landing.overflow<=1
  &&landing.home==='Home',landing);
await shot('operators_stage_c_1280.png',false);

await nav('operators.html?vessel=MV-0112#submit',3000);
const rendered=await ev(`(()=>{
  const form=document.getElementById('rv-submit-form');
  const closed=document.getElementById('rv-submit-closed');
  const pdf=document.getElementById('specform-op-body');
  const submit=document.getElementById('submit');
  const acc=document.getElementById('core-acc');
  const panels=acc?[...acc.querySelectorAll('.accordion-collapse')]:[];
  const scripts=[...document.scripts].map(s=>s.src||'');
  const labels=[...form.querySelectorAll('label')].map(l=>l.getAttribute('for'));
  const live=document.getElementById('rv-submit-status');
  const btn=document.getElementById('rv-submit-send');
  return {
    form:!!form,
    closed:!!(closed&&/not open yet/i.test(closed.textContent||'')&&/Submit is turned off/i.test(closed.textContent||'')&&closed.querySelector('a[href="#specform-op-body"]')),
    pdf:!!pdf,
    submitJs:scripts.some(s=>/assets\\/submit\\.js/.test(s)),
    turnstile:scripts.some(s=>/challenges\\.cloudflare\\.com/.test(s)),
    live:!!(live&&live.getAttribute('aria-live')==='polite'),
    labels:labels.includes('rv-submit-vessel')&&labels.includes('rv-submit-contact-name')&&labels.includes('rv-submit-contact-email')&&labels.includes('rv-submit-claim'),
    kind:!!document.getElementById('rv-submit-kind-listed')&&document.getElementById('rv-submit-kind-listed').checked,
    vessel:(document.getElementById('rv-submit-vessel')||{}).value||'',
    hash:location.hash,
    open:panels.filter(p=>p.classList.contains('show')).length,
    expand:(document.getElementById('core-expand-all')||{}).textContent||'',
    hidden:!!(submit&&(submit.hidden||submit.getClientRects().length===0)),
    home:(document.querySelector('#mainNav .navbar-nav > .nav-item a.nav-link')||{}).textContent||'',
    btnDisabled:!!(btn&&btn.disabled),
    btnAria:btn?btn.getAttribute('aria-disabled'):null,
    flag:window.RV_SUBMIT&&window.RV_SUBMIT.CONFIG&&window.RV_SUBMIT.CONFIG.SUBMISSIONS_OPEN===false
  };
})()`);
ok('hidden online form keeps the closed notice, labels, and #submit selected for Atlantis',
  rendered&&rendered.form&&rendered.closed&&rendered.pdf&&rendered.submitJs&&rendered.turnstile===false
  &&rendered.live&&rendered.labels&&rendered.kind
  &&/MV-0112/.test(rendered.vessel)&&rendered.hash==='#submit'
  &&rendered.open===0&&rendered.expand==='Expand all'&&rendered.hidden
  &&rendered.home==='Home'
  &&rendered.btnDisabled&&rendered.btnAria==='true'&&rendered.flag,rendered);

await ev(`document.getElementById('submit').scrollIntoView({block:'start'})`);
await sleep(200);
await shot('submit_form_1280.png',false);

const blocked=await ev(`(async()=>{
  let posted=false;
  window.fetch=async function(url){
    if(String(url).indexOf('/api/submit')>=0){
      posted=true;
      return new Response(JSON.stringify({accepted:true,reference:'x'}),{status:202,headers:{'content-type':'application/json'}});
    }
    return new Response('{}');
  };
  const btn=document.getElementById('rv-submit-send');
  btn.click();
  document.getElementById('rv-submit-form').requestSubmit();
  const closed=document.getElementById('rv-submit-closed');
  return {
    posted,
    disabled:!!btn.disabled,
    aria:btn.getAttribute('aria-disabled'),
    closed:!!(closed&&/Submit is turned off/i.test(closed.textContent||'')&&closed.querySelector('a[href="#specform-op-body"]'))
  };
})()`);
ok('closed CONFIG flag keeps Submit disabled and does not POST',
  blocked&&blocked.posted===false&&blocked.disabled&&blocked.aria==='true'&&blocked.closed,blocked);

const posted=await ev(`(async()=>{
  const orig=window.fetch;
  window.__rvSubmitReq=null;
  window.fetch=async function(url,opts){
    if(String(url).indexOf('/api/submit')>=0){
      window.__rvSubmitReq={
        url:String(url),
        method:(opts&&opts.method)||'GET',
        type:(opts&&opts.headers&&opts.headers['content-type'])||'',
        body:opts&&opts.body
      };
      return new Response(JSON.stringify({error:'submissions_closed'}),{status:403,headers:{'content-type':'application/json'}});
    }
    return orig.apply(this,arguments);
  };
  const listed=[...document.querySelectorAll('#rv-submit-vessel-list option')].map(o=>o.value);
  const atl=listed.find(v=>String(v).indexOf('MV-0112')>=0)||'';
  document.getElementById('rv-submit-kind-listed').checked=true;
  document.getElementById('rv-submit-kind-listed').dispatchEvent(new Event('change',{bubbles:true}));
  const inp=document.getElementById('rv-submit-vessel');
  inp.value=atl;
  inp.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('rv-submit-contact-name').value='Ada Operator';
  document.getElementById('rv-submit-contact-email').value='ada@example.edu';
  document.getElementById('rv-submit-claim').value='I schedule this vessel for the operating institution.';
  document.getElementById('rv-submit-notes').value='Draft figure on the public page needs a check.';
  document.getElementById('rv-submit-authority').checked=true;
  document.getElementById('rv-submit-license').checked=true;
  window.RV_SUBMIT.setOpen(true);
  window.RV_SUBMIT.setToken('token-value');
  window.RV_SUBMIT.setOpenedAt(Date.now()-10000);
  const btn=document.getElementById('rv-submit-send');
  const before={disabled:!!btn.disabled,aria:btn.getAttribute('aria-disabled')};
  await window.RV_SUBMIT.submit();
  const status=document.getElementById('rv-submit-status');
  let body=null;
  try{body=JSON.parse(window.__rvSubmitReq&&window.__rvSubmitReq.body||'null')}catch(err){body={parse:false}}
  return {
    req:window.__rvSubmitReq,
    body,
    statusText:status?status.textContent:'',
    statusHtml:status?status.innerHTML:'',
    link:status&&status.querySelector('a')?status.querySelector('a').getAttribute('href'):'',
    hidden:!!(status&&status.hidden),
    inj:status?status.querySelectorAll('img,script').length:0,
    before,
    afterDisabled:!!btn.disabled,
    afterAria:btn.getAttribute('aria-disabled'),
    flag:window.RV_SUBMIT.CONFIG.SUBMISSIONS_OPEN
  };
})()`);
ok('mocked 403 submissions_closed shows the closed notice and posts the Worker field names',
  posted&&posted.req&&posted.req.method==='POST'
  &&String(posted.req.url).includes('researchvessels-api.dougwhite.workers.dev/api/submit')
  &&posted.req.type==='application/json'
  &&posted.body&&posted.body.entity_kind==='ship'&&posted.body.kind==='update'
  &&posted.body.unit_id==='MV-0112'&&posted.body.turnstile_token==='token-value'
  &&posted.body.target_slug===undefined&&posted.body.pool===undefined&&posted.body.type===undefined
  &&posted.body.availability===undefined&&posted.body.calendar===undefined
  &&posted.body.company_website===''&&posted.body.authority_confirmed===true
  &&posted.body.license_consent===true&&posted.body.contact
  &&posted.body.contact.contact_name==='Ada Operator'
  &&posted.body.contact.contact_email==='ada@example.edu'
  &&typeof posted.body.form_opened_at==='number'
  &&/not open yet/i.test(posted.statusText)
  &&posted.link==='#specform-op-body'
  &&!/<img|<script/i.test(posted.statusHtml)
  &&posted.inj===0&&posted.hidden===false
  &&posted.before&&posted.before.disabled===false&&posted.before.aria===null
  &&posted.afterDisabled&&posted.afterAria==='true'&&posted.flag===false,posted);

const rate=await ev(`(async()=>{
  window.fetch=async function(url){
    if(String(url).indexOf('/api/submit')>=0){
      return new Response(JSON.stringify({error:'try_later'}),{status:429,headers:{'content-type':'application/json'}});
    }
    return new Response('{}');
  };
  window.RV_SUBMIT.setOpen(true);
  window.RV_SUBMIT.setToken('token-value');
  window.RV_SUBMIT.setOpenedAt(Date.now()-10000);
  await window.RV_SUBMIT.submit();
  const status=document.getElementById('rv-submit-status');
  return {text:status?status.textContent:'',html:status?status.innerHTML:''};
})()`);
ok('mocked 429 try_later is shown in plain language without injecting HTML',
  rate&&/Too many submissions/i.test(rate.text)&&!/<img|<script/i.test(rate.html),rate);

const neu=await ev(`(()=>{
  document.getElementById('rv-submit-kind-new').checked=true;
  document.getElementById('rv-submit-kind-new').dispatchEvent(new Event('change',{bubbles:true}));
  document.getElementById('rv-submit-name').value='Demo Ship';
  document.getElementById('rv-submit-operator').value='Demo Operator';
  document.getElementById('rv-submit-type-local').value='research vessel';
  const built=window.RV_SUBMIT.buildPayload('token-value');
  document.getElementById('rv-submit-kind-listed').checked=true;
  document.getElementById('rv-submit-kind-listed').dispatchEvent(new Event('change',{bubbles:true}));
  return built&&built.payload;
})()`);
ok('new vessel payload is kind new with type_local and no unit_id',
  neu&&neu.entity_kind==='ship'&&neu.kind==='new'&&neu.unit_id===undefined
  &&neu.name==='Demo Ship'&&neu.operator==='Demo Operator'&&neu.type_local==='research vessel'
  &&neu.target_slug===undefined,neu);

await nav('vessel.html?id=MV-0112',3000);
const vLink=await ev(`(()=>{
  const a=document.getElementById('rv-submit-correct');
  return {ok:!!a,href:a&&a.getAttribute('href'),text:a&&a.textContent,turnstile:[...document.scripts].some(s=>/challenges\\.cloudflare\\.com/.test(s.src||''))};
})()`);
ok('interactive Atlantis page links to the operators form with vessel prefill and does not load Turnstile',
  vLink&&vLink.ok&&vLink.text==='Suggest a correction'
  &&vLink.href==='operators.html?vessel=MV-0112#update-h'
  &&vLink.turnstile===false,vLink);

await nav('vessels/MV-0112.html',2000);
const gLink=await ev(`(()=>{
  const a=document.getElementById('rv-submit-correct');
  return {ok:!!a,href:a&&a.getAttribute('href'),text:a&&a.textContent};
})()`);
ok('generated Atlantis page has the Suggest a correction link',
  gLink&&gLink.ok&&gLink.href==='/operators.html?vessel=MV-0112#update-h'&&gLink.text==='Suggest a correction',gLink);

await nav('operators.html?id=MV-0423&expand=all',2500);
const stillExpand=await ev(`(()=>{
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  return {
    open:panels.filter(p=>p.classList.contains('show')).length,
    label:(document.getElementById('core-expand-all')||{}).textContent||'',
    form:!!document.getElementById('rv-submit-form')
  };
})()`);
ok('?expand=all still opens every Core profile section with the online form present',
  stillExpand&&stillExpand.open===10&&stillExpand.label==='Collapse all'&&stillExpand.form,stillExpand);

await nav('operators.html?vessel=MV-0423#update-h',3500);
const sharp=await ev(`(()=>{
  const pick=document.getElementById('pick');
  const name=(document.getElementById('core-vessel-name')||{}).textContent||'';
  const len=document.getElementById('f-len');
  const inc=document.getElementById('inc-core-specs');
  const email=document.getElementById('eq-email');
  if(len){len.value=String((Number(len.value)||0)+0.1);len.dispatchEvent(new Event('input',{bubbles:true}))}
  if(inc){inc.checked=true;inc.dispatchEvent(new Event('change',{bubbles:true}))}
  if(email){email.value='marineops@example.edu';email.dispatchEvent(new Event('input',{bubbles:true}))}
  document.getElementById('preview').click();
  const dl=document.getElementById('rv-suggestion-download');
  const note=(document.getElementById('diff')||{}).textContent||'';
  const review=document.getElementById('submit-review');
  return {
    pick:pick?pick.value:'',
    name,
    hash:location.hash,
    preview:!!document.getElementById('change-json')||/Length overall/.test(note),
    download:!!(dl&&dl.textContent==='Download suggestion (JSON)'&&/^blob:/.test(dl.getAttribute('href')||'')),
    note:/Nothing has been sent\\. Download this file and email it to ships@oceandata\\.org\\. An editor will review it\\./.test(note),
    reviewHidden:!!(review&&(review.hidden||review.getClientRects().length===0))
  };
})()`);
ok('Hugh R. Sharp preview still works with Submit for review hidden, and Download suggestion (JSON) is offered',
  sharp&&sharp.pick==='MV-0423'&&/Hugh R\. Sharp/.test(sharp.name)&&sharp.hash==='#update-h'
  &&sharp.preview&&sharp.download&&sharp.note&&sharp.reviewHidden,sharp);

await viewport(375,800,true);
await nav('operators.html',2500);
const narrow=await ev(`(()=>{
  const overflow=document.documentElement.scrollWidth-document.documentElement.clientWidth;
  const submit=document.getElementById('submit');
  const review=document.getElementById('submit-review');
  const pdf=document.getElementById('specform-op-body');
  const update=document.getElementById('update-h');
  return {
    overflow,
    submitHidden:!!(submit&&(submit.hidden||submit.getClientRects().length===0)),
    reviewHidden:!!(review&&(review.hidden||review.getClientRects().length===0)),
    pdfBeforeEditor:!!(pdf&&update&&pdf.getBoundingClientRect().top<update.getBoundingClientRect().top),
    home:(document.querySelector('#mainNav .navbar-nav > .nav-item a.nav-link')||{}).textContent||''
  };
})()`);
ok('operators page reflows at 375px with no horizontal overflow and Home stays first in the nav',
  narrow&&typeof narrow.overflow==='number'&&narrow.overflow<=1
  &&narrow.submitHidden&&narrow.reviewHidden&&narrow.pdfBeforeEditor&&narrow.home==='Home',narrow);
await shot('submit_form_375.png',false);

const errors=t.T.errors.filter(e=>!/source map|sourcemap|challenges\\.cloudflare\\.com|turnstile/i.test(String(e)));
ok('no unexpected console errors on the submission form',errors.length===0,errors.slice(0,5));

const code=t.done('SUBMIT');
fs.writeFileSync(__OUT+'submit_out.json',JSON.stringify(t.R,null,1));
t.close();
process.exit(code?1:0);
