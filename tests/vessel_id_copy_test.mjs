/* Vessel ID copy buttons and collapsed lookup note on vessel.html. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {start, sleep} from './lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE || 'http://127.0.0.1:8871/';
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const checks = [];
const ok = (name, pass, info) => checks.push({name, pass: !!pass, info: info ?? null});
const DASH = /\u2013|\u2014/;
const NOTE = 'The RV.org vessel ID finds this record here. An IMO number stays with a ship even if its name changes. MMSI identifies its maritime radio station in systems such as AIS. The call sign identifies the station on the radio. Radio identifiers can change, so check the date on older records. The ICES code helps you find the platform in ocean data catalogs.';
const FALLBACK = 'Automatic copy unavailable. Copy the selected value using your keyboard or touch menu.';

const page = read('vessel.html');
const script = read('assets/vessel_id_copy.js');
const css = read('assets/style.css');
ok('copy logic stays in the deferred local script',
  page.includes('<script src="assets/vessel_id_copy.js" defer></script>')
  && !page.includes('RV_VESSEL_ID_COPY')
  && !script.includes('innerHTML')
  && !script.includes('execCommand')
  && !DASH.test(script) && !DASH.test(NOTE) && !DASH.test(css.slice(css.indexOf('Vessel ID copy'))));
ok('identity card keeps the five field hooks, status line, and collapsed note',
  !page.includes('idRow')
  && !page.includes('idRowHtml')
  && page.includes("dd.setAttribute('data-rv-id-field',opts.field)")
  && page.includes("id:'rv-id-status'")
  && page.includes("'aria-live':'polite'")
  && page.includes("'aria-atomic':'true'")
  && page.includes('Which ID should I use?')
  && page.includes(NOTE)
  && page.includes('fillIdentitySpecs()')
  && page.includes('id="specs-dl"')
  && page.indexOf("add('IMO',v.imo,{field:'imo'})") < page.indexOf("add('MMSI',v.mmsi,{field:'mmsi'})")
  && page.indexOf("add('MMSI',v.mmsi,{field:'mmsi'})") < page.indexOf("add('Call sign',v.cs,{field:'cs'})")
  && page.indexOf("add('Call sign',v.cs,{field:'cs'})") < page.indexOf("add('ICES platform code',icesNode(icesCode),{field:'ices',breakText:true})")
  && page.indexOf("add('ICES platform code',icesNode(icesCode),{field:'ices',breakText:true})") < page.indexOf("add('Registry ID',v.id,{field:'id'})")
  && page.indexOf("add('Registry ID',v.id,{field:'id'})") < page.indexOf("id:'rv-id-status'")
  && page.indexOf("id:'rv-id-status'") < page.indexOf('Which ID should I use?'));
ok('copy styles keep a 44 px hit target and reserved status space',
  /#specs-dl dd\[data-rv-id-field\]\{display:flex;flex-wrap:wrap/.test(css)
  && /\.rv-id-copy\{[^}]*width:44px;height:44px/.test(css)
  && /#rv-id-status\{min-height:1\.5rem/.test(css)
  && /forced-colors:active/.test(css)
  && /prefers-reduced-motion:reduce/.test(css.slice(css.indexOf('Vessel ID copy'))));

const t = await start({base: BASE});
const {ev, nav, send, viewport} = t;

async function waitReady(expr, timeout = 15000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeout) {
    last = await ev(expr);
    if (last && !last.__err) return last;
    await sleep(200);
  }
  return last;
}

const SNAP = `(() => {
  const dl = document.getElementById('specs-dl');
  const fields = ['imo','mmsi','cs','ices','id'];
  const rows = {};
  fields.forEach(key => {
    const dd = dl && dl.querySelector('dd[data-rv-id-field="' + key + '"]');
    const btn = dd && dd.querySelector(':scope > button.rv-id-copy');
    const link = dd && dd.querySelector(':scope > a');
    const visible = dd ? (() => { const c = dd.cloneNode(true); c.querySelectorAll('button, .rv-newtab-sr, .visually-hidden').forEach(el => el.remove()); return String(c.textContent || '').trim(); })() : '';
    rows[key] = dd ? {
      text: visible,
      raw: dd.textContent,
      htmlButtons: dd.querySelectorAll('button').length,
      btnText: btn ? btn.textContent : null,
      btnLabel: btn ? btn.getAttribute('aria-label') : null,
      payload: btn ? btn.getAttribute('data-rv-id-value') : null,
      inLink: !!(btn && btn.closest('a')),
      afterLink: !!(btn && link && link.nextElementSibling === btn),
      tab: btn ? btn.tabIndex : null
    } : null;
  });
  const dts = dl ? [...dl.querySelectorAll('dt')] : [];
  const pairs = dl ? [...dl.children].every((el, i) => el.tagName === (i % 2 ? 'DD' : 'DT')) : false;
  const status = document.getElementById('rv-id-status');
  const help = document.querySelector('details.rv-id-help');
  return {
    href: location.href,
    h1: document.querySelector('h1') && document.querySelector('h1').textContent,
    rows,
    pairs,
    labels: dts.map(d => d.textContent),
    hooks: dl ? [...dl.querySelectorAll('[data-rv-id-field]')].map(el => el.getAttribute('data-rv-id-field')) : [],
    status: status ? {role: status.getAttribute('role'), live: status.getAttribute('aria-live'), atomic: status.getAttribute('aria-atomic'), text: status.textContent} : null,
    help: help ? {open: help.open, summary: help.querySelector('summary') && help.querySelector('summary').textContent, body: help.querySelector('p') && help.querySelector('p').textContent} : null,
    formerCopy: !!(dl && [...dl.querySelectorAll('dt')].some(dt => /Former|Hull|Legacy|WOD/.test(dt.textContent) && dt.nextElementSibling && dt.nextElementSibling.querySelector('button.rv-id-copy'))),
    completeness: (document.querySelector('#specs .card:nth-of-type(2) p.small') || {}).textContent || ''
  };
})()`;

async function openVessel(id, wait = 1800) {
  await nav('vessel.html?id=' + encodeURIComponent(id), wait);
  return waitReady(`(() => { const s = ${SNAP}; return s.rows && (s.rows.id || document.querySelector('h1')) ? s : null; })()`);
}

async function installClipboard(mode) {
  return ev(`(() => {
    window.__idWrites = [];
    window.__idWriteSync = false;
    window.__idWriteRelease = null;
    const writeText = (text) => {
      window.__idWriteSync = true;
      window.__idWrites.push(String(text));
      if (${JSON.stringify(mode)} === 'reject') return Promise.reject(new Error('denied'));
      if (${JSON.stringify(mode)} === 'throw') throw new Error('sync fail');
      if (${JSON.stringify(mode)} === 'delay') return new Promise(res => { window.__idWriteRelease = res; });
      return Promise.resolve();
    };
    try {
      Object.defineProperty(navigator, 'clipboard', {configurable: true, writable: true, value: {writeText}});
    } catch (err) {
      try { navigator.clipboard.writeText = writeText; } catch (err2) { return {ok:false, err:String(err2)}; }
    }
    return {ok:true};
  })()`);
}

async function clickCopy(field) {
  return ev(`(() => {
    const btn = document.querySelector('#specs-dl dd[data-rv-id-field="${field}"] button.rv-id-copy');
    if (!btn) return {ok:false};
    window.__idWriteSync = false;
    btn.focus();
    btn.click();
    return {ok:true, sync: !!window.__idWriteSync, active: document.activeElement === btn, writes: (window.__idWrites || []).slice()};
  })()`);
}

async function addPatch(source) {
  const added = await send('Page.addScriptToEvaluateOnNewDocument', {source});
  return added && added.result && added.result.identifier;
}
async function dropPatch(id) {
  if (id) await send('Page.removeScriptToEvaluateOnNewDocument', {identifier: id});
}
function vesselPatch(id, body) {
  return `(() => {
    let stored;
    Object.defineProperty(window, 'RV_VESSELS', {
      configurable: true,
      enumerable: true,
      get() { return stored; },
      set(val) {
        stored = val;
        const v = Array.isArray(val) ? val.find(x => x && x.id === ${JSON.stringify(id)}) : null;
        if (v) { ${body} }
      }
    });
  })();`;
}

/* V01 exact payloads for all 5 fields */
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl button.rv-id-copy') ? ${SNAP} : null`);
let sharp = await ev(SNAP);
await installClipboard('ok');
const payloads = {};
for (const field of ['imo', 'mmsi', 'cs', 'ices', 'id']) {
  const clicked = await clickCopy(field);
  await sleep(50);
  payloads[field] = {clicked, writes: await ev('window.__idWrites.slice()'), status: await ev(`(document.getElementById('rv-id-status')||{}).textContent`)};
  await ev('window.__idWrites = []');
}
ok('V01 copies the exact Sharp IMO, MMSI, call sign, ICES code, and registry ID',
  sharp && sharp.rows.imo && sharp.rows.imo.payload === '9388443' && sharp.rows.imo.text === '9388443'
  && sharp.rows.mmsi && sharp.rows.mmsi.payload === '367063060' && sharp.rows.mmsi.text === '367063060'
  && sharp.rows.cs && sharp.rows.cs.payload === 'WDC9608' && sharp.rows.cs.text === 'WDC9608'
  && sharp.rows.ices && sharp.rows.ices.payload === '33H5' && sharp.rows.ices.text === '33H5'
  && sharp.rows.id && sharp.rows.id.payload === 'MV-0423' && sharp.rows.id.text === 'MV-0423'
  && payloads.imo.clicked.sync && payloads.imo.writes[0] === '9388443'
  && payloads.mmsi.writes[0] === '367063060'
  && payloads.cs.writes[0] === 'WDC9608'
  && payloads.ices.writes[0] === '33H5'
  && payloads.id.writes[0] === 'MV-0423'
  && sharp.rows.ices.afterLink && !sharp.rows.ices.inLink
  && sharp.pairs && sharp.hooks.join() === 'imo,mmsi,cs,ices,id'
  && !sharp.formerCopy
  && ['imo','mmsi','cs','ices','id'].every(k => sharp.rows[k].btnText === '' && sharp.rows[k].htmlButtons === 1),
  {sharp, payloads});

