/* Sends /map_prototype.html to /map.html and keeps the query string and hash.
   The path is fixed. Nothing from the URL is written into the page.
   GitHub Pages cannot send a 301, so map_prototype.html also has a meta refresh. */
(function(){
  'use strict';
  var search=typeof location.search==='string'?location.search:'';
  var hash=typeof location.hash==='string'?location.hash:'';
  if(search.charAt(0)!=='?')search='';
  if(hash.charAt(0)!=='#')hash='';
  location.replace('/map.html'+search+hash);
})();
