/* ADCP data links for cruises already listed with an R2R or NCEI link.
   Data: data/adcp_cruises.js (window.RV_ADCP_CRUISES), built by tools/build_adcp_cruises.py.
   Lookup key: casefold, drop a sonar suffix such as :OS150NB, drop a trailing _legN.
   Strings become text nodes through RV.h. URLs go through RV.safeUrl. */
(function(){
 'use strict';
 const SONAR=/^[a-z]{2,4}\d{2,4}[a-z]{0,4}$/;
 const CTRL=/[\u0000-\u001f]/g;
 function normCruiseId(id){
  let s=String(id==null?'':id).replace(CTRL,'').trim().toLowerCase();
  const i=s.indexOf(':');
  if(i>=0){
   const tok=(s.slice(i+1).trim().split(/\s+/)[0]||'').replace(/,+$/,'');
   if(SONAR.test(tok))s=s.slice(0,i).trim();
  }
  return s.replace(/_leg\d+$/,'');
 }
 function record(id){
  const D=window.RV_ADCP_CRUISES;
  if(!D||!D.cruises||typeof D.cruises!=='object')return null;
  const key=normCruiseId(id);
  if(!key||!Object.prototype.hasOwnProperty.call(D.cruises,key))return null;
  const rec=D.cruises[key];
  return rec&&typeof rec==='object'?rec:null;
 }
 function links(id){
  const rec=record(id);
  if(!rec||!window.RV)return [];
  const out=[];
  const urls=Array.isArray(rec.jasadcp_url)?rec.jasadcp_url:[];
  const sonars=Array.isArray(rec.sonar)?rec.sonar:[];
  for(let i=0;i<urls.length;i++){
   const href=RV.safeUrl(urls[i]);
   if(!href||!/^https:\/\//i.test(href))continue;
   const sonar=String(sonars[i]==null?'':sonars[i]).replace(CTRL,'').trim().slice(0,40);
   out.push({kind:'jasadcp',href:href,label:sonar?'ADCP (JASADCP '+sonar+')':'ADCP (JASADCP)',served:false});
  }
  if(rec.r2r_url){
   const href=RV.safeUrl(rec.r2r_url);
   if(href&&/^https:\/\//i.test(href))out.push({kind:'r2r',href:href,label:'UHDAS raw (R2R)',served:rec.served===true});
  }
  return out;
 }
 function box(ids){
  if(!window.RV)return null;
  const list=Array.isArray(ids)?ids:[ids];
  const seen=new Set(),nodes=[];
  let jas=false;
  list.forEach(id=>links(id).forEach(L=>{
   const sig=L.kind+' '+L.href+' '+L.label;
   if(seen.has(sig))return;
   seen.add(sig);
   if(L.kind==='jasadcp')jas=true;
   const title=L.kind==='r2r'
    ?(L.served?'UHDAS raw fileset':'UHDAS raw fileset entry on the R2R cruise page')
    :'JASADCP science-ready product';
   nodes.push(RV.h('a',{href:L.href,target:'_blank',rel:'noopener',class:'badge bg-body-secondary text-body border fw-normal','data-adcp-cruise':L.kind,title:title},L.label));
  }));
  if(!nodes.length)return null;
  return RV.h('div',{class:'d-flex flex-wrap gap-1 mt-1','data-adcp-links':jas?'jasadcp':'r2r'},nodes);
 }
 function citation(){
  if(!window.RV)return null;
  return RV.h('p',{class:'small text-body-secondary mb-0 mt-2','data-adcp-cite':''},
   'JASADCP data: Caldwell, Firing, Hummon (2001), NCEI DOI ',
   RV.h('a',{href:'https://doi.org/10.25921/g961-ya97',target:'_blank',rel:'noopener'},'10.25921/g961-ya97'),
   ', CC0.');
 }
 window.RV_ADCP_CRUISE={normCruiseId,links,box,citation};
})();