/* V02 outer trim and safe integer IMO */
let patchId = await addPatch(vesselPatch('MV-0423', `
  v.imo = 9388443;
  v.mmsi = '  367063060  ';
  v.cs = '  WDC9608  ';
`));
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl dd[data-rv-id-field="imo"] button.rv-id-copy') ? true : null`);
await installClipboard('ok');
const trimImo = await clickCopy('imo');
const trimMmsi = await clickCopy('mmsi');
const trimCs = await clickCopy('cs');
const trimSnap = await ev(SNAP);
ok('V02 outer-trims displayed IDs and copies a safe integer IMO as digits',
  trimSnap && trimSnap.rows.imo && trimSnap.rows.imo.payload === '9388443'
  && trimSnap.rows.mmsi && trimSnap.rows.mmsi.payload === '367063060'
  && trimSnap.rows.cs && trimSnap.rows.cs.payload === 'WDC9608'
  && trimImo.writes.slice(-1)[0] === '9388443'
  && trimMmsi.writes.slice(-1)[0] === '367063060'
  && trimCs.writes.slice(-1)[0] === 'WDC9608',
  {trimSnap, trimImo, trimMmsi, trimCs});
await dropPatch(patchId);

patchId = await addPatch(vesselPatch('MV-0423', `
  v.mmsi = '012345678';
  v.cs = 'WD C9608';
`));
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl dd[data-rv-id-field="mmsi"] button.rv-id-copy') ? true : null`);
await installClipboard('ok');
const lead = await clickCopy('mmsi');
const spaced = await clickCopy('cs');
ok('V02 keeps a leading-zero MMSI and internal call-sign spacing',
  lead.writes.slice(-1)[0] === '012345678' && spaced.writes.slice(-1)[0] === 'WD C9608',
  {lead, spaced});
