/* Loads the fillable spec form on the first click of #rv-specform-download.
   The button and the prefill JSON are already in the page. This file is the
   external replacement for the script that used to be inlined on every
   generated vessel page. DOM writes use textContent only. */
(function(){
  'use strict';
  var btn=document.getElementById('rv-specform-download');
  if(!btn)return;
  btn.addEventListener('click',function(){
    function run(){if(window.RV_SPECFORM)window.RV_SPECFORM.downloadFromPage()}
    if(window.RV_SPECFORM){run();return}
    var s=document.createElement('script');
    s.src='/assets/specform.js';
    s.addEventListener('load',run);
    s.addEventListener('error',function(){
      var st=document.getElementById('rv-specform-status');
      if(!st){
        st=document.createElement('p');
        st.id='rv-specform-status';
        st.className='small text-body-secondary mt-2 mb-0';
        st.setAttribute('role','status');
        btn.after(st);
      }
      st.textContent='The form script could not be loaded.';
    });
    document.head.appendChild(s);
  });
})();
