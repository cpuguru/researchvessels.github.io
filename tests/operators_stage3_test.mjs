import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Operators portal stage 3: desktop-first layout, readable old and proposed values.
import { start, sleep } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8864/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

await viewport(1440,900,false);
await ev(`localStorage.removeItem('rv-core-draft:v1:MV-0112')`);
await nav('operators.html?vessel=MV-0112#update-h',4000);

const head=await ev(`(()=>{
  const acts=[...document.querySelectorAll('[aria-label="What to do with this vessel"] a')].map(a=>({text:a.textContent,href:a.getAttribute('href')}));
  const save=[...document.querySelectorAll('button')].filter(b=>b.textContent==='Save draft in this browser').length;
  const report=(document.getElementById('core-profile-report')||{}).textContent||'';
  const mailNote=(document.getElementById('rv-core-preview')||{}).textContent||'';
  return {
    name:(document.getElementById('core-vessel-name')||{}).textContent||'',
    op:(document.getElementById('core-vessel-operator')||{}).textContent||'',
    id:(document.getElementById('core-vessel-id')||{}).textContent||'',
    pick:(document.getElementById('pick')||{}).value||'',
    acts,
    save,
    report:report.indexOf('not the fillable specification form')>=0,
    attach:mailNote.indexOf('does not attach a file')>=0,
    pdfBeforeEditor:(()=>{
      const pdf=document.getElementById('specform-op-body');
      const update=document.getElementById('update-h');
      return !!(pdf&&update&&pdf.getBoundingClientRect().top<update.getBoundingClientRect().top);
    })(),
    reviewHidden:(()=>{
      const review=document.getElementById('submit-review');
      return !!(review&&(review.hidden||review.getClientRects().length===0));
    })(),
    submitHidden:(()=>{
      const submit=document.getElementById('submit');
      return !!(submit&&(submit.hidden||submit.getClientRects().length===0));
    })()
  };
})()`);
ok('the selected vessel shows its name, operator and id, with the PDF form above the editor',
  head&&head.name==='Atlantis'&&/Woods Hole/.test(head.op)&&head.id==='MV-0112'&&head.pick==='MV-0112'
  &&head.pdfBeforeEditor&&head.reviewHidden&&head.submitHidden,head);
ok('the three actions point at the editor, the profile report and the PDF form',
  head&&head.acts.length===3
  &&head.acts[0].text==='Correct one detail'&&head.acts[0].href==='#update-h'
  &&head.acts[1].text==='Review vessel specifications'&&head.acts[1].href==='#core-profile-report'
  &&head.acts[2].text==='Add a missing vessel'&&head.acts[2].href==='#specform-op-body'
  &&head.save>=1&&head.report&&head.attach,head);

const compared=await ev(`(()=>{
  const len=document.getElementById('f-len');
  const inc=document.getElementById('inc-core-specs');
  const email=document.getElementById('eq-email');
  len.value='83.6';
  len.dispatchEvent(new Event('input',{bubbles:true}));
  inc.checked=true;
  inc.dispatchEvent(new Event('change',{bubbles:true}));
  email.value='marineops@example.edu';
  email.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('preview').click();
  const list=(document.getElementById('core-comparison')||{}).textContent||'';
  const mail=document.getElementById('eq-mailto');
  let body='';
  try{body=decodeURIComponent(((mail&&mail.getAttribute('href'))||'').split('body=')[1]||'')}catch(err){body=''}
  const emailTop=(document.getElementById('eq-email')||{}).getBoundingClientRect?document.getElementById('eq-email').getBoundingClientRect().top:0;
  const diffTop=(document.getElementById('diff')||{}).getBoundingClientRect().top;
  const form=document.getElementById('f').getBoundingClientRect();
  const preview=document.getElementById('rv-core-preview').getBoundingClientRect();
  return {
    list,
    body,
    note:(document.getElementById('diff')||{}).textContent||'',
    download:(()=>{
      const dl=document.getElementById('rv-suggestion-download');
      return !!(dl&&dl.textContent==='Download suggestion (JSON)'&&/^blob:/.test(dl.getAttribute('href')||''));
    })(),
    side:preview.left>form.left+200&&preview.top<form.bottom,
    emailAfter:emailTop>diffTop
  };
})()`);
ok('preview lists the old and proposed length with its unit, and the email no longer claims the file is attached',
  compared&&compared.list.indexOf('Length overall (m): 83.5 -> 83.6')>=0
  &&compared.body.indexOf('len: 83.5 -> 83.6')>=0
  &&compared.body.indexOf('attach it yourself')>=0
  &&compared.body.indexOf('is attached')<0
  &&compared.side,compared);
ok('preview shows the unsent download note and a Download suggestion (JSON) link',
  compared&&compared.download
  &&compared.note.indexOf('Nothing has been sent. Download this file and email it to ships@oceandata.org. An editor will review it.')>=0,compared);

