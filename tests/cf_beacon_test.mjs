// Cloudflare Web Analytics beacon: one tag, with this token, on every public HTML page.
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const TOKEN='b7f10efd09864c59bd0b72598efd9e74';
const TAG=`<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${TOKEN}"}'></script>`;
const SKIP=new Set(['node_modules','tests','archive','.git']);
const STANDALONE_VIEWERS=new Set([
 'panotour/endeavour/index.html',
 'panotour/rvhrsharp/index.html'
]);

function htmlFiles(dir, out=[]){
 for(const name of readdirSync(dir)){
  if(SKIP.has(name))continue;
  const p=path.join(dir,name);
  const st=statSync(p);
  if(st.isDirectory())htmlFiles(p,out);
  else if(/\.(html|htm)$/i.test(name))out.push(p);
 }
 return out;
}

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const rel=p=>path.relative(root,p).split(path.sep).join('/');
const files=htmlFiles(root);
const bad=[];
for(const f of files){
 if(STANDALONE_VIEWERS.has(rel(f)))continue;
 const s=readFileSync(f,'utf8');
 const n=s.split(TAG).length-1;
 const tokenHits=(s.match(new RegExp(TOKEN,'g'))||[]).length;
 const beforeBody=s.includes(TAG+'</body>');
 const csp=(s.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)||[])[1]||'';
 let cspOk=true;
 if(csp){
  const scriptSrc=(csp.match(/(?:^|;)\s*script-src\s+([^;]+)/)||[])[1]||'';
  const connectSrc=(csp.match(/(?:^|;)\s*connect-src\s+([^;]+)/)||[])[1]||'';
  cspOk=scriptSrc.split(/\s+/).includes('https://static.cloudflareinsights.com')&&connectSrc.split(/\s+/).includes('https://cloudflareinsights.com');
 }
 if(n!==1||tokenHits!==1||!beforeBody||!cspOk)bad.push(rel(f)+` tags=${n} token=${tokenHits} beforeBody=${beforeBody} csp=${cspOk}`);
}
ok('found public HTML pages',files.length>0,files.length);
ok('standalone viewers remain in the public HTML inventory',[...STANDALONE_VIEWERS].every(p=>files.some(f=>rel(f)===p)),[...STANDALONE_VIEWERS].filter(p=>!files.some(f=>rel(f)===p)));
ok('every public HTML page has exactly one beacon tag with this token, just before </body>',bad.length===0,bad);
ok('404.html is included',files.some(f=>rel(f)==='404.html'));
ok('tests/ is not scanned',files.every(f=>!rel(f).startsWith('tests/')));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('CF BEACON SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
