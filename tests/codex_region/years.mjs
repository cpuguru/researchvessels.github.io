/* Decode data/tracks/years/YYYY.js without executing the wrapper.
   The published files are an assignment plus one JSON object. */
import { readFileSync } from 'node:fs';

export function parseAssigned(text){
  const s=String(text||'');
  let i=s.indexOf('{');
  while(i>=0){
    let body=s.slice(i).trim();
    if(body.endsWith(';'))body=body.slice(0,-1).trim();
    try{return JSON.parse(body)}catch(e){}
    i=s.indexOf('{',i+1);
  }
  throw new Error('Could not decode a year file');
}

export function loadYear(year){
  const url=new URL('../../data/tracks/years/'+year+'.js',import.meta.url);
  return parseAssigned(readFileSync(url,'utf8'));
}