await dropPatch(patchId);

/* V03 rejected or missing values */
const rejects = [
  ['null IMO', `v.imo = null;`],
  ['blank MMSI', `v.mmsi = '   ';`],
  ['N/A call sign', `v.cs = ' n/a ';`],
  ['NA IMO', `v.imo = 'NA';`],
  ['unknown MMSI', `v.mmsi = 'Unknown';`],
  ['null-like call sign', `v.cs = 'null';`],
  ['lone hyphen IMO', `v.imo = '-';`],
  ['control character MMSI', `v.mmsi = '367063060\\u0001';`],
  ['array IMO', `v.imo = ['9388443'];`],
  ['object MMSI', `v.mmsi = {n:'367063060'};`],
  ['non-integer IMO', `v.imo = 9388443.5;`],
  ['zero MMSI number', `v.mmsi = 0;`]
];
const rejectResults = [];
for (const [name, body] of rejects) {
  patchId = await addPatch(vesselPatch('MV-0423', body));
  await openVessel('MV-0423');
  await sleep(400);
  const snap = await ev(SNAP);
  const field = /MMSI|mmsi/.test(name) ? 'mmsi' : /call sign/.test(name) ? 'cs' : 'imo';
  const row = snap && snap.rows[field];
  const missingOk = /null IMO|zero MMSI/.test(name) ? !row : (!row || (!row.payload && row.htmlButtons === 0));
  rejectResults.push({name, missingOk, row, hooks: snap && snap.hooks});
  await dropPatch(patchId);
}
ok('V03 rejected or missing values get no copy button or tab stop',
  rejectResults.every(r => r.missingOk),
  rejectResults);

