/* Fleet equipment search. Categories: data/equipment_categories.js (RV_EQ_CATS).
   Per vessel: data/equipment_capabilities.js (RV_EQ_CAPS). Free text also searches the
   detailed records in data/equipment.js (RV_EQUIP) so the original four ships still match
   on make and model. Results are built with RV.h (text nodes only). */
(function(){
  'use strict';
  const h=(...a)=>RV.h(...a);
  const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
  const str=v=>v==null?'':String(v);
  const SKIP=new Set(['__proto__','constructor','prototype']);
  const CATS_ROOT=window.RV_EQ_CATS||{groups:[]};
  const GROUPS=Array.isArray(CATS_ROOT.groups)?CATS_ROOT.groups.filter(g=>g&&g.key):[];
  const CAT={};
  GROUPS.forEach(g=>((g.categories)||[]).forEach(c=>{if(c&&c.key)CAT[c.key]=Object.assign({group:g.key,groupLabel:g.label||g.key},c)}));

  const capsRoot=()=>{
    const D=window.RV_EQ_CAPS;
    return D&&typeof D==='object'&&D.vessels&&typeof D.vessels==='object'?D.vessels:{};
  };
  const eachCap=(cb)=>{
    const vs=capsRoot();
    Object.keys(vs).forEach(id=>{
      if(!own(vs,id)||SKIP.has(id))return;
      const rec=vs[id];
      if(!rec||typeof rec!=='object'||Array.isArray(rec))return;
      cb(String(id),rec);
    });
  };
  const itemsOf=rec=>Array.isArray(rec&&rec.items)?rec.items.filter(it=>it&&typeof it==='object'&&CAT[it.category]):[];

  /* Detailed instrument text for the original compiled records. Contacts are never read. */
  const legacyHay=id=>{
    const D=window.RV_EQUIP;
    const rec=D&&D.vessels&&own(D.vessels,id)?D.vessels[id]:null;
    const items=rec&&Array.isArray(rec.items)?rec.items:[];
    return items.filter(it=>it&&it.status!=='removed').map(it=>{
      const notes=it.notes&&typeof it.notes==='object'?Object.keys(it.notes).map(k=>str(it.notes[k])).join(' '):'';
      return [it.name,it.make,it.model,it.specs,it.category,notes].map(str).join(' ');
    }).join(' ');
  };

  const counts=()=>{
    const n={};
    Object.keys(CAT).forEach(k=>n[k]=0);
    eachCap((_,rec)=>{
      const seen=new Set(itemsOf(rec).map(it=>it.category));
      seen.forEach(k=>{if(own(n,k))n[k]++});
    });
    return n;
  };

  const selected=()=>[...document.querySelectorAll('#eq-filters input[type=checkbox]:checked')].map(el=>el.value).filter(k=>CAT[k]);
  const filters=()=>({
    q:str(document.getElementById('eq-q').value).trim().toLowerCase(),
    cats:selected()
  });

  const search=()=>{
    const f=filters();
    let by={};try{by=RV.byId()}catch(e){by={}}
    const rows=[];
    let ships=0;
    eachCap((id,rec)=>{
      const items=itemsOf(rec);
      if(!items.length)return;
      ships++;
      if(f.cats.some(k=>!items.some(it=>it.category===k)))return;
      const blob=(items.map(it=>[CAT[it.category].label,it.detail,it.category].map(str).join(' ')).join(' ')+' '+legacyHay(id)).toLowerCase();
      if(f.q&&blob.indexOf(f.q)<0)return;
      const show=f.cats.length?items.filter(it=>f.cats.indexOf(it.category)>=0):(f.q?items.filter(it=>[CAT[it.category].label,it.detail].map(str).join(' ').toLowerCase().indexOf(f.q)>=0):items);
      const v=own(by,id)?by[id]:null;
      rows.push({
        id:id,
        name:v&&v.name?str(v.name):id,
        operator:v&&v.operator?str(v.operator):'',
        country:v&&v.country?str(v.country):'',
        hits:show.length?show:items.filter(it=>f.cats.indexOf(it.category)>=0)
      });
    });
    rows.sort((a,b)=>a.name.localeCompare(b.name));
    return {rows,ships,f};
  };

  const render=()=>{
    const {rows,ships,f}=search();
    const count=document.getElementById('eq-count');
    const out=document.getElementById('eq-results');
    const active=f.q||f.cats.length;
    if(count){
      count.textContent=rows.length
        ?(rows.length+' ship'+(rows.length===1?'':'s')+(active?' match':' with equipment')+' (of '+ships+' with a category record).')
        :(ships?('No matches among '+ships+' ships with equipment records.'):'No equipment records are loaded.');
    }
    if(!out)return;
    out.replaceChildren();
    if(!rows.length){
      out.append(h('p',{class:'text-body-secondary'},active?'Try fewer categories, or clear the filters.':'No ships in the equipment list match yet.'));
      return;
    }
    const ul=h('ul',{class:'list-group'});
    rows.forEach(r=>{
      const href=RV.vesselHref(r.id);
      const title=href?h('a',{href:href,class:'fw-semibold'},r.name):h('span',{class:'fw-semibold'},r.name);
      const meta=[r.country,r.operator].filter(Boolean).join(', ');
      const bits=h('ul',{class:'small mb-0 mt-2'});
      r.hits.forEach(it=>{
        const lab=CAT[it.category]?CAT[it.category].label:it.category;
        const showDetail=!!(f.q||f.cats.length);
        bits.append(h('li',{},
          h('span',{},lab),
          it.verification==='unverified'?h('span',{class:'badge text-bg-warning fw-normal ms-1'},'unverified'):null,
          showDetail&&it.detail?h('div',{class:'text-body-secondary'},str(it.detail).slice(0,240)):null));
      });
      ul.append(h('li',{class:'list-group-item','data-vessel-id':r.id},
        h('div',{},title),
        meta?h('div',{class:'small text-body-secondary'},meta):null,
        bits));
    });
    out.append(ul);
  };

  const fillControls=()=>{
    const host=document.getElementById('eq-filters');
    if(!host)return;
    const n=counts();
    host.replaceChildren();
    GROUPS.forEach(g=>{
      const box=h('fieldset',{class:'col-12 col-lg-6'});
      box.append(h('legend',{class:'float-none w-auto px-1 fs-6 fw-semibold'},str(g.label||g.key)));
      (g.categories||[]).forEach(c=>{
        if(!c||!c.key)return;
        const id='eq-c-'+c.key;
        const input=h('input',{class:'form-check-input',type:'checkbox',id:id,value:c.key});
        const label=h('label',{class:'form-check-label',for:id},str(c.label||c.key),' ',h('span',{class:'rv-eq-count'},'('+String(n[c.key]||0)+')'));
        box.append(h('div',{class:'form-check'},input,label));
      });
      host.append(box);
    });
    const q0=RV.qs('q');
    if(q0)document.getElementById('eq-q').value=q0;
    const params=new URLSearchParams(location.search);
    params.getAll('cat').forEach(k=>{
      const el=document.getElementById('eq-c-'+k);
      if(el)el.checked=true;
    });
  };

  const syncUrl=()=>{
    const f=filters();
    const p=new URLSearchParams();
    if(f.q)p.set('q',document.getElementById('eq-q').value.trim());
    f.cats.forEach(k=>p.append('cat',k));
    const s=p.toString();
    const next=location.pathname.split('/').pop()+(s?'?'+s:'');
    try{history.replaceState(null,'',next)}catch(err){}
  };

  document.addEventListener('DOMContentLoaded',()=>{
    if(!window.RV||!document.getElementById('eq-search'))return;
    fillControls();
    const q=document.getElementById('eq-q');
    q.addEventListener('input',()=>{syncUrl();render()});
    document.getElementById('eq-filters').addEventListener('change',ev=>{
      if(ev.target&&ev.target.type==='checkbox'){syncUrl();render()}
    });
    document.getElementById('eq-clear').addEventListener('click',()=>{
      q.value='';
      document.querySelectorAll('#eq-filters input[type=checkbox]').forEach(el=>{el.checked=false});
      syncUrl();render();
    });
    render();
  });
  window.RV_EQ_SEARCH={search};
})();
