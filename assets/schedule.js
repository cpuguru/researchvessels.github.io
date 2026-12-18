/* Compiled cruise and van schedules. Data is rebuilt with RV.h (text nodes only). */
(function(){
  const h=window.RV&&RV.h;
  const TYPE_ORDER=['ship','van','equipment','aircraft','platform'];
  const TYPE_LABEL={ship:'Ships',platform:'Platforms',van:'Vans',equipment:'Equipment',aircraft:'Aircraft'};
  const KIND_LABEL={
    cruise:'Cruise',transit:'Transit',port_period:'Port period',mobilization:'Mobilization',
    shipyard:'Shipyard',maintenance:'Maintenance',standby:'Standby',van_transport:'Van transport',
    van_storage:'Van storage',deployment:'Deployment'
  };
  const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const KIND_UI={
    ship:{cols:['dates','asset','title','source'],labels:{dates:'Dates',asset:'Asset',title:'Title / ports',source:'Source'}},
    van:{cols:['asset','host','dates','source'],labels:{asset:'Van',host:'Host ship',dates:'Dates',source:'Source'}},
    equipment:{cols:['dates','asset','title','source'],labels:{dates:'Dates',asset:'Equipment',title:'Title',source:'Source'}},
    aircraft:{cols:['dates','asset','title','source'],labels:{dates:'Dates',asset:'Aircraft',title:'Title',source:'Source'}},
    platform:{cols:['dates','asset','host','title','source'],labels:{dates:'Dates',asset:'Platform',host:'Host ship',title:'Title',source:'Source'}}
  };
  const SORT_BTN='btn btn-link btn-sm p-0 fw-semibold text-body text-decoration-none';
  const loaded={};
  const tabMem={};

  function idx(){
    return window.RV_SCHEDULES&&typeof window.RV_SCHEDULES==='object'?window.RV_SCHEDULES:null;
  }
  function byType(){return (idx()&&idx().counts&&idx().counts.by_asset_type)||{};}
  function byKind(){return (idx()&&idx().counts&&idx().counts.by_entry_kind)||{};}
  function byStatus(){return (idx()&&idx().counts&&idx().counts.by_status)||{};}
  function years(){return ((idx()&&idx().years)||[]).map(y=>y.year).filter(Boolean);}
  function intlIdx(){
    return window.RV_SCHEDULES_INTL&&typeof window.RV_SCHEDULES_INTL==='object'?window.RV_SCHEDULES_INTL:null;
  }
  function shipCountry(id){
    const v=window.RV&&RV.byId&&RV.byId()[id];
    return v&&v.country?String(v.country):'';
  }
  function foreignShip(id){
    const country=shipCountry(id);
    return !!country&&country!=='United States';
  }
  function wantsIntl(state){
    return !!(state&&(state.intl||foreignShip(state.ship)));
  }
  function visibleTypes(){return TYPE_ORDER.filter(t=>(byType()[t]||0)>0);}
  function visibleKinds(){return (idx()&&idx().entry_kinds||[]).filter(k=>(byKind()[k]||0)>0);}
  function visibleStatuses(){return (idx()&&idx().statuses||[]).filter(s=>(byStatus()[s]||0)>0);}
  function currentCalendarYear(){return String(new Date().getFullYear());}
  function uiFor(kind){return KIND_UI[kind]||KIND_UI.ship;}
  function sortsFor(kind){return uiFor(kind).cols;}
  function parseKind(raw){return TYPE_ORDER.includes(raw)?raw:'';}
  function parseSort(raw,kind){return sortsFor(kind).includes(raw)?raw:'dates';}
  function parseDir(raw){return raw==='desc'?'desc':'asc';}
  function isShipId(id){return /^MV-\d+$/i.test(id||'')||!!((idx().ships||{})[id]);}
  function isVanId(id){return !!((idx().vans||{})[id]);}
  function inferKind(kind,asset,ship){
    const k=parseKind(kind)||parseKind(asset);
    if(k)return k;
    if(ship&&isVanId(ship)&&!isShipId(ship))return 'van';
    return 'ship';
  }
  function params(){
    const p=new URLSearchParams(location.search);
    const ship=p.get('ship')||'';
    const kind=inferKind(p.get('kind')||'',p.get('asset')||'',ship);
    return {
      year:p.get('year')||'',
      ship,
      kind,
      entry:p.get('entry')||'',
      status:p.get('status')||'',
      q:(p.get('q')||'').trim(),
      sort:parseSort(p.get('sort'),kind),
      dir:parseDir(p.get('dir')),
      /* Absent intl is the page default (on). intl=1 stays on. Any other value, including 0, is an explicit off. */
      intl:p.has('intl')?p.get('intl')==='1':true
    };
  }
  function writeParams(next){
    const p=new URLSearchParams();
    if(next.kind)p.set('kind',next.kind);
    if(next.year)p.set('year',next.year);
    if(next.ship)p.set('ship',next.ship);
    if(next.entry)p.set('entry',next.entry);
    if(next.status)p.set('status',next.status);
    const name=next.ship?assetName(next.ship):'';
    if(next.q&&next.q!==name)p.set('q',next.q);
    if(next.sort&&next.sort!=='dates')p.set('sort',next.sort);
    if(next.dir==='desc')p.set('dir','desc');
    /* Keep an explicit off in the URL so a refresh does not fall back to the default. */
    if(next.intl)p.set('intl','1');
    else p.set('intl','0');
    const q=p.toString();
    const hash=location.hash||'';
    const href=location.pathname.split('/').pop()+(q?'?'+q:'')+hash;
    try{history.replaceState(null,'',href);}catch(err){}
  }
  function mergedYears(state){
    const all=years().slice();
    if(!wantsIntl(state)||!intlIdx())return all;
    const extra=((intlIdx().years)||[]).map(y=>y.year).filter(Boolean);
    extra.forEach(y=>{if(all.indexOf(y)<0)all.push(y);});
    all.sort();
    return all;
  }
  function yearsForFilter(state){
    const all=mergedYears(state);
    if(state.ship){
      const rec=((idx().ships||{})[state.ship])||((idx().vans||{})[state.ship]);
      const intlRec=wantsIntl(state)&&intlIdx()?((intlIdx().ships||{})[state.ship]):null;
      const sy=[...((rec&&rec.years)||[]),...((intlRec&&intlRec.years)||[])];
      if(sy.length)return all.filter(y=>sy.indexOf(y)>=0);
    }
    if(state.kind){
      const recs=idx().years||[];
      const irecs=wantsIntl(state)&&intlIdx()?(intlIdx().years||[]):[];
      return all.filter(y=>{
        const rec=recs.find(r=>r.year===y);
        if(rec&&((rec.by_asset_type||{})[state.kind]||0)>0)return true;
        const irec=irecs.find(r=>r.year===y);
        return !!(irec&&((irec.by_asset_type||{})[state.kind]||0)>0);
      });
    }
    return all;
  }
  function yearList(state){
    const list=yearsForFilter(state);
    const all=mergedYears(state);
    if(state.year&&all.includes(state.year)&&!list.includes(state.year)){
      return all.filter(y=>list.includes(y)||y===state.year);
    }
    return list;
  }
  function pickDefaultYear(list){
    if(!list.length)return '';
    const now=currentCalendarYear();
    if(list.includes(now))return now;
    const upcoming=list.filter(y=>y>now).sort();
    if(upcoming.length)return upcoming[0];
    const past=list.filter(y=>y<now).sort();
    if(past.length)return past[past.length-1];
    return list[list.length-1];
  }
  function defaultYear(state){
    const all=mergedYears(state);
    if(state.year&&all.includes(state.year))return state.year;
    return pickDefaultYear(yearsForFilter(state));
  }
  function loadYear(year){
    return new Promise((res,rej)=>{
      if(!year)return res(null);
      if(years().indexOf(year)<0)return res(null);
      const g='RV_SCHEDULES_Y'+year;
      if(window[g]&&window[g].entries){loaded[year]=window[g];return res(window[g]);}
      if(loaded[year])return res(loaded[year]);
      const s=document.createElement('script');
      s.src='data/schedules/'+encodeURIComponent(year)+'.js';
      s.addEventListener('load',()=>{loaded[year]=window[g]||null;res(loaded[year]);});
      s.addEventListener('error',()=>rej(new Error('year')));
      document.head.append(s);
    });
  }
  const intlLoaded={};
  function loadIntlIndex(){
    return new Promise((res,rej)=>{
      if(intlIdx())return res(intlIdx());
      const s=document.createElement('script');
      s.src='data/schedules/intl/index.js';
      s.addEventListener('load',()=>res(intlIdx()));
      s.addEventListener('error',()=>rej(new Error('intl')));
      document.head.append(s);
    });
  }
  function loadIntlYear(year){
    return new Promise((res,rej)=>{
      if(!year)return res(null);
      const g='RV_SCHEDULES_INTL_Y'+year;
      if(window[g]&&window[g].entries){intlLoaded[year]=window[g];return res(window[g]);}
      if(intlLoaded[year])return res(intlLoaded[year]);
      const s=document.createElement('script');
      s.src='data/schedules/intl/'+encodeURIComponent(year)+'.js';
      s.addEventListener('load',()=>{intlLoaded[year]=window[g]||null;res(intlLoaded[year]);});
      s.addEventListener('error',()=>res(null));
      document.head.append(s);
    });
  }
  function translationLeaf(entry, field){
    const tr=entry&&entry.translation;
    if(!tr||typeof tr!=='object')return null;
    if(tr.method)return tr;
    const leaf=tr[field];
    return leaf&&typeof leaf==='object'?leaf:null;
  }
  function originalFor(entry, field){
    if(field==='title')return entry.title||'';
    if(field==='notes')return entry.notes||'';
    if(field==='purpose')return entry.area_text||'';
    if(field==='kind_label')return entry.kind_label||'';
    if(field==='project')return entry.project||'';
    return '';
  }
  /* Machine English beside a non-English original. Original English (no translation, or lang en, or the same string) is not tagged. */
  function machineUnreviewed(entry, field, text){
    const leaf=translationLeaf(entry, field);
    if(!text||!leaf||leaf.method!=='machine'||leaf.reviewed!==false)return false;
    if(!leaf.lang||leaf.lang==='en')return false;
    const original=String(originalFor(entry, field)||'').trim();
    if(original&&original===String(text).trim())return false;
    return true;
  }
  function englishLine(entry, field, text){
    if(!text)return '';
    const mark=machineUnreviewed(entry, field, text)?' (unreviewed)':'';
    return 'English: '+text+mark;
  }
  function lineNodes(text){
    const parts=String(text).split('\n');
    const kids=[];
    parts.forEach((line,i)=>{
      if(i)kids.push(h('br'));
      kids.push(line);
    });
    return kids;
  }
  function chiefText(entry){
    const cs=entry.chief_scientist;
    if(!cs)return '';
    if(typeof cs==='string')return cs;
    const name=cs.name||'';
    const inst=cs.institution||'';
    if(name&&inst)return name+', '+inst;
    return name||inst;
  }
  function shipName(id){
    const v=window.RV&&RV.byId&&RV.byId()[id];
    return v&&v.name?v.name:id;
  }
  function vanName(id){
    const rec=(idx().vans||{})[id];
    return (rec&&rec.name)||id;
  }
  function assetName(id){
    if(!id)return '';
    if(isShipId(id))return shipName(id);
    if(isVanId(id))return vanName(id);
    return shipName(id);
  }
  function assetLabel(entry){
    const a=entry.asset||{};
    if(a.type==='ship'&&a.id)return shipName(a.id);
    if(a.type==='van')return a.name_as_published||vanName(a.id)||a.id||'Unmatched';
    return a.name_as_published||a.id||'Unmatched';
  }
  function hostLabel(entry){
    if(entry.ship_id)return shipName(entry.ship_id);
    return '';
  }
  function titleText(entry){
    const title=entry.title||KIND_LABEL[entry.entry_kind]||entry.entry_kind||'';
    const ports=entry.ports||{};
    const from=portText(ports.depart);
    const to=portText(ports.arrive);
    const route=from||to?(from||'?')+' to '+(to||'?'):'';
    return [title,route].filter(Boolean).join(' ');
  }
  function sourceText(entry){
    const src=entry.source||{};
    return src.type||'';
  }
  function isEmpty(v){return v==null||String(v).trim()===''}
  function cmpEmptyLast(a,b,dir,cmp){
    const ea=isEmpty(a),eb=isEmpty(b);
    if(ea||eb){
      if(ea&&eb)return 0;
      return ea?1:-1;
    }
    const c=cmp(a,b);
    return dir==='desc'?-c:c;
  }
  function cmpText(a,b,dir){
    return cmpEmptyLast(a,b,dir,(x,y)=>String(x).localeCompare(String(y),'en',{sensitivity:'base',numeric:true}));
  }
  function cmpDate(a,b,dir){
    return cmpEmptyLast(a,b,dir,(x,y)=>String(x).localeCompare(String(y)));
  }
  function sortValue(entry,key){
    if(key==='dates')return entry.start||'';
    if(key==='asset')return assetLabel(entry);
    if(key==='host')return hostLabel(entry);
    if(key==='title')return titleText(entry);
    if(key==='source')return sourceText(entry);
    return '';
  }
  function sortRows(rows,state){
    const key=parseSort(state.sort,state.kind);
    const dir=state.dir==='desc'?'desc':'asc';
    rows.sort((a,b)=>{
      let c=0;
      if(key==='dates'){
        c=cmpDate(a.start,b.start,dir);
        if(!c)c=cmpDate(a.end,b.end,dir);
        if(!c)c=cmpText(assetLabel(a),assetLabel(b),'asc');
      }else{
        c=cmpText(sortValue(a,key),sortValue(b,key),dir);
        if(!c)c=cmpDate(a.start,b.start,'asc');
      }
      if(!c)c=String(a.id||'').localeCompare(String(b.id||''));
      return c;
    });
    return rows;
  }
  function sortTh(key,state){
    const on=(state.sort||'dates')===key;
    const aria=on?((state.dir==='desc')?'descending':'ascending'):'none';
    const labels=uiFor(state.kind).labels;
    return h('th',{scope:'col','aria-sort':aria},
      h('button',{type:'button',class:SORT_BTN,'data-sort':key},labels[key]||key));
  }
  function portText(side){
    const p=(side&&(side.raw||side.id))||'';
    return p||'';
  }
  function monthKey(entry){
    const s=String(entry.start||'');
    return s.length>=7?s.slice(0,7):'unknown';
  }
  function monthTitle(key){
    if(!/^\d{4}-\d{2}$/.test(key))return 'Date not stated';
    const m=Number(key.slice(5,7));
    return (MONTHS[m-1]||key)+' '+key.slice(0,4);
  }
  function match(entry,state){
    const a=entry.asset||{};
    if(state.kind&&a.type!==state.kind)return false;
    if(state.ship){
      if(a.id!==state.ship&&!(state.kind==='van'&&entry.ship_id===state.ship))return false;
    }
    if(state.entry&&entry.entry_kind!==state.entry)return false;
    if(state.status&&entry.status!==state.status)return false;
    if(state.q&&!state.ship){
      const q=state.q.toLowerCase();
      const blob=[assetLabel(entry),entry.title,entry.entry_kind,entry.status,entry.cruise_id,entry.r2r_cruise_id,
        portText((entry.ports||{}).depart),portText((entry.ports||{}).arrive),a.name_as_published,a.id,
        hostLabel(entry),entry.ship_id,entry.pi,entry.title_en,entry.purpose_en,entry.notes,entry.notes_en,
        chiefText(entry)].join(' ').toLowerCase();
      if(blob.indexOf(q)<0)return false;
    }
    return true;
  }
  function checkbox(name,value,label,checked){
    const id=name+'-'+value;
    const wrap=h('div',{class:'form-check'});
    const inp=h('input',{class:'form-check-input',type:'checkbox',id:id,name:name,value:value});
    inp.checked=!!checked;
    wrap.append(inp,h('label',{class:'form-check-label',for:id},label));
    return wrap;
  }
  function fillChecks(host,wrap,name,items,labels,selected){
    host.replaceChildren();
    if(!items.length){wrap.hidden=true;return;}
    wrap.hidden=false;
    items.forEach(v=>host.append(checkbox(name,v,labels[v]||v,selected===v)));
  }
  function currentState(){
    const yearEl=document.getElementById('sched-year');
    const qEl=document.getElementById('sched-q');
    const tab=document.querySelector('#sched-tabs button[data-kind][aria-selected="true"]');
    const entry=[...document.querySelectorAll('#sched-kinds input:checked')].map(i=>i.value);
    const status=[...document.querySelectorAll('#sched-status input:checked')].map(i=>i.value);
    const start=params();
    const q=qEl?qEl.value.trim():'';
    let ship=start.ship||'';
    if(ship){
      const name=assetName(ship);
      if(!q||q!==name)ship='';
    }
    const kind=tab?inferKind(tab.getAttribute('data-kind'),'',''):start.kind;
    return {
      year:yearEl?yearEl.value:'',
      ship,
      kind,
      entry:entry.length===1?entry[0]:(entry.length?start.entry:''),
      status:status.length===1?status[0]:(status.length?start.status:''),
      q,
      sort:parseSort(start.sort,kind),
      dir:start.dir||'asc',
      intl:!!(document.getElementById('sched-intl')&&document.getElementById('sched-intl').checked)
    };
  }
  function saveTabState(state){
    tabMem[state.kind]={
      year:state.year,q:state.q,ship:state.ship,
      sort:state.sort,dir:state.dir,entry:state.entry,status:state.status
    };
  }
  function restoreTabState(kind){
    const mem=tabMem[kind]||{year:'',q:'',ship:'',sort:'dates',dir:'asc',entry:'',status:''};
    const state={kind,...mem};
    const list=yearsForFilter(state);
    if(!state.year||!list.includes(state.year))state.year=pickDefaultYear(list);
    state.sort=parseSort(state.sort,kind);
    state.dir=parseDir(state.dir);
    return state;
  }
  function renderSources(){
    const host=document.getElementById('sched-source-list');
    if(!host||!h)return;
    const sources=(idx()&&idx().sources)||[];
    const intlSources=intlIdx()&&wantsIntl(currentState())?(intlIdx().sources||[]):[];
    const todos=(idx()&&idx().todos)||[];
    const placeholders=(idx()&&idx().placeholders)||{};
    const bits=[];
    sources.concat(intlSources).forEach(src=>{
      if(!src||src.missing)return;
      const p=h('p',{class:'mb-2'});
      const label=src.label||src.id||src.file||'source';
      p.append(h('strong',{},String(label)),' · ',String(src.entries||0),' entries');
      if(src.license_note)p.append('. ',String(src.license_note));
      if(src.credit)p.append(' ',String(src.credit),'.');
      if(src.url)p.append(' ',h('a',{href:String(src.url),target:'_blank',rel:'noopener'},'Source page'));
      bits.push(p);
    });
    todos.forEach(t=>{
      bits.push(h('p',{class:'mb-2'},String(t.todo||'')));
    });
    const reserved=Object.keys(placeholders);
    if(reserved.length){
      bits.push(h('p',{class:'small text-body-secondary mb-0'},
        'Reserved and not populated: ',reserved.join(', '),'.'));
    }
    host.replaceChildren(...bits);
  }
  function rowDomId(id){
    return 'sched-'+String(id||'').replace(/[^A-Za-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'');
  }
  function vesselHref(id){
    return window.RV&&RV.vesselHref?RV.vesselHref(id):'vessels/'+encodeURIComponent(id)+'.html';
  }
  function rangesOverlap(a,b){
    const as=a.start||'',ae=a.end||as,bs=b.start||'',be=b.end||bs;
    if(!as||!bs)return false;
    return as<=be&&bs<=ae;
  }
  function hostCruise(entry,yearEntries){
    const sid=entry.ship_id;
    if(!sid||!yearEntries)return null;
    const hits=yearEntries.filter(e=>{
      const a=e.asset||{};
      return a.type==='ship'&&a.id===sid&&rangesOverlap(entry,e);
    });
    hits.sort((a,b)=>String(a.start||'').localeCompare(String(b.start||'')));
    return hits[0]||null;
  }
  function datesCell(entry){
    return h('td',{class:'text-nowrap'},String(entry.start||''),entry.end&&entry.end!==entry.start?[h('br'),String(entry.end)]:[],
      entry.status?h('div',{class:'small text-body-secondary'},String(entry.status)):null);
  }
  function assetCell(entry){
    const a=entry.asset||{};
    const href=a.type==='ship'&&a.id?vesselHref(a.id):null;
    const name=href?h('a',{href:href},assetLabel(entry)):assetLabel(entry);
    const kindLabel=entry.kind_label_en||KIND_LABEL[entry.entry_kind]||entry.entry_kind||'';
    const kindMark=entry.kind_label_en&&machineUnreviewed(entry,'kind_label',entry.kind_label_en)?' (unreviewed)':'';
    return h('td',{},name,h('div',{class:'small text-body-secondary'},kindLabel+kindMark));
  }
  function requestWindowText(entry){
    const w=entry.request_window;
    if(!w||typeof w!=='object')return '';
    const a=w.start||'';
    const b=w.end||'';
    if(a&&b)return 'Request window: '+a+' to '+b;
    if(a||b)return 'Request window: '+(a||b);
    return '';
  }
  function cruiseSummarySlot(entry){
    const CR=window.RV_CRUISE_RECORDS;
    const vid=entry&&entry.asset&&entry.asset.id||'';
    if(!CR||typeof CR.isPilot!=='function'||!CR.isPilot(vid))return null;
    if(typeof CR.scheduleCruiseId!=='function'||typeof CR.summaryHref!=='function')return null;
    const cid=CR.scheduleCruiseId(entry);
    if(!cid)return null;
    const slot=h('div',{class:'small rv-cruise-summary-slot'});
    Promise.resolve(CR.summaryHref(vid,cid)).then(function(href){
      if(!href){slot.remove();return;}
      if(!slot.isConnected)return;
      slot.append(h('a',{href:href},'View cruise summary'));
    }).catch(function(){slot.remove();});
    return slot;
  }
  function titleCell(entry){
    const title=entry.title||KIND_LABEL[entry.entry_kind]||entry.entry_kind||'Entry';
    const ports=entry.ports||{};
    const from=portText(ports.depart);
    const to=portText(ports.arrive);
    const route=from||to?(from||'?')+' to '+(to||'?'):'';
    const titleEn=englishLine(entry,'title',entry.title_en);
    const notesEn=englishLine(entry,'notes',entry.notes_en);
    return h('td',{},title,
      titleEn?h('div',{class:'small text-body-secondary'},titleEn):null,
      entry.notes?h('div',{class:'small'},lineNodes(entry.notes)):null,
      notesEn?h('div',{class:'small text-body-secondary'},lineNodes(notesEn)):null,
      route?h('div',{class:'small text-body-secondary'},route):null,
      entry.purpose_en?h('div',{class:'small text-body-secondary'},'Area: '+entry.purpose_en+(machineUnreviewed(entry,'purpose',entry.purpose_en)?' (unreviewed)':'')):null,
      requestWindowText(entry)?h('div',{class:'small text-body-secondary'},requestWindowText(entry)):null,
      entry.status_basis?h('div',{class:'small text-body-secondary'},String(entry.status_basis)):null,
      cruiseSummarySlot(entry));
  }
  function sourceLabel(src){
    if(src.type==='datacite') return 'R2R DataCite record';
    return src.type||'source';
  }
  function sourceCell(entry){
    const src=entry.source||{};
    const srcLink=src.url?h('a',{href:src.url,target:'_blank',rel:'noopener'},sourceLabel(src)):(sourceLabel(src)||'');
    const extra=entry.pi?h('div',{class:'small text-body-secondary'},String(entry.pi)):null;
    const chief=(entry.scheduler_id||entry.translation||entry.title_en)?chiefText(entry):'';
    const chiefNode=chief?h('div',{class:'small text-body-secondary'},chief):null;
    return h('td',{class:'small'},srcLink,extra,chiefNode);
  }
  function hostCell(entry,yearEntries,year){
    const sid=entry.ship_id;
    if(!sid)return h('td',{},'Not listed');
    const name=shipName(sid);
    const page=h('a',{href:vesselHref(sid)},name);
    const y=(entry.start||'').slice(0,4)||year||'';
    let href='schedule.html?kind=ship&ship='+encodeURIComponent(sid);
    if(y)href+='&year='+encodeURIComponent(y);
    const cruise=hostCruise(entry,yearEntries);
    if(cruise&&cruise.id)href+='#'+rowDomId(cruise.id);
    const sched=h('a',{href:href},'Schedule');
    return h('td',{},page,h('div',{class:'small'},sched));
  }
  function row(entry,state,yearEntries){
    const ui=uiFor(state.kind);
    const cells=ui.cols.map(col=>{
      if(col==='dates')return datesCell(entry);
      if(col==='asset')return assetCell(entry);
      if(col==='title')return titleCell(entry);
      if(col==='source')return sourceCell(entry);
      if(col==='host')return hostCell(entry,yearEntries,state.year);
      return h('td',{});
    });
    return h('tr',{
      id:rowDomId(entry.id),
      'data-id':entry.id||'',
      'data-start':entry.start||'',
      'data-end':entry.end||'',
      'data-asset':assetLabel(entry),
      'data-host':hostLabel(entry),
      'data-title':titleText(entry),
      'data-source':sourceText(entry)
    },cells);
  }
  function renderList(entries,state){
    const host=document.getElementById('sched-list');
    const count=document.getElementById('sched-count');
    if(!host||!h)return;
    const ofKind=entries.filter(e=>(e.asset||{}).type===state.kind);
    const rows=sortRows(ofKind.filter(e=>match(e,state)),state);
    if(count)count.textContent=rows.length.toLocaleString()+' of '+ofKind.length.toLocaleString()+' entries in '+state.year;
    if(!rows.length){
      host.replaceChildren(h('div',{class:'alert alert-secondary',role:'note'},'No entries match these filters.'));
      return;
    }
    const ui=uiFor(state.kind);
    const byDates=(state.sort||'dates')==='dates';
    let body;
    if(byDates){
      const groups=[];
      rows.forEach(e=>{
        const key=monthKey(e);
        const last=groups[groups.length-1];
        if(!last||last.key!==key)groups.push({key,rows:[e]});
        else last.rows.push(e);
      });
      body=groups.map(g=>[
        h('tr',{},h('th',{scope:'colgroup',colspan:String(ui.cols.length),class:'table-light'},monthTitle(g.key))),
        g.rows.map(e=>row(e,state,entries))
      ]);
    }else{
      body=rows.map(e=>row(e,state,entries));
    }
    const table=h('div',{class:'table-responsive rv-scroll border rounded bg-body'},
      h('table',{class:'table table-striped table-hover table-sm align-top mb-0',id:'sched-table'},
        h('caption',{class:'visually-hidden'},'Compiled schedule entries for '+state.year),
        h('thead',{class:'table-light'},h('tr',{},ui.cols.map(col=>sortTh(col,state)))),
        h('tbody',{},body)
      )
    );
    host.replaceChildren(table);
    const hash=(location.hash||'').replace(/^#/,'');
    if(hash){
      const el=document.getElementById(hash);
      if(el&&el.scrollIntoView)el.scrollIntoView({block:'nearest'});
    }
  }
  function renderShipBanner(state){
    const host=document.getElementById('sched-ship');
    if(!host||!h)return;
    if(!state.ship||state.kind!=='ship'){host.hidden=true;host.replaceChildren();return;}
    host.hidden=false;
    const preview=(idx().ships||{})[state.ship]||{n:0,next:[],recent:[]};
    const title=h('h2',{class:'h5'},shipName(state.ship));
    const note=h('p',{class:'small text-body-secondary'},String(preview.n||0),' compiled entries. Showing year ',state.year,'.');
    host.replaceChildren(title,note);
  }
  function fillTabs(state){
    const host=document.getElementById('sched-tabs');
    if(!host||!h)return;
    const types=visibleTypes();
    host.replaceChildren();
    types.forEach(t=>{
      const n=byType()[t]||0;
      const on=state.kind===t;
      const btn=h('button',{
        type:'button',
        class:'nav-link'+(on?' active':''),
        role:'tab',
        id:'sched-tab-'+t,
        'data-kind':t,
        'aria-selected':on?'true':'false',
        'aria-controls':'sched-list'
      },TYPE_LABEL[t]||t,' ',h('span',{class:'badge text-bg-secondary'},n.toLocaleString()));
      host.append(h('li',{class:'nav-item',role:'presentation'},btn));
    });
  }
  function applyState(state){
    /* Tab memory does not store this page-level checkbox. Keep the current choice. */
    if(typeof state.intl!=='boolean'){
      const box=document.getElementById('sched-intl');
      state.intl=!!((box&&box.checked)||foreignShip(state.ship));
    }
    fillForm(state);
    writeParams(state);
    draw();
  }
  function bind(){
    const yearEl=document.getElementById('sched-year');
    const qEl=document.getElementById('sched-q');
    const clear=document.getElementById('sched-clear');
    const on=()=>draw();
    if(yearEl)yearEl.addEventListener('change',on);
    if(qEl)qEl.addEventListener('input',on);
    const intlEl=document.getElementById('sched-intl');
    if(intlEl)intlEl.addEventListener('change',on);
    const tabs=document.getElementById('sched-tabs');
    if(tabs)tabs.addEventListener('click',ev=>{
      const b=ev.target.closest('button[data-kind]');
      if(!b||!tabs.contains(b))return;
      const kind=inferKind(b.getAttribute('data-kind'),'','');
      const cur=currentState();
      if(cur.kind===kind)return;
      saveTabState(cur);
      const next=restoreTabState(kind);
      applyState(next);
    });
    const list=document.getElementById('sched-list');
    if(list)list.addEventListener('click',ev=>{
      const b=ev.target.closest('button[data-sort]');
      if(!b||!list.contains(b))return;
      const start=currentState();
      const key=parseSort(b.getAttribute('data-sort'),start.kind);
      if(start.sort===key)start.dir=start.dir==='desc'?'asc':'desc';
      else{start.sort=key;start.dir='asc'}
      writeParams(start);
      draw();
    });
    ['sched-kinds','sched-status'].forEach(id=>{
      const el=document.getElementById(id);
      if(el)el.addEventListener('change',ev=>{
        if(ev.target&&ev.target.type==='checkbox'){
          [...el.querySelectorAll('input')].forEach(i=>{if(i!==ev.target)i.checked=false;});
        }
        draw();
      });
    });
    if(clear)clear.addEventListener('click',()=>{
      if(qEl)qEl.value='';
      ['sched-kinds','sched-status'].forEach(id=>{
        [...document.querySelectorAll('#'+id+' input')].forEach(i=>i.checked=false);
      });
      const start=currentState();
      start.ship='';start.entry='';start.status='';start.q='';
      writeParams(start);
      fillForm(start);
      draw();
    });
  }
  function fillYears(state){
    const yearEl=document.getElementById('sched-year');
    if(!yearEl||!h)return;
    const list=yearList(state);
    yearEl.replaceChildren();
    list.forEach(y=>{
      const opt=h('option',{value:y},y);
      if(y===state.year)opt.selected=true;
      yearEl.append(opt);
    });
    if(state.year)yearEl.value=state.year;
  }
  function fillForm(state){
    const qEl=document.getElementById('sched-q');
    fillTabs(state);
    fillYears(state);
    if(qEl){
      if(state.ship&&!state.q)qEl.value=assetName(state.ship);
      else qEl.value=state.q||'';
    }
    fillChecks(document.getElementById('sched-kinds'),document.getElementById('sched-kind-wrap'),'entry',visibleKinds(),KIND_LABEL,state.entry);
    fillChecks(document.getElementById('sched-status'),document.getElementById('sched-status-wrap'),'status',visibleStatuses(),{},state.status);
    const intlEl=document.getElementById('sched-intl');
    if(intlEl)intlEl.checked=!!(state.intl||foreignShip(state.ship));
  }
  function showYearError(){
    const host=document.getElementById('sched-list');
    if(host&&h)host.replaceChildren(h('div',{class:'alert alert-warning',role:'status'},'That year file could not be loaded.'));
  }
  function draw(){
    const state=currentState();
    if(!wantsIntl(state)){
      state.year=defaultYear(state);
      fillTabs(state);
      fillYears(state);
      writeParams(state);
      renderShipBanner(state);
      loadYear(state.year).then(doc=>{
        const entries=(doc&&doc.entries)||[];
        renderList(entries,state);
      }).catch(showYearError);
      return;
    }
    const box=document.getElementById('sched-intl');
    if(box)box.checked=true;
    state.intl=true;
    loadIntlIndex().then(()=>{
      state.year=defaultYear(state);
      fillTabs(state);
      fillYears(state);
      writeParams(state);
      renderShipBanner(state);
      renderSources();
      return Promise.all([
        loadYear(state.year).catch(()=>null),
        loadIntlYear(state.year)
      ]);
    }).then(parts=>{
      if(!parts)return;
      const us=(parts[0]&&parts[0].entries)||[];
      const extra=(parts[1]&&parts[1].entries)||[];
      renderList(us.concat(extra),state);
    }).catch(showYearError);
  }
  function boot(){
    if(!h||!idx()){
      const host=document.getElementById('sched-list');
      if(host)host.textContent='Schedule index is not loaded.';
      return;
    }
    const start=params();
    if(start.ship&&!start.q)start.q=assetName(start.ship);
    start.year=defaultYear(start);
    fillForm(start);
    bind();
    renderSources();
    draw();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);
  else boot();
})();
