/*
  A small, independent oracle for imported tracks in the fixed annual samples.
  No map, network, browser state or rendering dependencies. Use decoded JSON only.
  Inputs are distinct, prevalidated year packs. Real clients must also track source
  health, partial results, data quality, links, and evidence provenance.
*/
const coord = p => Array.isArray(p) && Number.isFinite(p[0]) &&
  Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;

export function checkBox(box) {
  if (!Array.isArray(box) || box.length !== 4) throw new RangeError('Expected W,S,E,N');
  const [w,s,e,n] = box;
  if (!coord([w,s]) || !coord([e,n]) || s >= n || w === e || (w === 180 && e === -180))
    throw new RangeError('Invalid geographic bounds');
  return box;
}

export function validDay(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const t = Date.parse(iso + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === iso;
}

export function dateRange(text) {
  // The archives may append a title. Do not parse arbitrary numbers in that title.
  const m = /^(\d{4}-\d\d-\d\d)\s+to\s+(\d{4}-\d\d-\d\d)(?=\s|$)/.exec(text || '');
  return m && validDay(m[1]) && validDay(m[2]) && m[1] <= m[2] ? [m[1],m[2]] : null;
}

function clipped(x,y,u,v,w,s,e,n) {
  if (Math.max(x,u)<w || Math.min(x,u)>e || Math.max(y,v)<s || Math.min(y,v)>n) return false;
  let lo = 0, hi = 1;
  for (const [p,d] of [[x-u,x-w],[u-x,e-x],[y-v,y-s],[v-y,n-y]]) {
    if (p === 0) { if (d < 0) return false; continue; }
    if (p < 0) lo = Math.max(lo,d/p);
    else hi = Math.min(hi,d/p);
    if (lo > hi) return false;
  }
  return true;
}

// Report evidence strength for a candidate, never a verified sample or entry time.
// Treat ±180 as the same meridian. Each segment shifts as a pair. Split source
// parts and invalid positions break continuity. A raw jump >180 is ambiguous
// without a continuity guarantee. Feed pre-split data or explicitly opt in.
export function assessGeometry(g,box,{continuousSeam=false}={}) {
  const [w,s,e,n] = checkBox(box);
  const east = w > e ? e+360 : e;
  const parts = g?.type === 'LineString' ? [g.coordinates] :
    g?.type === 'MultiLineString' ? g.coordinates : [];
  let rank = 0;
  if (!Array.isArray(parts)) return null;
  for (const line of parts) {
    if (!Array.isArray(line)) continue;
    for (let i=1; i<line.length; i++) {
      const a=line[i-1], b=line[i];
      if (!coord(a) || !coord(b)) continue;
      const [x,y]=a, [u,v]=b;
      if (Math.max(y,v)<s || Math.min(y,v)>n) continue;
      let dx=u-x;
      if (Math.abs(dx)>180) {
        if (!continuousSeam) continue;
        dx += dx>0 ? -360 : 360;
      }
      // Classify ordinary segments and vertices ahead of sparse connectors.
      for (const shift of [0,360,-360]) {
        const left=x+shift, right=left+dx;
        if (!clipped(left,y,right,v,w,s,east,n)) continue;
        if ((left>=w && left<=east && y>=s && y<=n) ||
            (right>=w && right<=east && v>=s && v<=n)) return 'vertex';
        rank = Math.max(rank,Math.hypot(dx,v-y)>5 ? 1 : 2);
      }
    }
  }
  return [null,'sparse-segment','segment'][rank];
}

// Output contract for the regression harness. Only the normalized keys are scored.
// All dates are inclusive. A cruise overlap and a spatial hit may occur at different times.
export function search(query, packs) {
  const {box,start,end}=query;
  checkBox(box);
  if (!validDay(start) || !validDay(end) || start>end) throw new RangeError('Invalid interval');
  const years = new Set();
  const result = new Map();
  for (const pack of packs) {
    if (pack?.schema!=='rv-track-years/1' || !/^\d{4}$/.test(pack.year) ||
        !pack.vessels || typeof pack.vessels !== 'object') throw new Error('Invalid annual input');
    const year=String(pack.year);
    if (year<start.slice(0,4) || year>end.slice(0,4)) continue;
    years.add(year);
    for (const [vid,slices] of Object.entries(pack.vessels)) {
      if (!/^MV-\d{4}$/.test(vid)) throw new Error('Invalid vessel ID');
      for (const slice of [slices].flat()) {
        if (!Array.isArray(slice.features)) throw new Error('Invalid features');
        for (const f of slice.features) {
          const p=f.properties || {};
          const span=dateRange(p.dates);
          if (!span) throw new Error('Date needs review for '+vid+' / '+p.cruise_id);
          if (span[1]<start || span[0]>end) continue;
          const evidence=assessGeometry(f.geometry,box);
          if (!evidence) continue;
          if (!/^[A-Za-z0-9_-]{1,40}$/.test(p.cruise_id || '')) throw new Error('Unresolved ID');
          // In these fixtures each pair is unambiguous. Investigate collisions on new inputs.
          const key=vid+'/'+p.cruise_id;
          if (!result.has(key)) result.set(key,{key,evidence:[]});
          result.get(key).evidence.push({year,source:slice.source,span,evidence,
            partialTime:span[0]<start || span[1]>end,doi:p.doi || '',url:p.url || ''});
        }
      }
    }
  }
  for (let y=+start.slice(0,4);y<=+end.slice(0,4);y++)
    if (!years.has(String(y))) throw new Error('Missing annual input '+y);
  return [...result.values()].sort((a,b)=>a.key.localeCompare(b.key));
}