await openVessel('MV-0003');
await waitReady(`document.querySelector('#specs-dl dd[data-rv-id-field="id"]') ? ${SNAP} : null`);
const aade = await ev(SNAP);
ok('V03 Aade has no IMO row or IMO copy button',
  aade && !aade.rows.imo && aade.rows.id && aade.rows.id.payload === 'MV-0003' && aade.hooks.indexOf('imo') < 0,
  aade);

/* V04 merged alias and platform redirect */
await nav('vessel.html?id=MV-1249', 1800);
const alias = await waitReady(`(() => { const s = ${SNAP}; return s.rows && s.rows.id && /Alvar/.test(s.h1 || '') ? s : null; })()`);
await installClipboard('ok');
const aliasCopy = await clickCopy('id');
ok('V04 merged alias MV-1249 copies the resolved MV-0060 registry ID',
  alias && alias.rows.id.payload === 'MV-0060' && alias.rows.id.text === 'MV-0060'
  && alias.rows.imo && alias.rows.imo.payload === '9524645'
  && aliasCopy.writes.slice(-1)[0] === 'MV-0060'
  && /id=MV-0060/.test(alias.href),
  {alias, aliasCopy});

await nav('vessel.html?id=MV-0054', 1800);
const plat = await waitReady(`(() => {
  if (/platform\\.html/.test(location.href)) return {href: location.href, copy: document.querySelectorAll('button.rv-id-copy').length, specs: !!document.getElementById('specs-dl')};
  return null;
})()`);
ok('V04 platform redirect gets no vessel copy controls',
  plat && /platform\.html\?id=whoi-alvin/.test(plat.href) && plat.copy === 0,
  plat);

await nav('vessel.html?id=MV-NO-SUCH', 1200);
const missing = await ev(`({h1: document.querySelector('h1') && document.querySelector('h1').textContent, copy: document.querySelectorAll('button.rv-id-copy').length, status: !!document.getElementById('rv-id-status'), help: !!document.querySelector('details.rv-id-help')})`);
ok('V04 unknown vessel gets no copy controls',
  missing && missing.h1 === 'Vessel not found' && missing.copy === 0 && !missing.status && !missing.help,
  missing);

/* V05 linked, exception, and invalid ICES */
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl dd[data-rv-id-field="ices"]') ? ${SNAP} : null`);
const linked = await ev(SNAP);
await openVessel('MV-0981');
await waitReady(`document.querySelector('#specs-dl dd[data-rv-id-field="ices"]') ? ${SNAP} : null`);
const except = await ev(SNAP);
await installClipboard('ok');
const exceptCopy = await clickCopy('ices');
patchId = await addPatch(vesselPatch('MV-0423', `v.ices = '33h5';`));
const invalid = await openVessel('MV-0423');
await dropPatch(patchId);
ok('V05 linked ICES stays outside the anchor, exception 299C still copies, invalid ICES has no row',
  linked && linked.rows.ices && linked.rows.ices.afterLink && linked.rows.ices.payload === '33H5'
  && except && except.rows.ices && except.rows.ices.payload === '299C' && except.rows.ices.text === '299C' && !except.rows.ices.afterLink
  && exceptCopy.writes.slice(-1)[0] === '299C'
  && invalid && invalid.rows && !invalid.rows.ices,
  {linked: linked && linked.rows.ices, except: except && except.rows.ices, exceptCopy, invalid: invalid && invalid.rows.ices});

/* V06 idempotent double-mount and no-JS baseline */
await openVessel('MV-0423');
await waitReady(`document.querySelectorAll('#specs-dl button.rv-id-copy').length === 5 ? true : null`);
const twice = await ev(`(() => {
  const before = document.querySelectorAll('#specs-dl button.rv-id-copy').length;
  if (window.RV_VESSEL_ID_COPY) { RV_VESSEL_ID_COPY.mount(); RV_VESSEL_ID_COPY.mount(); }
  const after = document.querySelectorAll('#specs-dl button.rv-id-copy').length;
  const texts = ['imo','mmsi','cs','ices','id'].map(k => { const dd = document.querySelector('#specs-dl dd[data-rv-id-field="'+k+'"]'); const c = dd.cloneNode(true); c.querySelectorAll('button, .rv-newtab-sr, .visually-hidden').forEach(el => el.remove()); return String(c.textContent || '').trim(); });
  return {before, after, texts};
})()`);
await send('Network.setBlockedURLs', {urls: ['*vessel_id_copy.js*']});
await openVessel('MV-0423');
await sleep(600);
const nojs = await ev(`(() => {
  const dd = document.querySelector('#specs-dl dd[data-rv-id-field="imo"]');
  return {imo: dd && dd.textContent, buttons: document.querySelectorAll('button.rv-id-copy').length, help: (document.querySelector('details.rv-id-help summary') || {}).textContent || '', status: !!document.getElementById('rv-id-status')};
})()`);
await send('Network.setBlockedURLs', {urls: []});
ok('V06 double-mount stays at one button per field and a blocked script leaves the IDs readable',
  twice && twice.before === 5 && twice.after === 5 && twice.texts.join('|') === '9388443|367063060|WDC9608|33H5|MV-0423'
  && nojs && nojs.imo === '9388443' && nojs.buttons === 0 && nojs.help === 'Which ID should I use?' && nojs.status,
  {twice, nojs});

