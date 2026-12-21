// assets/external-links.js: sister sites stay in the same tab, and the screen-reader hint is "(opens in a new tab)".
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {free_port, start, sleep} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const src=readFileSync(root+'assets/external-links.js','utf8');
const DASH=/\u2013|\u2014/;
const HINT=' (opens in a new tab)';
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

ok('screen-reader hint constant is (opens in a new tab)',
  /SR_TEXT=' \(opens in a new tab\)'/.test(src)&&/visually hidden "\(opens in a new tab\)"/.test(src));
ok('external-links.js has no em dash or en dash',!DASH.test(src));
ok('fallback list keeps the sister sites',
  /FALLBACK_DOMAINS=\['researchvessels\.org','oceandata\.org','macrofirm\.org','oceanbytes\.org'\]/.test(src));

const SISTERS=[
  'https://oceandata.org/a',
  'https://www.oceandata.org/a',
  'https://WWW.OCEANDATA.ORG/a',
  'https://notes.oceandata.org/a',
  'https://oceandata.org./a',
  'https://oceanbytes.org/',
  'https://www.oceanbytes.org/',
  'https://blog.oceanbytes.org/post',
  'https://macrofirm.org/',
  'https://www.macrofirm.org/',
  'https://researchvessels.org/',
  'https://www.researchvessels.org/'
];
const LOOKALIKES=[
  'https://evil-oceandata.org/',
  'https://oceandata.org.evil.com/',
  'https://notoceanbytes.org/',
  'https://macrofirm.org.evil.com/',
  'https://example.com/doc'
];

const probe=`(async()=>{
  const HINT=${JSON.stringify(HINT)};
  const api=window.RVExternalLinks;
  if(!api)return {err:'RVExternalLinks missing'};
  const doc=document;
  const info=a=>{
    const sp=a.querySelector('.rv-newtab-sr');
    return {
      href:a.getAttribute('href'),
      target:a.getAttribute('target'),
      rel:a.getAttribute('rel'),
      hint:sp?sp.textContent:null,
      hints:a.querySelectorAll('.rv-newtab-sr').length,
      label:a.getAttribute('aria-label'),
      extLabel:a.hasAttribute('data-rv-ext-label')
    };
  };
  function add(href,attrs){
    const a=doc.createElement('a');
    a.setAttribute('href',href);
    if(attrs)Object.keys(attrs).forEach(k=>a.setAttribute(k,attrs[k]));
    a.textContent='Link';
    doc.body.appendChild(a);
    return a;
  }
  const sisters=${JSON.stringify(SISTERS)}.map(href=>{
    const a=add(href,{target:'_blank',rel:'noopener'});
    api.mark(a);
    return info(a);
  });
  const external=${JSON.stringify(LOOKALIKES)}.map(href=>info((()=>{const a=add(href);api.mark(a);return a})()));
  const labeled=info((()=>{const a=add('https://example.com/labeled',{'aria-label':'Example doc'});api.mark(a);return a})());
  const already=info((()=>{const a=add('https://example.com/already',{'aria-label':'Example doc (opens in a new tab)'});api.mark(a);return a})());
  const oldLabel=info((()=>{const a=add('https://example.com/old-label',{'aria-label':'Example doc (opens in new tab)'});api.mark(a);return a})());
  const oldSpan=(()=>{
    const a=doc.createElement('a');
    a.setAttribute('href','https://example.com/old-span');
    a.setAttribute('target','_blank');
    a.append('PayPal');
    const sp=doc.createElement('span');
    sp.className='visually-hidden rv-newtab-sr';
    sp.textContent=' (opens in new tab)';
    a.appendChild(sp);
    doc.body.appendChild(a);
    api.mark(a);
    return info(a);
  })();
  const sameTab=info((()=>{const a=add('https://example.com/same',{'data-rv-same-tab':'true'});api.mark(a);return a})());
  const opted=info((()=>{const a=add('https://www.macrofirm.org/opt',{target:'_blank',rel:'noopener','data-rv-new-tab':'true'});api.mark(a);return a})());
  const mail=info((()=>{const a=add('mailto:ships@oceandata.org');api.mark(a);return a})());
  const hash=info((()=>{const a=add('#section');api.mark(a);return a})());
  const rel=info((()=>{const a=add('/guide.html');api.mark(a);return a})());
  const licensed=info((()=>{const a=add('https://example.com/lic',{rel:'license nofollow'});api.mark(a);return a})());
  const noref=info((()=>{const a=add('https://example.com/nr',{rel:'noreferrer'});api.mark(a);return a})());
  const flip=add('https://example.com/flip',{'aria-label':'Report'});
  api.mark(flip);
  const flipBefore=info(flip);
  flip.setAttribute('href','https://www.oceanbytes.org/x');
  api.mark(flip);
  const flipAfter=info(flip);
  const watched=add('https://example.com/watched');
  await new Promise(r=>setTimeout(r,40));
  const watchedInfo=info(watched);
  const hosts=${JSON.stringify(SISTERS)}.map(href=>({href,internal:api.isInternalHost(new URL(href).hostname),external:api.isExternal(href)}));
  const lookHosts=${JSON.stringify(LOOKALIKES)}.map(href=>({href,internal:api.isInternalHost(new URL(href).hostname),external:api.isExternal(href)}));
  return {sisters,external,labeled,already,oldLabel,oldSpan,sameTab,opted,mail,hash,rel,licensed,noref,flipBefore,flipAfter,watchedInfo,hosts,lookHosts};
})()`;

