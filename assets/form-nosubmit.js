/* Search and filter forms used to set onsubmit="return false", which cancels
   the submit event so Enter does not navigate. Forms marked data-rv-nosubmit
   get the same cancel via preventDefault. No DOM writes. */
(function(){
  'use strict';
  function bind(form){
    form.addEventListener('submit',function(event){
      event.preventDefault();
    });
  }
  function run(){
    var forms=document.querySelectorAll('form[data-rv-nosubmit]');
    for(var i=0;i<forms.length;i++)bind(forms[i]);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);
  else run();
})();
