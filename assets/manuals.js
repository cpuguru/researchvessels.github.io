/* Manuals and calibration page.
   Data: data/manuals.js (window.RV_MANUALS) and data/equipment_categories.js (window.RV_EQ_CATS).
   Built with RV.h: every string is a text node and every href goes through RV.safeUrl. */
(function(){
  const h=(...a)=>RV.h(...a);
  const str=v=>v==null?'':String(v);
  const KIND={manual:'Documentation',calibration:'Calibration',r2r:'R2R'};
  const KIND_ORDER=['manual','calibration','r2r'];

  const linkItem=i=>{
    if(!i||!RV.safeUrl(i.url))return null;
    return h('li',{class:'mb-3 rv-man-link'},
      h('a',{href:i.url,class:'fw-semibold'},str(i.title)),
      i.publisher?h('div',{class:'small'},str(i.publisher)):null,
      i.note?h('div',{class:'small text-body-secondary'},str(i.note)):null,
      /^\d{4}-\d{2}-\d{2}$/.test(str(i.checked))?h('div',{class:'small text-body-secondary'},'Checked ',str(i.checked)):null);
  };

  const renderShared=(el,list)=>{
    if(!el)return 0;
    el.replaceChildren();
    const items=(Array.isArray(list)?list:[]).map(linkItem).filter(Boolean);
    if(!items.length){el.append(h('p',{class:'text-body-secondary mb-0'},'No shared references are listed.'));return 0}
    el.append(h('ul',{class:'list-unstyled mb-0'},items));
    return items.length;
  };

  const render=(root,opts)=>{
    if(!root)return 0;
    const D=window.RV_MANUALS||{};
    const byKey={};
    (Array.isArray(D.categories)?D.categories:[]).forEach(c=>{if(c&&c.key&&!Object.prototype.hasOwnProperty.call(byKey,c.key))byKey[c.key]=c});
    const C=window.RV_EQ_CATS;
    root.replaceChildren();
    let n=0;
    const pills=[];
    (C&&Array.isArray(C.groups)?C.groups:[]).forEach(g=>{
      const cards=[];
      (g.categories||[]).forEach(cat=>{
        if(!cat||!cat.key)return;
        const rec=Object.prototype.hasOwnProperty.call(byKey,cat.key)?byKey[cat.key]:null;
        if(!rec)return;
        const blocks=[];
        KIND_ORDER.forEach(k=>{
          const subset=(Array.isArray(rec.links)?rec.links:[]).filter(i=>i&&i.kind===k).map(linkItem).filter(Boolean);
          if(!subset.length)return;
          n+=subset.length;
          blocks.push(h('div',{class:'mt-3'},
            h('h4',{class:'h6 mb-2'},KIND[k]),
            h('ul',{class:'list-unstyled mb-0'},subset)));
        });
        if(!blocks.length)return;
        cards.push(h('div',{class:'col-12 col-lg-6 rv-man-card',id:'cat-'+str(cat.key)},
          h('section',{class:'card h-100'},h('div',{class:'card-body'},
            h('h3',{class:'h5 card-title'},str(cat.label)),
            cat.description?h('p',{class:'small text-body-secondary mb-0'},str(cat.description)):null,
            blocks))));
      });
      if(!cards.length)return;
      const gid=str(g.key);
      pills.push(h('li',{class:'nav-item'},h('a',{class:'nav-link border',href:'#'+gid},str(g.label))));
      root.append(h('section',{id:gid,class:'mb-4 rv-man-group','aria-labelledby':'h-'+gid},
        h('h2',{id:'h-'+gid,class:'h4 mb-3'},str(g.label)),
        h('div',{class:'row g-3'},cards)));
    });
    const navEl=opts&&opts.nav;
    if(navEl)navEl.replaceChildren(...pills);
    return n;
  };

  const wireFilter=(input,root)=>{
    if(!input||!root)return;
    input.addEventListener('input',()=>{
      const q=input.value.trim().toLowerCase();
      root.querySelectorAll('.rv-man-group').forEach(g=>{
        let shown=0;
        g.querySelectorAll('.rv-man-card').forEach(card=>{
          const ok=!q||card.textContent.toLowerCase().includes(q);
          card.hidden=!ok;
          if(ok)shown++;
        });
        g.hidden=shown===0;
      });
    });
  };

  window.RV_MANUALS_UI={render,renderShared,wireFilter};
})();