/* V07 XSS / markup-shaped literal text and record/DOM mismatch */
patchId = await addPatch(vesselPatch('MV-0423', `v.imo = '<img src=x onerror=alert(1)>';`));
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl dd[data-rv-id-field="imo"]') ? ${SNAP} : null`);
await installClipboard('ok');
const xss = await ev(`(() => {
  const dd = document.querySelector('#specs-dl dd[data-rv-id-field="imo"]');
  return {text: dd && dd.textContent, html: dd && dd.innerHTML, img: !!(dd && dd.querySelector('img')), payload: (dd && dd.querySelector('button.rv-id-copy') || {}).getAttribute ? dd.querySelector('button.rv-id-copy').getAttribute('data-rv-id-value') : null};
})()`);
const xssCopy = await clickCopy('imo');
await dropPatch(patchId);
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl button.rv-id-copy') ? true : null`);
const mismatch = await ev(`(() => {
  document.querySelectorAll('#specs-dl button.rv-id-copy').forEach(b => b.remove());
  const dd = document.querySelector('#specs-dl dd[data-rv-id-field="imo"]');
  dd.childNodes[0].textContent = '0000000';
  RV_VESSEL_ID_COPY.mount();
  return {text: dd.textContent, buttons: dd.querySelectorAll('button.rv-id-copy').length};
})()`);
ok('V07 markup-shaped IMO stays text and a record/DOM mismatch mounts no button',
  xss && xss.text === '<img src=x onerror=alert(1)>' && xss.img === false && xss.payload === '<img src=x onerror=alert(1)>'
  && xssCopy.writes.slice(-1)[0] === '<img src=x onerror=alert(1)>'
  && mismatch && mismatch.buttons === 0 && mismatch.text === '0000000',
  {xss, xssCopy, mismatch});

/* V08 keyboard Enter/Space and polite status */
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl dd[data-rv-id-field="imo"] button.rv-id-copy') ? true : null`);
await installClipboard('ok');
await ev(`document.querySelector('#specs-dl dd[data-rv-id-field="imo"] button.rv-id-copy').focus()`);
await send('Input.dispatchKeyEvent', {type: 'keyDown', windowsVirtualKeyCode: 13, key: 'Enter', code: 'Enter', text: '\r'});
await send('Input.dispatchKeyEvent', {type: 'keyUp', windowsVirtualKeyCode: 13, key: 'Enter', code: 'Enter'});
const enter = await waitReady(`(() => { const s = document.getElementById('rv-id-status'); return s && s.textContent === 'Copied IMO' ? {text:s.textContent, live:s.getAttribute('aria-live'), atomic:s.getAttribute('aria-atomic'), role:s.getAttribute('role'), active: document.activeElement && document.activeElement.getAttribute('data-rv-id-copy')} : null; })()`);
await sleep(2100);
await ev(`window.__idWrites=[]; document.querySelector('#specs-dl dd[data-rv-id-field="mmsi"] button.rv-id-copy').focus()`);
await send('Input.dispatchKeyEvent', {type: 'keyDown', windowsVirtualKeyCode: 32, key: ' ', code: 'Space', text: ' '});
await send('Input.dispatchKeyEvent', {type: 'keyUp', windowsVirtualKeyCode: 32, key: ' ', code: 'Space'});
const space = await waitReady(`(() => { const s = document.getElementById('rv-id-status'); return s && s.textContent === 'Copied MMSI' ? {text:s.textContent, writes: window.__idWrites.slice()} : null; })()`);
ok('V08 Enter and Space copy through a polite atomic status line and leave focus on the button',
  enter && enter.text === 'Copied IMO' && enter.live === 'polite' && enter.atomic === 'true' && enter.role === 'status' && enter.active === 'imo'
  && space && space.text === 'Copied MMSI' && space.writes[0] === '367063060',
  {enter, space});