await viewport(1280,800,false);
await nav('operators.html?vessel=MV-0423#update-h',3500);
const sharp=await ev(`(()=>{
  const pick=document.getElementById('pick');
  const name=(document.getElementById('core-vessel-name')||{}).textContent||'';
  const len=document.getElementById('f-len');
  const inc=document.getElementById('inc-core-specs');
  const email=document.getElementById('eq-email');
  if(len){const next=(Number(len.value)||0)+0.1;len.value=String(Math.round(next*10)/10);len.dispatchEvent(new Event('input',{bubbles:true}))}
  if(inc){inc.checked=true;inc.dispatchEvent(new Event('change',{bubbles:true}))}
  if(email){email.value='marineops@example.edu';email.dispatchEvent(new Event('input',{bubbles:true}))}
  document.getElementById('preview').click();
  const dl=document.getElementById('rv-suggestion-download');
  const note=(document.getElementById('diff')||{}).textContent||'';
  return {
    pick:pick?pick.value:'',
    name,
    hash:location.hash,
    download:!!(dl&&/^blob:/.test(dl.getAttribute('href')||'')),
    note:note.indexOf('Nothing has been sent. Download this file and email it to ships@oceandata.org. An editor will review it.')>=0
  };
})()`);
ok('operators.html?vessel=MV-0423#update-h selects Hugh R. Sharp and still previews a downloadable suggestion',
  sharp&&sharp.pick==='MV-0423'&&/Hugh R\. Sharp/.test(sharp.name)&&sharp.hash==='#update-h'&&sharp.download&&sharp.note,sharp);

await viewport(1440,900,false);
await nav('operators.html?vessel=MV-0112#update-h',3500);
await ev(`(()=>{
  const len=document.getElementById('f-len');
  const inc=document.getElementById('inc-core-specs');
  const email=document.getElementById('eq-email');
  if(len){len.value='83.6';len.dispatchEvent(new Event('input',{bubbles:true}))}
  if(inc){inc.checked=true;inc.dispatchEvent(new Event('change',{bubbles:true}))}
  if(email){email.value='marineops@example.edu';email.dispatchEvent(new Event('input',{bubbles:true}))}
  document.getElementById('preview').click();
  return true;
})()`);

const sizes=[[1440,900],[1280,800],[1024,768],[768,1024],[390,844],[375,812]];
for(const [w,h] of sizes){
  await viewport(w,h,w<992);
  await sleep(300);
  const box=await ev(`(()=>{
    const form=document.getElementById('f').getBoundingClientRect();
    const preview=document.getElementById('rv-core-preview').getBoundingClientRect();
    const review=document.getElementById('core-review').getBoundingClientRect();
    const diff=document.getElementById('diff').getBoundingClientRect();
    const wide=window.matchMedia('(min-width:992px)').matches;
    return {
      wide,
      side:preview.left>form.left+80,
      stacked:review.top>=diff.top,
      overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth
    };
  })()`);
  const fit=w>=992?box&&box.wide&&box.side:box&&!box.wide&&box.stacked;
  ok('layout at '+w+'x'+h+(w>=992?' keeps the preview beside the editor':' stacks the preview before contact details'),
    fit&&box&&typeof box.overflow==='number'&&box.overflow<=1,box);
  if(w>=992){
    await ev(`(()=>{
      const expand=document.getElementById('core-expand-all');
      if(expand&&expand.getAttribute('aria-expanded')!=='true')expand.click();
      return true;
    })()`);
    await sleep(700);
    const stick=await ev(`(()=>{
      const side=document.getElementById('rv-core-side');
      const left=side&&side.previousElementSibling;
      const form=document.getElementById('f');
      const nav=document.querySelector('nav.navbar');
      const preview=document.getElementById('rv-core-preview');
      if(!side||!left||!form||!nav||!preview)return null;
      const open=[...document.querySelectorAll('#core-acc .accordion-collapse.show')].length;
      const formTop=form.getBoundingClientRect().top+window.scrollY;
      const formHeight=form.getBoundingClientRect().height;
      window.scrollTo({top:formTop+formHeight*0.55,behavior:'instant'});
      const navBox=nav.getBoundingClientRect();
      const card=preview.getBoundingClientRect();
      const sideBox=side.getBoundingClientRect();
      const leftBox=left.getBoundingClientRect();
      const visible=Math.min(card.bottom,window.innerHeight)-Math.max(card.top,navBox.bottom);
      return {
        open,
        scrollY:window.scrollY,
        formHeight,
        navBottom:navBox.bottom,
        previewTop:card.top,
        visible,
        sideHeight:sideBox.height,
        leftHeight:leftBox.height
      };
    })()`);
    ok('preview stays below the navbar after scrolling the expanded editor at '+w+'x'+h,
      stick&&stick.open>=4&&stick.scrollY>600&&stick.previewTop>=stick.navBottom-1&&stick.visible>80
      &&stick.sideHeight>=stick.leftHeight-2,stick);
    if(w===1440){
      await shot('operators_stage3_1440x900_scrolled.png',false);
    }
  }
  await ev(`(()=>{const n=document.getElementById('core-preview-h')||document.getElementById('diff');if(n)n.scrollIntoView({block:'start',behavior:'instant'});return true})()`);
  await sleep(200);
  await shot('operators_stage3_'+w+'x'+h+'.png',true);
}

const errors=(t.T.errors||[]).filter(e=>!/source map|sourcemap/i.test(String(e)));
ok('operators stage 3 checks do not log console errors',errors.length===0,errors.slice(0,5));

const code=t.done('OPERATORS STAGE 3');
t.close();
process.exit(code?1:0);
