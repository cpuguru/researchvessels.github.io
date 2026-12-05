/* Pre-paint color mode. Loaded synchronously in <head> before Bootstrap CSS so the first paint matches the stored choice. */
(function(){
  var KEY='rv-theme';
  var ALLOW={light:1,dark:1,auto:1};
  function stored(){
    try{var v=localStorage.getItem(KEY);return ALLOW[v]?v:'auto'}catch(err){return 'auto'}
  }
  function systemDark(){
    return window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function resolved(pref){return pref==='auto'?(systemDark()?'dark':'light'):pref}
  function apply(pref){
    var mode=resolved(pref);
    var root=document.documentElement;
    root.setAttribute('data-bs-theme',mode);
    root.setAttribute('data-rv-theme',pref);
    root.style.colorScheme=mode;
  }
  if(document.documentElement.hasAttribute('data-rv-bare')){
    apply('light');
    window.RVTheme={KEY:KEY,MODES:['light','dark','auto'],get:function(){return 'light'},resolved:function(){return 'light'},set:function(){apply('light')}};
    return;
  }
  apply(stored());
  try{
    var mq=window.matchMedia('(prefers-color-scheme: dark)');
    var onSys=function(){if(stored()==='auto')apply('auto')};
    if(mq.addEventListener)mq.addEventListener('change',onSys);
    else if(mq.addListener)mq.addListener(onSys);
  }catch(err){}
  window.addEventListener('beforeprint',function(){apply('light')});
  window.addEventListener('afterprint',function(){apply(stored())});
  window.RVTheme={
    KEY:KEY,
    MODES:['light','dark','auto'],
    get:stored,
    resolved:function(){return resolved(stored())},
    set:function(pref){
      if(!ALLOW[pref])pref='auto';
      try{localStorage.setItem(KEY,pref)}catch(err){}
      apply(pref);
      document.dispatchEvent(new CustomEvent('rv-theme',{detail:pref}));
    }
  };
})();
