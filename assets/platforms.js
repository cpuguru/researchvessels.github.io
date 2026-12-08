/* Platform registry prototype (non-ship platforms). Plain JS, no build step.
   Data comes from data/platforms.js (window.RV_PLATFORMS), a copy of data/platforms.json that also works from file://.
   Institutions come from data/institutions.js (window.RV_INSTITUTIONS).
   XSS safety: every value from the data is rendered through RV.h() (DOM builder: strings become text nodes, href/src pass
   through RV.safeUrl) or textContent. innerHTML is never used with data. The ?id= value is validated before use. */
(function(){
  const ID_RE=/^[A-Za-z0-9_-]{1,64}$/;
  const validId=s=>typeof s==='string'&&ID_RE.test(s);
  const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
  const D=()=>window.RV_PLATFORMS||{platforms:[],sources:{},spec_basis_labels:{},excluded:[]};
  const CLASSES=[['glider','Glider'],['AUV','AUV'],['ROV','ROV'],['HROV','Hybrid ROV/AUV'],['HOV','HOV (crewed)'],['towed','Towed'],['drill','Seafloor drill'],['USV','USV'],['UAV','UAV'],['UGV','UGV'],['HFR','HF radar'],['profiling float','Profiling float'],['mooring','Mooring']];
  const CLASS_NAME={glider:'Underwater glider',AUV:'Autonomous underwater vehicle',ROV:'Remotely operated vehicle',HROV:'Hybrid remotely operated / autonomous vehicle',HOV:'Human-occupied vehicle (crewed submersible)',towed:'Towed vehicle or sled',drill:'Seafloor drill rig',USV:'Uncrewed surface vehicle',UAV:'Uncrewed aerial vehicle',UGV:'Uncrewed ground vehicle',HFR:'HF radar (shore-based network)', 'profiling float':'Profiling float (Argo-style)',mooring:'Mooring (fixed, moored observatory or array)'};
  /* Platform status vocabulary. Ships keep Listed in assets/app.js (RV.STATUS_LEVELS).
     Platforms with no dated use confirmed show Unknown, not Listed.
     Do not send platform status through RV.normStatus: that maps Unknown to Unconfirmed for ships. */
  const STATUSES=Object.freeze(['Active','Unknown','Probable','Dormant','Unconfirmed','Under Construction','Retired','Lost']);
  const STATUS_HELP=Object.freeze({Active:'Used or published within about 12 months of the last check',Unknown:'No dated use confirmed',Probable:'Seen in use 2021-2025, nothing newer found',Dormant:'Data trail stopped; no use found for several years',Unconfirmed:'Not yet verified: a legacy record, only old evidence, or no evidence of use','Under Construction':'Being built or fitted out; not yet delivered or in service',Retired:'Reported retired, replaced or out of service, or its program ended',Lost:'Reported lost at sea and not recovered'});
  const STATUS_CLASS=Object.freeze({Active:'text-bg-success',Unknown:'bg-body-secondary text-body border',Probable:'text-bg-warning',Dormant:'text-bg-secondary',Unconfirmed:'bg-body text-body border rv-unverified','Under Construction':'text-bg-primary',Retired:'text-bg-dark',Lost:'bg-dark-subtle text-dark-emphasis border'});
  const normStatus=s=>{const t=s==null?'':String(s).trim();if(t==='Listed')return 'Unknown';if(STATUSES.includes(t))return t;const l=t.toLowerCase();if(l==='active')return 'Active';if(l==='lost')return 'Lost';if(l==='out of service'||l==='retired'||l==='scrapped')return 'Retired';if(l==='under construction'||l==='in construction'||l==='building')return 'Under Construction';return 'Unknown'};
  const OWNERSHIP={owned:'Owned',donated:'Donated',unclear:'Unclear',unknown:'Not stated',partner_hosted:'Partner-hosted',loaned:'Loaned',demo:'Demo',contracted:'Contracted service'};
  const ROLES={owner:'Owner',operator:'Operator',developer:'Developer / builder',host:'Host facility',funder:'Funder'};
  const COMPLETENESS={detailed:'Detailed public specs',partial:'Partial public specs',limited:'Limited public information'};
  const COUNTRY={US:'United States',FR:'France',GB:'United Kingdom',DE:'Germany',NO:'Norway',AU:'Australia',NZ:'New Zealand',JP:'Japan',CN:'China',CA:'Canada',IN:'India'};
  const countryName=c=>own(COUNTRY,c)?COUNTRY[c]:String(c||'');
  /* institutions (data/institutions.js -> window.RV_INSTITUTIONS). parent_id nests groups inside institutions. */
  const ID=()=>window.RV_INSTITUTIONS||{institutions:[]};
  let _im=null,_il=null;const instMap=()=>{if(!_im){_im=Object.create(null);_il=Object.create(null);ID().institutions.forEach(i=>{_im[i.institution_id]=i;const k=String(i.institution_id).toLowerCase();if(!(k in _il))_il[k]=i})}return _im};
  /* Exact id first, then case-insensitive (institution.html?id=WHOI finds whoi). */
  const findInst=id=>{if(!validId(id))return null;const m=instMap();return m[id]||_il[String(id).toLowerCase()]||null};
  const instChildren=id=>ID().institutions.filter(i=>i.parent_id===id);
  const instDesc=id=>{const out=[],seen=new Set(),st=[id];while(st.length){const x=st.pop();if(seen.has(x))continue;seen.add(x);out.push(x);instChildren(x).forEach(c=>st.push(c.institution_id))}return out};
  const instRoot=id=>{let i=findInst(id),n=0;while(i&&i.parent_id&&n++<10){const p=findInst(i.parent_id);if(!p)break;i=p}return i};
  const instChain=id=>{const c=[];let i=findInst(id),n=0;while(i&&n++<10){c.unshift(i);i=i.parent_id?findInst(i.parent_id):null}return c};
  const instHref=id=>'institution.html?id='+encodeURIComponent(String(id));
  const instLabel=i=>i?(i.short_name||i.name):'';
  const affs=p=>(p.affiliations||[]).filter(a=>a&&findInst(a.institution_id));
  const platInsts=p=>{const s=new Set();affs(p).forEach(a=>instChain(a.institution_id).forEach(i=>s.add(i.institution_id)));return s};
  const operatorsOf=p=>{const a=affs(p);const op=a.filter(x=>x.role==='operator');return op.length?op:a.filter(x=>x.role==='owner'||x.role==='host')};
  const roleLabels=(p,role)=>{const seen=new Set(),out=[];affs(p).filter(a=>a.role===role).forEach(a=>{if(seen.has(a.institution_id))return;seen.add(a.institution_id);const i=findInst(a.institution_id);if(i)out.push(instLabel(i))});return out.join(', ')};
  const ownerLabel=p=>roleLabels(p,'owner');
  const operatorLabel=p=>{const seen=new Set(),out=[];operatorsOf(p).forEach(a=>{if(seen.has(a.institution_id))return;seen.add(a.institution_id);const i=findInst(a.institution_id);if(i)out.push(instLabel(i))});return out.join(', ')};
  /* manufacturers (data/manufacturers.js -> window.RV_MANUFACTURERS). manufacturer_id wins for the link;
     free-text manufacturer is still shown until every non-null id is confirmed. */
  const MF=()=>window.RV_MANUFACTURERS||{manufacturers:[]};
  let _mm=null;const mfrMap=()=>{if(!_mm){_mm=Object.create(null);(MF().manufacturers||[]).forEach(m=>{if(m&&validId(m.manufacturer_id))_mm[m.manufacturer_id]=m})}return _mm};
  const findMfr=id=>{if(!validId(id))return null;return mfrMap()[id]||null};
  const manufacturerOf=p=>{
    if(!p)return null;
    const rec=p.manufacturer_id?findMfr(p.manufacturer_id):null;
    const name=p.manufacturer?String(p.manufacturer):(rec&&rec.name?String(rec.name):'');
    if(!name&&!rec)return null;
    return {id:rec?rec.manufacturer_id:null,name:name||(rec&&rec.name)||'',url:rec&&rec.url?rec.url:null,note:p.manufacturer_note||null,rec:rec||null};
  };
    const h=(...a)=>RV.h(...a);
  const byId=()=>{const m=Object.create(null);D().platforms.forEach(p=>{m[p.platform_id]=p});return m};
  const find=id=>{if(!validId(id))return null;const m=byId();return m[id]||null};
  /* part_of (child -> parent collection record) and its reverse. Only ids that pass validId and resolve are used; a record can not be its own parent. */
  const partOf=p=>{const x=p&&p.part_of;if(!validId(x)||x===p.platform_id)return null;return find(x)};
  const componentsOf=p=>p&&validId(p.platform_id)?D().platforms.filter(c=>c&&c.platform_id!==p.platform_id&&c.part_of===p.platform_id):[];
  const detailHref=id=>'platform.html?id='+encodeURIComponent(String(id));
  const classBadge=c=>h('span',{class:'badge bg-body-secondary text-body border',title:own(CLASS_NAME,c)?CLASS_NAME[c]:''},c==null?'':String(c));
  const statusBadge=s=>{const k=normStatus(s);return h('span',{class:'badge '+(STATUS_CLASS[k]||'bg-body-secondary text-body border'),title:STATUS_HELP[k]||'','data-status':k},k,k==='Unconfirmed'?h('span',{class:'visually-hidden'},' (unverified)'):null)};
  /* Human-readable display name (item 6). A recorded display_name wins unless it is just the raw id; a trailing
     "(raw_id)" is dropped because the raw id is shown separately. Otherwise: model + "#serial" + "(owner short name)",
     e.g. "Slocum G2 #476 (UD)". Plain strings only; rendered as text. */
  const ownerShort=p=>{const a=affs(p),o=a.find(x=>x.role==='owner')||a.find(x=>x.role==='operator')||a[0];const r=o?instRoot(o.institution_id):null;return r?String(r.short_name||r.name||''):''};
  const displayName=p=>{if(!p)return '';const id=String(p.platform_id==null?'':p.platform_id);
    let d=String(p.display_name||p.name||'').trim();
    const tail='('+id.toLowerCase()+')';if(id&&d.toLowerCase().endsWith(tail))d=d.slice(0,d.length-tail.length).trim();
    const raw=!d||d.toLowerCase()===id.toLowerCase();
    const ser=p.serial_number!=null&&/^[A-Za-z0-9-]{1,20}$/.test(String(p.serial_number))?'#'+String(p.serial_number).replace(/^0+(?=\d)/,''):'';
    const sh=ownerShort(p);
    if(raw){const base=[p.model?String(p.model):(p.platform_class?String(p.platform_class):''),ser].filter(Boolean).join(' ')||id;return base+(sh?' ('+sh+')':'')}
    const stripped=d!==String(p.display_name||p.name||'').trim();
    if(stripped&&p.model){return d+' \u00b7 '+[String(p.model),ser].filter(Boolean).join(' ')+(sh?' ('+sh+')':'')}
    return d};
  const fmtNum=n=>typeof n==='number'?n.toLocaleString(undefined,{maximumFractionDigits:4}):String(n);
  function fmtValue(v,unit){
    if(v==null||v==='')return null;
    const u=unit?' '+unit:'';
    if(Array.isArray(v))return v.map(fmtNum).join('\u2013')+u;
    return fmtNum(v)+u;
  }
  const basisLabel=b=>{const L=D().spec_basis_labels||{};return own(L,b)?L[b]:(b==null?'Basis not stated':String(b))};
  const depthKindLabel=k=>{const L=D().depth_kinds||{};return k&&own(L,k)?L[k]:(k?String(k):'')};
  const enduranceKindLabel=k=>{const L=D().endurance_kinds||{};return k&&own(L,k)?L[k]:(k?String(k):'')};
  function depthOf(p){const d=p.depth_rating_m;if(d&&d.value!=null)return fmtValue(d.value,'m');const s=(p.specs||[]).find(x=>(x.canon==='depth_rating'||x.label==='Depth rating')&&x.value!=null);return s?fmtValue(s.value,s.unit):null}
  function enduranceOf(p){
    const e=p.endurance;if(!e)return null;
    const figs=Array.isArray(e.figures)&&e.figures.length?e.figures:null;
    if(figs){
      const parts=figs.map(f=>{
        const v=f.value!=null?fmtValue(f.value,f.unit):(f.text||'');
        const k=enduranceKindLabel(f.kind);
        return v?(v+(k?' ('+k+')':'')):'';
      }).filter(Boolean);
      if(parts.length)return parts.join('; ');
    }
    if(e.value!=null)return fmtValue(e.value,e.unit)+(e.kind?' ('+enduranceKindLabel(e.kind)+')':'');
    return e.text||null;
  }
  function surveySpeedOf(p){const s=p.survey_speed_kn;if(!s)return null;if(s.value!=null)return fmtValue(s.value,'kn');return s.text||null}
  const AUTONOMY=RV.AUTONOMY_LEVELS,autonomyBadge=a=>RV.autonomyBadge(a);
  function lastDate(p){const ds=(p.deployments||[]).map(d=>d.end||d.start).filter(Boolean).sort();return ds.length?ds[ds.length-1]:null}
  const empty=v=>v==null||String(v).trim()==='';
  const txt=(a,b,d)=>{const ea=empty(a),eb=empty(b);if(ea&&eb)return 0;if(ea)return 1;if(eb)return -1;return String(a).localeCompare(String(b),'en',{sensitivity:'base',numeric:true})*d};
  const num=(a,b,d)=>{const na=Number(a),nb=Number(b),ea=a==null||a===''||!Number.isFinite(na),eb=b==null||b===''||!Number.isFinite(nb);if(ea&&eb)return 0;if(ea)return 1;if(eb)return -1;return (na-nb)*d};
  const depthNum=p=>{
    const n=v=>{
      if(v==null||v==='')return null;
      if(Array.isArray(v)){const xs=v.map(Number).filter(Number.isFinite);return xs.length?Math.max(...xs):null}
      const x=Number(v);return Number.isFinite(x)?x:null;
    };
    const d=p&&p.depth_rating_m;
    if(d&&d.value!=null){const x=n(d.value);if(x!=null)return x}
    const s=(p.specs||[]).find(x=>(x.canon==='depth_rating'||x.label==='Depth rating')&&x.value!=null);
    return s?n(s.value):null;
  };
  const SORTS={name:'Name (A\u2013Z)',class:'Class',autonomy:'Autonomy',model:'Model / maker',status:'Status',depth:'Depth rating',evidence:'Latest evidence',operator:'Operator / group'};
  const byName=(a,b)=>txt(displayName(a),displayName(b),1)||String(a.platform_id||'').localeCompare(String(b.platform_id||''));
  const sortPlatforms=(list,key,dir)=>{
    const d=dir==null||dir>=0?1:-1;
    const L=list.slice();
    L.sort((a,b)=>{
      let c=0;
      if(key==='status')c=num(STATUSES.indexOf(normStatus(a.status)),STATUSES.indexOf(normStatus(b.status)),d);
      else if(key==='class')c=txt(a.platform_class,b.platform_class,d);
      else if(key==='autonomy')c=txt(a.autonomy,b.autonomy,d);
      else if(key==='model')c=txt(a.model,b.model,d)||txt(a.manufacturer,b.manufacturer,d);
      else if(key==='depth')c=num(depthNum(a),depthNum(b),d);
      else if(key==='evidence')c=txt(lastDate(a),lastDate(b),d);
      else if(key==='operator')c=txt(operatorLabel(a),operatorLabel(b),d);
      else c=txt(displayName(a),displayName(b),d);
      return c||(key==='name'?String(a.platform_id||'').localeCompare(String(b.platform_id||'')):byName(a,b));
    });
    return L;
  };
  const DRAFT_TEXT='Draft \u2013 unverified; corrections welcome at ';
  function mailLink(subject,text){
    const a=document.createElement('a');
    a.setAttribute('href','mailto:ships@oceandata.org'+(subject?'?subject='+encodeURIComponent(String(subject).slice(0,120)):''));
    a.textContent=text||'ships@oceandata.org';return a;
  }
  function draftNotice(extra,subject){
    const d=h('div',{class:'alert alert-warning mb-3',role:'note'});
    d.append(h('strong',null,DRAFT_TEXT),mailLink(subject),'. ',extra||'');
    return d;
  }
  /* Phase 2: support vessels (two-way linking). Entries are objects {vessel_id,name,role,source_id,date,evidence,verified,note};
     a legacy plain string is tolerated and shown as unverified free text. */
  const SUPPORT_ROLES=()=>D().support_roles||{};
  const roleLabel=r=>{const L=SUPPORT_ROLES();return own(L,r)?L[r]:String(r==null?'':r)};
  const supportList=p=>(Array.isArray(p&&p.support_vessels)?p.support_vessels:[]).map(e=>typeof e==='string'?{vessel_id:null,name:e,role:'any suitable ship',verified:false,note:'Free text from an older record.'}:e).filter(e=>e&&typeof e==='object');
  const vehiclesFor=vid=>{const out=[];if(vid==null)return out;D().platforms.forEach(p=>supportList(p).forEach(e=>{if(e.vessel_id!=null&&String(e.vessel_id)===String(vid))out.push({p:p,e:e})}));return out};
  const accessOf=p=>{const a=p&&p.access;return a&&typeof a==='object'?a:null};
  const triState=v=>v===true?'Yes':v===false?'No':'Not stated';
  const VCF_HREF=id=>'vehicle_condition_form.html'+(id?'?platform='+encodeURIComponent(String(id)):'');
  /* OceanOPS inspect page: for floats the platform ref is the WMO number; gliders keep a parent ref equal to the WMO.
     Documented API shortcut is /api/1/data/platform/ref/[REF]; the human page is InspectPtfModule?ref=. */
  const WMO_RE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
  const oceanOpsHref=wmo=>{
    const s=String(wmo==null?'':wmo).trim();
    if(!WMO_RE.test(s))return '';
    const href='https://www.ocean-ops.org/board/wa/InspectPtfModule?ref='+encodeURIComponent(s);
    return (window.RV&&RV.safeUrl)?RV.safeUrl(href):href;
  };
  window.RVP={partOf,componentsOf,displayName,ownerShort,ownerLabel,operatorLabel,sortPlatforms,SORTS,roleLabel,supportList,vehiclesFor,accessOf,triState,VCF_HREF,oceanOpsHref,own,data:D,CLASSES,CLASS_NAME,STATUSES,STATUS_HELP,STATUS_CLASS,normStatus,OWNERSHIP,ROLES,COMPLETENESS,COUNTRY,countryName,validId,find,detailHref,classBadge,statusBadge,fmtValue,basisLabel,depthKindLabel,enduranceKindLabel,depthOf,enduranceOf,surveySpeedOf,autonomyBadge,lastDate,mailLink,draftNotice,DRAFT_TEXT,
    instData:ID,instMap,findInst,instChildren,instDesc,instRoot,instChain,instHref,instLabel,affs,platInsts,operatorsOf,mfrData:MF,mfrMap,findMfr,manufacturerOf};
})();
