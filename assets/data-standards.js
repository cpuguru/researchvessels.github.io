/* Data standards and tools page.
   Data: data/data_standards.js (window.RV_DATA_STANDARDS).
   Built with RV.h: every string is a text node and every href goes through RV.safeUrl. */
(function(){
  const h=(...a)=>RV.h(...a);
  const str=v=>v==null?'':String(v);

  const linkItem=i=>{
    if(!i||!RV.safeUrl(i.url))return null;
    return h('li',{class:'mb-3 rv-std-link'},
      h('a',{href:i.url,class:'fw-semibold'},str(i.title)),
      i.publisher?h('div',{class:'small'},str(i.publisher)):null,
      i.note?h('div',{class:'small text-body-secondary'},str(i.note)):null,
      /^\d{4}-\d{2}-\d{2}$/.test(str(i.checked))?h('div',{class:'small text-body-secondary'},'Checked ',str(i.checked)):null);
  };

  const render=(root,opts)=>{
    if(!root)return 0;
    const D=window.RV_DATA_STANDARDS||{};
    root.replaceChildren();
    let n=0;
    const pills=[];
    (Array.isArray(D.categories)?D.categories:[]).forEach(cat=>{
      if(!cat||!cat.key)return;
      const items=(Array.isArray(cat.links)?cat.links:[]).map(linkItem).filter(Boolean);
      if(!items.length)return;
      n+=items.length;
      const id=str(cat.key);
      pills.push(h('li',{class:'nav-item'},h('a',{class:'nav-link border',href:'#'+id},str(cat.title))));
      root.append(h('section',{id:id,class:'card mb-4 rv-std-cat','aria-labelledby':'h-'+id},
        h('div',{class:'card-body'},
          h('h2',{id:'h-'+id,class:'h4 card-title'},str(cat.title)),
          cat.description?h('p',{class:'text-body-secondary'},str(cat.description)):null,
          h('ul',{class:'list-unstyled mb-0'},items))));
    });
    if(!n)root.append(h('p',{class:'text-body-secondary'},'No standards are listed.'));
    const navEl=opts&&opts.nav;
    if(navEl)navEl.replaceChildren(...pills);
    return n;
  };

  const wireFilter=(input,root)=>{
    if(!input||!root)return;
    input.addEventListener('input',()=>{
      const q=input.value.trim().toLowerCase();
      root.querySelectorAll('.rv-std-cat').forEach(card=>{
        card.hidden=!!q&&!card.textContent.toLowerCase().includes(q);
      });
    });
  };

  window.RV_DATA_STANDARDS_UI={render,wireFilter};
})();