/* V09 pending write suppression and 1,999 / 2,000 ms timer */
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl button.rv-id-copy') ? true : null`);
await installClipboard('delay');
const firstPending = await clickCopy('imo');
const secondPending = await clickCopy('mmsi');
const pendingState = await ev(`({writes: window.__idWrites.slice(), status: document.getElementById('rv-id-status').textContent})`);
const timerPromise = ev(`new Promise(resolve => {
  const start = Date.now();
  window.__copyAt = start;
  const snap = () => {
    const btn = document.querySelector('#specs-dl dd[data-rv-id-field="imo"] button.rv-id-copy');
    return {text: document.getElementById('rv-id-status').textContent, copied: !!(btn && btn.classList.contains('is-copied')), elapsed: Date.now() - start};
  };
  let at1999 = null;
  const tick = setInterval(() => {
    const now = snap();
    if (!at1999 && now.elapsed >= 1999) at1999 = now;
    if ((at1999 && now.text === '' && !now.copied && now.elapsed >= 2000) || now.elapsed > 3500) {
      clearInterval(tick);
      resolve({at1999, cleared: now, copied: true});
    }
  }, 10);
})`);
await ev(`window.__idWriteRelease && window.__idWriteRelease()`);
const afterPending = await waitReady(`(() => { const s = document.getElementById('rv-id-status'); return s && s.textContent === 'Copied IMO' ? {text:s.textContent, copied: document.querySelector('#specs-dl dd[data-rv-id-field="imo"] button.rv-id-copy').classList.contains('is-copied')} : null; })()`);
const timerCheck = await timerPromise;
ok('V09 suppresses a second copy while a write is pending and restores the icon after 2,000 ms',
  firstPending.ok && secondPending.ok && pendingState.writes.length === 1 && pendingState.writes[0] === '9388443'
  && afterPending && afterPending.copied
  && timerCheck && timerCheck.at1999 && timerCheck.at1999.elapsed >= 1999
  && timerCheck.at1999.text === 'Copied IMO' && timerCheck.at1999.copied
  && timerCheck.cleared && timerCheck.cleared.text === '' && timerCheck.cleared.copied === false && timerCheck.cleared.elapsed >= 2000,
  {firstPending, secondPending, pendingState, afterPending, timerCheck});

/* V10 overlapping copy and detached card */
await openVessel('MV-0423');
await waitReady(`document.querySelector('#specs-dl button.rv-id-copy') ? true : null`);
await installClipboard('ok');
await clickCopy('imo');
await waitReady(`document.getElementById('rv-id-status').textContent === 'Copied IMO' ? true : null`);
await sleep(400);
await clickCopy('mmsi');
const overlap = await waitReady(`document.getElementById('rv-id-status').textContent === 'Copied MMSI' ? {text: document.getElementById('rv-id-status').textContent, imo: document.querySelector('#specs-dl dd[data-rv-id-field="imo"] button').classList.contains('is-copied'), mmsi: document.querySelector('#specs-dl dd[data-rv-id-field="mmsi"] button').classList.contains('is-copied')} : null`);
await sleep(1700);
const overlapLater = await ev(`({text: document.getElementById('rv-id-status').textContent, mmsi: document.querySelector('#specs-dl dd[data-rv-id-field="mmsi"] button').classList.contains('is-copied')})`);
await installClipboard('delay');
await clickCopy('cs');
await ev(`document.getElementById('specs-dl').remove()`);
await ev(`window.__idWriteRelease && window.__idWriteRelease()`);
await sleep(100);
const detached = await ev(`({status: document.getElementById('rv-id-status') && document.getElementById('rv-id-status').textContent, copied: document.querySelectorAll('button.rv-id-copy.is-copied').length})`);
ok('V10 a later copy keeps its own feedback and a detached card ignores a late completion',
  overlap && overlap.text === 'Copied MMSI' && overlap.mmsi && !overlap.imo
  && overlapLater && overlapLater.text === 'Copied MMSI' && overlapLater.mmsi
  && detached && detached.copied === 0 && detached.status !== 'Copied Call sign',
  {overlap, overlapLater, detached});

