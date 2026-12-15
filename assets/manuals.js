/* Manuals and calibration page.
   Data: data/manuals.js (window.RV_MANUALS) and data/equipment_categories.js (window.RV_EQ_CATS).
   Taxonomy cards use equipment category labels. page_groups holds Manuals page groupings
   that are not part of the shared equipment taxonomy.
   Built with RV.h: every string is a text node and every href goes through RV.safeUrl. */
(function(){
  const h=(...a)=>RV.h(...a);
  const str=v=>v==null?'':String(v);
  const KIND={manual:'Documentation',calibration:'Calibration',r2r:'R2R'};
  const KIND_ORDER=['manual','calibration','r2r'];
  /* Optional link.doc. Absent on older rows, so those rows render as before.
     kind still groups the list. The badge is the visible document type. */
  const DOC={
    manual:'Manual',
    instruction:'Instruction sheet',
    reference:'Reference',
    specifications:'Specifications',
    eol:'End-of-life notice'
  };
  const docBadge=i=>{
    const label=i&&Object.prototype.hasOwnProperty.call(DOC,i.doc)?DOC[i.doc]:'';
    return label?h('span',{class:'badge bg-body-secondary text-body border fw-normal ms-2 align-middle'},label):null;
  };
  /* Optional link.archive. Absent on other rows, so those rows render as before.
     True marks a web.archive.org copy. The label is the word archive, next to the doc badge. */
  const archiveLabel=i=>{
    return i&&i.archive===true?h('span',{class:'badge bg-body-secondary text-body border fw-normal ms-2 align-middle'},'archive'):null;
  };

  const linkItem=i=>{
    if(!i||!RV.safeUrl(i.url))return null;
    return h('li',{class:'mb-3 rv-man-link'},
      h('a',{href:i.url,class:'fw-semibold'},str(i.title)),
      docBadge(i),
      archiveLabel(i),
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

  const kindBlocks=rec=>{
    const blocks=[];
    let n=0;
    KIND_ORDER.forEach(k=>{
      const subset=(Array.isArray(rec&&rec.links)?rec.links:[]).filter(i=>i&&i.kind===k).map(linkItem).filter(Boolean);
      if(!subset.length)return;
      n+=subset.length;
      blocks.push(h('div',{class:'mt-3'},
        h('h4',{class:'h6 mb-2'},KIND[k]),
        h('ul',{class:'list-unstyled mb-0'},subset)));
    });
    return {blocks,n};
  };

  const cardEl=(id,label,description,blocks)=>h('div',{class:'col-12 col-lg-6 rv-man-card',id:'cat-'+id},
    h('section',{class:'card h-100'},h('div',{class:'card-body'},
      h('h3',{class:'h5 card-title'},str(label)),
      description?h('p',{class:'small text-body-secondary mb-0'},str(description)):null,
      blocks)));

  const appendGroup=(root,pills,gid,glabel,cards)=>{
    if(!cards.length)return;
    pills.push(h('li',{class:'nav-item'},h('a',{class:'nav-link border',href:'#'+gid},str(glabel))));
    root.append(h('section',{id:gid,class:'mb-4 rv-man-group','aria-labelledby':'h-'+gid},
      h('h2',{id:'h-'+gid,class:'h4 mb-3'},str(glabel)),
      h('div',{class:'row g-3'},cards)));
  };

  const render=(root,opts)=>{
    if(!root)return 0;
    const D=window.RV_MANUALS||{};
    const byKey={};
    (Array.isArray(D.categories)?D.categories:[]).forEach(c=>{if(c&&c.key&&!Object.prototype.hasOwnProperty.call(byKey,c.key))byKey[c.key]=c});
    const C=window.RV_EQ_CATS;
    const tax=new Set();
    (C&&Array.isArray(C.groups)?C.groups:[]).forEach(g=>(g.categories||[]).forEach(cat=>{if(cat&&cat.key)tax.add(cat.key)}));
    root.replaceChildren();
    let n=0;
    const pills=[];
    (C&&Array.isArray(C.groups)?C.groups:[]).forEach(g=>{
      const cards=[];
      (g.categories||[]).forEach(cat=>{
        if(!cat||!cat.key)return;
        const rec=Object.prototype.hasOwnProperty.call(byKey,cat.key)?byKey[cat.key]:null;
        if(!rec)return;
        const built=kindBlocks(rec);
        if(!built.blocks.length)return;
        n+=built.n;
        cards.push(cardEl(str(cat.key),cat.label,cat.description,built.blocks));
      });
      appendGroup(root,pills,str(g.key),g.label,cards);
    });
    (Array.isArray(D.page_groups)?D.page_groups:[]).forEach(g=>{
      if(!g||!g.key)return;
      const cards=[];
      (Array.isArray(g.categories)?g.categories:[]).forEach(key=>{
        if(tax.has(key)||!Object.prototype.hasOwnProperty.call(byKey,key))return;
        const rec=byKey[key];
        const built=kindBlocks(rec);
        if(!built.blocks.length)return;
        n+=built.n;
        cards.push(cardEl(str(rec.key),rec.label||rec.key,rec.description,built.blocks));
      });
      appendGroup(root,pills,str(g.key),g.label,cards);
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
