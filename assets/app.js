/* Shared helpers for the researchvessels.org prototype. No build step; data comes from data/*.js globals. */
(function(){
  /* Top-level items and dropdowns. Built only from these constant lists (no data or URL values), so the navbar is XSS-safe.
     The collapse toggler and each dropdown use Bootstrap 5.3's delegated data-bs-* API, so inserting them at DOMContentLoaded is fine.
     Home is both the brand link and the first top-level item. TOP mixes link pairs and dropdown groups whose items come from SHIPS, SCIENTISTS, TECHNICIANS, OPERATORS, and ABOUT. Technician pages are also listed in the other menus they already belong to. */
  const SHIPS=[['vessels.html','Vessels'],['fleet.html','Fleet'],['uncrewed.html','Uncrewed'],['platforms.html','Platforms'],['institutions.html','Institutions'],['vans.html','Lab vans']];
  const SCIENTISTS=[['ship-time.html','Get ship time'],['schedule.html','Cruise schedules'],['equipment-search.html','Equipment search'],['manuals.html','Manuals']];
  const TECHNICIANS=[['manuals.html','Manuals'],['equipment-search.html','Equipment search'],['data-standards.html','Data standards'],['vans.html','Lab vans'],['vehicle_condition_form.html','Uncrewed Vehicle Condition Form']];
  const OPERATORS=[['operators.html','Operator portal'],['operators.html#update-h','Submit or correct a vessel'],['vehicle_condition_form.html','Uncrewed Vehicle Condition Form']];
  const ABOUT=[['about.html','About'],['guide.html','How to use this site'],['resources.html','Resources'],['data-standards.html','Data standards'],['faq.html','FAQ'],['data-freshness.html','Data freshness']];
  const TOP=[
    ['index.html','Home'],
    {id:'navShips',menu:'navShipsMenu',label:'Ships',items:SHIPS},
    ['map.html','Map/Tracks'],
    ['schedule.html','Schedules'],
    {id:'navScientists',menu:'navScientistsMenu',label:'For scientists',items:SCIENTISTS},
    {id:'navTechnicians',menu:'navTechniciansMenu',label:'For technicians',items:TECHNICIANS},
    {id:'navOperators',menu:'navOperatorsMenu',label:'For operators',items:OPERATORS},
    {id:'navAbout',menu:'navAboutMenu',label:'About',items:ABOUT}
  ];
  const ALIAS={'platform.html':'platforms.html','institution.html':'institutions.html','vessel.html':'vessels.html','ship_details.html':'vessels.html','about_ships.html':'fleet.html','non_research_ships.html':'resources.html'};
  const file=location.pathname.split('/').pop()||'index.html';
  const here=ALIAS[file]||file;
  const navPath=h=>String(h||'').split('#')[0].split('?')[0];
  const isCurrentPage=h=>navPath(h)===here&&String(h).indexOf('#')<0;
  const logo='<img src="assets/logo-rv.svg" width="32" height="32" alt="ResearchVessels.org">';
  const pageLink=(h,t)=>{const cur=isCurrentPage(h);return `<li class="nav-item"><a class="nav-link${cur?' active':''}"${cur?' aria-current="page"':''} href="${h}">${t}</a></li>`};
  const dropItems=items=>items.map(([h,t])=>{const cur=isCurrentPage(h);return `<li><a class="dropdown-item${cur?' active':''}"${cur?' aria-current="page"':''} href="${h}">${t}</a></li>`}).join('');
  const dropHtml=g=>{
    const open=g.items.some(([h])=>navPath(h)===here);
    return `<li class="nav-item dropdown"><button type="button" class="nav-link dropdown-toggle${open?' active':''}" id="${g.id}" data-bs-toggle="dropdown" aria-expanded="false" aria-controls="${g.menu}">${g.label}</button><ul class="dropdown-menu dropdown-menu-dark" id="${g.menu}" aria-labelledby="${g.id}">${dropItems(g.items)}</ul></li>`;
  };
  const navItems=TOP.map(x=>Array.isArray(x)?pageLink(x[0],x[1]):dropHtml(x)).join('');
  const header=`<a class="visually-hidden-focusable position-absolute top-0 start-0 m-2 px-3 py-2 bg-body text-body rounded z-3" href="#content">Skip to content</a>
  <nav class="navbar navbar-expand-lg navbar-dark bg-dark sticky-top" aria-label="Main navigation"><div class="container">
  <a class="navbar-brand fw-semibold d-flex align-items-center gap-2" href="index.html">${logo}<span>ResearchVessels.org</span></a>
  <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#mainNav" aria-controls="mainNav" aria-expanded="false" aria-label="Toggle navigation"><span class="navbar-toggler-icon"></span></button>
  <div class="collapse navbar-collapse" id="mainNav"><ul class="navbar-nav ms-auto">${navItems}</ul></div>
  </div></nav>
  <div class="alert alert-warning rounded-0 border-0 border-bottom small text-center py-1 mb-0" role="note">Beta. The vessel registry, legacy cruise schedules, and cruise tracks are real historical data. Vessel spec values are being confirmed with operators (some fields are flagged where published sources differ). Online submissions are not open yet. To update a record now, use the <a class="alert-link" href="operators.html#specform-op-body">fillable PDF form</a> or email <a class="alert-link" href="mailto:ships@oceandata.org">ships@oceandata.org</a>.</div>`;

  /* Shared footer: constant labels only, built with createElement (no innerHTML, no data).
     Cite this points at about.html#license, where the existing suggested citation already lives. */
  const FT_MAIL='ships@oceandata.org';
  const FT_SITE=Object.freeze([
    ['about.html','About'],
    ['about.html#license','License'],
    ['about.html#license','Cite this'],
    ['mailto:ships@oceandata.org','Contact']
  ]);
  const FT_MORE=Object.freeze([
    ['manuals.html','Manuals and calibration'],
    ['data-standards.html','Data standards and tools'],
    ['ship-time.html','How to get ship time'],
    ['schedule.html','Schedules']
  ]);
  /* Theme menu: constant labels only, built with createElement (no innerHTML, no data). Lives beside the link list so nav tests that count .navbar-nav > .nav-item stay at eight. */
  const THEME_OPTS=Object.freeze([['light','Light'],['dark','Dark'],['auto','Auto']]);
  const themeNode=(tag,attrs)=>{
    const el=document.createElement(tag);
    Object.entries(attrs||{}).forEach(([k,v])=>{if(v==null||v===false)return;if(k==='class')el.className=String(v);else el.setAttribute(k,v===true?'':String(v))});
    return el;
  };
  const ftNode=(tag,attrs,...kids)=>{
    const el=themeNode(tag,attrs);
    kids.flat(Infinity).forEach(c=>{if(c==null||c===false||c==='')return;el.append(c instanceof Node?c:document.createTextNode(String(c)))});
    return el;
  };
  const ftLink=(href,label)=>{
    const a=ftNode('a',{class:'link-light',href},label);
    if(/^https?:\/\//i.test(href)){a.setAttribute('target','_blank');a.setAttribute('rel','noopener')}
    return a;
  };
  const mountFooter=()=>{
    if(document.querySelector('body > footer'))return;
    const row=ftNode('div',{class:'row gy-2 align-items-center'});
    row.append(ftNode('div',{class:'col-12'},ftNode('p',{class:'small mb-2',id:'rv-beta-note'},'Beta, feedback welcome: ',ftLink('mailto:'+FT_MAIL,FT_MAIL),'.')));
    const site=ftNode('ul',{class:'list-inline mb-0 rv-ft-links'});
    FT_SITE.forEach(([href,label])=>site.append(ftNode('li',{class:'list-inline-item'},ftLink(href,label))));
    row.append(ftNode('div',{class:'col-12'},ftNode('nav',{'aria-label':'About, license, citation, and contact'},site)));
    const contact=ftNode('div',{class:'col-12 col-md-6 rv-ft-anchor-k4'});
    contact.append(ftNode('strong',{class:'text-white'},'Contact:'),' ',ftLink('mailto:'+FT_MAIL,FT_MAIL));
    row.append(contact);
    row.append(ftNode('div',{class:'col-12 col-md-6 text-md-end small'},'\u00a9 2026 Doug White / ResearchVessels.org \u00b7 Photo: R/V Hugh R. Sharp'));
    const more=ftNode('ul',{class:'list-inline mb-0 rv-ft-links'});
    FT_MORE.forEach(([href,label])=>more.append(ftNode('li',{class:'list-inline-item'},ftLink(href,label))));
    row.append(ftNode('div',{class:'col-12 small'},ftNode('nav',{'aria-label':'Manuals, data standards, ship time, and schedules'},more)));
    row.append(ftNode('div',{class:'col-12 small'},'An independently curated public ledger of research platforms, cruises, and where to find their data. Data compiled by Doug White / researchvessels.org. ',ftLink('about.html#license','Data license: CC BY 4.0'),' (upstream sources have their own licenses). Originally hosted by OCEANIC at the University of Delaware.'));
    document.body.append(ftNode('footer',{class:'bg-dark text-white-50 py-4 mt-auto'},ftNode('div',{class:'container'},row)));
  };
  const syncThemeNav=()=>{
    if(!window.RVTheme)return;
    const pref=window.RVTheme.get();
    const btn=document.getElementById('rvTheme');
    if(btn)btn.setAttribute('aria-label','Theme: '+pref);
    document.querySelectorAll('#rvThemeMenu [data-rv-theme-value]').forEach(b=>{
      const on=b.getAttribute('data-rv-theme-value')===pref;
      b.classList.toggle('active',on);
      if(on)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');
    });
  };
  const mountThemeNav=()=>{
    const host=document.getElementById('mainNav');
    if(!host||document.getElementById('rvTheme')||!window.RVTheme)return;
    const wrap=themeNode('div',{id:'rv-theme-wrap',class:'ms-lg-2'});
    const btn=themeNode('button',{type:'button',id:'rvTheme',class:'btn btn-link py-2 px-lg-2 text-white','data-bs-toggle':'dropdown','aria-expanded':'false','aria-controls':'rvThemeMenu','aria-label':'Theme'});
    btn.append(document.createTextNode('Theme'));
    const menu=themeNode('ul',{id:'rvThemeMenu',class:'dropdown-menu dropdown-menu-dark dropdown-menu-end','aria-labelledby':'rvTheme'});
    THEME_OPTS.forEach(([value,label])=>{
      const li=document.createElement('li');
      const item=themeNode('button',{type:'button',class:'dropdown-item','data-rv-theme-value':value});
      item.append(document.createTextNode(label));
      item.addEventListener('click',()=>{window.RVTheme.set(value);syncThemeNav()});
      li.append(item);menu.append(li);
    });
    wrap.append(btn,menu);
    host.append(wrap);
    syncThemeNav();
    document.addEventListener('rv-theme',syncThemeNav);
  };
  document.addEventListener('DOMContentLoaded',()=>{
    /* Chrome-free pages (the Core profile embed) set data-rv-bare on <html>. */
    if(document.documentElement.hasAttribute('data-rv-bare'))return;
    /* Pages that already ship a navbar keep it; only add chrome when #mainNav is missing. */
    if(!document.getElementById('mainNav')){
      document.body.insertAdjacentHTML('afterbegin',header);
      mountFooter();
    }
    mountThemeNav();
  });
  const esc=s=>s==null?'':String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  /* Allow only http(s) URLs, or same-document relative paths. Rejects javascript:, data:, vbscript:, and protocol-relative URLs. */
  const safeUrl=u=>{
    if(u==null)return '';
    const s=String(u).trim().replace(/[\0\r\n\t]/g,'');
    if(!s||s.startsWith('//')||s.startsWith('\\'))return '';
    try{
      const p=new URL(s,'https://researchvessels.org/');
      if(p.protocol!=='http:'&&p.protocol!=='https:')return '';
      return s;
    }catch(err){return ''}
  };
  /* ---------- One status vocabulary for ships and platforms (2026-11-27) ----------
     Active / Listed / Probable / Dormant / Unconfirmed, plus Under Construction for ships still being built (not yet
     delivered, so never counted as in service) and Retired for records reported out of service, lost or ended.
     Legacy values map in: "active" (unverified legacy) -> Unconfirmed, "out of service" -> Retired, "Unknown" -> Unconfirmed. */
  const STATUS_LEVELS=Object.freeze(['Active','Listed','Probable','Dormant','Unconfirmed','Under Construction','Retired']);
  const STATUS_HELP=Object.freeze({Active:'Used or published within about 12 months of the last check',Listed:'Listed as current on the operator\u2019s own site or a fleet register; no dated use checked',Probable:'Seen in use 2021-2025, nothing newer found',Dormant:'Data trail stopped; no use found for several years',Unconfirmed:'Not yet verified: a legacy record, only old evidence, or no evidence of use','Under Construction':'Being built or fitted out; not yet delivered or in service',Retired:'Reported retired, lost, replaced or out of service, or its program ended'});
  const STATUS_TEXT=Object.freeze({Active:'Active',Listed:'Listed',Probable:'Probable',Dormant:'Dormant',Unconfirmed:'Unconfirmed','Under Construction':'Under Construction',Retired:'Retired'});
  const STATUS_CLASS=Object.freeze({Active:'text-bg-success',Listed:'text-bg-info',Probable:'text-bg-primary',Dormant:'text-bg-warning',Unconfirmed:'bg-body-secondary text-body border border-secondary rv-unverified','Under Construction':'text-bg-secondary',Retired:'text-bg-dark'});
  const normStatus=s=>{const t=s==null?'':String(s).trim();if(STATUS_LEVELS.includes(t))return t;const l=t.toLowerCase();if(l==='out of service'||l==='retired'||l==='scrapped'||l==='lost')return 'Retired';if(l==='under construction'||l==='in construction'||l==='building')return 'Under Construction';return 'Unconfirmed'};
  const isRetired=r=>normStatus(r&&r.status)==='Retired';
  /* Not retired: neither retired nor still under construction. Includes Unconfirmed and Dormant. Fleet counts and the default directory filter use this. */
  /* Search keys for a ship's hull number ("R337" also matches "R 337" and "R-337") and its alternate spellings. */
  const hullKeys=v=>{const x=v&&v.hull!=null?String(v.hull).trim():'';if(!x)return [];const m=/^([A-Za-z]+)[\s-]*(\d+)$/.exec(x);return m?[x,m[1]+' '+m[2],m[1]+'-'+m[2]]:[x]};
  const nameVariants=v=>Array.isArray(v&&v.name_variants)?v.name_variants.filter(x=>x!=null).map(String):[];
  const isInService=r=>{const s=normStatus(r&&r.status);return s!=='Retired'&&s!=='Under Construction'};
  /* External links open in a new tab. INTERNAL_DOMAINS is the single source of truth (assets/external-links.js reads
     RV.INTERNAL_DOMAINS): a host is internal when it equals one of these domains or ends with "." + domain (any
     subdomain), or equals the host serving the page. No substring matching: evil-oceandata.org and
     oceandata.org.evil.com stay external. Every other http/https link gets target="_blank" and rel="noopener"
     (existing rel tokens are kept, except noreferrer, which is dropped since 2026-11-27 so linked sites can see the visit
     came from researchvessels.org; the page's referrer policy (strict-origin-when-cross-origin) sends only the origin). Internal links get no target and no added rel. extAttrs() returns a constant string. */
  const INTERNAL_DOMAINS=Object.freeze(['researchvessels.org','oceandata.org','macrofirm.org','oceanbytes.org']);
  const isInternalHost=host=>{
    const h=String(host||'').toLowerCase().replace(/\.$/,'');
    if(!h)return false;
    if(h===String(location.hostname||'').toLowerCase().replace(/\.$/,''))return true;
    return INTERNAL_DOMAINS.some(d=>h===d||h.endsWith('.'+d));
  };
  const isExternalHref=u=>{
    if(u==null)return false;
    try{
      const p=new URL(String(u).trim(),location.href);
      if(p.protocol!=='http:'&&p.protocol!=='https:')return false;
      return !isInternalHost(p.hostname);
    }catch(err){return false}
  };
  const mergeRel=r=>{const t=String(r||'').split(/\s+/).filter(x=>x&&x!=='noreferrer');for(const x of ['noopener'])if(!t.includes(x))t.push(x);return t.join(' ')};
  const markExternal=a=>{
    if(!a||a.tagName!=='A')return a;
    if(isExternalHref(a.getAttribute('href'))){if(!a.getAttribute('target'))a.setAttribute('target','_blank');a.setAttribute('rel',mergeRel(a.getAttribute('rel')))}
    else if(a.getAttribute('target')==='_blank'&&!a.hasAttribute('data-rv-new-tab'))a.removeAttribute('target');/* owned domains open in the same tab */
    return a;
  };
  const extAttrs=u=>isExternalHref(u)?' target="_blank" rel="noopener"':'';
  const vesselHref=id=>'/vessels/'+encodeURIComponent(id==null?'':String(id))+'.html';
  const operatorsHref=id=>'operators.html?id='+encodeURIComponent(id==null?'':String(id));
  const submitHref=id=>'operators.html?vessel='+encodeURIComponent(id==null?'':String(id))+'#update-h';
  const nceiHref=(text,start,end,bbox)=>{
    // Omit the link when there is no search text: NCEI's /all?text= (empty) is a 404.
    const qtext=(text==null?'':String(text)).trim();
    if(!qtext)return '';
    let href='https://www.ncei.noaa.gov/access/search/data-search/all?text='+encodeURIComponent(qtext);
    if(bbox!=null&&bbox!=='')href+='&bbox='+String(bbox);
    const stamp=(d,suffix)=>{const s=String(d);return s.includes('T')?s:s+suffix};
    // Encode only when a value has characters that would break a query or HTML attribute.
    // Ordinary ISO dates stay unencoded, matching the previous NCEI links.
    const q=(s)=>/[^A-Za-z0-9T:+._-]/.test(s)?encodeURIComponent(s):s;
    if(start)href+='&startDate='+q(stamp(start,'T00:00:00'));
    if(end)href+='&endDate='+q(stamp(end,'T23:59:59'));
    return href;
  };
  /* Curated overlays (data/rebuilds.js, data/vessel_links.js) are merged onto the registry records here, so every page,
     the directory, and the JSON snippet see the same fields. The overlay files are hand-curated and survive regeneration
     of vessels.json. Only own properties are read (no prototype keys). */
  const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
  let merged=null;
  const vessels=()=>{
    if(merged&&merged.src===window.RV_VESSELS)return merged.list;
    const RB=(window.RV_REBUILDS&&window.RV_REBUILDS.rebuilds)||{},LK=(window.RV_LINKS&&window.RV_LINKS.links)||{};
    const VS=(window.RV_VSTATUS&&window.RV_VSTATUS.vessels&&typeof window.RV_VSTATUS.vessels==='object')?window.RV_VSTATUS.vessels:{};
    const list=(window.RV_VESSELS||[]).filter(v=>v&&!platformAlias(v.id)).map(v=>{
      const o={...v};
      /* One status vocabulary (Active / Listed / Probable / Dormant / Unconfirmed / Under Construction / Retired). The overlay
         (data/vessel_status.js) holds the checked status; without it a legacy record is Unconfirmed, never Active.
         The public download already stores that reviewed status, plus legacy_status. The overlay still wins, so the
         badge matches the overlay even when the download is stale. */
      const legacyRaw=own(v,'legacy_status')?v.legacy_status:v.status;
      o.legacy_status=legacyRaw==null?null:String(legacyRaw);
      const st=own(VS,v.id)&&VS[v.id]&&typeof VS[v.id]==='object'?VS[v.id]:null;
      o.status=normStatus(st&&st.status!=null?st.status:legacyRaw);
      o.status_basis=st&&st.status_basis!=null?String(st.status_basis):(o.status==='Retired'?'The legacy registry marks it out of service.':'Legacy record: not yet verified against a current source.');
      o.status_date=st&&/^\d{4}-\d{2}-\d{2}$/.test(String(st.status_date))?String(st.status_date):'';
      o.status_source=st&&st.status_source!=null?String(st.status_source):'';
      o.status_url=st?safeUrl(st.status_url):'';
      if(st&&typeof st.unols_class==='string'&&/^[A-Z]$/.test(st.unols_class))o.unols_class=st.unols_class;
      if(st&&typeof st.r2r_url==='string'&&/^https:\/\/www\.rvdata\.us\//.test(st.r2r_url))o.r2r_url=st.r2r_url;
      if(st&&st.schedule&&typeof st.schedule==='object'){const u=safeUrl(st.schedule.url);if(u&&/^https:\/\//.test(u))o.schedule={kind:st.schedule.kind==='unols'?'unols':'operator',label:String(st.schedule.label==null?'':st.schedule.label).slice(0,120),url:u}}
      if(own(RB,v.id)){const r=RB[v.id];const y=Number(r.rebuilt_year);
        if(/^\d{4}$/.test(String(r.rebuilt_year))&&!(v.built&&/^\d{4}/.test(String(v.built))&&y<Number(String(v.built).slice(0,4)))){
          o.rebuilt_year=y;o.rebuilt_note=r.rebuilt_note==null?'':String(r.rebuilt_note);o.rebuilt_source=r.rebuilt_source==null?'':String(r.rebuilt_source);o.rebuilt_source_url=r.rebuilt_source_url==null?'':String(r.rebuilt_source_url)}}
      if(own(LK,v.id)){const l=LK[v.id];if(l&&l.institution_url){o.institution_url=String(l.institution_url);o.institution_url_source=l.source==null?'':String(l.source);o.institution_url_checked=l.checked==null?'':String(l.checked)}}
      return o});
    merged={src:window.RV_VESSELS,list};return list;
  };
  /* Directory size used on the home page and the vessel directory: vessels.json records minus platform_aliases. */
  const directoryCount=()=>vessels().length;
  /* "2015 (midlife refit)" when recorded; '' when not. Never inferred. */
  const rebuiltText=v=>v&&v.rebuilt_year?String(v.rebuilt_year)+(v.rebuilt_note?' ('+v.rebuilt_note+')':''):'';
  /* ---------- Ports: World Port Index is the master list (data/ports.js) ----------
     Resolution order for a vessel's homeport or one of its R2R port calls:
       1. a curated vessel or port berth in data/berths.js, if one already exists.
          Berth coordinates are never moved to a WPI point (berths change over time;
          the existing Sharp, Atlantis, and other entries stay as they are).
          When the crosswalk has a WPI match, the popup uses the WPI name, country,
          WPI number, and UN/LOCODE; the marker stays on the berth.
       2. the accepted WPI crosswalk (R2R wpi_code, or a name match if that code was
          stale or too far; vessel homeports via source=vessel_homeport).
       3. the existing R2R / project coordinate, labelled "project supplement".
          Unmatched ports such as Lewes, Delaware stay here. Never invent a WPI number.
       4. nothing. */
  const num=x=>typeof x==='number'&&isFinite(x);
  const berthList=()=>((window.RV_BERTHS&&Array.isArray(window.RV_BERTHS.berths))?window.RV_BERTHS.berths:[]).filter(b=>b&&num(b.lat)&&num(b.lon)&&Math.abs(b.lat)<=90&&Math.abs(b.lon)<=180&&Array.isArray(b.applies_to));
  const emptyId=()=>({wpi_number:null,unlocode:'',country:'',wpi_name:'',supplement:true,berth:false});
  const berthOut=(b,kind)=>({name:String(b.name==null?'':b.name),lat:b.lat,lon:b.lon,approx:false,kind,verified:b.verified===true,source:String(b.source==null?'':b.source),note:String(b.note==null?'':b.note),...emptyId(),berth:true});
  /* Compact WPI index from data/ports.js (window.RV_WPI). wpi_number is not always
     unique (one known collision); disambiguate by name when the caller has one. */
  const wpiIndex=()=>{
    const W=window.RV_WPI;if(!W||!Array.isArray(W.ports))return null;
    if(W._idx&&W._idx.src===W)return W._idx;
    const fields=Array.isArray(W.fields)&&W.fields.length?W.fields:['wpi_number','name','unlocode','country','lat','lon'];
    const by={};
    for(const r of W.ports){
      if(!Array.isArray(r))continue;
      const p=Object.fromEntries(fields.map((f,i)=>[f,r[i]]));
      if(!num(p.lat)||!num(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)continue;
      const k=String(p.wpi_number);if(!k||k==='null'||k==='undefined')continue;
      (by[k]=by[k]||[]).push(p);
    }
    W._idx={src:W,by,r2r:(W.r2r&&typeof W.r2r==='object')?W.r2r:{},home:(W.home&&typeof W.home==='object')?W.home:{}};
    return W._idx;
  };
  const wpiByNumber=(n,name)=>{
    const idx=wpiIndex();if(!idx||n==null||n==='')return null;
    const list=idx.by[String(n)];if(!list||!list.length)return null;
    if(name){const want=String(name).toLowerCase();const hit=list.find(p=>String(p.name||'').toLowerCase()===want);if(hit)return hit}
    return list[0];
  };
  const wpiForR2r=pid=>{const idx=wpiIndex();if(!idx||pid==null||pid==='')return null;const n=Object.prototype.hasOwnProperty.call(idx.r2r,String(pid))?idx.r2r[String(pid)]:null;return n==null||n===''?null:wpiByNumber(n)};
  const wpiForHome=vid=>{const idx=wpiIndex();if(!idx||vid==null||vid==='')return null;const n=Object.prototype.hasOwnProperty.call(idx.home,String(vid))?idx.home[String(vid)]:null;return n==null||n===''?null:wpiByNumber(n)};
  const attachWpi=(out,port)=>{
    if(!port){Object.assign(out,emptyId());return out}
    out.wpi_number=port.wpi_number;
    out.unlocode=port.unlocode==null?'':String(port.unlocode);
    out.country=port.country==null?'':String(port.country);
    out.wpi_name=port.name==null?'':String(port.name);
    out.supplement=false;
    return out;
  };
  const wpiCoords=port=>({name:String(port.name||''),lat:port.lat,lon:port.lon,approx:false,kind:'World Port Index',verified:true,source:'World Port Index (Pub. 150)',note:'',berth:false});
  const shortHomeName=v=>{
    if(!v||!v.homeport)return '';
    return String(v.homeport).split(',').map(s=>s.trim()).filter(Boolean).slice(0,2).join(', ');
  };
  const resolvePort=(vid,pid,ports)=>{
    const key='r2r:'+String(pid),B=berthList(),isV=a=>a.some(x=>/^MV-/.test(String(x)));
    const wpi=wpiForR2r(pid);
    const r2r=ports&&own(ports,pid)?ports[pid]:null;
    const r2rName=r2r?String(r2r[0]||''):'';
    let b=B.find(b=>b.applies_to.includes(vid)&&b.applies_to.includes(key));
    if(!b)b=B.find(b=>!isV(b.applies_to)&&b.applies_to.includes(key));
    if(b){
      const out=berthOut(b,b.applies_to.includes(vid)?'vessel berth':'port berth');
      if(wpi){attachWpi(out,wpi);out.name=out.wpi_name||r2rName||out.name}
      else {out.name=r2rName||out.name;out.supplement=true}
      return out;
    }
    if(wpi&&num(wpi.lat)&&num(wpi.lon))return attachWpi(wpiCoords(wpi),wpi);
    if(r2r&&num(r2r[1])&&num(r2r[2]))return {name:r2rName,lat:r2r[1],lon:r2r[2],approx:true,kind:'project supplement',verified:false,source:'R2R port vocabulary',note:'',...emptyId()};
    return null;
  };
  /* Homeport: existing vessel berth first (marker stays put), else the accepted
     WPI homeport match, else an R2R port whose name matches the homeport text. */
  const resolveHome=(v,ports)=>{
    if(!v)return null;
    const B=berthList();
    const wpi=wpiForHome(v.id);
    const b=B.find(b=>b.home===true&&b.applies_to.includes(v.id));
    if(b){
      const out=berthOut(b,'vessel berth');
      if(wpi){attachWpi(out,wpi);out.name=out.wpi_name||shortHomeName(v)||out.name}
      else {out.name=shortHomeName(v)||out.name;out.supplement=true}
      return out;
    }
    if(wpi&&num(wpi.lat)&&num(wpi.lon))return attachWpi(wpiCoords(wpi),wpi);
    /* Curated project supplement for homeports not in the WPI (e.g. Iqaluit); never given a WPI number. */
    const xs=extraFor(v.id),hs=xs&&xs.home_supplement;
    if(hs&&num(hs.lat)&&num(hs.lon)&&Math.abs(hs.lat)<=90&&Math.abs(hs.lon)<=180)return {name:String(hs.name==null?'':hs.name),lat:hs.lat,lon:hs.lon,approx:true,kind:'project supplement',verified:false,source:String(hs.source_url==null?'':hs.source_url),note:String(hs.note==null?'':hs.note),...emptyId(),country:String(hs.country==null?'':hs.country)};
    if(!v.homeport||!ports)return null;
    const hp=String(v.homeport).split(',').slice(0,2).map(s=>s.trim().toLowerCase()).join(', ');
    const pid=Object.keys(ports).find(k=>String(ports[k][0]).toLowerCase()===hp);
    return pid?resolvePort(v.id,pid,ports):null;
  };
  /* Plain user-facing codes for a resolved port or a raw WPI record. Empty when
     there is no accepted WPI number (never invent one). */
  const wpiCaption=p=>{
    if(!p||p.wpi_number==null||p.wpi_number==='')return '';
    const parts=['WPI '+p.wpi_number];
    if(p.unlocode)parts.push(String(p.unlocode));
    return parts.join(' · ');
  };
  /* Curated extended details (data/vessel_extra.js): aliases for merged ids, name history, relations, photos.
     Own properties only; ids are plain strings. */
  const extraRoot=()=>{const X=window.RV_EXTRA;return X&&typeof X==='object'?X:null};
  const extraFor=id=>{const X=extraRoot();if(!X||!X.vessels||typeof X.vessels!=='object'||!own(X.vessels,String(id)))return null;const r=X.vessels[String(id)];return r&&typeof r==='object'?r:null};
  /* Merged vessel/platform pairs (e.g. MV-0054 is the same submersible as platform whoi-alvin): the platform record is
     canonical. Returns the platform id, or '' when the vessel id is not merged. Ids are validated. */
  const platformAlias=id=>{const X=extraRoot(),k=id==null?'':String(id);if(!X||!X.platform_aliases||typeof X.platform_aliases!=='object'||!own(X.platform_aliases,k))return '';const t=X.platform_aliases[k];return typeof t==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(t)?t:''};
  /* Cruise-track files (data/track_index.js). Returns {file,source,label,list} with validated same-site paths, or null. */
  const trackIndex=id=>{const T=window.RV_TRACK_INDEX,k=id==null?'':String(id);if(!T||!T.tracks||typeof T.tracks!=='object'||!own(T.tracks,k))return null;const t=T.tracks[k];if(!t||typeof t!=='object')return null;
    const p=x=>typeof x==='string'&&/^data\/[A-Za-z0-9_.-]{1,80}\.js$/.test(x)?x:'';const file=p(t.file);if(!file)return null;
    return {file,source:t.source==='ncei'?'ncei':'r2r',label:String(t.label==null?'':t.label).slice(0,160),list:p(t.list)}};
  const trackIds=()=>{const T=window.RV_TRACK_INDEX;return T&&T.tracks&&typeof T.tracks==='object'?Object.keys(T.tracks).filter(k=>trackIndex(k)):[]};
  /* Merged ids (e.g. MV-0192 into MV-0191) resolve to the canonical id; one hop only. */
  const resolveAlias=id=>{const X=extraRoot(),k=id==null?'':String(id);if(!X||!X.aliases||typeof X.aliases!=='object'||!own(X.aliases,k))return k;const t=X.aliases[k];return typeof t==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(t)?t:k};
  const byIdRaw=()=>{const m={};(window.RV_VESSELS||[]).forEach(v=>m[v.id]=v);return m};
  const byId=()=>{const m={};vessels().forEach(v=>m[v.id]=v);return m};
  const cruisesFor=id=>{const C=window.RV_CRUISES;if(!C)return[];return(C.cruises[id]||[]).map(r=>Object.fromEntries(C.fields.map((f,i)=>[f,r[i]])))};
  /* Badges replace the old pills: ok = success (green), off = secondary (grey), warn = warning (amber). */
  /* Status badge for a vessel record: constant HTML only (label and help text come from the frozen tables below). */
  const statusPill=v=>{const s=normStatus(v&&v.status);return '<span class="badge '+STATUS_CLASS[s]+'" data-status="'+s+'" title="'+esc(STATUS_HELP[s])+'">'+esc(STATUS_TEXT[s])+'</span>'};
  const qs=k=>new URLSearchParams(location.search).get(k);
  const fmt=n=>n==null?'':Number(n).toLocaleString();
  const TIER2=['imo','mmsi','cs','owner','operator','homeport','len','built','gt','berths','url'];/* rebuilt_year is optional context, not a completeness field */
  const registryFilled=v=>TIER2.filter(k=>v[k]!=null&&v[k]!=='').length;
  const REGISTRY_FIELD_COUNT=TIER2.length;
  const completeness=v=>Math.round(100*registryFilled(v)/REGISTRY_FIELD_COUNT);
  /* DOM builder for external data (R2R). Never parses HTML: strings become text nodes, attributes go through
     setAttribute, href/src always pass through safeUrl (dropped if unsafe), and on* attributes are refused. */
  const h=(tag,attrs,...kids)=>{
    const el=document.createElement(tag);
    for(const [k,v] of Object.entries(attrs||{})){
      if(v==null||v===false||/^on/i.test(k))continue;
      if(k==='href'||k==='src'){const u=safeUrl(v);if(u)el.setAttribute(k,u);continue}
      if(k==='text'){el.textContent=String(v);continue}
      el.setAttribute(k,v===true?'':String(v));
    }
    for(const c of kids.flat(Infinity)){if(c==null||c===false||c==='')continue;el.append(c instanceof Node?c:document.createTextNode(String(c)))}
    if(el.tagName==='A')markExternal(el);/* external links open in a new tab */
    return el;
  };
  /* R2R (Rolling Deck to Repository) data from data/r2r.js, keyed by our vessel id. Returns null when absent. */
  const r2rFor=id=>{
    const R=window.RV_R2R;if(!R||!R.vessels||!Object.prototype.hasOwnProperty.call(R.vessels,id))return null;
    const v=R.vessels[id],obj=(f,r)=>Object.fromEntries(f.map((k,i)=>[k,r[i]]));
    return {...v,eq:(v.eq||[]).map(r=>obj(v.eqf,r)),cr:(v.cr||[]).map(r=>obj(v.crf,r))};
  };
  /* R2R cruise tracks (data/tracks_<id>.js sets window.RV_TRACKS[id]). Untrusted: rebuilt into a fresh
     FeatureCollection. Only LineString/MultiLineString geometry with finite, in-range numeric lon/lat is kept;
     properties are coerced to plain strings (year to a 4-digit integer or null; doi is a short string). Returns null when absent. */
  const tracksFor=id=>{
    const T=window.RV_TRACKS;if(!T||typeof T!=='object'||!Object.prototype.hasOwnProperty.call(T,id))return null;
    const src=T[id];if(!src||!Array.isArray(src.features))return null;
    const num=x=>typeof x==='number'&&isFinite(x);
    const okPt=p=>Array.isArray(p)&&num(p[0])&&num(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
    const line=l=>Array.isArray(l)?l.filter(okPt).map(p=>[p[0],p[1]]):[];
    const str=x=>x==null?'':String(x).slice(0,300);
    const feats=[],seen=new Set();
    for(const f of src.features){
      const g=f&&f.geometry,pr=(f&&f.properties)||{};if(!g)continue;
      const parts=(g.type==='LineString'?[line(g.coordinates)]:g.type==='MultiLineString'&&Array.isArray(g.coordinates)?g.coordinates.map(line):[]).filter(l=>l.length>=2);
      const cid=str(pr.cruise_id);if(!parts.length||!cid||seen.has(cid))continue;seen.add(cid);
      const yr=Number.isInteger(pr.year)&&pr.year>1900&&pr.year<2200?pr.year:(/^\d{4}$/.test(str(pr.year))?+str(pr.year):null);
      feats.push({type:'Feature',id:feats.length,geometry:{type:'MultiLineString',coordinates:parts},
        properties:{cruise_id:cid,year:yr,dates:str(pr.dates),type:str(pr.type),chief_scientist:str(pr.chief_scientist),route:str(pr.route),url:safeUrl(str(pr.url)),doi:str(pr.doi)}});
    }
    return {type:'FeatureCollection',features:feats};
  };
  /* AIS display tracks (data/ais/<year>/<mmsi>.json). Separate from the R2R/NCEI cruise tracks above.
     fetch() only, so a page opened as a local file skips them. The only paths ever requested are
     data/ais/index.json and paths built from an index row's year plus 9-digit MMSI. A caller cannot
     pass a URL. Geometry is rebuilt (finite lon/lat only). Names and dates stay plain strings. */
  const AIS_FILE=/^data\/ais\/(20[0-9]{2})\/([0-9]{9})\.json$/;
  const AIS_VID=/^MV-[0-9]{4}$/;
  const AIS_YEAR=/^20[0-9]{2}$/;
  const AIS_ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
  const AIS_DATES=/^\d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}$/;
  const aisPlain=s=>String(s==null?'':s).replace(/[\u0000-\u001f]/g,' ').slice(0,300);
  const aisFetchOk=()=>typeof fetch==='function'&&typeof location!=='undefined'&&location.protocol!=='file:';
  const aisCreditText='AIS data: U.S. Bureau of Ocean Energy Management and NOAA Office for Coastal Management, MarineCadastre.gov';
  function aisWriteCredit(el,index){
    if(!el)return;
    el.replaceChildren();
    el.append('AIS data: U.S. Bureau of Ocean Energy Management and NOAA Office for Coastal Management, ');
    const a=document.createElement('a');
    a.setAttribute('href','https://marinecadastre.gov/');
    a.setAttribute('target','_blank');
    a.setAttribute('rel','noopener');
    a.textContent='MarineCadastre.gov';
    el.append(a);
    el.append('. Coverage is U.S. waters only. Positions are thinned for display.');
    const bit=(v,prefix)=>{const t=aisPlain(v).trim();if(!t)return;el.append(prefix||' ');const s=document.createElement('span');s.textContent=t.endsWith('.')?t:t+'.';el.append(s)};
    if(index){bit(index.attribution);bit(index.source);if(index.license)bit(index.license,' License: ')}
  }
  function aisParseIndex(raw){
    if(!raw||typeof raw!=='object'||!raw.years||typeof raw.years!=='object')return null;
    const years={};
    for(const y of Object.keys(raw.years)){
      if(!AIS_YEAR.test(y)||!own(raw.years,y)||!Array.isArray(raw.years[y]))continue;
      const out=[];
      for(const r of raw.years[y]){
        if(!r||typeof r!=='object')continue;
        const mmsi=String(r.mmsi);
        if(!/^[0-9]{9}$/.test(mmsi))continue;
        const file='data/ais/'+y+'/'+mmsi+'.json';
        if(!AIS_FILE.test(file))continue;
        const vid=typeof r.vessel_id==='string'&&AIS_VID.test(r.vessel_id)?r.vessel_id:'';
        if(!vid)continue;
        const ids=[];
        const add=id=>{if(typeof id==='string'&&AIS_VID.test(id)&&!ids.includes(id))ids.push(id)};
        add(vid);
        if(Array.isArray(r.vessel_ids))r.vessel_ids.forEach(add);
        const num=n=>typeof n==='number'&&isFinite(n);
        let bbox=null;
        if(Array.isArray(r.bbox)&&r.bbox.length===4&&r.bbox.every(num)&&Math.abs(r.bbox[0])<=180&&Math.abs(r.bbox[2])<=180&&Math.abs(r.bbox[1])<=90&&Math.abs(r.bbox[3])<=90)bbox=[r.bbox[0],r.bbox[1],r.bbox[2],r.bbox[3]];
        const nint=n=>Number.isInteger(n)&&n>=0&&n<1e9?n:0;
        const iso=s=>AIS_ISO.test(String(s))?String(s):'';
        out.push({mmsi,year:+y,vessel_id:vid,vessel_ids:ids,name:aisPlain(r.name).slice(0,120),points:nint(r.points),segments:nint(r.segments),isolated_points:nint(r.isolated_points),bbox,first_utc:iso(r.first_utc),last_utc:iso(r.last_utc),file});
      }
      if(out.length)years[y]=out;
    }
    const yearList=Object.keys(years).sort();
    if(!yearList.length)return null;
    return {license:aisPlain(raw.license).slice(0,80),attribution:aisPlain(raw.attribution).slice(0,300),source:aisPlain(raw.source).slice(0,400),generated:aisPlain(raw.generated).slice(0,40),years,yearList,latest:yearList[yearList.length-1]};
  }
  let aisIndexP=null;
  async function loadAisIndex(){
    if(!aisFetchOk())return null;
    if(!aisIndexP)aisIndexP=(async()=>{
      const r=await fetch('data/ais/index.json',{credentials:'same-origin'});
      if(!r.ok)throw new Error('HTTP '+r.status);
      const parsed=aisParseIndex(await r.json());
      if(!parsed)throw new Error('bad ais index');
      return parsed;
    })().catch(err=>{aisIndexP=null;throw err});
    return aisIndexP;
  }
  function aisRowsFor(index,id){
    const k=id==null?'':String(id);
    if(!AIS_VID.test(k)||!index||!index.years)return [];
    const out=[];
    for(const y of index.yearList||[]){
      const rows=index.years[y];if(!Array.isArray(rows))continue;
      for(const r of rows){if(r.vessel_id===k||r.vessel_ids.indexOf(k)>=0)out.push(r)}
    }
    return out;
  }
  function aisDates(row,pr){
    const d=aisPlain(pr&&pr.dates);
    if(AIS_DATES.test(d))return d;
    const a=String(row&&row.first_utc||'').slice(0,10),b=String(row&&row.last_utc||'').slice(0,10);
    return /^\d{4}-\d{2}-\d{2}$/.test(a)&&/^\d{4}-\d{2}-\d{2}$/.test(b)?a+' to '+b:'';
  }
  function aisProps(row,cid,dates){
    return {vid:row.vessel_id,ids:row.vessel_ids.join(' '),name:row.name,year:String(row.year),dates:dates||'',cid,mmsi:row.mmsi};
  }
  /* Untrusted GeoJSON from a track file, plus an index row this page already validated. */
  function aisClean(data,row){
    const empty={line:null,points:null};
    if(!row||typeof row!=='object'||!AIS_VID.test(String(row.vessel_id||''))||!Array.isArray(row.vessel_ids))return empty;
    if(!AIS_FILE.test(String(row.file||'')))return empty;
    if(!data||data.type!=='FeatureCollection'||!Array.isArray(data.features))return empty;
    const num=x=>typeof x==='number'&&isFinite(x);
    const okPt=p=>Array.isArray(p)&&num(p[0])&&num(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
    let line=null,points=null,dates='';
    for(const f of data.features){
      const g=f&&f.geometry,pr=(f&&f.properties)||{};if(!g)continue;
      const cid=aisPlain(pr.cruise_id).slice(0,40);
      if(!/^AIS-20[0-9]{2}(-isolated)?$/.test(cid))continue;
      if(g.type==='LineString'||g.type==='MultiLineString'){
        const raw=g.type==='LineString'?[g.coordinates]:g.coordinates;
        if(!Array.isArray(raw))continue;
        const parts=raw.map(l=>Array.isArray(l)?l.filter(okPt).map(p=>[p[0],p[1]]):[]).filter(l=>l.length>=2);
        if(!parts.length)continue;
        dates=aisDates(row,pr)||dates;
        line={type:'Feature',geometry:{type:'MultiLineString',coordinates:parts},properties:aisProps(row,cid,dates)};
      }else if(g.type==='Point'||g.type==='MultiPoint'){
        const raw=g.type==='Point'?[g.coordinates]:g.coordinates;
        const pts=Array.isArray(raw)?raw.filter(okPt).map(p=>[p[0],p[1]]):[];
        if(!pts.length)continue;
        points={type:'Feature',geometry:{type:'MultiPoint',coordinates:pts},properties:aisProps(row,cid,aisDates(row,pr)||dates)};
      }
    }
    if(line&&dates)line.properties.dates=dates;
    if(points&&!points.properties.dates&&dates)points.properties.dates=dates;
    return {line,points};
  }
  async function aisLoadRow(row,opt){
    const signal=opt&&opt.signal;
    const file=row&&typeof row.file==='string'&&AIS_FILE.test(row.file)?row.file:'';
    const m=AIS_FILE.exec(file);
    if(!m||String(row.year)!==m[1]||String(row.mmsi)!==m[2]||!AIS_VID.test(String(row.vessel_id||'')))throw new Error('bad ais path');
    const res=await fetch(file,{credentials:'same-origin',signal});
    if(!res.ok)throw new Error('HTTP '+res.status);
    return aisClean(await res.json(),row);
  }
  async function aisYearFeatures(index,year,opt){
    const y=String(year);
    const signal=opt&&opt.signal,onProgress=opt&&opt.onProgress;
    if(!index||!AIS_YEAR.test(y)||!own(index.years,y))return {lines:[],points:[],failed:0,total:0,rows:[]};
    const rows=index.years[y];
    const lines=[],points=[];
    let failed=0,done=0,cursor=0;
    const n=rows.length;
    const worker=async()=>{
      while(cursor<n){
        if(signal&&signal.aborted)return;
        const row=rows[cursor++];
        try{
          const g=await aisLoadRow(row,{signal});
          if(g.line)lines.push(g.line);
          if(g.points)points.push(g.points);
        }catch(err){
          if(signal&&signal.aborted)return;
          failed++;
        }
        done++;
        if(typeof onProgress==='function')onProgress(done,n,failed);
      }
    };
    await Promise.all(Array.from({length:Math.min(6,n)},worker));
    if(signal&&signal.aborted){const e=new Error('aborted');e.name='AbortError';throw e}
    return {lines,points,failed,total:n,rows};
  }
  /* All-years display copy (data/ais/all_years.json only). Built from the same U.S. waters
     files, thinned again so the map can draw every year without fetching each vessel file.
     A caller cannot pass a URL. Geometry is rebuilt. Names and dates stay plain strings. */
  const AIS_ALL_FILE='data/ais/all_years.json';
  function aisAllYearsClean(data){
    const empty={lines:[],points:[],failed:0,total:0,rows:[]};
    if(!data||data.type!=='FeatureCollection'||!Array.isArray(data.features))return empty;
    const lines=[],points=[],rowMap=new Map();
    let failed=0;
    const num=x=>typeof x==='number'&&isFinite(x);
    const okPt=p=>Array.isArray(p)&&num(p[0])&&num(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
    const feats=data.features.slice(0,6000);
    for(const f of feats){
      const g=f&&f.geometry,pr=(f&&f.properties)||{};
      if(!g){failed++;continue}
      const year=String(pr.year||'');
      if(!AIS_YEAR.test(year)||+year<2015||+year>2025){failed++;continue}
      const vid=String(pr.vid||'');
      if(!AIS_VID.test(vid)){failed++;continue}
      const ids=[];
      String(pr.ids||'').split(' ').forEach(id=>{if(AIS_VID.test(id)&&!ids.includes(id))ids.push(id)});
      if(!ids.includes(vid))ids.unshift(vid);
      const name=aisPlain(pr.name).slice(0,120);
      const datesRaw=aisPlain(pr.dates);
      const dates=AIS_DATES.test(datesRaw)?datesRaw:'';
      const mmsi=/^[0-9]{9}$/.test(String(pr.mmsi||''))?String(pr.mmsi):'';
      const cid=aisPlain(pr.cid).slice(0,40);
      if(!/^AIS-20[0-9]{2}(-isolated)?$/.test(cid)){failed++;continue}
      const props={vid,ids:ids.join(' '),name,year,dates,cid,mmsi};
      const key=vid+'|'+year;
      let row=rowMap.get(key);
      if(!row){row={vessel_id:vid,vessel_ids:ids.slice(),name,points:0,bbox:null,year:+year,mmsi};rowMap.set(key,row)}
      const grow=(p)=>{
        row.points++;
        if(!row.bbox)row.bbox=[p[0],p[1],p[0],p[1]];
        else{row.bbox[0]=Math.min(row.bbox[0],p[0]);row.bbox[1]=Math.min(row.bbox[1],p[1]);row.bbox[2]=Math.max(row.bbox[2],p[0]);row.bbox[3]=Math.max(row.bbox[3],p[1])}
      };
      if(g.type==='LineString'||g.type==='MultiLineString'){
        const raw=g.type==='LineString'?[g.coordinates]:g.coordinates;
        if(!Array.isArray(raw)){failed++;continue}
        const parts=raw.slice(0,200).map(l=>Array.isArray(l)?l.filter(okPt).slice(0,800).map(p=>[p[0],p[1]]):[]).filter(l=>l.length>=2);
        if(!parts.length){failed++;continue}
        parts.forEach(l=>l.forEach(grow));
        lines.push({type:'Feature',geometry:{type:'MultiLineString',coordinates:parts},properties:props});
      }else if(g.type==='Point'||g.type==='MultiPoint'){
        const raw=g.type==='Point'?[g.coordinates]:g.coordinates;
        const pts=Array.isArray(raw)?raw.filter(okPt).slice(0,2000).map(p=>[p[0],p[1]]):[];
        if(!pts.length){failed++;continue}
        pts.forEach(grow);
        points.push({type:'Feature',geometry:{type:'MultiPoint',coordinates:pts},properties:props});
      }else failed++;
    }
    return {lines,points,failed,total:feats.length,rows:[...rowMap.values()]};
  }
  async function aisAllYearsFeatures(opt){
    const signal=opt&&opt.signal;
    if(!aisFetchOk())throw new Error('no fetch');
    const res=await fetch(AIS_ALL_FILE,{credentials:'same-origin',signal});
    if(!res.ok)throw new Error('HTTP '+res.status);
    const pack=aisAllYearsClean(await res.json());
    if(!pack.lines.length&&!pack.points.length)throw new Error('bad ais overview');
    return pack;
  }
  /* AIS position tracks, 2021 to 2025 (data/ais_tracks/). Separate from the U.S. waters year files
     above and from R2R/NCEI cruise tracks. fetch() only, so a page opened as a local file skips them.
     The only track path ever requested is built from a manifest vessel id and a 7-digit IMO:
     data/ais_tracks/tracks/MV-####_IMO#######.json. A caller cannot pass a URL. Geometry is rebuilt
     (finite lon/lat only). Latitudes above 85 are dropped and the line is split there, so polar
     segments are not drawn as streaks. Dates and kinds stay plain allowlisted strings.
     Source label is only "AIS position data". */
  const AISG_FILE=/^data\/ais_tracks\/tracks\/(MV-[0-9]{4})_IMO([0-9]{7})\.json$/;
  const AISG_REL=/^tracks\/(MV-[0-9]{4})_IMO([0-9]{7})\.json$/;
  const AISG_ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
  const AISG_DAY=/^\d{4}-\d{2}-\d{2}$/;
  const AISG_LAT=85;
  function aisgPath(id,imo){
    const vid=String(id||''),im=String(imo||'');
    if(!AIS_VID.test(vid)||!/^[0-9]{7}$/.test(im))return '';
    const file='data/ais_tracks/tracks/'+vid+'_IMO'+im+'.json';
    const m=AISG_FILE.exec(file);
    return m&&m[1]===vid&&m[2]===im?file:'';
  }
  function aisgSplitLine(line){
    const parts=[],cur=[];
    const flush=()=>{if(cur.length>=2)parts.push(cur.slice());cur.length=0};
    if(!Array.isArray(line))return parts;
    for(const p of line){
      const ok=Array.isArray(p)&&p.length>=2&&typeof p[0]==='number'&&typeof p[1]==='number'&&isFinite(p[0])&&isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
      if(!ok||Math.abs(p[1])>AISG_LAT){flush();continue}
      if(cur.length){const d=p[0]-cur[cur.length-1][0];if(d>180||d<-180)flush()}
      cur.push([p[0],p[1]]);
      if(cur.length>20000)flush();
    }
    flush();
    return parts;
  }
  /* Untrusted manifest. Entries whose filename vessel id, IMO, or by_imo row disagree are dropped.
     A listed vessel with no matching filename is omitted, so a missing track file is not requested. */
  function aisgParseManifest(raw){
    const empty={vessels:{}};
    if(!raw||typeof raw!=='object')return empty;
    const by=raw.by_vessel_id;
    if(!by||typeof by!=='object')return empty;
    const byImo=raw.by_imo&&typeof raw.by_imo==='object'?raw.by_imo:null;
    const vessels={};
    for(const id of Object.keys(by)){
      if(!own(by,id)||!AIS_VID.test(id))continue;
      const rel=String(by[id]||'');
      const rm=AISG_REL.exec(rel);
      if(!rm||rm[1]!==id)continue;
      const file=aisgPath(id,rm[2]);
      if(!file)continue;
      if(byImo&&own(byImo,rm[2])&&String(byImo[rm[2]])!==id)continue;
      vessels[id]={vessel_id:id,imo:rm[2],file,date_first:'',date_last:''};
    }
    if(Array.isArray(raw.vessels)){
      for(const row of raw.vessels){
        if(!row||typeof row!=='object')continue;
        const id=String(row.vessel_id||'');
        const ent=own(vessels,id)?vessels[id]:null;
        if(!ent)continue;
        const rel=String(row.file||'');
        const rm=AISG_REL.exec(rel);
        if(!rm||aisgPath(id,rm[2])!==ent.file)continue;
        if(AISG_DAY.test(String(row.date_first||'')))ent.date_first=String(row.date_first);
        if(AISG_DAY.test(String(row.date_last||'')))ent.date_last=String(row.date_last);
      }
    }
    return {vessels};
  }
  /* Untrusted GeoJSON plus a manifest entry this page already validated. */
  function aisgClean(data,ent){
    const empty={type:'FeatureCollection',features:[]};
    if(!ent||typeof ent!=='object'||!AIS_VID.test(String(ent.vessel_id||''))||!AISG_FILE.test(String(ent.file||'')))return empty;
    const m=AISG_FILE.exec(String(ent.file));
    if(!m||m[1]!==String(ent.vessel_id)||m[2]!==String(ent.imo||''))return empty;
    if(!data||data.type!=='FeatureCollection'||!Array.isArray(data.features))return empty;
    const features=[];
    for(const f of data.features){
      if(features.length>=8000)break;
      const g=f&&f.geometry,pr=(f&&f.properties)||{};if(!g||!pr)continue;
      const kind=String(pr.kind||'');
      if(kind!=='track'&&kind!=='stay'&&kind!=='fix')continue;
      const start=String(pr.start||''),end=String(pr.end||'');
      if(!AISG_ISO.test(start)||!AISG_ISO.test(end)||end<start)continue;
      const year=start.slice(0,4);
      if(!/^20[0-9]{2}$/.test(year))continue;
      const n=Number.isInteger(pr.n)&&pr.n>=0&&pr.n<1e8?pr.n:0;
      const props={kind,start,end,n,year,vid:String(ent.vessel_id)};
      if(kind==='track'){
        if(g.type!=='MultiLineString'||!Array.isArray(g.coordinates))continue;
        const parts=[];
        for(const line of g.coordinates){if(parts.length>=400)break;for(const part of aisgSplitLine(line)){parts.push(part);if(parts.length>=400)break}}
        if(!parts.length)continue;
        features.push({type:'Feature',geometry:{type:'MultiLineString',coordinates:parts},properties:props});
      }else{
        const p=g.coordinates;
        if(g.type!=='Point'||!Array.isArray(p)||typeof p[0]!=='number'||typeof p[1]!=='number'||!isFinite(p[0])||!isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>AISG_LAT)continue;
        features.push({type:'Feature',geometry:{type:'Point',coordinates:[p[0],p[1]]},properties:props});
      }
    }
    return {type:'FeatureCollection',features,vessel_id:String(ent.vessel_id),imo:m[2]};
  }
  function aisgPause(ms,signal){
    return new Promise((resolve,reject)=>{
      if(signal&&signal.aborted){const e=new Error('aborted');e.name='AbortError';reject(e);return}
      const t=setTimeout(done,ms);
      const stop=()=>{clearTimeout(t);const e=new Error('aborted');e.name='AbortError';reject(e)};
      function done(){if(signal)signal.removeEventListener('abort',stop);resolve()}
      if(signal)signal.addEventListener('abort',stop,{once:true});
    });
  }
  /* Same-origin only. Retries a network error or a 5xx response twice. A 404 is final. */
  async function aisgFetch(url,signal){
    let last;
    for(let attempt=0;attempt<3;attempt++){
      try{
        const res=await fetch(url,{credentials:'same-origin',signal});
        if(res.ok||res.status===404)return res;
        last=new Error('HTTP '+res.status);
      }catch(err){
        if(err&&err.name==='AbortError')throw err;
        last=err;
      }
      if(attempt<2)await aisgPause(250*(attempt+1),signal);
    }
    throw last||new Error('fetch failed');
  }
  let aisgManP=null;
  function aisgForget(){aisgManP=null}
  async function loadAisgManifest(){
    if(!aisFetchOk())return null;
    if(!aisgManP)aisgManP=(async()=>{
      const r=await aisgFetch('data/ais_tracks/manifest.json');
      if(!r.ok)throw new Error('HTTP '+r.status);
      const parsed=aisgParseManifest(await r.json());
      if(!parsed||!parsed.vessels)throw new Error('bad ais tracks manifest');
      return parsed;
    })().catch(err=>{aisgManP=null;throw err});
    return aisgManP;
  }
  async function aisgLoad(id,opt){
    const signal=opt&&opt.signal;
    const vid=String(id||'');
    if(!AIS_VID.test(vid))throw new Error('bad ais vessel');
    const man=await loadAisgManifest();
    const ent=man&&man.vessels&&own(man.vessels,vid)?man.vessels[vid]:null;
    if(!ent||!AISG_FILE.test(ent.file))return null;
    const res=await aisgFetch(ent.file,signal);
    if(res.status===404)return null;
    if(!res.ok)throw new Error('HTTP '+res.status);
    return aisgClean(await res.json(),ent);
  }
  /* Every manifest vessel, a few files at a time. Nothing here chooses a URL: aisgLoad does. */
  async function aisgLoadAll(opt){
    const signal=opt&&opt.signal,onProgress=opt&&opt.onProgress;
    const man=await loadAisgManifest();
    if(!man||!man.vessels)return {features:[],failed:0,missing:0,total:0,ids:[],reason:'manifest'};
    const ids=Object.keys(man.vessels).filter(id=>AIS_VID.test(id)&&own(man.vessels,id));
    const features=[];
    let failed=0,missing=0,done=0,cursor=0;
    const n=ids.length;
    const worker=async()=>{
      while(cursor<n){
        if(signal&&signal.aborted)return;
        const id=ids[cursor++];
        try{
          const fc=await aisgLoad(id,{signal});
          if(fc&&Array.isArray(fc.features))features.push.apply(features,fc.features);
          else missing++;
        }catch(err){
          if(signal&&signal.aborted||(err&&err.name==='AbortError'))return;
          failed++;
        }
        done++;
        if(typeof onProgress==='function')onProgress(done,n,failed,missing);
      }
    };
    await Promise.all(Array.from({length:Math.min(4,n)||0},worker));
    if(signal&&signal.aborted){const e=new Error('aborted');e.name='AbortError';throw e}
    return {features,failed,missing,total:n,ids};
  }
  /* Expedition list for ships whose tracks come from a non-R2R source (data/expeditions_<id>.js sets
     window.RV_EXPEDITIONS[id] = {fields, rows}). Untrusted: every cell coerced to a short plain string;
     links only through safeUrl; year must be 4 digits. Returns null when absent. */
  const expeditionsFor=id=>{
    const E=window.RV_EXPEDITIONS;if(!E||typeof E!=='object'||!Object.prototype.hasOwnProperty.call(E,id))return null;
    const src=E[id];if(!src||!Array.isArray(src.rows)||!Array.isArray(src.fields))return null;
    const f=src.fields.map(x=>String(x)),str=x=>x==null?'':String(x).slice(0,300),seen=new Set(),rows=[];
    for(const r of src.rows){
      if(!Array.isArray(r))continue;const o={};f.forEach((k,i)=>{o[k]=r[i]});
      const rid=str(o.id);if(!rid||seen.has(rid))continue;seen.add(rid);
      rows.push({id:rid,year:/^\d{4}$/.test(str(o.year))?str(o.year):'',start:str(o.start),end:str(o.end),approx:o.approx===1||o.approx===true,
        title:str(o.title),route:str(o.route),type:str(o.type),url:safeUrl(str(o.url)),track:str(o.track),r2r:str(o.r2r)});
    }
    return {source:str(src.source),generated:str(src.generated),rows};
  };
  /* Only bare DOIs of the form 10.<digits>/<suffix> are linked; anything else gets no link. */
  const doiHref=d=>{const s=d==null?'':String(d).trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i,'');return /^10\.\d{4,9}\/\S+$/.test(s)?'https://doi.org/'+s.split('/').map(encodeURIComponent).join('/').replace(/^10%2E/,'10.'):''};
  const r2rCruiseHref=cid=>{const R=window.RV_R2R,base=R&&safeUrl(R.cruisePage);return base&&cid?safeUrl(base+encodeURIComponent(String(cid))):''};
  /* Phase 1: autonomy and combined crewed/uncrewed search. Values are allowlisted. */
  const AUTONOMY_LEVELS=Object.freeze(['crewed','minimally crewed','remotely operated','supervised autonomous','fully autonomous','unknown']);
  const AUTONOMY_GROUP=Object.freeze({'crewed':'crewed','minimally crewed':'crewed','remotely operated':'uncrewed','supervised autonomous':'uncrewed','fully autonomous':'uncrewed','unknown':'unknown'});
  const AUTONOMY_TOGGLES=Object.freeze(['all','crewed','uncrewed']);
  const AUTONOMY_LABELS=Object.freeze({'crewed':'Crewed \u2014 a person is on board during operations','minimally crewed':'Minimally crewed \u2014 a small caretaker crew, with most of the work automated','remotely operated':'Remotely operated \u2014 piloted from a support ship or from shore','supervised autonomous':'Supervised autonomous \u2014 follows a programme and is monitored from shore or a ship','fully autonomous':'Fully autonomous \u2014 operates on a pre-set cycle without real-time piloting','unknown':'Unknown \u2014 not enough public information to classify'});
  const VEHICLE_CLASSES=Object.freeze(['USV','AUV','glider','ROV','HROV','HOV','towed','profiling float','UAV','UGV','HFR','mooring','drill','ship']);
  const statusBadge=s=>{const k=normStatus(s);return h('span',{class:'badge '+STATUS_CLASS[k],title:STATUS_HELP[k],'data-status':k},STATUS_TEXT[k],k==='Unconfirmed'?h('span',{class:'visually-hidden'},' (unverified)'):null)};
  const VEHICLE_CLASS_LABELS=Object.freeze({USV:'USV',AUV:'AUV',glider:'Glider',ROV:'ROV',HROV:'HROV',HOV:'HOV',towed:'Towed','profiling float':'Profiling float',UAV:'UAV',UGV:'UGV',HFR:'HF radar',mooring:'Mooring',drill:'Seafloor drill',ship:'Ship'});
  const validAutonomyToggle=s=>AUTONOMY_TOGGLES.includes(s);
  const validVehicleClass=s=>VEHICLE_CLASSES.includes(s);
  const autonomyOf=r=>{const a=r&&r.autonomy;return typeof a==='string'&&AUTONOMY_LEVELS.includes(a)?a:'unknown'};
  const autonomyGroup=r=>AUTONOMY_GROUP[autonomyOf(r)]||'unknown';
  const matchesAutonomyToggle=(r,tog)=>!tog||tog==='all'||autonomyGroup(r)===tog;
  const classOf=r=>{if(!r)return '';if(r.platform_class)return String(r.platform_class);if(r.vehicle_class)return String(r.vehicle_class);return ''};
  const matchesVehicleClass=(r,c)=>!c||classOf(r)===c;
  const autonomyBadge=a=>{
    const lvl=typeof a==='string'&&AUTONOMY_LEVELS.includes(a)?a:(a==null||a===''?'unknown':String(a));
    const g=AUTONOMY_GROUP[lvl]||'unknown';
    const cls=g==='crewed'?'text-bg-primary':g==='uncrewed'?'text-bg-info':'text-bg-secondary';
    return h('span',{class:'badge '+cls,title:own(AUTONOMY_LABELS,lvl)?AUTONOMY_LABELS[lvl]:lvl},lvl);
  };
  /* MapLibre's default error listener console.errors every aborted tile. Leaving a map
     page (or calling map.remove) aborts in-flight tiles, and those messages then show up
     as console errors on the next page. Replace that listener, ignore abort/cancel, and
     remove the map on pagehide. */
  const mapAbortNoise=msg=>/abort|cancel|networkerror/i.test(String(msg||''));
  function bindMap(map){
    if(!map||typeof map.on!=='function')return map;
    try{if(typeof map.off==='function')map.off('error')}catch(e){}
    map.on('error',e=>{
      const err=e&&e.error;
      const msg=(err&&(err.message||err.statusText||err.description))||(e&&e.message)||'';
      if(mapAbortNoise(msg))return;
      if(typeof console!=='undefined'&&console.error)console.error(err||e);
    });
    const drop=()=>{try{if(map.remove)map.remove()}catch(x){}};
    window.addEventListener('pagehide',drop);
    return map;
  }

  window.RV={STATUS_LEVELS,STATUS_HELP,STATUS_TEXT,STATUS_CLASS,normStatus,isRetired,isInService,hullKeys,nameVariants,platformAlias,trackIndex,trackIds,aisFetchOk,aisCreditText,aisWriteCredit,loadAisIndex,aisRowsFor,aisClean,aisLoadRow,aisYearFeatures,aisAllYearsClean,aisAllYearsFeatures,aisgPath,aisgParseManifest,aisgClean,loadAisgManifest,aisgForget,aisgLoad,aisgLoadAll,INTERNAL_DOMAINS,isInternalHost,isExternalHref,extAttrs,markExternal,extraFor,resolveAlias,rebuiltText,resolvePort,resolveHome,berthList,byIdRaw,esc,safeUrl,vesselHref,operatorsHref,submitHref,nceiHref,vessels,directoryCount,byId,cruisesFor,statusPill,qs,fmt,completeness,registryFilled,REGISTRY_FIELD_COUNT,h,r2rFor,tracksFor,expeditionsFor,doiHref,r2rCruiseHref,wpiForR2r,wpiForHome,wpiByNumber,wpiCaption,own,AUTONOMY_LEVELS,AUTONOMY_GROUP,AUTONOMY_TOGGLES,AUTONOMY_LABELS,VEHICLE_CLASSES,VEHICLE_CLASS_LABELS,validAutonomyToggle,validVehicleClass,autonomyOf,autonomyGroup,matchesAutonomyToggle,classOf,matchesVehicleClass,autonomyBadge,statusBadge,bindMap};
})();