/* V11 fallback failure modes, Escape/Close, successful retry */
async function fallbackCase(setup) {
  await openVessel('MV-0423');
  await waitReady(`document.querySelector('#specs-dl dd[data-rv-id-field="imo"] button.rv-id-copy') ? true : null`);
  await ev(setup);
  const clicked = await clickCopy('imo');
  const state = await waitReady(`(() => {
    const input = document.querySelector('#rv-id-fallback input');
    const status = document.getElementById('rv-id-status');
    if (!input || !status) return null;
    return {value: input.value, readOnly: input.readOnly, label: input.getAttribute('aria-label'), status: status.textContent, copied: /Copied/.test(status.textContent), active: document.activeElement === input, selected: input.selectionStart === 0 && input.selectionEnd === input.value.length};
  })()`);
  return {clicked, state};
}
const insecure = await fallbackCase(`Object.defineProperty(window, 'isSecureContext', {configurable:true, get(){return false;}})`);
const missingApi = await fallbackCase(`Object.defineProperty(navigator, 'clipboard', {configurable:true, get(){return undefined;}})`);
const throwing = await fallbackCase(`Object.defineProperty(navigator, 'clipboard', {configurable:true, get(){throw new Error('blocked');}})`);
const syncFail = await fallbackCase(`Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText(){throw new Error('sync');}}})`);
const rejected = await fallbackCase(`Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText(){return Promise.reject(new Error('no'));}}})`);
await send('Input.dispatchKeyEvent', {type: 'keyDown', windowsVirtualKeyCode: 27, key: 'Escape', code: 'Escape'});
await send('Input.dispatchKeyEvent', {type: 'keyUp', windowsVirtualKeyCode: 27, key: 'Escape', code: 'Escape'});
const afterEsc = await ev(`({fallback: !!document.getElementById('rv-id-fallback'), active: document.activeElement && document.activeElement.getAttribute('data-rv-id-copy'), status: document.getElementById('rv-id-status').textContent})`);
await ev(`Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText(){return Promise.reject(new Error('no'));}}})`);
await clickCopy('imo');
await waitReady(`document.querySelector('#rv-id-fallback button') ? true : null`);
await ev(`document.querySelector('#rv-id-fallback button').click()`);
const afterClose = await ev(`({fallback: !!document.getElementById('rv-id-fallback'), active: document.activeElement && document.activeElement.getAttribute('data-rv-id-copy')})`);
await installClipboard('ok');
const retry = await clickCopy('imo');
const retryStatus = await waitReady(`document.getElementById('rv-id-status').textContent === 'Copied IMO' ? document.getElementById('rv-id-status').textContent : null`);
const fallbackOk = c => c && c.state && c.state.value === '9388443' && c.state.readOnly && c.state.label === 'IMO' && c.state.status === FALLBACK && !c.state.copied && c.state.active;
ok('V11 fallback covers insecure context, missing API, throwing getter, sync throw, and rejection, then Escape, Close, and retry',
  fallbackOk(insecure) && fallbackOk(missingApi) && fallbackOk(throwing) && fallbackOk(syncFail) && fallbackOk(rejected)
  && afterEsc && afterEsc.fallback === false && afterEsc.active === 'imo'
  && afterClose && afterClose.fallback === false && afterClose.active === 'imo'
  && retry.writes.slice(-1)[0] === '9388443' && retryStatus === 'Copied IMO',
  {insecure, missingApi, throwing, syncFail, rejected, afterEsc, afterClose, retry, retryStatus});

/* V12 details toggle, themes, reduced motion, viewports, 44 px, no overflow */
await openVessel('MV-0423');
await waitReady(`document.querySelector('details.rv-id-help') ? true : null`);
const closed = await ev(`({open: document.querySelector('details.rv-id-help').open, summary: document.querySelector('details.rv-id-help summary').textContent})`);
await ev(`document.querySelector('details.rv-id-help summary').click()`);
const opened = await ev(`({open: document.querySelector('details.rv-id-help').open, body: document.querySelector('details.rv-id-help p').textContent})`);
await ev(`document.querySelector('details.rv-id-help summary').click()`);
const reclosed = await ev(`document.querySelector('details.rv-id-help').open`);

async function layoutAt(w, h, mobile) {
  await viewport(w, h, mobile);
  await sleep(200);
  return ev(`(() => {
    const btns = [...document.querySelectorAll('#specs-dl button.rv-id-copy')];
    const boxes = btns.map(b => { const r = b.getBoundingClientRect(); return {w: r.width, h: r.height}; });
    const card = document.querySelector('#specs-dl') && document.querySelector('#specs-dl').closest('.card');
    const overflow = card ? card.scrollWidth - card.clientWidth : 99;
    const focus = btns[0] ? getComputedStyle(btns[0], ':focus-visible') : null;
    btns[0] && btns[0].focus();
    const outline = btns[0] ? getComputedStyle(btns[0]).outlineStyle + ' ' + getComputedStyle(btns[0]).outlineWidth : '';
    return {boxes, overflow, outline, theme: document.documentElement.getAttribute('data-bs-theme'), width: window.innerWidth};
  })()`);
}
await ev(`window.RVTheme && RVTheme.set('light')`);
const light = await layoutAt(1280, 800, false);
await ev(`window.RVTheme && RVTheme.set('dark')`);
const dark = await layoutAt(1280, 800, false);
await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'reduce'}, {name: 'forced-colors', value: 'active'}]});
const forced = await layoutAt(1280, 800, false);
await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'no-preference'}, {name: 'forced-colors', value: 'none'}]});
const w320 = await layoutAt(320, 720, true);
const w390 = await layoutAt(390, 844, true);
await viewport(1280, 800, false);
await ev(`document.body.style.zoom = '200%'`);
await sleep(200);
const zoom = await ev(`(() => {
  const btns = [...document.querySelectorAll('#specs-dl button.rv-id-copy')];
  const boxes = btns.map(b => { const r = b.getBoundingClientRect(); return {w: r.width, h: r.height}; });
  const card = document.querySelector('#specs-dl').closest('.card');
  return {boxes, overflow: card.scrollWidth - card.clientWidth};
})()`);
await ev(`document.body.style.zoom = ''`);
const hitOk = layout => layout && layout.boxes.length === 5 && layout.boxes.every(b => b.w >= 44 && b.h >= 44) && layout.overflow <= 1;
ok('V12 lookup note toggles and copy targets stay 44 px without overflow across themes and viewports',
  closed && closed.open === false && closed.summary === 'Which ID should I use?'
  && opened && opened.open === true && opened.body === NOTE
  && reclosed === false
  && hitOk(light) && hitOk(dark) && hitOk(forced) && hitOk(w320) && hitOk(w390)
  && zoom && zoom.boxes.every(b => b.w >= 44 && b.h >= 44) && zoom.overflow <= 2
  && light.theme === 'light' && dark.theme === 'dark',
  {closed, opened, reclosed, light, dark, forced, w320, w390, zoom});

