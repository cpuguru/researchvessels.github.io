/* Compiled cruise and van schedules. Data is rebuilt with RV.h (text nodes only). */
(function(){
  const h=window.RV&&RV.h;
  const qs=window.RV&&RV.qs;
  const safeUrl=window.RV&&RV.safeUrl;
  const TYPE_LABEL={ship:'Ships',platform:'Platforms',van:'Vans',equipment:'Equipment',aircraft:'Aircraft'};
  const KIND_LABEL={
    cruise:'Cruise',transit:'Transit',port_period:'Port period',mobilization:'Mobilization',
    shipyard:'Shipyard',maintenance:'Maintenance',standby:'Standby',van_transport:'Van transport',
    van_storage:'Van storage',deployment:'Deployment'
  };
  const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const SORTS=['dates','asset','title','source'];
  const SORT_LABEL={dates:'Dates',asset:'Asset',title:'Title / ports',source:'Source'};
  const SORT_BTN='btn btn-link btn-sm p-0 fw-semibold text-body text-decoration-none';
  const loaded={};

  function idx(){
    return window.RV_SCHEDULES&&typeof window.RV_SCHEDULES==='object'?window.RV_SCHEDULES:null;
  }
  function byType(){return (idx()&&idx().counts&&idx().counts.by_asset_type)||{};}
  function byKind(){return (idx()&&idx().counts&&idx().counts.by_entry_kind)||{};}
  function byStatus(){return (idx()&&idx().counts&&idx().counts.by_status)||{};}
  function years(){return ((idx()&&idx().years)||[]).map(y=>y.year).filter(Boolean);}
  function visibleTypes(){return (idx()&&idx().asset_types||[]).filter(t=>(byType()[t]||0)>0);}
  function visibleKinds(){return (idx()&&idx().entry_kinds||[]).filter(k=>(byKind()[k]||0)>0);}
  function visibleStatuses(){return (idx()&&idx().statuses||[]).filter(s=>(byStatus()[s]||0)>0);}
  function currentCalendarYear(){return String(new Date().getFullYear());}

  function parseSort(raw){return SORTS.includes(raw)?raw:'dates'}
  function parseDir(raw){return raw==='desc'?'desc':'asc'}
  function params(){
    const p=new URLSearchParams(location.search);
    return {
      year:p.get('year')||'',
      ship:p.get('ship')||'',
      asset:p.get('asset')||'',
      kind:p.get('kind')||'',
      status:p.get('status')||'',
      q:(p.get('q')||'').trim(),
      sort:parseSort(p.get('sort')),
      dir:parseDir(p.get('dir'))
    };
  }
  function writeParams(next){
    const p=new URLSearchParams();
    if(next.year)p.set('year',next.year);
    if(next.ship)p.set('ship',next.ship);
    if(next.asset)p.set('asset',next.asset);
    if(next.kind)p.set('kind',next.kind);
    if(next.status)p.set('status',next.status);
    const name=next.ship?shipName(next.ship):'';
    if(next.q&&next.q!==name)p.set('q',next.q);
    if(next.sort&&next.sort!=='dates')p.set('sort',next.sort);
    if(next.dir==='desc')p.set('dir','desc');
    const q=p.toString();
    const href=location.pathname.split('/').pop()+(q?'?'+q:'');
    try{history.replaceState(null,'',href);}catch(err){}
  }
  function yearsForFilter(state){
    const all=years();
    if(state.ship){
      const sy=((idx().ships||{})[state.ship]||{}).years||[];
      return all.filter(y=>sy.includes(y));
    }
    if(state.asset){
      const recs=idx().years||[];
      return all.filter(y=>{
        const rec=recs.find(r=>r.year===y);
        return rec&&((rec.by_asset_type||{})[state.asset]||0)>0;
      });
    }
    return all;
  }
  function yearList(state){
    const list=yearsForFilter(state);
    const all=years();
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
    const all=years();
    if(state.year&&all.includes(state.year))return state.year;
    return pickDefaultYear(yearsForFilter(state));
  }
  function loadYear(year){
    return new Promise((res,rej)=>{
      if(!year)return res(null);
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
  function shipName(id){
    const v=window.RV&&RV.byId&&RV.byId()[id];
    return v&&v.name?v.name:id;
  }
  function assetLabel(entry){
    const a=entry.asset||{};
    if(a.type==='ship'&&a.id)return shipName(a.id);
    return a.name_as_published||a.id||'Unmatched';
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
  function sortRows(rows,state){
    const key=SORTS.includes(state.sort)?state.sort:'dates';
    const dir=state.dir==='desc'?'desc':'asc';
    rows.sort((a,b)=>{
      let c=0;
      if(key==='dates'){
        c=cmpDate(a.start,b.start,dir);
        if(!c)c=cmpDate(a.end,b.end,dir);
        if(!c)c=cmpText(assetLabel(a),assetLabel(b),'asc');
      }else if(key==='asset'){
        c=cmpText(assetLabel(a),assetLabel(b),dir);
        if(!c)c=cmpDate(a.start,b.start,'asc');
      }else if(key==='title'){
        c=cmpText(titleText(a),titleText(b),dir);
        if(!c)c=cmpDate(a.start,b.start,'asc');
      }else{
        c=cmpText(sourceText(a),sourceText(b),dir);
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
    return h('th',{scope:'col','aria-sort':aria},
      h('button',{type:'button',class:SORT_BTN,'data-sort':key},SORT_LABEL[key]));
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
    if(state.ship&&a.id!==state.ship&&entry.ship_id!==state.ship)return false;
    if(state.asset&&a.type!==state.asset)return false;
    if(state.kind&&entry.entry_kind!==state.kind)return false;
    if(state.status&&entry.status!==state.status)return false;
    if(state.q&&!state.ship){
      const q=state.q.toLowerCase();
      const blob=[assetLabel(entry),entry.title,entry.entry_kind,entry.status,entry.cruise_id,entry.r2r_cruise_id,
        portText((entry.ports||{}).depart),portText((entry.ports||{}).arrive),a.name_as_published,a.id].join(' ').toLowerCase();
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
    const type=[...document.querySelectorAll('#sched-types input:checked')].map(i=>i.value);
    const kind=[...document.querySelectorAll('#sched-kinds input:checked')].map(i=>i.value);
    const status=[...document.querySelectorAll('#sched-status input:checked')].map(i=>i.value);
    const start=params();
    const q=qEl?qEl.value.trim():'';
    let ship=start.ship||'';
    if(ship){
      const name=shipName(ship);
      if(!q||q!==name)ship='';
    }
    return {
      year:yearEl?yearEl.value:'',
      ship,
      asset:type.length===1?type[0]:(type.length?start.asset:''),
      kind:kind.length===1?kind[0]:(kind.length?start.kind:''),
      status:status.length===1?status[0]:(status.length?start.status:''),
      q,
      sort:start.sort||'dates',
      dir:start.dir||'asc'
    };
  }
  function renderSources(){
    const host=document.getElementById('sched-source-list');
    if(!host||!h)return;
    const sources=(idx()&&idx().sources)||[];
    const todos=(idx()&&idx().todos)||[];
    const placeholders=(idx()&&idx().placeholders)||{};
    const bits=[];
    sources.forEach(src=>{
      if(!src||src.missing)return;
      const p=h('p',{class:'mb-2'});
      const label=src.id||src.file||'source';
      p.append(h('strong',{},String(label)),' · ',String(src.entries||0),' entries');
      if(src.license_note)p.append('. ',String(src.license_note));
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
  function row(entry){
    const a=entry.asset||{};
    const src=entry.source||{};
    const ports=entry.ports||{};
    const from=portText(ports.depart);
    const to=portText(ports.arrive);
    const title=entry.title||KIND_LABEL[entry.entry_kind]||entry.entry_kind||'Entry';
    const href=a.type==='ship'&&a.id?(window.RV&&RV.vesselHref?RV.vesselHref(a.id):'vessel.html?id='+encodeURIComponent(a.id)):null;
    const name=href?h('a',{href:href},assetLabel(entry)):assetLabel(entry);
    const srcLink=src.url?h('a',{href:src.url,target:'_blank',rel:'noopener'},src.type||'source'):(src.type||'');
    const route=from||to?(from||'?')+' to '+(to||'?'):'';
    return h('tr',{'data-start':entry.start||'','data-end':entry.end||'','data-asset':assetLabel(entry),'data-title':titleText(entry),'data-source':sourceText(entry)},
      h('td',{class:'text-nowrap'},String(entry.start||''),entry.end&&entry.end!==entry.start?[h('br'),String(entry.end)]:[],
        entry.status?h('div',{class:'small text-body-secondary'},String(entry.status)):null),
      h('td',{},name,h('div',{class:'small text-body-secondary'},KIND_LABEL[entry.entry_kind]||entry.entry_kind||'')),
      h('td',{},title,route?h('div',{class:'small text-body-secondary'},route):null,
        entry.status_basis?h('div',{class:'small text-body-secondary'},String(entry.status_basis)):null),
      h('td',{class:'small'},srcLink)
    );
  }
  function renderList(entries,state){
    const host=document.getElementById('sched-list');
    const count=document.getElementById('sched-count');
    if(!host||!h)return;
    const rows=sortRows(entries.filter(e=>match(e,state)),state);
    if(count)count.textContent=rows.length.toLocaleString()+' of '+entries.length.toLocaleString()+' entries in '+state.year;
    if(!rows.length){
      host.replaceChildren(h('div',{class:'alert alert-secondary',role:'note'},'No entries match these filters.'));
      return;
    }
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
        h('tr',{},h('th',{scope:'colgroup',colspan:'4',class:'table-light'},monthTitle(g.key))),
        g.rows.map(row)
      ]);
    }else{
      body=rows.map(row);
    }
    const table=h('div',{class:'table-responsive rv-scroll border rounded bg-body'},
      h('table',{class:'table table-striped table-hover table-sm align-top mb-0',id:'sched-table'},
        h('caption',{class:'visually-hidden'},'Compiled schedule entries for '+state.year),
        h('thead',{class:'table-light'},h('tr',{},
          sortTh('dates',state),
          sortTh('asset',state),
          sortTh('title',state),
          sortTh('source',state)
        )),
        h('tbody',{},body)
      )
    );
    host.replaceChildren(table);
  }
  function renderShipBanner(state){
    const host=document.getElementById('sched-ship');
    if(!host||!h)return;
    if(!state.ship){host.hidden=true;host.replaceChildren();return;}
    host.hidden=false;
    const preview=(idx().ships||{})[state.ship]||{n:0,next:[],recent:[]};
    const title=h('h2',{class:'h5'},shipName(state.ship));
    const note=h('p',{class:'small text-body-secondary'},String(preview.n||0),' compiled entries. Showing year ',state.year,'.');
    host.replaceChildren(title,note);
  }
  function bind(){
    const yearEl=document.getElementById('sched-year');
    const qEl=document.getElementById('sched-q');
    const clear=document.getElementById('sched-clear');
    const on=()=>draw();
    if(yearEl)yearEl.addEventListener('change',on);
    if(qEl)qEl.addEventListener('input',on);
    const list=document.getElementById('sched-list');
    if(list)list.addEventListener('click',ev=>{
      const b=ev.target.closest('button[data-sort]');
      if(!b||!list.contains(b))return;
      const key=parseSort(b.getAttribute('data-sort'));
      const start=currentState();
      if(start.sort===key)start.dir=start.dir==='desc'?'asc':'desc';
      else{start.sort=key;start.dir='asc'}
      writeParams(start);
      draw();
    });
    ['sched-types','sched-kinds','sched-status'].forEach(id=>{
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
      ['sched-types','sched-kinds','sched-status'].forEach(id=>{
        [...document.querySelectorAll('#'+id+' input')].forEach(i=>i.checked=false);
      });
      const start=params();
      start.ship='';start.asset='';start.kind='';start.status='';start.q='';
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
    fillYears(state);
    if(qEl){
      if(state.ship&&!state.q)qEl.value=shipName(state.ship);
      else qEl.value=state.q||'';
    }
    fillChecks(document.getElementById('sched-types'),document.getElementById('sched-type-wrap'),'asset',visibleTypes(),TYPE_LABEL,state.asset);
    fillChecks(document.getElementById('sched-kinds'),document.getElementById('sched-kind-wrap'),'kind',visibleKinds(),KIND_LABEL,state.kind);
    fillChecks(document.getElementById('sched-status'),document.getElementById('sched-status-wrap'),'status',visibleStatuses(),{},state.status);
  }
  function draw(){
    const state=currentState();
    state.year=defaultYear(state);
    fillYears(state);
    writeParams(state);
    renderShipBanner(state);
    loadYear(state.year).then(doc=>{
      const entries=(doc&&doc.entries)||[];
      renderList(entries,state);
    }).catch(()=>{
      const host=document.getElementById('sched-list');
      if(host&&h)host.replaceChildren(h('div',{class:'alert alert-warning',role:'status'},'That year file could not be loaded.'));
    });
  }
  function boot(){
    if(!h||!idx()){
      const host=document.getElementById('sched-list');
      if(host)host.textContent='Schedule index is not loaded.';
      return;
    }
    const start=params();
    if(start.ship&&!start.q)start.q=shipName(start.ship);
    start.year=defaultYear(start);
    fillForm(start);
    bind();
    renderSources();
    draw();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);
  else boot();
})();
