/* Fleet equipment search. Categories: data/equipment_categories.js (RV_EQ_CATS).
   Per vessel: data/equipment_capabilities.js (RV_EQ_CAPS). Free text also searches
   data/equipment.js (RV_EQUIP) and, once loaded, the slim R2R index
   data/equipment/r2r/search.json (make, model, device type). Full per-vessel
   inventories stay in data/equipment/r2r/MV-####.json and are not fetched here.
   The vessel menu uses the same candidate ids as the result list (capability
   records, plus the R2R index and compiled equipment once those are loaded).
   Capability and device checkboxes sit in a collapse panel under Free text,
   open on a wide screen when no vessel is chosen and closed otherwise.
   Results and menu options are built with RV.h (text nodes only). */
(function(){
  'use strict';
  const h=(...a)=>RV.h(...a);
  const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
  const str=v=>v==null?'':String(v);
  const SKIP=new Set(['__proto__','constructor','prototype']);
  const ID_RE=/^MV-[0-9]{4}$/;
  const TYPE_RE=/^[A-Za-z0-9:_-]{1,40}$/;
  const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
  const RECENCY=new Set(['recent','legacy','unverified']);
  const CATS_ROOT=window.RV_EQ_CATS||{groups:[]};
  const GROUPS=Array.isArray(CATS_ROOT.groups)?CATS_ROOT.groups.filter(g=>g&&g.key):[];
  const CAT={};
  GROUPS.forEach(g=>((g.categories)||[]).forEach(c=>{if(c&&c.key)CAT[c.key]=Object.assign({group:g.key,groupLabel:g.label||g.key},c)}));
  /* Official device-type list. The crosswalk has no per-term URI, so a mapped
     name links here unless the category carries r2r_device_type_uri. */
  const R2R_DEVICE_VOCAB='https://www.rvdata.us/about/technical-details/vocabularies/device-type';
  const r2rTypeMark=(cat)=>{
    const name=str(cat&&cat.r2r_device_type).replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,120);
    if(!name)return null;
    const uri=RV.safeUrl(cat&&cat.r2r_device_type_uri);
    const href=uri&&/^https:\/\//i.test(uri)?uri:R2R_DEVICE_VOCAB;
    return h('span',{class:'fw-normal text-body-secondary'},' ',
      h('a',{href:href,target:'_blank',rel:'noopener',class:'link-secondary'},'R2R: '+name));
  };

  let r2r=null;
  let loadP=null;
  let vesselTouched=false;

  const clip=(v,n)=>str(v).replace(/[\u0000-\u001f\u007f]/g,'').slice(0,n);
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
  const capItems=id=>{
    const vs=capsRoot();
    const rec=own(vs,id)?vs[id]:null;
    return Array.isArray(rec&&rec.items)?rec.items.filter(it=>it&&typeof it==='object'&&CAT[it.category]):[];
  };
  const itemsOf=rec=>Array.isArray(rec&&rec.items)?rec.items.filter(it=>it&&typeof it==='object'&&CAT[it.category]):[];

  function takeIndex(raw){
    const types=[];
    const typeLabel={};
    const vessels={};
    const list=raw&&Array.isArray(raw.types)?raw.types:[];
    list.forEach(row=>{
      if(!row||typeof row!=='object')return;
      const id=str(row.id);
      const label=clip(row.label,120);
      if(!TYPE_RE.test(id)||!label||own(typeLabel,id)||SKIP.has(id))return;
      typeLabel[id]=label;
      types.push({id:id,label:label});
    });
    const src=raw&&raw.vessels&&typeof raw.vessels==='object'?raw.vessels:{};
    Object.keys(src).forEach(id=>{
      if(!own(src,id)||SKIP.has(id)||!ID_RE.test(id))return;
      const rec=src[id];
      const rawRows=Array.isArray(rec)?rec:(rec&&Array.isArray(rec.rows)?rec.rows:[]);
      const rows=[];
      rawRows.forEach(row=>{
        if(!Array.isArray(row)||row.length<4)return;
        const typeId=str(row[0]);
        const recency=str(row[3]);
        if(!own(typeLabel,typeId)||!RECENCY.has(recency))return;
        rows.push([typeId,clip(row[1],80),clip(row[2],80),recency]);
      });
      let url=str(rec&&rec.url).trim();
      if(!/^https:\/\/(www\.)?rvdata\.us\//.test(url))url='';
      if(rows.length)vessels[id]={url:url,rows:rows};
    });
    const fetched=DATE_RE.test(str(raw&&raw.fetched))?str(raw.fetched):'';
    return {fetched:fetched,types:types,typeLabel:typeLabel,vessels:vessels,vesselCount:Object.keys(vessels).length};
  }

  function loadIndex(){
    if(r2r)return Promise.resolve(r2r);
    if(loadP)return loadP;
    const inline=window.RV_EQ_R2R_SEARCH;
    if(inline&&typeof inline==='object'){
      r2r=takeIndex(inline);
      loadP=Promise.resolve(r2r);
      return loadP;
    }
    loadP=fetch('data/equipment/r2r/search.json',{credentials:'same-origin'})
      .then(res=>{if(!res.ok)throw new Error('HTTP '+res.status);return res.json()})
      .then(data=>{r2r=takeIndex(data);return r2r})
      .catch(()=>{r2r=takeIndex(null);return r2r});
    return loadP;
  }

  /* Detailed instrument text for compiled records. Contacts are never read. */
  const isR2RItem=it=>{
    const source=str(it&&it.prov&&it.prov.source);
    const id=str(it&&it.id);
    return source==='R2R'||/Rolling Deck/i.test(source)||id.indexOf('-r2r-')>=0;
  };
  const equipRec=id=>{
    const D=window.RV_EQUIP;
    const rec=D&&D.vessels&&own(D.vessels,id)?D.vessels[id]:null;
    return rec&&Array.isArray(rec.items)?rec.items:[];
  };
  const legacyHay=id=>equipRec(id).filter(it=>it&&it.status!=='removed').map(it=>{
    const notes=it.notes&&typeof it.notes==='object'?Object.keys(it.notes).map(k=>str(it.notes[k])).join(' '):'';
    return [it.name,it.make,it.model,it.specs,it.category,notes].map(str).join(' ');
  }).join(' ');
  const r2rRows=id=>r2r&&own(r2r.vessels,id)?r2r.vessels[id].rows:[];
  const rowBlob=row=>{
    const label=r2r&&own(r2r.typeLabel,row[0])?r2r.typeLabel[row[0]]:row[0];
    return [label,row[0],row[1],row[2]].join(' ').toLowerCase();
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
  const deviceCounts=()=>{
    const n={};
    if(!r2r)return n;
    r2r.types.forEach(t=>n[t.id]=0);
    Object.keys(r2r.vessels).forEach(id=>{
      const seen=new Set(r2r.vessels[id].rows.map(row=>row[0]));
      seen.forEach(k=>{if(own(n,k))n[k]++});
    });
    return n;
  };

  const selected=()=>[...document.querySelectorAll('#eq-filters input[type=checkbox]:checked')].map(el=>el.value).filter(k=>CAT[k]);
  const selectedDevices=()=>[...document.querySelectorAll('#eq-devices input[type=checkbox]:checked')].map(el=>el.value).filter(k=>r2r&&own(r2r.typeLabel,k));
  const vesselId=()=>{
    const el=document.getElementById('eq-vessel');
    const v=el?str(el.value).trim():'';
    return ID_RE.test(v)?v:'';
  };
  const filters=()=>({
    q:str(document.getElementById('eq-q').value).trim().toLowerCase(),
    cats:selected(),
    devices:selectedDevices(),
    vessel:vesselId()
  });

  const candidateIds=(active)=>{
    const ids=new Set();
    eachCap((id,rec)=>{if(itemsOf(rec).length)ids.add(id)});
    if(!active||!r2r)return ids;
    Object.keys(r2r.vessels).forEach(id=>{if(ID_RE.test(id))ids.add(id)});
    const D=window.RV_EQUIP;
    if(D&&D.vessels&&typeof D.vessels==='object'){
      Object.keys(D.vessels).forEach(id=>{
        if(!own(D.vessels,id)||SKIP.has(id)||!ID_RE.test(id))return;
        if(equipRec(id).some(it=>it&&it.status!=='removed'))ids.add(id);
      });
    }
    return ids;
  };

  const search=()=>{
    const raw = filters();
    const token = raw.q.trim().toUpperCase();
    const siteId = ID_RE.test(token) ? token : '';
    const conflict = !!(siteId && raw.vessel && raw.vessel !== siteId);
    const f = siteId ? {...raw, vessel:siteId, q:''} : raw;
    let by={};try{by=RV.byId()}catch(e){by={}}
    const active=!!(f.q||f.cats.length||f.devices.length||f.vessel);
    const rows=[];
    let ships=0;
    eachCap((_,rec)=>{if(itemsOf(rec).length)ships++});
    candidateIds(active).forEach(id=>{
      if(conflict)return;
      if(f.vessel&&id!==f.vessel)return;
      const items=capItems(id);
      if(!active&&!items.length)return;
      if(f.cats.some(k=>!items.some(it=>it.category===k)))return;
      if(f.devices.length){
        const have=new Set(r2rRows(id).map(row=>row[0]));
        if(f.devices.some(k=>!have.has(k)))return;
      }
      const capBlob=items.map(it=>[CAT[it.category].label,it.detail,it.category].map(str).join(' ')).join(' ');
      const devBlob=r2rRows(id).map(row=>rowBlob(row)).join(' ');
      const blob=(capBlob+' '+legacyHay(id)+' '+devBlob).toLowerCase();
      if(f.q&&blob.indexOf(f.q)<0)return;
      let capHits=[];
      if(items.length){
        if(f.cats.length)capHits=items.filter(it=>f.cats.indexOf(it.category)>=0);
        else if(f.q)capHits=items.filter(it=>[CAT[it.category].label,it.detail].map(str).join(' ').toLowerCase().indexOf(f.q)>=0);
        else if(!f.devices.length)capHits=items;
      }
      let devHits=[];
      if(f.devices.length||f.q){
        devHits=r2rRows(id).filter(row=>{
          if(f.devices.length&&f.devices.indexOf(row[0])<0)return false;
          if(f.q&&!f.devices.length&&rowBlob(row).indexOf(f.q)<0)return false;
          if(f.q&&f.devices.length&&rowBlob(row).indexOf(f.q)<0){
            const shipMatchedOnRow=r2rRows(id).some(other=>f.devices.indexOf(other[0])>=0&&rowBlob(other).indexOf(f.q)>=0);
            if(shipMatchedOnRow)return false;
          }
          return true;
        });
      }else if(f.vessel){
        devHits=r2rRows(id);
      }
      const equipHits=!f.q?[]:equipRec(id).filter(it=>{
        if(!it||it.status==='removed'||isR2RItem(it))return false;
        const notes=it.notes&&typeof it.notes==='object'?Object.keys(it.notes).map(k=>str(it.notes[k])).join(' '):'';
        const text=[it.name,it.make,it.model,it.specs,notes].map(str).join(' ').toLowerCase();
        return text.indexOf(f.q)>=0;
      });
      const v=own(by,id)?by[id]:null;
      const pack=r2r&&own(r2r.vessels,id)?r2r.vessels[id]:null;
      rows.push({
        id:id,
        name:v&&v.name?str(v.name):id,
        operator:v&&v.operator?str(v.operator):'',
        country:v&&v.country?str(v.country):'',
        hits:capHits,
        devices:devHits,
        equip:equipHits,
        r2rUrl:pack&&pack.url?pack.url:''
      });
    });
    rows.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
    return {rows,ships,f,r2rReady:!!r2r,conflict};
  };

  /* Same ids the result list can draw: category records, and once the slim
     index is loaded, every R2R vessel plus compiled equipment records. */
  const shipName=id=>{
    let by={};try{by=RV.byId()}catch(e){by={}}
    const v=own(by,id)?by[id]:null;
    return clip(v&&v.name?v.name:id,200);
  };
  const roster=()=>{
    const rows=[];
    candidateIds(true).forEach(id=>rows.push({id:id,name:shipName(id)}));
    rows.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
    return rows;
  };

  const fillVessels=()=>{
    const sel=document.getElementById('eq-vessel');
    if(!sel)return;
    const prev=str(sel.value).trim();
    const fromUrl=str(RV.qs('vessel')).trim();
    sel.replaceChildren(h('option',{value:''},'All vessels'));
    roster().forEach(s=>sel.append(h('option',{value:s.id},s.name)));
    const want=vesselTouched?prev:(ID_RE.test(prev)?prev:(ID_RE.test(fromUrl)?fromUrl:''));
    sel.value=[...sel.options].some(o=>o.value===want)?want:'';
  };

  const deviceLine=(row)=>{
    const label=r2r&&own(r2r.typeLabel,row[0])?r2r.typeLabel[row[0]]:row[0];
    const mm=[row[1],row[2]].filter(Boolean).join(' ');
    const badge=row[3]==='legacy'?h('span',{class:'badge text-bg-warning fw-normal ms-1','data-recency':'legacy'},'Legacy')
      :row[3]==='unverified'?h('span',{class:'badge text-bg-secondary fw-normal ms-1','data-recency':'unverified'},'Unverified')
      :null;
    return h('li',{'data-device':row[0],'data-recency':row[3]},
      h('span',{},label),
      mm?h('span',{},' '+mm):null,
      badge);
  };

  const render=()=>{
    const {rows,ships,f,conflict}=search();
    const count=document.getElementById('eq-count');
    const out=document.getElementById('eq-results');
    const active=!!(f.q||f.cats.length||f.devices.length||f.vessel);
    const conflictMsg='The vessel ID and selected vessel differ. Clear one to see matches.';
    if(count){
      if(conflict){
        count.textContent=conflictMsg;
      }else{
        const noun=rows.length+' ship'+(rows.length===1?'':'s');
        count.textContent=rows.length
          ?(noun+(active?' match.':' with equipment (of '+ships+' with a category record).'))
          :(ships?('No matches among '+ships+' ships with equipment records.'):'No equipment records are loaded.');
      }
    }
    syncMoreLabel();
    if(!out)return;
    out.replaceChildren();
    if(!rows.length){
      if(conflict){
        const p=document.createElement('p');
        p.className='text-body-secondary';
        p.textContent=conflictMsg;
        out.append(p);
      }else{
        out.append(h('p',{class:'text-body-secondary'},active?'Try fewer categories, or clear the filters.':'No ships in the equipment list match yet.'));
      }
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
          r2rTypeMark(CAT[it.category]),
          it.verification==='unverified'?h('span',{class:'badge text-bg-warning fw-normal ms-1'},'unverified'):null,
          showDetail&&it.detail?h('div',{class:'text-body-secondary'},str(it.detail).slice(0,240)):null));
      });
      r.devices.slice(0,12).forEach(row=>bits.append(deviceLine(row)));
      if(r.devices.length>12)bits.append(h('li',{class:'text-body-secondary'},'and '+(r.devices.length-12)+' more on the vessel page'));
      r.equip.slice(0,8).forEach(it=>{
        const mm=[str(it.make),str(it.model)].filter(Boolean).join(' ');
        const op=it.prov&&it.prov.verification==='operator-verified';
        bits.append(h('li',{'data-equip':str(it.id).slice(0,64)},
          h('span',{},str(it.name).slice(0,120)),
          mm?h('span',{},' '+mm.slice(0,160)):null,
          h('span',{class:'badge bg-body-secondary text-body border fw-normal ms-1'},op?'Operator':'Compiled')));
      });
      const showSource=r.devices.length&&r2r&&r2r.fetched;
      ul.append(h('li',{class:'list-group-item bg-body','data-vessel-id':r.id},
        h('div',{},title),
        meta?h('div',{class:'small text-body-secondary'},meta):null,
        bits,
        showSource?h('p',{class:'small text-body-secondary mb-0 mt-2','data-r2r-source':''},
          'Source: R2R, fetched ',r2r.fetched,'. ',
          r.r2rUrl?h('a',{href:r.r2rUrl},'R2R vessel page'):null):null));
    });
    out.append(ul);
  };

  const capCountText=(key,n,r2rN)=>{
    const count=n[key]||0;
    if(count)return '('+String(count)+')';
    if(key==='wave_radar'&&r2rN&&(r2rN.waveradar||0)>0)return '(see R2R device types)';
    return '(none recorded yet)';
  };
  const deviceCountText=(id,n)=>{
    const count=n[id]||0;
    return count?('('+String(count)+')'):'(none recorded yet)';
  };

  const fillControls=()=>{
    const host=document.getElementById('eq-filters');
    if(!host)return;
    const n=counts();
    const r2rN=deviceCounts();
    const checked=new Set([...host.querySelectorAll('input[type=checkbox]:checked')].map(el=>el.value));
    host.replaceChildren();
    GROUPS.forEach(g=>{
      const box=h('fieldset',{class:'col-12 col-lg-6'});
      box.append(h('legend',{class:'float-none w-auto px-1 fs-6 fw-semibold'},str(g.label||g.key)));
      (g.categories||[]).forEach(c=>{
        if(!c||!c.key)return;
        const id='eq-c-'+c.key;
        const input=h('input',{class:'form-check-input',type:'checkbox',id:id,value:c.key});
        if(checked.has(c.key))input.checked=true;
        const label=h('label',{class:'form-check-label',for:id},str(c.label||c.key),' ',h('span',{class:'rv-eq-count'},capCountText(c.key,n,r2rN)));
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

  const fillDevices=()=>{
    const host=document.getElementById('eq-devices');
    if(!host)return;
    host.replaceChildren();
    if(!r2r||!r2r.types.length){
      host.append(h('p',{class:'small text-body-secondary mb-0'},r2r?'R2R device types could not be loaded. Capability search still works.':'Loading R2R device types.'));
      return;
    }
    const n=deviceCounts();
    const params=new URLSearchParams(location.search);
    const wanted=new Set(params.getAll('device'));
    const box=h('fieldset',{class:'col-12'});
    box.append(h('legend',{class:'float-none w-auto px-1 fs-6 fw-semibold'},'R2R device types'));
    box.append(h('p',{class:'small text-body-secondary'},'From the R2R underway inventory. A ship must have every type you select. Counts are ships, not instruments.'));
    const grid=h('div',{class:'row'});
    const used=new Set();
    r2r.types.forEach(c=>{
      let id='eq-d-'+c.id.replace(/[^A-Za-z0-9_-]/g,'-');
      while(used.has(id))id+='-x';
      used.add(id);
      const input=h('input',{class:'form-check-input',type:'checkbox',id:id,value:c.id});
      if(wanted.has(c.id))input.checked=true;
      const label=h('label',{class:'form-check-label',for:id},c.label,' ',h('span',{class:'rv-eq-count'},deviceCountText(c.id,n)));
      grid.append(h('div',{class:'col-12 col-md-6 col-xl-4'},h('div',{class:'form-check'},input,label)));
    });
    box.append(grid);
    host.append(box);
  };

  const wide=()=>window.matchMedia('(min-width:768px)').matches;
  const defaultFiltersOpen=()=>wide()&&!vesselId();
  const syncMoreLabel=()=>{
    const btn=document.getElementById('eq-more');
    if(!btn)return;
    const n=document.querySelectorAll('#eq-filters input[type=checkbox]:checked, #eq-devices input[type=checkbox]:checked').length;
    btn.textContent=n?('More filters ('+n+' active)'):'More filters';
  };
  /* Class changes, not Collapse.show/hide, so choosing a vessel closes the panel
     immediately. A click on the toggle still uses Bootstrap's data API. */
  const setFiltersOpen=open=>{
    const panel=document.getElementById('eq-more-panel');
    const btn=document.getElementById('eq-more');
    if(!panel||!btn)return;
    const want=!!open;
    if(panel.classList.contains('collapsing'))panel.dispatchEvent(new Event('transitionend'));
    if(window.bootstrap&&bootstrap.Collapse){
      const prev=bootstrap.Collapse.getInstance(panel);
      if(prev)prev.dispose();
    }
    panel.classList.remove('collapsing');
    panel.classList.add('rv-eq-set');
    panel.style.height='';
    panel.classList.toggle('show',want);
    btn.setAttribute('aria-expanded',want?'true':'false');
    btn.classList.toggle('collapsed',!want);
  };

  const syncUrl=()=>{
    const f=filters();
    const p=new URLSearchParams();
    if(f.vessel)p.set('vessel',f.vessel);
    if(f.q)p.set('q',document.getElementById('eq-q').value.trim());
    f.cats.forEach(k=>p.append('cat',k));
    f.devices.forEach(k=>p.append('device',k));
    const s=p.toString();
    const next=location.pathname.split('/').pop()+(s?'?'+s:'');
    try{history.replaceState(null,'',next)}catch(err){}
  };

  document.addEventListener('DOMContentLoaded',()=>{
    if(!window.RV||!document.getElementById('eq-search'))return;
    fillControls();
    fillDevices();
    fillVessels();
    const q=document.getElementById('eq-q');
    q.addEventListener('input',()=>{syncUrl();render()});
    const vessel=document.getElementById('eq-vessel');
    if(vessel)vessel.addEventListener('change',()=>{vesselTouched=true;syncUrl();render();setFiltersOpen(defaultFiltersOpen())});
    document.getElementById('eq-filters').addEventListener('change',ev=>{
      if(ev.target&&ev.target.type==='checkbox'){syncUrl();render()}
    });
    const devices=document.getElementById('eq-devices');
    if(devices)devices.addEventListener('change',ev=>{
      if(ev.target&&ev.target.type==='checkbox'){syncUrl();render()}
    });
    document.getElementById('eq-clear').addEventListener('click',()=>{
      q.value='';
      vesselTouched=true;
      if(vessel)vessel.value='';
      document.querySelectorAll('#eq-filters input[type=checkbox], #eq-devices input[type=checkbox]').forEach(el=>{el.checked=false});
      syncUrl();render();
      setFiltersOpen(defaultFiltersOpen());
    });
    render();
    setFiltersOpen(defaultFiltersOpen());
    const mq=window.matchMedia('(min-width:768px)');
    if(mq.addEventListener)mq.addEventListener('change',()=>setFiltersOpen(defaultFiltersOpen()));
    loadIndex().then(()=>{fillControls();fillDevices();fillVessels();render()});
  });
  window.RV_EQ_SEARCH={
    search:search,
    ready:loadIndex(),
    index:()=>r2r,
    fillVessels:fillVessels,
    applyIndex:data=>{r2r=takeIndex(data);fillDevices();fillVessels();render();return r2r}
  };
})();