/* V13 independence from cruise Copy link, URL, history, and filters */
await viewport(1280, 1000, false);
await nav('vessel.html?id=MV-0112&year=2010&cruise=AT18-04#cruises', 900);
const cruiseReady = await waitReady(`(() => {
  const panel = document.getElementById('rv-cruise-record');
  const heading = document.getElementById('rv-cruise-heading');
  const year = document.getElementById('r2ryr');
  if (!panel || panel.hidden || !heading || heading.textContent !== 'AT18-04' || panel.getAttribute('aria-busy') !== 'false' || !year) return null;
  return {year: year.value, cruise: new URL(location.href).searchParams.get('cruise'), yearParam: new URL(location.href).searchParams.get('year'), copy: !!document.querySelector('#specs-dl button.rv-id-copy')};
})()`, 25000);
await installClipboard('ok');
const idCopy = await clickCopy('id');
await ev(`(() => {
  const writeText = (text) => { window.__copiedCruise = String(text); return Promise.resolve(); };
  try { Object.defineProperty(navigator, 'clipboard', {configurable:true, writable:true, value:{writeText}}); }
  catch (err) { navigator.clipboard.writeText = writeText; }
  const btn = document.querySelector('#rv-cruise-record [data-cruise-copy]');
  if (btn) btn.click();
})()`);
const cruiseCopy = await waitReady(`(() => {
  const note = (document.querySelector('#rv-cruise-record [data-cruise-note]') || {}).textContent || '';
  const url = window.__copiedCruise || '';
  if (!url || note !== 'Link copied.') return null;
  return url;
})()`, 8000);
let cruiseUrl = null;
try { cruiseUrl = new URL(String(cruiseCopy || '')); } catch (err) { cruiseUrl = null; }
await ev(`(() => { const year = document.getElementById('r2ryr'); if (year) { year.value = '2011'; year.dispatchEvent(new Event('input')); } })()`);
await sleep(400);
const filtered = await ev(`({year: document.getElementById('r2ryr') && document.getElementById('r2ryr').value, yearParam: new URL(location.href).searchParams.get('year'), cruise: new URL(location.href).searchParams.get('cruise'), id: new URL(location.href).searchParams.get('id')})`);
await ev(`history.back()`);
await sleep(500);
ok('V13 vessel ID copy leaves cruise Copy link, URL filters, and history intact',
  cruiseReady && cruiseReady.year === '2010' && cruiseReady.cruise === 'AT18-04' && cruiseReady.copy
  && idCopy.writes.slice(-1)[0] === 'MV-0112'
  && cruiseUrl && cruiseUrl.searchParams.get('id') === 'MV-0112' && cruiseUrl.searchParams.get('cruise') === 'AT18-04' && cruiseUrl.searchParams.get('year') === '2010'
  && filtered && filtered.id === 'MV-0112',
  {cruiseReady, idCopy, cruiseCopy, filtered});

t.close();
const fails = checks.filter(c => !c.pass);
console.log(JSON.stringify(fails, null, 1));
console.log('vessel_id_copy_test SUMMARY: ' + (checks.length - fails.length) + '/' + checks.length + ' passed' + (fails.length ? '; FAILED: ' + fails.map(c => c.name).join(' | ') : ''));
process.exit(fails.length ? 1 : 0);