function sameTabRow(row){
  return row&&!row.target&&!row.hint&&row.hints===0;
}
function newTabRow(row){
  const rel=String(row&&row.rel||'').split(/\s+/);
  return row&&row.target==='_blank'&&rel.includes('noopener')&&!rel.includes('noreferrer')&&row.hint===HINT;
}

const outDir=fileURLToPath(new URL('out/',import.meta.url));
mkdirSync(outDir,{recursive:true});
writeFileSync(outDir+'external_links_fallback.html','<!DOCTYPE html><html><head><title>fallback</title></head><body><script src="/assets/external-links.js"></script></body></html>');
writeFileSync(outDir+'external_links_override.html','<!DOCTYPE html><html><head><title>override</title></head><body><script>window.RV={INTERNAL_DOMAINS:["researchvessels.org"]}</script><script src="/assets/external-links.js"></script></body></html>');

const port=await free_port();
const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
let t;
try{
  let up=false;
  for(let i=0;i<50;i++){
    try{await fetch('http://127.0.0.1:'+port+'/assets/external-links.js');up=true;break}catch{await sleep(100)}
  }
  ok('local fixture server started',up);
  if(!up)throw new Error('server did not start');
  t=await start({base:'http://127.0.0.1:'+port+'/'});
  await t.nav('tests/out/external_links_fallback.html',400);
  const bare=await t.ev(probe);
  ok('fallback: sister sites, including www, stay in the same tab with no hint',
    bare&&!bare.err&&bare.sisters.length===SISTERS.length&&bare.sisters.every(sameTabRow)&&bare.hosts.every(h=>h.internal&&!h.external),bare&&(bare.err||bare.sisters));
  ok('fallback: lookalike and other hosts open in a new tab with the screen-reader hint',
    bare&&bare.external.length===LOOKALIKES.length&&bare.external.every(newTabRow)&&bare.lookHosts.every(h=>!h.internal&&h.external),bare&&bare.external);
  ok('fallback: aria-label gains (opens in a new tab) once',
    bare&&bare.labeled&&bare.labeled.label==='Example doc (opens in a new tab)'&&bare.labeled.extLabel&&bare.labeled.hints===0
    &&bare.already&&bare.already.label==='Example doc (opens in a new tab)'&&!bare.already.extLabel&&bare.already.hints===0
    &&bare.oldLabel&&bare.oldLabel.label==='Example doc (opens in a new tab)'&&bare.oldLabel.hints===0,bare&&{labeled:bare.labeled,already:bare.already,oldLabel:bare.oldLabel});
  ok('fallback: an older hidden hint is rewritten to (opens in a new tab)',
    bare&&bare.oldSpan&&bare.oldSpan.hint===HINT&&bare.oldSpan.target==='_blank',bare&&bare.oldSpan);
  ok('fallback: same-tab opt-out, mailto, hash, and relative links are left alone',
    bare&&sameTabRow(bare.sameTab)&&sameTabRow(bare.mail)&&sameTabRow(bare.hash)&&sameTabRow(bare.rel),bare&&{sameTab:bare.sameTab,mail:bare.mail,hash:bare.hash,rel:bare.rel});
  ok('fallback: an internal opt-in keeps target=_blank and adds no hint',
    bare&&bare.opted&&bare.opted.target==='_blank'&&!bare.opted.hint,bare&&bare.opted);
  ok('fallback: license and nofollow stay, noreferrer is dropped, noopener is added',
    bare&&bare.licensed&&bare.licensed.rel==='license nofollow noopener'&&bare.licensed.hint===HINT
    &&bare.noref&&bare.noref.rel==='noopener'&&bare.noref.hint===HINT,bare&&{licensed:bare.licensed,noref:bare.noref});
  ok('fallback: turning an external link into a sister site removes the new-tab hint',
    bare&&bare.flipBefore&&bare.flipBefore.label==='Report (opens in a new tab)'&&bare.flipBefore.hint===null
    &&bare.flipAfter&&!bare.flipAfter.target&&bare.flipAfter.label==='Report'&&!bare.flipAfter.hint&&!bare.flipAfter.extLabel,bare&&{flipBefore:bare.flipBefore,flipAfter:bare.flipAfter});
  ok('fallback: a link added later is marked by the observer',
    bare&&newTabRow(bare.watchedInfo),bare&&bare.watchedInfo);

  await t.nav('tests/out/external_links_override.html',400);
  const over=await t.ev(probe);
  const sisterExternal=over&&over.sisters.filter(row=>!/researchvessels\.org/i.test(row.href||''));
  const rvSame=over&&over.sisters.filter(row=>/researchvessels\.org/i.test(row.href||''));
  ok('RV.INTERNAL_DOMAINS overrides the fallback: a researchvessels.org-only list opens sister sites in a new tab',
    over&&!over.err&&sisterExternal.length===10&&sisterExternal.every(newTabRow)&&rvSame.length===2&&rvSame.every(sameTabRow),over&&{err:over.err,sisters:over&&over.sisters});

  await t.nav('about.html',800);
  const page=await t.ev(`(()=>{
    const HINT=${JSON.stringify(HINT)};
    const domains=['oceandata.org','oceanbytes.org','macrofirm.org','researchvessels.org'];
    const hostOf=href=>{try{return new URL(href,location.href).hostname.toLowerCase().replace(/\\.$/,'')}catch(err){return ''}};
    const internalHost=h=>domains.some(d=>h===d||h.endsWith('.'+d));
    const links=[...document.querySelectorAll('a[href]')].map(a=>{
      let u;try{u=new URL(a.getAttribute('href'),location.href)}catch(err){return null}
      if(u.protocol!=='http:'&&u.protocol!=='https:')return null;
      const sp=a.querySelector('.rv-newtab-sr');
      return {href:a.getAttribute('href'),host:hostOf(a.getAttribute('href')),target:a.getAttribute('target'),hint:sp?sp.textContent:null,opt:a.hasAttribute('data-rv-new-tab')};
    }).filter(Boolean);
    const sisters=links.filter(a=>internalHost(a.host));
    const hints=[...document.querySelectorAll('.rv-newtab-sr')].map(n=>n.textContent);
    const paypal=[...document.querySelectorAll('a[href*="paypal.me"]')].map(a=>({target:a.getAttribute('target'),rel:a.getAttribute('rel'),hint:(a.querySelector('.rv-newtab-sr')||{}).textContent||null}));
    return {
      domains:window.RV&&window.RV.INTERNAL_DOMAINS,
      sisters,
      badSisters:sisters.filter(a=>a.target&&!a.opt),
      hints,
      badHints:hints.filter(t=>t!==HINT),
      paypal,
      api:!!(window.RVExternalLinks&&window.RVExternalLinks.isInternalHost('www.oceanbytes.org')&&window.RVExternalLinks.isInternalHost('www.macrofirm.org')&&window.RVExternalLinks.isInternalHost('www.oceandata.org')&&!window.RVExternalLinks.isExternal('https://www.oceandata.org/'))
    };
  })()`);
  ok('about.html uses the app.js sister-site list and keeps those links in the same tab',
    page&&Array.isArray(page.domains)&&['oceandata.org','oceanbytes.org','macrofirm.org','researchvessels.org'].every(d=>page.domains.includes(d))
    &&page.sisters.length>0&&page.badSisters.length===0&&page.api,page&&{domains:page.domains,bad:page.badSisters,n:page&&page.sisters&&page.sisters.length,api:page.api});
  ok('about.html screen-reader hints, including the PayPal link, read (opens in a new tab)',
    page&&page.hints.length>0&&page.badHints.length===0&&page.paypal.length===1&&page.paypal[0].target==='_blank'&&/noopener/.test(page.paypal[0].rel||'')&&page.paypal[0].hint===HINT,page&&{hints:page.hints,paypal:page.paypal,bad:page.badHints});
}catch(err){
  ok('browser external-links checks ran',false,String(err&&err.stack||err));
}finally{
  if(t)t.close();
  server.kill();
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('external_links_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
