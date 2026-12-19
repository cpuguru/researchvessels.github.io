/* Stage 4A cruise records for the published fleet. Detail parts load only when a record opens. */
(function () {
  const FLEET_IDS = [
    'MV-0051', 'MV-0052', 'MV-0110', 'MV-0112', 'MV-0113', 'MV-0152', 'MV-0177', 'MV-0215',
    'MV-0233', 'MV-0295', 'MV-0309', 'MV-0311', 'MV-0312', 'MV-0324', 'MV-0398', 'MV-0423',
    'MV-0497', 'MV-0523', 'MV-0524', 'MV-0527', 'MV-0560', 'MV-0600', 'MV-0611', 'MV-0620',
    'MV-0677', 'MV-0680', 'MV-0690', 'MV-0695', 'MV-0741', 'MV-0751', 'MV-0789', 'MV-0812',
    'MV-0817', 'MV-0874', 'MV-0889', 'MV-0890', 'MV-0893', 'MV-0894', 'MV-0913', 'MV-0923',
    'MV-0988', 'MV-1063', 'MV-1065', 'MV-1083', 'MV-1134', 'MV-1190', 'MV-1191', 'MV-1192',
    'MV-1193'
  ];
  const FLEET = new Set(FLEET_IDS);
  const ROOT_PATH = 'data/cruise_summaries/index.json';
  const DISCLAIMER = 'Best-effort summary drafted with AI from public archive records and checked automatically against cited sources, not independently verified by human reviewers. Please consult the linked archive records as the authoritative source.';
  const LIMITED_NOTICE = 'No public cruise narrative was found in the archives. The catalog details and R2R links are still available.';
  const STATUS_LABEL = {
    complete: 'Complete',
    summary_only: 'Summary only',
    limited_archive_record: 'Limited archive record'
  };
  const STATUS_CLASS = {
    complete: 'text-bg-success',
    summary_only: 'text-bg-secondary',
    limited_archive_record: 'text-bg-warning'
  };
  const CRUISE_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/;
  const RELEASE_RE = /^[a-f0-9]{16}$/;
  const PART_FILE_RE = /^[0-9]{4}\.json$/;
  const FACET_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
  const DOI_RE = /^10\.\d{4,9}\/\S+$/;
  const QUOTE_RE = /^\S+(?:[^\S\r\n]+\S+){4,29}$/;
  const PID_RE = /^[a-z0-9_]+#\d+$/;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const HTTP_HOSTS = new Set(['dla.whoi.edu', 'www.obsip.org', 'ds.iris.edu']);
  const HTTPS_SUFFIX = [
    'rvdata.us', 'doi.org', 'bco-dmo.org', 'marine-geo.org', 'usap-dc.org',
    'earthref.org', 'soest.hawaii.edu', 'www.nodc.noaa.gov', 'www.pmel.noaa.gov',
    'www.whoi.edu', 'www.ngdc.noaa.gov'
  ];
  const CLAIM_KEYS = {
    summary: ['cites', 'claim_id', 'decision', 'field', 'value'],
    possible: ['basis', 'cites', 'claim_id', 'decision', 'field', 'group', 'mapped_term', 'source_term'],
    dataset: ['cites', 'claim_id', 'decision', 'doi', 'field', 'label', 'url'],
    variable: ['cites', 'claim_id', 'dataset_url', 'decision', 'field', 'mapped_term', 'source_term'],
    activity: ['cites', 'claim_id', 'dataset_url', 'decision', 'evidence_level', 'field', 'group', 'mapped_term', 'source_term'],
    discipline: ['cites', 'claim_id', 'decision', 'field', 'mapped_term', 'source_term']
  };
  const PART_MAX = 4;
  const HEADING_ID = 'rv-cruise-heading';

  const stats = {rootFetches: 0, indexFetches: 0, partFetches: 0, sidecarFetches: 0};
  let rootDoc = null;
  let rootP = null;
  const indexDoc = new Map();
  const indexP = new Map();
  const partCache = new Map();
  const partInflight = new Map();

  let vesselId = '';
  let vesselName = '';
  let tracks = null;
  let mounted = false;
  let openId = '';
  let pushed = false;
  let token = 0;
  let sourceEl = null;
  let decorating = false;
  let decorateQueued = false;
  let hostBound = false;
  let shownDoi = '';

  function isPilot(id) {
    return FLEET.has(String(id || ''));
  }

  function isObj(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function keysOk(obj, allowed) {
    return Object.keys(obj).every(k => allowed.indexOf(k) !== -1);
  }

  function plain(s, max) {
    if (typeof s !== 'string') return '';
    const t = s.trim();
    if (!t || t.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(t)) return '';
    return t;
  }

  function validDate(s) {
    if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
    const y = +s.slice(0, 4);
    const m = +s.slice(5, 7);
    const d = +s.slice(8, 10);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function httpsHostOk(host) {
    if (host === 'api.nsf.gov' || host === 'cchdo.ucsd.edu') return true;
    return HTTPS_SUFFIX.some(s => host === s || host.endsWith('.' + s));
  }

  function allowArchiveUrl(raw) {
    if (typeof raw !== 'string') return '';
    const s = raw.trim();
    if (!s || s.length > 2048 || /[\s\\]/.test(s) || /vesselconnect/i.test(s)) return '';
    let u;
    try { u = new URL(s); } catch (err) { return ''; }
    if (u.username || u.password) return '';
    const host = u.hostname.toLowerCase();
    if (u.protocol === 'http:') {
      if (!HTTP_HOSTS.has(host)) return '';
      if (u.port && u.port !== '80') return '';
    } else if (u.protocol === 'https:') {
      if (!httpsHostOk(host) && !HTTP_HOSTS.has(host)) return '';
      if (u.port && u.port !== '443') return '';
    } else {
      return '';
    }
    if (u.pathname === '/search' || u.pathname === '/search/') return '';
    u.hash = '';
    const out = u.toString();
    const safe = window.RV && RV.safeUrl;
    if (typeof safe === 'function' && !safe(out)) return '';
    return out;
  }

  function doiHref(d) {
    const fn = window.RV && RV.doiHref;
    if (typeof fn === 'function') return fn(d) || '';
    const s = d == null ? '' : String(d).trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    if (!DOI_RE.test(s)) return '';
    return 'https://doi.org/' + s.split('/').map(encodeURIComponent).join('/').replace(/^10%2E/, '10.');
  }

  function recordHref(id, cruiseId) {
    if (!isPilot(id) || !CRUISE_ID.test(String(cruiseId || ''))) return '';
    return 'vessel.html?id=' + encodeURIComponent(id) + '&cruise=' + encodeURIComponent(cruiseId) + '#cruises';
  }

  function partPath(release, id, partFile) {
    if (!RELEASE_RE.test(release) || !isPilot(id) || !PART_FILE_RE.test(partFile)) return '';
    return 'data/cruise_summaries/' + release + '/' + id + '/' + partFile;
  }

  function padPart(n) {
    const s = String(n);
    return (s.length >= 4 ? s : ('0000' + s).slice(-4)) + '.json';
  }

  function uniqueStrings(list, re) {
    if (!Array.isArray(list)) return null;
    const out = [];
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (typeof s !== 'string' || (re && !re.test(s)) || seen.has(s)) return null;
      seen.add(s);
      out.push(s);
    }
    return out;
  }

  function validateDirectory(doc) {
    if (!isObj(doc) || doc.schema !== 'rv-cruise-directory/1') return null;
    if (!RELEASE_RE.test(doc.release) || !validDate(doc.as_of)) return null;
    if (!plain(doc.release_label, 80)) return null;
    if (!keysOk(doc, ['schema', 'release', 'release_label', 'as_of', 'vessels'])) return null;
    if (!Array.isArray(doc.vessels)) return null;
    const vessels = new Map();
    for (let i = 0; i < doc.vessels.length; i++) {
      const v = doc.vessels[i];
      if (!isObj(v) || !keysOk(v, ['vessel_id', 'vessel_name', 'cruise_count', 'limited_ids'])) return null;
      if (!/^MV-\d{4}$/.test(v.vessel_id) || vessels.has(v.vessel_id) || !isPilot(v.vessel_id)) return null;
      if (!plain(v.vessel_name, 120)) return null;
      if (!Number.isInteger(v.cruise_count) || v.cruise_count < 0 || v.cruise_count > 5000) return null;
      const limited = uniqueStrings(v.limited_ids, CRUISE_ID);
      if (!limited) return null;
      vessels.set(v.vessel_id, {
        vessel_id: v.vessel_id,
        vessel_name: v.vessel_name.trim(),
        cruise_count: v.cruise_count,
        limited_ids: limited
      });
    }
    if (vessels.size !== FLEET_IDS.length) return null;
    for (let i = 0; i < FLEET_IDS.length; i++) if (!vessels.has(FLEET_IDS[i])) return null;
    return {
      schema: doc.schema,
      release: doc.release,
      release_label: doc.release_label.trim(),
      as_of: doc.as_of,
      vessels: vessels
    };
  }

  function validateIndex(doc, expect) {
    expect = expect || {};
    if (!isObj(doc) || doc.schema !== 'rv-cruise-index/1') return null;
    if (!RELEASE_RE.test(doc.release) || !validDate(doc.as_of)) return null;
    if (!isPilot(doc.vessel_id) || !plain(doc.vessel_name, 120)) return null;
    if (doc.facet_version !== 1) return null;
    if (!keysOk(doc, ['schema', 'release', 'as_of', 'vessel_id', 'vessel_name', 'facet_version', 'rows'])) return null;
    if (expect.vesselId && doc.vessel_id !== expect.vesselId) return null;
    if (expect.release && doc.release !== expect.release) return null;
    if (!Array.isArray(doc.rows) || !doc.rows.length) return null;
    const byId = new Map();
    const rows = [];
    for (let i = 0; i < doc.rows.length; i++) {
      const r = doc.rows[i];
      if (!isObj(r) || !keysOk(r, ['cruise_id', 'status', 'part', 'part_file', 'fileset_count', 'cited_dataset_count', 'archives', 'instruments', 'f'])) return null;
      if (!Number.isInteger(r.f) || r.f < 0 || r.f > 2147483647) return null;
      if (!CRUISE_ID.test(r.cruise_id) || byId.has(r.cruise_id)) return null;
      if (!STATUS_LABEL[r.status]) return null;
      if (!Number.isInteger(r.part) || r.part < 1 || r.part > 999) return null;
      if (r.part_file !== padPart(r.part)) return null;
      if (!Number.isInteger(r.fileset_count) || r.fileset_count < 0) return null;
      if (!Number.isInteger(r.cited_dataset_count) || r.cited_dataset_count < 0) return null;
      const archives = uniqueStrings(r.archives, FACET_RE);
      const instruments = uniqueStrings(r.instruments, FACET_RE);
      if (!archives || !instruments) return null;
      const row = {
        cruise_id: r.cruise_id,
        status: r.status,
        part: r.part,
        part_file: r.part_file,
        fileset_count: r.fileset_count,
        cited_dataset_count: r.cited_dataset_count,
        archives: archives,
        instruments: instruments,
        f: r.f
      };
      byId.set(row.cruise_id, row);
      rows.push(row);
    }
    return {
      schema: doc.schema,
      release: doc.release,
      as_of: doc.as_of,
      vessel_id: doc.vessel_id,
      vessel_name: doc.vessel_name.trim(),
      rows: rows,
      byId: byId
    };
  }

  function normalizeCites(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const groups = [];
    const byUrl = new Map();
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!isObj(c) || !keysOk(c, ['pid', 'quote', 'url'])) return null;
      if (typeof c.pid !== 'string' || !PID_RE.test(c.pid)) return null;
      if (typeof c.quote !== 'string' || !QUOTE_RE.test(c.quote)) return null;
      const url = allowArchiveUrl(c.url);
      if (!url) continue;
      let g = byUrl.get(url);
      if (!g) {
        g = {url: url, n: groups.length + 1, items: []};
        byUrl.set(url, g);
        groups.push(g);
      }
      g.items.push({quote: c.quote, pid: c.pid});
    }
    return groups.length ? groups : null;
  }

  function normalizeClaim(raw) {
    if (!isObj(raw) || raw.decision !== 'kept') return null;
    const field = raw.field;
    const allowed = CLAIM_KEYS[field];
    if (!allowed || !keysOk(raw, allowed)) return null;
    if (typeof raw.claim_id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/.test(raw.claim_id)) return null;
    const groups = normalizeCites(raw.cites);
    if (!groups) return null;
    const claim = {claim_id: raw.claim_id, field: field, groups: groups};
    if (field === 'summary') {
      const value = plain(raw.value, 2500);
      if (!value) return null;
      claim.value = value;
      return claim;
    }
    if (field === 'possible') {
      const term = plain(raw.mapped_term, 300);
      const source = plain(raw.source_term, 300);
      if (!term || !source) return null;
      if (raw.basis !== 'title only' && raw.basis !== 'plan only' && raw.basis !== 'equipment list') return null;
      if (raw.group != null && !plain(raw.group, 80)) return null;
      claim.mapped_term = term;
      claim.source_term = source;
      claim.basis = raw.basis;
      if (raw.group) claim.group = raw.group.trim();
      return claim;
    }
    if (field === 'dataset') {
      const label = plain(raw.label, 800);
      const url = allowArchiveUrl(raw.url);
      if (!label || !url) return null;
      claim.label = label;
      claim.url = url;
      if (raw.doi != null && raw.doi !== '') {
        if (typeof raw.doi !== 'string' || !DOI_RE.test(raw.doi.trim())) return null;
        claim.doi = raw.doi.trim();
      }
      return claim;
    }
    if (field === 'variable' || field === 'activity' || field === 'discipline') {
      const term = plain(raw.mapped_term, 300);
      const source = plain(raw.source_term, 300);
      if (!term || !source) return null;
      claim.mapped_term = term;
      claim.source_term = source;
      if (field === 'activity') {
        if (raw.evidence_level !== 'archived dataset' && raw.evidence_level !== 'documented') return null;
        if (!plain(raw.group, 80)) return null;
        claim.evidence_level = raw.evidence_level;
        claim.group = raw.group.trim();
        if (raw.dataset_url != null && raw.dataset_url !== '') {
          const url = allowArchiveUrl(raw.dataset_url);
          if (!url) return null;
          claim.dataset_url = url;
        }
      }
      if (field === 'variable') {
        const url = allowArchiveUrl(raw.dataset_url);
        if (!url) return null;
        claim.dataset_url = url;
      }
      return claim;
    }
    return null;
  }

  function normalizeArchived(list) {
    if (!Array.isArray(list)) return null;
    const out = [];
    const seen = new Set();
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      if (!isObj(d) || d.decision !== 'kept') return null;
      if (!keysOk(d, ['decision', 'doi', 'label', 'passage_ids', 'url'])) return null;
      if (typeof d.doi !== 'string' || !DOI_RE.test(d.doi.trim()) || seen.has(d.doi.trim().toLowerCase())) return null;
      const url = allowArchiveUrl(d.url);
      if (!url || url.indexOf('https://doi.org/') !== 0) return null;
      const label = typeof d.label === 'string' ? d.label.trim() : '';
      if (label.length > 300) return null;
      if (!Array.isArray(d.passage_ids) || !d.passage_ids.length || d.passage_ids.length > 20) return null;
      const pids = [];
      for (let j = 0; j < d.passage_ids.length; j++) {
        if (typeof d.passage_ids[j] !== 'string' || !PID_RE.test(d.passage_ids[j])) return null;
        pids.push(d.passage_ids[j]);
      }
      seen.add(d.doi.trim().toLowerCase());
      out.push({doi: d.doi.trim(), url: url, label: label, passage_ids: pids});
    }
    return out;
  }

  function normalizeCruise(raw) {
    if (!isObj(raw)) return null;
    const cruiseKeys = ['archived_datasets', 'arrive_date', 'arrive_port', 'claims', 'cruise_doi', 'cruise_id', 'cruise_name', 'depart_date', 'depart_port', 'display_label', 'operator', 'status'];
    if (!keysOk(raw, cruiseKeys)) return null;
    if (!CRUISE_ID.test(raw.cruise_id) || !STATUS_LABEL[raw.status]) return null;
    if (raw.display_label !== STATUS_LABEL[raw.status]) return null;
    if (!validDate(raw.depart_date) || !validDate(raw.arrive_date)) return null;
    if (!plain(raw.depart_port, 160) || !plain(raw.arrive_port, 160) || !plain(raw.operator, 200)) return null;
    if (raw.cruise_name != null && raw.cruise_name !== '' && !plain(raw.cruise_name, 400)) return null;
    let cruiseDoi = '';
    if (raw.cruise_doi == null || raw.cruise_doi === '') cruiseDoi = '';
    else if (typeof raw.cruise_doi !== 'string' || !DOI_RE.test(raw.cruise_doi.trim())) return null;
    else cruiseDoi = raw.cruise_doi.trim();
    if (!Array.isArray(raw.claims)) return null;
    const claims = [];
    for (let i = 0; i < raw.claims.length; i++) {
      const claim = normalizeClaim(raw.claims[i]);
      if (!claim) return null;
      claims.push(claim);
    }
    const archived = normalizeArchived(raw.archived_datasets);
    if (!archived) return null;
    if (raw.status === 'limited_archive_record' && claims.length) return null;
    if (raw.status !== 'limited_archive_record' && !claims.length) return null;
    let cited = 0;
    for (let i = 0; i < claims.length; i++) if (claims[i].field === 'dataset') cited++;
    return {
      cruise_id: raw.cruise_id,
      status: raw.status,
      display_label: raw.display_label,
      cruise_name: raw.cruise_name ? raw.cruise_name.trim() : '',
      cruise_doi: cruiseDoi,
      operator: raw.operator.trim(),
      depart_date: raw.depart_date,
      depart_port: raw.depart_port.trim(),
      arrive_date: raw.arrive_date,
      arrive_port: raw.arrive_port.trim(),
      claims: claims,
      archived: archived,
      citedCount: cited
    };
  }

  function validatePart(doc, expect) {
    expect = expect || {};
    if (!isObj(doc) || doc.schema !== 'rv-cruise-summaries/1') return null;
    if (!RELEASE_RE.test(doc.release) || !validDate(doc.as_of) || !isPilot(doc.vessel_id)) return null;
    if (!keysOk(doc, ['schema', 'vessel_id', 'release', 'as_of', 'part', 'cruises'])) return null;
    if (!Number.isInteger(doc.part) || doc.part < 1 || doc.part > 999) return null;
    if (expect.vesselId && doc.vessel_id !== expect.vesselId) return null;
    if (expect.release && doc.release !== expect.release) return null;
    if (expect.part && doc.part !== expect.part) return null;
    if (!Array.isArray(doc.cruises) || !doc.cruises.length || doc.cruises.length > 20) return null;
    const byId = new Map();
    const cruises = [];
    for (let i = 0; i < doc.cruises.length; i++) {
      const cruise = normalizeCruise(doc.cruises[i]);
      if (!cruise || byId.has(cruise.cruise_id)) return null;
      if (expect.rows && typeof expect.rows.get === 'function') {
        const row = expect.rows.get(cruise.cruise_id);
        if (!row || row.part !== doc.part || row.status !== cruise.status) return null;
        if (row.fileset_count !== cruise.archived.length || row.cited_dataset_count !== cruise.citedCount) return null;
      }
      byId.set(cruise.cruise_id, cruise);
      cruises.push(cruise);
    }
    return {
      schema: doc.schema,
      vessel_id: doc.vessel_id,
      release: doc.release,
      as_of: doc.as_of,
      part: doc.part,
      cruises: cruises,
      byId: byId
    };
  }

  function scheduleCruiseId(entry) {
    if (!isObj(entry) || entry.entry_kind !== 'cruise') return '';
    if (typeof entry.r2r_cruise_id === 'string' && entry.r2r_cruise_id) {
      return CRUISE_ID.test(entry.r2r_cruise_id) ? entry.r2r_cruise_id : '';
    }
    if (typeof entry.cruise_id === 'string' && entry.cruise_id) {
      return CRUISE_ID.test(entry.cruise_id) ? entry.cruise_id : '';
    }
    if (typeof entry.id === 'string' && entry.id.indexOf('r2r:') === 0) {
      const rest = entry.id.slice(4);
      return CRUISE_ID.test(rest) ? rest : '';
    }
    return '';
  }

  function scheduleMatch(id, entry, index) {
    if (!isPilot(id) || !index || !index.byId) return false;
    const cid = scheduleCruiseId(entry);
    return !!(cid && index.byId.has(cid));
  }

  function fetchJson(url, opt) {
    const init = {credentials: 'same-origin'};
    if (opt && opt.fresh) init.cache = 'no-store';
    return fetch(url, init).then(res => {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    });
  }

  function loadRoot(force) {
    if (force) { rootDoc = null; rootP = null; }
    if (rootDoc) return Promise.resolve(rootDoc);
    if (rootP) return rootP;
    stats.rootFetches += 1;
    const p = fetchJson(ROOT_PATH, {fresh: !!force}).then(doc => {
      const parsed = validateDirectory(doc);
      if (!parsed) throw new Error('directory');
      if (rootP === p) rootDoc = parsed;
      return parsed;
    }).catch(err => {
      if (rootP === p) { rootP = null; rootDoc = null; }
      throw err;
    });
    rootP = p;
    return p;
  }

  function limitedAgree(entry, index) {
    const got = [];
    index.rows.forEach(r => { if (r.status === 'limited_archive_record') got.push(r.cruise_id); });
    if (got.length !== entry.limited_ids.length) return false;
    const set = new Set(got);
    return entry.limited_ids.every(id => set.has(id));
  }

  function loadIndex(id, force) {
    if (!isPilot(id)) return Promise.resolve(null);
    /* Drop a cached document on refresh, but keep an in-flight request. A second
       caller (the schedule card, a popup) must share that attempt. Discarding it
       used to start a new fetch that could succeed while the open panel was still
       treating the directory as unavailable. */
    if (force) indexDoc.delete(id);
    else if (indexDoc.has(id)) return Promise.resolve(indexDoc.get(id));
    if (indexP.has(id)) return indexP.get(id);
    const p = loadRoot(!!force).then(root => {
      const entry = root && root.vessels.get(id);
      if (!entry) throw new Error('vessel');
      const url = 'data/cruise_summaries/' + root.release + '/' + id + '/index.json';
      if (!RELEASE_RE.test(root.release)) throw new Error('release');
      stats.indexFetches += 1;
      return fetchJson(url, {fresh: !!force}).then(doc => {
        const parsed = validateIndex(doc, {vesselId: id, release: root.release});
        if (!parsed || !limitedAgree(entry, parsed) || parsed.rows.length !== entry.cruise_count) throw new Error('index');
        if (indexP.get(id) === p) {
          indexDoc.set(id, parsed);
          indexP.delete(id);
        }
        return parsed;
      });
    }).catch(err => {
      if (indexP.get(id) === p) { indexP.delete(id); indexDoc.delete(id); }
      throw err;
    });
    indexP.set(id, p);
    return p;
  }

  function ensureIndex(id) {
    if (!isPilot(id)) return Promise.resolve(null);
    return loadIndex(id, false).catch(() => loadIndex(id, true)).catch(() => null);
  }

  /* One automatic retry. A rejection means the directory or vessel index never loaded. */
  function indexAttempt(id, force) {
    if (!isPilot(id)) return Promise.resolve(null);
    const first = force ? loadIndex(id, true) : loadIndex(id, false);
    return first.catch(() => loadIndex(id, true));
  }

  function rememberPart(key, value) {
    if (partCache.has(key)) partCache.delete(key);
    partCache.set(key, value);
    while (partCache.size > PART_MAX) partCache.delete(partCache.keys().next().value);
  }

  function fetchPartOnce(index, row, opt) {
    const path = partPath(index.release, index.vessel_id, row.part_file);
    if (!path) return Promise.reject(new Error('path'));
    const key = index.release + '|' + index.vessel_id + '|' + row.part_file;
    const fresh = !!(opt && opt.fresh);
    if (!fresh && partCache.has(key)) {
      const hit = partCache.get(key);
      partCache.delete(key);
      partCache.set(key, hit);
      return Promise.resolve(hit);
    }
    if (!fresh && partInflight.has(key)) return partInflight.get(key);
    if (fresh) partCache.delete(key);
    stats.partFetches += 1;
    const p = fetchJson(path, {fresh: fresh}).then(doc => {
      const parsed = validatePart(doc, {
        vesselId: index.vessel_id,
        release: index.release,
        part: row.part,
        rows: index.byId
      });
      if (!parsed) throw new Error('part');
      if (partInflight.get(key) === p) {
        partInflight.delete(key);
        rememberPart(key, parsed);
      }
      return parsed;
    }).catch(err => {
      if (partInflight.get(key) === p) partInflight.delete(key);
      throw err;
    });
    partInflight.set(key, p);
    return p;
  }

  function loadPart(id, row, opt) {
    const force = !!(opt && opt.force);
    const start = force ? loadIndex(id, true) : ensureIndex(id);
    return start.then(index => {
      if (!index) throw new Error('index');
      const current = index.byId.get(row.cruise_id);
      if (!current) throw new Error('missing');
      return fetchPartOnce(index, current, {fresh: force});
    }).catch(() => loadIndex(id, true).then(index => {
      if (!index) throw new Error('index');
      const current = index.byId.get(row.cruise_id);
      if (!current) throw new Error('missing');
      return fetchPartOnce(index, current, {fresh: true});
    }));
  }

  function summaryHref(id, cruiseId) {
    const cid = String(cruiseId || '');
    if (!isPilot(id) || !CRUISE_ID.test(cid)) return Promise.resolve('');
    return ensureIndex(id).then(index => {
      if (!index || !index.byId.has(cid)) return '';
      return recordHref(id, cid);
    }).catch(() => '');
  }

  function rowFor(id, cruiseId) {
    const cid = String(cruiseId || '');
    if (!isPilot(id) || !CRUISE_ID.test(cid)) return Promise.resolve(null);
    return ensureIndex(id).then(index => (index && index.byId.get(cid)) || null).catch(() => null);
  }

  function h(tag, attrs) {
    const fn = window.RV && RV.h;
    if (typeof fn !== 'function') throw new Error('missing builder');
    const kids = Array.prototype.slice.call(arguments, 2);
    return fn(tag, attrs || {}, kids);
  }

  function cssEscape(s) {
    if (window.CSS && typeof CSS.escape === 'function') return CSS.escape(s);
    return String(s).replace(/[^A-Za-z0-9_-]/g, '');
  }

  function sourceName(url) {
    let host = '';
    try { host = new URL(url).hostname.toLowerCase(); } catch (err) { return 'Archive record'; }
    if (host === 'doi.org' || host.endsWith('.doi.org')) return 'DOI record';
    if (host === 'rvdata.us' || host.endsWith('.rvdata.us')) return 'Rolling Deck to Repository (R2R)';
    if (host === 'api.nsf.gov') return 'NSF';
    if (host === 'cchdo.ucsd.edu') return 'CCHDO';
    if (host === 'dla.whoi.edu') return 'WHOI Data Library and Archives';
    if (host === 'www.obsip.org' || host === 'ds.iris.edu' || host.endsWith('.iris.edu')) return 'IRIS / OBSIP';
    if (host === 'bco-dmo.org' || host.endsWith('.bco-dmo.org')) return 'BCO-DMO';
    if (host === 'marine-geo.org' || host.endsWith('.marine-geo.org')) return 'Marine Geoscience Data System';
    return 'Archive record';
  }

  function citeAnchor(g) {
    return h('a', {href: g.url, 'aria-label': 'Source ' + g.n + ', ' + sourceName(g.url)}, '[' + g.n + ']');
  }

  function sourcesDetails(groups, asOf) {
    if (!groups || !groups.length) return null;
    const list = h('ol', {class: 'mb-0'});
    groups.forEach(g => {
      const li = h('li', {class: 'mb-2'});
      li.append(h('div', {}, h('a', {href: g.url}, sourceName(g.url))));
      g.items.forEach(item => {
        li.append(h('blockquote', {class: 'small mb-1 mt-1'}, item.quote));
        li.append(h('div', {class: 'small text-body-secondary'}, 'Passage ID: ' + item.pid));
      });
      list.append(li);
    });
    return h('details', {class: 'mb-3'},
      h('summary', {}, 'Sources and passages'),
      asOf ? h('p', {class: 'small text-body-secondary mt-2 mb-2'}, 'As of ' + asOf + '.') : null,
      list);
  }

  function claimBlock(claim, asOf) {
    const text = claimText(claim);
    if (!text) return null;
    const p = h('p', {class: 'mb-2'});
    p.append(document.createTextNode(text));
    claim.groups.forEach(g => {
      p.append(document.createTextNode(' '));
      p.append(citeAnchor(g));
    });
    const wrap = h('div', {class: 'rv-cruise-claim'});
    wrap.append(p);
    const details = sourcesDetails(claim.groups, asOf);
    if (details) wrap.append(details);
    return wrap;
  }

  function claimText(claim) {
    if (claim.field === 'summary') return claim.value;
    if (claim.field === 'possible') {
      if (claim.basis === 'plan only') return 'Possible topic from the plan, not a confirmed measurement: ' + claim.mapped_term + '.';
      if (claim.basis === 'equipment list') return 'Possible topic from the equipment list, not a confirmed measurement: ' + claim.mapped_term + '.';
      return 'Possible topic from the title: ' + claim.mapped_term + '.';
    }
    if (claim.field === 'activity') {
      const basis = claim.evidence_level === 'archived dataset'
        ? ' Basis: an archived dataset record, not a confirmed measurement.'
        : ' Basis: the cited archive record, not a new measurement.';
      return 'Activity: ' + claim.mapped_term + '.' + basis;
    }
    if (claim.field === 'variable') return 'Variable named in the archive: ' + claim.mapped_term + '. This is source wording, not a confirmed measurement.';
    if (claim.field === 'discipline') return 'Discipline: ' + claim.mapped_term + '.';
    return '';
  }

  function sectionOf(title, claims, asOf) {
    const blocks = [];
    claims.forEach(c => {
      const b = claimBlock(c, asOf);
      if (b) blocks.push(b);
    });
    if (!blocks.length) return null;
    return h('section', {class: 'mb-3'}, h('h4', {class: 'h6'}, title), blocks);
  }

  function splitLabel(label) {
    const s = String(label || '').trim();
    if (!s) return {instrument: 'Instrument not listed', model: ''};
    const pipe = s.indexOf(' | ');
    if (pipe >= 0) {
      return {
        instrument: s.slice(0, pipe).trim() || 'Instrument not listed',
        model: s.slice(pipe + 3).trim()
      };
    }
    const comma = s.indexOf(', ');
    if (comma >= 0) {
      return {
        instrument: s.slice(0, comma).trim() || 'Instrument not listed',
        model: s.slice(comma + 2).trim()
      };
    }
    return {instrument: s, model: ''};
  }

  function archivedBlock(cruise, overlap, asOf, r2rHref) {
    if (!cruise.archived.length) return null;
    const tree = new Map();
    cruise.archived.forEach(d => {
      const parts = splitLabel(d.label);
      const model = parts.model || 'Model not listed';
      if (!tree.has(parts.instrument)) tree.set(parts.instrument, new Map());
      const models = tree.get(parts.instrument);
      if (!models.has(model)) models.set(model, []);
      models.get(model).push(d);
    });
    const body = [h('p', {class: 'small text-body-secondary mt-2'}, 'An archive record does not guarantee a downloadable file.')];
    const meta = h('p', {class: 'small mb-3'});
    if (r2rHref) meta.append(h('a', {href: r2rHref}, 'R2R cruise page'));
    if (asOf) meta.append(document.createTextNode((r2rHref ? ' ' : '') + 'As of ' + asOf + '.'));
    body.push(meta);
    Array.from(tree.keys()).sort((a, b) => a.localeCompare(b)).forEach(inst => {
      const sec = h('section', {class: 'mb-3'});
      sec.append(h('h4', {class: 'h6 mb-2'}, inst));
      const models = tree.get(inst);
      Array.from(models.keys()).sort((a, b) => a.localeCompare(b)).forEach(model => {
        const block = h('div', {class: 'mb-2'});
        block.append(h('h5', {class: 'h6 fw-normal text-body-secondary'}, model));
        const ul = h('ul', {class: 'mb-0'});
        models.get(model).slice().sort((a, b) => a.doi.localeCompare(b.doi)).forEach(d => {
          const li = h('li', {class: 'mb-2'});
          li.append(h('div', {}, d.label || 'Instrument not listed'));
          const doi = doiHref(d.doi);
          if (doi) li.append(h('div', {}, h('a', {href: doi}, d.doi)));
          li.append(h('div', {class: 'small text-body-secondary'}, 'Passage IDs: ' + d.passage_ids.join(', ')));
          overlap.forEach(c => {
            if (c.doi && c.doi.toLowerCase() === d.doi.toLowerCase()) {
              const details = sourcesDetails(c.groups, asOf);
              if (details) li.append(details);
            }
          });
          ul.append(li);
        });
        block.append(ul);
        sec.append(block);
      });
      body.push(sec);
    });
    const n = cruise.archived.length;
    return h('details', {class: 'rv-archived mb-3'},
      h('summary', {}, 'Archived datasets (' + n + ')'),
      body);
  }

  function metaRow(term, value) {
    if (!value) return null;
    return [h('dt', {}, term), h('dd', {}, value)];
  }

  function catalogType(id, cruiseId) {
    const fn = window.RV && RV.r2rFor;
    if (typeof fn !== 'function') return '';
    const R = fn(id);
    if (!R || !Array.isArray(R.cr)) return '';
    let row = null;
    for (let i = 0; i < R.cr.length; i++) {
      if (String(R.cr[i].id) === cruiseId) { row = R.cr[i]; break; }
    }
    if (!row || !row.type) return '';
    const T = (window.RV_R2R && RV_R2R.cruiseTypes) || {};
    return String(T[row.type] || row.type).replace(/^Operational:\s*/, '');
  }

  function r2rHref(cruiseId) {
    const fn = window.RV && RV.r2rCruiseHref;
    return typeof fn === 'function' ? (fn(cruiseId) || '') : '';
  }

  function anchorLabel(a) {
    const clone = a.cloneNode(true);
    clone.querySelectorAll('.rv-newtab-sr').forEach(n => n.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function catalogLinks(cruise) {
    const tr = document.querySelector('#r2r-cr tr[data-cid="' + cssEscape(cruise.cruise_id) + '"]');
    if (!tr) return null;
    const doi = cruise.cruise_doi ? doiHref(cruise.cruise_doi) : '';
    const record = r2rHref(cruise.cruise_id);
    const seen = new Set();
    const items = [];
    tr.querySelectorAll('a[href]').forEach(a => {
      if (a.hasAttribute('data-cruise-open')) return;
      const text = anchorLabel(a);
      if (!text || text === cruise.cruise_id) return;
      const href = window.RV && RV.safeUrl ? RV.safeUrl(a.getAttribute('href')) : '';
      if (!href || seen.has(href) || href === record) return;
      if (doi && href === doi) return;
      seen.add(href);
      items.push(h('li', {}, h('a', {href: href}, text)));
    });
    if (!items.length) return null;
    return h('div', {class: 'mb-3', 'data-catalog-links': '1'}, h('h4', {class: 'h6'}, 'Catalog links'), h('ul', {class: 'mb-0'}, items));
  }

  function disclaimer() {
    return h('p', {class: 'rv-cruise-disclaimer mb-0 mt-3'}, DISCLAIMER);
  }

  function statusBadge(status) {
    const label = STATUS_LABEL[status];
    if (!label) return null;
    return h('span', {class: 'badge ' + (STATUS_CLASS[status] || 'text-bg-secondary'), 'data-cruise-badge': status}, label);
  }

  function toolbar() {
    return h('div', {class: 'd-flex flex-wrap gap-2 mb-3'},
      h('button', {type: 'button', class: 'btn btn-outline-secondary rv-cruise-btn', 'data-cruise-back': '1'}, 'Back to cruise list'),
      h('button', {type: 'button', class: 'btn btn-outline-primary rv-cruise-btn', 'data-cruise-map': '1'}, 'Show on map'),
      h('button', {type: 'button', class: 'btn btn-outline-secondary rv-cruise-btn', 'data-cruise-copy': '1'}, 'Copy link'),
      h('button', {type: 'button', class: 'btn btn-outline-secondary rv-cruise-btn', 'data-cruise-close': '1'}, 'Close'));
  }

  function renderCruise(cruise, part) {
    const body = document.getElementById('rv-cruise-record-body');
    const panel = document.getElementById('rv-cruise-record');
    if (!body || !panel) return;
    shownDoi = cruise.cruise_doi || '';
    const asOf = part.as_of;
    const page = 'vessels/' + encodeURIComponent(vesselId) + '.html';
    const bits = [
      h('p', {class: 'rv-kicker mb-1'}, h('a', {href: page}, vesselName || vesselId)),
      h('h3', {id: HEADING_ID, tabindex: '-1', class: 'h5 mb-2'}, cruise.cruise_id),
      h('p', {class: 'mb-3'}, statusBadge(cruise.status))
    ];
    const dl = h('dl', {class: 'rv-cruise-meta'});
    const dates = cruise.depart_date + ' to ' + cruise.arrive_date;
    const route = cruise.depart_port + ' to ' + cruise.arrive_port;
    const doi = cruise.cruise_doi ? doiHref(cruise.cruise_doi) : '';
    const record = r2rHref(cruise.cruise_id);
    [
      metaRow('Dates', dates),
      metaRow('Vessel', vesselId),
      metaRow('Route', route),
      metaRow('Type', catalogType(vesselId, cruise.cruise_id)),
      metaRow('Cruise name', cruise.cruise_name),
      metaRow('Operator', cruise.operator),
      doi ? metaRow('Cruise DOI', h('a', {href: doi}, cruise.cruise_doi)) : null,
      record ? metaRow('R2R record', h('a', {href: record}, 'R2R cruise page')) : null
    ].forEach(row => { if (row) dl.append(row[0], row[1]); });
    bits.push(dl);
    if (cruise.status === 'limited_archive_record') {
      bits.push(h('p', {class: 'alert alert-secondary', role: 'note'}, LIMITED_NOTICE));
    }
    const summaries = cruise.claims.filter(c => c.field === 'summary');
    const possibles = cruise.claims.filter(c => c.field === 'possible');
    const activities = cruise.claims.filter(c => c.field === 'activity');
    const variables = cruise.claims.filter(c => c.field === 'variable');
    const disciplines = cruise.claims.filter(c => c.field === 'discipline');
    const datasets = cruise.claims.filter(c => c.field === 'dataset');
    const archivedDois = new Set(cruise.archived.map(d => d.doi.toLowerCase()));
    const cited = datasets.filter(d => !(d.doi && archivedDois.has(d.doi.toLowerCase())));
    const overlap = datasets.filter(d => d.doi && archivedDois.has(d.doi.toLowerCase()));
    const summaryNodes = summaries.map(c => claimBlock(c, asOf)).filter(Boolean);
    if (summaryNodes.length) bits.push(h('section', {class: 'mb-2'}, summaryNodes));
    [sectionOf('Possible topics', possibles, asOf),
      sectionOf('Activities', activities, asOf),
      sectionOf('Variables', variables, asOf),
      sectionOf('Disciplines', disciplines, asOf)].forEach(n => { if (n) bits.push(n); });
    if (cited.length) {
      const box = h('section', {class: 'mb-3'}, h('h4', {class: 'h6'}, 'Cited datasets'));
      cited.forEach(c => {
        const card = h('div', {class: 'mb-3'});
        card.append(h('div', {}, c.label));
        if (c.doi) {
          const href = doiHref(c.doi);
          if (href) card.append(h('div', {}, h('a', {href: href}, c.doi)));
        }
        if (c.url) card.append(h('div', {}, h('a', {href: c.url}, 'Archive record')));
        const details = sourcesDetails(c.groups, asOf);
        if (details) card.append(details);
        box.append(card);
      });
      bits.push(box);
    }
    const archived = archivedBlock(cruise, overlap, asOf, record);
    if (archived) bits.push(archived);
    const links = catalogLinks(cruise);
    if (links) bits.push(links);
    bits.push(toolbar());
    bits.push(h('p', {class: 'small text-body-secondary', 'data-cruise-note': '1', 'aria-live': 'polite'}));
    bits.push(disclaimer());
    body.replaceChildren.apply(body, bits);
    panel.hidden = false;
    panel.setAttribute('aria-busy', 'false');
  }

  function showLoading(cid) {
    const panel = ensurePanel();
    const body = document.getElementById('rv-cruise-record-body');
    if (!panel || !body) return;
    body.replaceChildren(
      h('h3', {id: HEADING_ID, tabindex: '-1', class: 'h5 mb-2'}, cid),
      h('p', {role: 'status'}, 'Loading cruise record'),
      disclaimer());
    panel.hidden = false;
    panel.setAttribute('aria-busy', 'true');
  }

  function showError(cid, row) {
    const panel = ensurePanel();
    const body = document.getElementById('rv-cruise-record-body');
    if (!panel || !body) return;
    const bits = [h('h3', {id: HEADING_ID, tabindex: '-1', class: 'h5 mb-2'}, cid)];
    if (row && row.status === 'limited_archive_record') bits.push(h('p', {class: 'mb-3'}, statusBadge(row.status)));
    bits.push(h('p', {role: 'alert'}, 'Cruise details could not be loaded.'));
    bits.push(h('div', {class: 'd-flex flex-wrap gap-2 mb-3'},
      h('button', {type: 'button', class: 'btn btn-outline-primary rv-cruise-btn', 'data-cruise-retry': '1'}, 'Retry'),
      h('button', {type: 'button', class: 'btn btn-outline-secondary rv-cruise-btn', 'data-cruise-close': '1'}, 'Close')));
    const record = r2rHref(cid);
    if (record) bits.push(h('p', {}, h('a', {href: record}, 'R2R record')));
    bits.push(disclaimer());
    body.replaceChildren.apply(body, bits);
    panel.hidden = false;
    panel.setAttribute('aria-busy', 'false');
  }

  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function focusHeading() {
    const el = document.getElementById(HEADING_ID);
    if (!el) return;
    try { el.focus({preventScroll: true}); } catch (err) { el.focus(); }
    if (el.scrollIntoView) el.scrollIntoView({block: 'start', behavior: prefersReduced() ? 'auto' : 'smooth'});
  }

  function announce(text) {
    let el = document.getElementById('rv-cruise-live');
    const host = document.getElementById('r2r-cr') || document.getElementById('cruises');
    if (!el && host && window.RV && RV.h) {
      el = h('div', {id: 'rv-cruise-live', class: 'visually-hidden', 'aria-live': 'polite'});
      host.prepend(el);
    }
    if (!el) return;
    el.textContent = '';
    el.textContent = text;
  }

  function readCruise() {
    const raw = new URL(location.href).searchParams.get('cruise');
    if (raw == null || raw === '') return '';
    return CRUISE_ID.test(raw) ? raw : null;
  }

  /* year matches the year query used on the map and the schedule.
     type is the cruise table value, the same code the vessel track layer filters on.
     All years and All types stay out of the query string. */
  function yearControl() {
    return document.getElementById('r2ryr') || document.getElementById('r2rlinkyr');
  }

  function typeControl() {
    return document.getElementById('r2rtype');
  }

  function currentFilters() {
    const year = yearControl();
    const type = typeControl();
    return {year: year ? year.value : '', type: type ? type.value : ''};
  }

  function filtersReady() {
    return !!(yearControl() || typeControl());
  }

  function stateCopy() {
    const base = {};
    const cur = history.state;
    if (cur && typeof cur === 'object') {
      Object.keys(cur).forEach(key => { base[key] = cur[key]; });
    }
    return base;
  }

  function queryMatches(url, key, value) {
    const raw = url.searchParams.get(key);
    if (!value) return raw == null;
    return raw === value;
  }

  function savedFilterChoice() {
    let url = null;
    try { url = new URL(location.href); } catch (err) { url = null; }
    const year = url && url.searchParams.get('year');
    const type = url && url.searchParams.get('type');
    if (year || type) return {year: year || '', type: type || ''};
    const saved = history.state && history.state.rvFilters;
    if (saved && typeof saved === 'object') {
      return {
        year: saved.year == null ? '' : String(saved.year),
        type: saved.type == null ? '' : String(saved.type)
      };
    }
    return {year: '', type: ''};
  }

  function optionValue(sel, value) {
    if (!sel || value == null || value === '') return '';
    const want = String(value);
    for (let i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value === want) return want;
    }
    return '';
  }

  function mapYearControl() {
    return document.getElementById('mapyr');
  }

  /* A year that is not in the cruise table can still be a track year. #mapyr
     lists those years, but only after the track file loads. Until then, keep
     the query value instead of treating it as an unknown year. */
  function yearStillLoading(year) {
    if (!year) return false;
    if (optionValue(yearControl(), year) || mapYearControl()) return false;
    return !!document.getElementById('map');
  }

  function ensureSelectOption(sel, value) {
    if (!sel || !value || optionValue(sel, value)) return;
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    sel.append(opt);
  }

  /* Same adoption the map year control uses: a track year is added to the
     cruise year menu, then both selects share it. */
  function resolvedYear(choiceYear) {
    const listed = optionValue(yearControl(), choiceYear);
    if (listed) return listed;
    const trackYear = optionValue(mapYearControl(), choiceYear);
    if (!trackYear) return '';
    ensureSelectOption(yearControl(), trackYear);
    return trackYear;
  }

  function urlFilters() {
    const filters = currentFilters();
    if (!filters.year) {
      let raw = '';
      try { raw = new URL(location.href).searchParams.get('year') || ''; } catch (err) { raw = ''; }
      if (yearStillLoading(raw)) filters.year = raw;
    }
    return filters;
  }

  function applyFilterParams(url, filters) {
    if (!filtersReady()) return;
    const current = url.searchParams.get('year') || '';
    if (filters.year) url.searchParams.set('year', filters.year);
    else if (!yearStillLoading(current)) url.searchParams.delete('year');
    if (filters.type) url.searchParams.set('type', filters.type);
    else url.searchParams.delete('type');
  }

  function filtersInSync(url, filters) {
    const prev = history.state && history.state.rvFilters;
    if (!queryMatches(url, 'year', filters.year || '')) return false;
    if (!queryMatches(url, 'type', filters.type || '')) return false;
    if (!prev) return false;
    return (prev.year || '') === (filters.year || '') && (prev.type || '') === (filters.type || '');
  }

  function blockedBaseReplacement(parsed, filters) {
    if (!parsed) return false;
    if (parsed.yearTokens.length > 1 || parsed.typeTokens.length > 1) return false;
    const persistent = typeof persistentBaseProblem === 'function' ? persistentBaseProblem(parsed) : '';
    const typed = typeof yearTypeProblem === 'function' ? yearTypeProblem(parsed) : '';
    const problem = persistent || typed;
    if (problem !== 'bad-year' && problem !== 'bad-type') return false;
    if (problem === 'bad-year' && filters.year && !/^\d{4}$/.test(filters.year)) return false;
    if (problem === 'bad-type' && filters.type && typeControl() && !optionValue(typeControl(), filters.type)) return false;
    return true;
  }

  function syncFilterUrl(opt) {
    opt = opt || {};
    const parsed = parseDatasetHref(currentHref(), {vesselId: vesselId});
    const persistent = typeof persistentBaseProblem === 'function' ? persistentBaseProblem(parsed) : '';
    const typed = typeof yearTypeProblem === 'function' ? yearTypeProblem(parsed) : '';
    if (persistent || typed === 'bad-year' || typed === 'bad-type') {
      if (!opt.replaceBlocked || !filtersReady() || !blockedBaseReplacement(parsed, urlFilters())) return;
    }
    if (!filtersReady()) return;
    const filters = urlFilters();
    const url = new URL(location.href);
    if (filtersInSync(url, filters)) return;
    applyFilterParams(url, filters);
    const next = stateCopy();
    next.rvFilters = {year: filters.year, type: filters.type};
    history.replaceState(next, '', url);
  }

  function writeUrl(cid, mode) {
    if (typeof dsHandleWrite === 'function') {
      const handled = dsHandleWrite(cid, mode);
      if (handled && handled.handled) return !!handled.pushed;
    }
    const filters = urlFilters();
    const stored = {year: filters.year, type: filters.type};
    const scroll = window.scrollY || 0;
    /* The list entry often has no history.state. Snapshot its filters before the
       cruise entry is pushed, and keep any keys this page did not create.
       year and type stay in the query so a copied or reloaded link keeps the same list and tracks. */
    if (mode === 'push') {
      const outgoing = stateCopy();
      outgoing.rvFilters = {year: stored.year, type: stored.type};
      outgoing.rvScroll = scroll;
      const stay = new URL(location.href);
      applyFilterParams(stay, stored);
      history.replaceState(outgoing, '', stay);
    }
    const url = new URL(location.href);
    applyFilterParams(url, stored);
    if (cid) url.searchParams.set('cruise', cid);
    else url.searchParams.delete('cruise');
    if (!url.hash) url.hash = 'cruises';
    const next = mode === 'push' ? {} : stateCopy();
    next.rvCruise = cid || '';
    next.rvFilters = stored;
    next.rvScroll = scroll;
    next.rvPushed = mode === 'push';
    if (mode === 'push') history.pushState(next, '', url);
    else history.replaceState(next, '', url);
    return mode === 'push';
  }

  let restoringBaseFilters = false;

  function restoreFilters(filters) {
    if (!filters) return;
    const year = yearControl();
    const type = typeControl();
    /* Programmatic restore must not look like a user correction. The capture
       listener would otherwise replace a blocked year or type still in the URL. */
    const wasRestoring = restoringBaseFilters;
    restoringBaseFilters = true;
    try {
      if (year && filters.year != null && year.value !== String(filters.year)) {
        year.value = String(filters.year);
        year.dispatchEvent(new Event('input'));
      }
      if (type && filters.type != null && type.value !== String(filters.type)) {
        type.value = String(filters.type);
        type.dispatchEvent(new Event('input'));
      }
    } finally {
      restoringBaseFilters = wasRestoring;
    }
  }

  let mapYearWatch = null;

  function baseFilterBlocked() {
    const parsed = parseDatasetHref(currentHref(), {vesselId: vesselId});
    const persistent = typeof persistentBaseProblem === 'function' ? persistentBaseProblem(parsed) : '';
    const typed = typeof yearTypeProblem === 'function' ? yearTypeProblem(parsed) : '';
    return persistent || typed === 'bad-year' || typed === 'bad-type';
  }

  function settleTrackYear() {
    const choice = savedFilterChoice();
    const type = currentFilters().type;
    const blocked = baseFilterBlocked();
    if (blocked) restoringBaseFilters = true;
    try {
      if (!choice.year || optionValue(yearControl(), choice.year)) {
        if (choice.year && yearControl() && yearControl().value !== choice.year) {
          restoreFilters({year: choice.year, type: blocked ? currentFilters().type : type});
        }
        return;
      }
      const year = resolvedYear(choice.year);
      if (year) restoreFilters({year: year, type: blocked ? currentFilters().type : type});
      else if (!yearStillLoading(choice.year) && !blocked) syncFilterUrl();
    } finally {
      if (blocked) restoringBaseFilters = false;
    }
  }

  function watchMapYear() {
    if (mapYearControl()) {
      settleTrackYear();
      return;
    }
    if (mapYearWatch) return;
    const host = document.getElementById('maptools') || document.getElementById('map');
    if (!host) return;
    mapYearWatch = new MutationObserver(() => {
      if (!mapYearControl()) return;
      mapYearWatch.disconnect();
      mapYearWatch = null;
      settleTrackYear();
    });
    mapYearWatch.observe(host, {childList: true, subtree: true});
  }

  function restoreSavedFilters() {
    const parsed = parseDatasetHref(currentHref(), {vesselId: vesselId});
    const persistent = typeof persistentBaseProblem === 'function' ? persistentBaseProblem(parsed) : '';
    const typed = typeof yearTypeProblem === 'function' ? yearTypeProblem(parsed) : '';
    const blocked = persistent || ((typed === 'bad-year' || typed === 'bad-type') ? typed : '');
    const choice = savedFilterChoice();
    const type = optionValue(typeControl(), choice.type);
    if (blocked === 'bad-year' || blocked === 'bad-type') {
      /* Keep the blocked query in the address. Restore only the other valid field
         so a later correction does not drop it from the controls or the URL. */
      restoringBaseFilters = true;
      try {
        if (blocked === 'bad-year' && type) restoreFilters({type: type});
        if (blocked === 'bad-type') {
          if (yearStillLoading(choice.year)) watchMapYear();
          else {
            const year = resolvedYear(choice.year);
            if (year) restoreFilters({year: year});
          }
        }
      } finally {
        restoringBaseFilters = false;
      }
      return;
    }
    if (yearStillLoading(choice.year)) {
      restoreFilters({year: yearControl() ? yearControl().value : '', type: type});
      if ((choice.type || '') !== type) syncFilterUrl();
      watchMapYear();
      return;
    }
    const year = resolvedYear(choice.year);
    const filters = {year: year, type: type};
    restoreFilters(filters);
    if (typeof datasetRestrictionActive === 'function' && datasetRestrictionActive()) return;
    if ((choice.year || '') !== year || (choice.type || '') !== type) syncFilterUrl();
  }

  function filtersPending() {
    const choice = savedFilterChoice();
    return !!(choice.year || choice.type);
  }

  function r2rLinksSettled(host) {
    return !!(host && host.getAttribute('data-r2r-links-settled') === '1');
  }

  /* Okeanos Explorer renders the link snapshot first, then #r2ryr and #r2rtype from
     the expedition script. Those are the filters a saved year and type belong to. */
  function expeditionPending(host) {
    return !!(host && host.getAttribute('data-exp-pending') === '1' && host.getAttribute('data-exp-settled') !== '1');
  }

  function expeditionFiltersReady() {
    return !!(document.getElementById('r2ryr') && document.getElementById('r2rtype'));
  }

  function whenFiltersReady(fn) {
    if (!filtersPending()) {
      fn();
      return;
    }
    const host = document.getElementById('r2r-cr');
    if (!host) {
      fn();
      return;
    }
    if (expeditionFiltersReady() || (yearControl() && !expeditionPending(host))) {
      fn();
      return;
    }
    let settled = false;
    let obs = null;
    const ready = () => {
      if (expeditionFiltersReady()) return true;
      if (expeditionPending(host)) return false;
      return !!(yearControl() || host.querySelector('#r2rcr-h, #excr-h') || r2rLinksSettled(host));
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      if (obs) obs.disconnect();
      fn();
    };
    obs = new MutationObserver(() => {
      if (ready()) finish();
    });
    obs.observe(host, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-r2r-links-settled', 'data-exp-settled', 'data-exp-pending']});
    if (ready()) finish();
  }

  let filterUrlBound = false;

  function onFilterInput(ev) {
    const t = ev.target;
    if (!t) return;
    const id = t.id;
    if (id !== 'r2ryr' && id !== 'r2rtype' && id !== 'r2rlinkyr') return;
    if (restoringBaseFilters) return;
    syncFilterUrl({replaceBlocked: true});
  }

  function resettleAfterBaseFilter() {
    /* Year bars update the select and redraw before this bubble handler rewrites
       the URL. Dropdown input is captured first, so it does not need this.
       Settle again after the URL changes, and keep apply from settling twice. */
    if (dsApplyDepth) return;
    dsApplyDepth += 1;
    try { settleDataset(false); } finally { dsApplyDepth -= 1; }
  }

  function onYearBarClick(ev) {
    const b = ev.target && ev.target.closest && ev.target.closest('.rv-ybar');
    const host = document.getElementById('r2r-cr');
    if (!b || b.disabled || !host || !host.contains(b)) return;
    syncFilterUrl({replaceBlocked: true});
    resettleAfterBaseFilter();
  }

  function bindFilterUrl() {
    if (filterUrlBound) return;
    filterUrlBound = true;
    document.addEventListener('input', onFilterInput, true);
    document.addEventListener('click', onYearBarClick);
  }

  function ensurePanel() {
    const host = document.getElementById('r2r-cr');
    if (!host || !window.RV || !RV.h) return null;
    let panel = document.getElementById('rv-cruise-record');
    if (!panel) {
      panel = h('section', {
        id: 'rv-cruise-record',
        class: 'rv-cruise-record card',
        hidden: true,
        'aria-labelledby': HEADING_ID
      });
      panel.append(h('div', {class: 'card-body', id: 'rv-cruise-record-body'}));
      panel.addEventListener('click', onPanelClick);
    }
    const scroll = host.querySelector('.table-responsive.rv-scroll');
    if (scroll) {
      if (panel.previousElementSibling !== scroll) scroll.after(panel);
    } else if (!panel.parentNode) host.append(panel);
    return panel;
  }

  function decorateRow(tr, row) {
    const td = tr.firstElementChild;
    if (!td) return;
    let box = td.querySelector(':scope > .rv-cruise-action');
    if (!row) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = h('div', {class: 'rv-cruise-action'});
      const idLink = td.firstElementChild;
      if (idLink && idLink.nextSibling) td.insertBefore(box, idLink.nextSibling);
      else td.append(box);
    }
    const cid = row.cruise_id;
    const href = recordHref(vesselId, cid);
    let a = box.querySelector('a[data-cruise-open]');
    if (!a) {
      a = h('a', {href: href, 'data-cruise-open': cid});
      box.prepend(a);
    }
    const open = openId === cid;
    const action = open ? 'Hide record' : 'View record';
    if (a.textContent !== action) a.textContent = action;
    a.setAttribute('aria-expanded', open ? 'true' : 'false');
    a.setAttribute('aria-controls', 'rv-cruise-record');
    a.setAttribute('aria-label', (open ? 'Hide record for ' : 'View record for ') + cid);
    let badge = box.querySelector('[data-cruise-row-badge]');
    let count = box.querySelector('[data-cruise-files]');
    if (row.status === 'limited_archive_record') {
      if (count) count.remove();
      if (!badge) box.append(h('span', {class: 'badge text-bg-warning', 'data-cruise-row-badge': '1'}, 'Limited archive record'));
    } else {
      if (badge) badge.remove();
      if (row.fileset_count > 0) {
        const label = row.fileset_count === 1 ? '1 archived dataset' : String(row.fileset_count) + ' archived datasets';
        if (!count) box.append(h('span', {class: 'text-body-secondary ms-1', 'data-cruise-files': '1'}, label));
        else if (count.textContent !== label) count.textContent = label;
      } else if (count) count.remove();
    }
  }

  function decorateAll() {
    if (decorating || !isPilot(vesselId)) return;
    const host = document.getElementById('r2r-cr');
    const index = indexDoc.get(vesselId);
    if (!host || !index) return;
    decorating = true;
    try {
      ensurePanel();
      host.querySelectorAll('tr[data-cid]').forEach(tr => {
        const cid = tr.getAttribute('data-cid') || '';
        decorateRow(tr, index.byId.get(cid) || null);
      });
      if (openId) attachCatalogIfReady(openId);
    } finally {
      decorating = false;
    }
  }

  function attachCatalogIfReady(cid) {
    const body = document.getElementById('rv-cruise-record-body');
    if (!body || body.querySelector('[data-catalog-links]')) return;
    const index = indexDoc.get(vesselId);
    const row = index && index.byId.get(cid);
    if (!row) return;
    const node = catalogLinks({cruise_id: cid, cruise_doi: shownDoi});
    if (!node) return;
    const disc = body.querySelector('.rv-cruise-disclaimer');
    if (disc) disc.before(node);
  }

  function decorateSoon() {
    if (decorateQueued) return;
    decorateQueued = true;
    queueMicrotask(() => {
      decorateQueued = false;
      decorateAll();
      maybeCloseForFilter();
    });
  }

  function maybeCloseForFilter() {
    if (!openId) return;
    const host = document.getElementById('r2r-cr');
    const tbody = host && host.querySelector('tbody');
    if (!tbody || !tbody.children.length) return;
    const filters = currentFilters();
    if (!filters.year && !filters.type) return;
    const row = tbody.querySelector('tr[data-cid="' + cssEscape(openId) + '"]');
    if (row) return;
    announce('This cruise is hidden by the current filters.');
    close({history: 'replace', focus: false});
    const heading = document.getElementById('r2rcr-h');
    if (heading && heading.focus) heading.focus();
  }

  function hide(opt) {
    const panel = document.getElementById('rv-cruise-record');
    if (panel) {
      panel.hidden = true;
      panel.setAttribute('aria-busy', 'false');
    }
    const back = sourceEl;
    openId = '';
    decorateSoon();
    if (opt && opt.focus) {
      const el = back && back.isConnected ? back : document.getElementById('r2rcr-h');
      if (el && el.focus) el.focus();
    }
  }

  function close(opt) {
    opt = opt || {};
    hide(opt);
    if (opt.history === 'skip') return;
    if (opt.history === 'replace' || !pushed) {
      writeUrl('', 'replace');
      pushed = false;
      return;
    }
    pushed = false;
    history.back();
  }

  function open(cid, opt) {
    opt = opt || {};
    cid = String(cid || '');
    if (!isPilot(vesselId) || !CRUISE_ID.test(cid)) {
      announce('No cruise record matches that link.');
      if (opt.history !== 'skip') writeUrl('', 'replace');
      hide({focus: false});
      return;
    }
    const my = ++token;
    openId = cid;
    if (opt.source) sourceEl = opt.source;
    const hist = opt.history || 'push';
    if (hist === 'push') {
      if (readCruise() !== cid) pushed = !!writeUrl(cid, 'push');
    } else if (hist === 'replace') {
      writeUrl(cid, 'replace');
      pushed = false;
    }
    decorateSoon();
    showLoading(cid);
    if (opt.focus) focusHeading();
    const index = !opt.retry ? indexDoc.get(vesselId) : null;
    const known = index && index.byId.get(cid);
    const loader = known
      ? Promise.resolve({index: index, failed: false})
      : indexAttempt(vesselId, !!opt.retry).then(
          found => ({index: found, failed: false}),
          () => ({index: null, failed: true})
        );
    loader.then(result => {
      if (my !== token || openId !== cid) return null;
      if (!result || result.failed || !result.index) {
        showError(cid, null);
        if (opt.focus) focusHeading();
        return null;
      }
      decorateSoon();
      if (!result.index.byId.has(cid)) {
        announce('No cruise record matches that link.');
        writeUrl('', 'replace');
        hide({focus: !!opt.focus});
        pushed = false;
        return null;
      }
      const row = result.index.byId.get(cid);
      return loadPart(vesselId, row, {force: !!opt.retry}).then(part => {
        if (my !== token || openId !== cid) return;
        const cruise = part && part.byId.get(cid);
        if (!cruise || cruise.status !== row.status || cruise.archived.length !== row.fileset_count || cruise.citedCount !== row.cited_dataset_count) {
          showError(cid, row);
          if (opt.focus) focusHeading();
          return;
        }
        renderCruise(cruise, part);
        decorateSoon();
        if (opt.focus) focusHeading();
      });
    }).catch(() => {
      if (my !== token || openId !== cid) return;
      const row = indexDoc.get(vesselId) && indexDoc.get(vesselId).byId.get(cid);
      showError(cid, row || null);
      if (opt.focus) focusHeading();
    });
  }

  function backToList() {
    const row = openId && document.querySelector('#r2r-cr tr[data-cid="' + cssEscape(openId) + '"]');
    const link = row && row.querySelector('a[data-cruise-open]');
    const target = link || document.getElementById('r2rcr-h');
    if (target && target.scrollIntoView) target.scrollIntoView({block: 'center', behavior: prefersReduced() ? 'auto' : 'smooth'});
    if (target && target.focus) target.focus();
  }

  function showOnMap() {
    const note = document.querySelector('#rv-cruise-record [data-cruise-note]');
    const cid = openId;
    if (cid && tracks && tracks.ids && typeof tracks.select === 'function' && tracks.ids.has(cid)) {
      if (tracks.datasetBlock || (typeof tracks.datasetKeep === 'function' && tracks.byId && tracks.byId.has(cid) && !tracks.datasetKeep(tracks.byId.get(cid)))) {
        if (note) note.textContent = 'Track outside current filters';
        return;
      }
      tracks.select(cid, true);
      if (note) note.textContent = '';
      return;
    }
    const row = cid && document.querySelector('#r2r-cr tr[data-cid="' + cssEscape(cid) + '"]');
    const btn = row && row.querySelector('button[aria-label^="Show track "]');
    if (btn) {
      btn.click();
      if (note) note.textContent = '';
      return;
    }
    if (note) note.textContent = 'No track is available for this cruise.';
  }

  function copyLink() {
    if (typeof dsCopyLink === 'function' && dsCopyLink()) return;
    const note = document.querySelector('#rv-cruise-record [data-cruise-note]');
    if (!note) return;
    const url = new URL(location.href).toString();
    const fallback = () => {
      note.replaceChildren(document.createTextNode('Copy this link:'));
      const input = h('input', {type: 'text', readonly: true, value: url, class: 'form-control form-control-sm mt-1', 'aria-label': 'Cruise record link'});
      note.append(input);
      input.focus();
      if (input.select) input.select();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => { note.textContent = 'Link copied.'; }).catch(fallback);
    } else fallback();
  }

  function onPanelClick(ev) {
    const btn = ev.target && ev.target.closest && ev.target.closest('button');
    const panel = document.getElementById('rv-cruise-record');
    if (!btn || !panel || !panel.contains(btn)) return;
    if (btn.hasAttribute('data-cruise-back')) { backToList(); return; }
    if (btn.hasAttribute('data-cruise-close')) { close({focus: true}); return; }
    if (btn.hasAttribute('data-cruise-retry')) { open(openId, {history: 'skip', focus: true, retry: true}); return; }
    if (btn.hasAttribute('data-cruise-map')) { showOnMap(); return; }
    if (btn.hasAttribute('data-cruise-copy')) { copyLink(); }
  }

  function onHostClick(ev) {
    const a = ev.target && ev.target.closest && ev.target.closest('a[data-cruise-open]');
    const host = document.getElementById('r2r-cr');
    if (!a || !host || !host.contains(a)) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
    const cid = a.getAttribute('data-cruise-open') || '';
    if (!CRUISE_ID.test(cid)) return;
    ev.preventDefault();
    if (openId === cid) close({focus: true});
    else open(cid, {history: 'push', focus: true, source: a});
  }

  function onKey(ev) {
    if (ev.key !== 'Escape') return;
    const panel = document.getElementById('rv-cruise-record');
    if (!panel || panel.hidden || !panel.contains(document.activeElement)) return;
    ev.preventDefault();
    close({focus: true});
  }

  function onPop() {
    const cid = readCruise();
    const st = history.state || {};
    /* pushed follows the entry that is showing. A direct visit stays replaceable
       after Back, even if a later cruise on top of it used pushState. */
    pushed = !!(st && st.rvPushed);
    const saved = st.rvFilters && typeof st.rvFilters === 'object' ? st.rvFilters : filtersFromHref(location.href);
    const yearChoice = saved.year == null ? '' : String(saved.year);
    const typeChoice = saved.type == null ? '' : String(saved.type);
    restoringBaseFilters = true;
    try {
      if (yearStillLoading(yearChoice)) {
        restoreFilters({year: yearControl() ? yearControl().value : '', type: optionValue(typeControl(), typeChoice)});
        watchMapYear();
      } else {
        restoreFilters({
          year: resolvedYear(yearChoice),
          type: optionValue(typeControl(), typeChoice)
        });
      }
    } finally {
      restoringBaseFilters = false;
    }
    if (!cid) {
      hide({focus: false});
      if (typeof st.rvScroll === 'number') window.scrollTo(0, st.rvScroll);
      if (cid === null) {
        writeUrl('', 'replace');
        pushed = false;
        announce('No cruise record matches that link.');
      }
      if (typeof dsOnPop === 'function') dsOnPop();
      return;
    }
    open(cid, {history: 'skip', focus: false});
    if (typeof st.rvScroll === 'number') window.scrollTo(0, st.rvScroll);
    if (typeof dsOnPop === 'function') dsOnPop();
  }

  function bindHost() {
    const host = document.getElementById('r2r-cr');
    if (!host || hostBound) return;
    hostBound = true;
    host.addEventListener('click', onHostClick);
    const obs = new MutationObserver(() => { if (!decorating) decorateSoon(); });
    obs.observe(host, {childList: true, subtree: true});
  }

  function mountVessel(opts) {
    opts = opts || {};
    vesselId = String(opts.id || '');
    vesselName = String(opts.name || '');
    tracks = opts.tracks || (typeof window !== 'undefined' ? window.RV_VESSEL_TRACKS : null) || null;
    if (mounted) return;
    mounted = true;
    if (!isPilot(vesselId)) return;
    bindHost();
    bindFilterUrl();
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onPop);
    if (typeof mountDatasetFilters === 'function') mountDatasetFilters();
    const cid = readCruise();
    /* Apply year and type before open(). open() writes the current dropdowns
       into history.state, so a reload must not snapshot the default All values first. */
    whenFiltersReady(() => {
      restoreSavedFilters();
      if (cid === null) {
        writeUrl('', 'replace');
        announce('No cruise record matches that link.');
      }
      if (cid) open(cid, {history: 'replace', focus: false});
      else indexAttempt(vesselId, false).then(() => decorateSoon(), () => {});
    });
    watchSchedule();
    watchPopups();
  }

  function decorateScheduleCard() {
    const host = document.getElementById('rv-schedule');
    if (!host || !isPilot(vesselId) || !window.RV || !RV.h) return;
    const ships = window.RV_SCHEDULES && RV_SCHEDULES.ships;
    const preview = ships && ships[vesselId];
    if (!preview) return;
    const groups = [];
    if (preview.next && preview.next.length) groups.push(preview.next);
    if (preview.recent && preview.recent.length) groups.push(preview.recent);
    const uls = host.querySelectorAll('ul');
    for (let i = 0; i < uls.length; i++) {
      const rows = groups[i] || [];
      const lis = uls[i].querySelectorAll(':scope > li');
      for (let j = 0; j < lis.length; j++) {
        const li = lis[j];
        const row = rows[j];
        if (!row) continue;
        const cruiseId = scheduleCruiseId(row);
        if (!cruiseId || li.getAttribute('data-cruise-summary-for') === cruiseId) continue;
        li.setAttribute('data-cruise-summary-for', cruiseId);
        const slot = h('span', {'data-cruise-summary-slot': cruiseId});
        li.append(slot);
        summaryHref(vesselId, cruiseId).then(href => {
          if (!slot.isConnected) return;
          if (!href) { slot.remove(); return; }
          slot.append(document.createTextNode(' '), h('a', {href: href}, 'View cruise summary'));
        }).catch(() => { if (slot.isConnected) slot.remove(); });
      }
    }
  }

  function watchSchedule() {
    const host = document.getElementById('rv-schedule');
    if (!host || host.getAttribute('data-cruise-schedule') === '1') return;
    host.setAttribute('data-cruise-schedule', '1');
    decorateScheduleCard();
    const obs = new MutationObserver(() => decorateScheduleCard());
    obs.observe(host, {childList: true, subtree: true});
  }

  function decoratePopups() {
    const map = document.getElementById('map');
    if (!map || !isPilot(vesselId)) return;
    map.querySelectorAll('button[data-cid]').forEach(btn => {
      if (btn.hasAttribute('data-cruise-popup-wired')) return;
      const cid = btn.getAttribute('data-cid') || '';
      if (!CRUISE_ID.test(cid)) return;
      btn.setAttribute('data-cruise-popup-wired', '1');
      const slot = vesselPopupLink(cid);
      if (slot) btn.after(slot);
    });
  }

  function watchPopups() {
    const map = document.getElementById('map');
    if (!map || map.getAttribute('data-cruise-popups') === '1') return;
    map.setAttribute('data-cruise-popups', '1');
    const obs = new MutationObserver(() => decoratePopups());
    obs.observe(map, {childList: true, subtree: true});
  }

  function bootVesselPage() {
    let path = '';
    try { path = location.pathname || ''; } catch (err) { return; }
    if (!/(^|\/)vessel\.html$/.test(path)) return;
    let id = '';
    try { id = new URL(location.href).searchParams.get('id') || ''; } catch (err) { return; }
    if (mounted) return;
    if (!isPilot(id)) {
      if (typeof parseDatasetHref === 'function' && parseDatasetHref(location.href, {}).hasDatasetKey) {
        vesselId = String(id || '');
        mountDatasetFilters();
        if (!dsPopBound) {
          dsPopBound = true;
          window.addEventListener('popstate', onDatasetGuardPop);
        }
      }
      return;
    }
    let name = '';
    try {
      const rec = window.RV && typeof RV.byId === 'function' ? RV.byId(id) : null;
      if (rec && rec.name) name = String(rec.name);
    } catch (err) { name = ''; }
    mountVessel({id: id, name: name});
  }

  function onVesselReady() {
    setTimeout(bootVesselPage, 0);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onVesselReady);
    else onVesselReady();
  }

  function vesselPopupLink(cruiseId) {
    if (!isPilot(vesselId) || !window.RV || !RV.h || !CRUISE_ID.test(String(cruiseId || ''))) return null;
    const cid = String(cruiseId);
    const slot = h('span', {'data-cruise-popup': cid});
    rowFor(vesselId, cid).then(row => {
      if (!row) { slot.remove(); return; }
      if (!slot.isConnected) return;
      const label = row.status === 'limited_archive_record' ? 'View record' : 'View cruise summary';
      const a = h('a', {href: recordHref(vesselId, cid)}, label);
      a.addEventListener('click', ev => {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (tracks && typeof tracks.select === 'function') tracks.select(cid, false);
        else {
          const highlight = document.querySelector('button[data-cid="' + cssEscape(cid) + '"]');
          if (highlight) highlight.click();
        }
        open(cid, {history: 'push', focus: true, source: a});
      });
      slot.append(document.createTextNode(' · '), a);
    }).catch(() => { slot.remove(); });
    return slot;
  }

  function resetCache() {
    rootDoc = null;
    rootP = null;
    indexDoc.clear();
    indexP.clear();
    partCache.clear();
    partInflight.clear();
    stats.rootFetches = 0;
    stats.indexFetches = 0;
    stats.partFetches = 0;
    stats.sidecarFetches = 0;
    if (typeof sidecarDoc !== 'undefined') sidecarDoc.clear();
    if (typeof sidecarP !== 'undefined') sidecarP.clear();
    token += 1;
    openId = '';
  }

  function getStats() {
    return {rootFetches: stats.rootFetches, indexFetches: stats.indexFetches, partFetches: stats.partFetches, sidecarFetches: stats.sidecarFetches};
  }


  /* Stage 4B vessel dataset filters. Archive and Data type use the published
     index mask. Activity uses a separate per-vessel sidecar. Activity starts
     on. No query parameter can turn either switch on. */
  const DATASET_RELEASE = 'e62b51c0ea58dbb8';
  const DS_ARCHIVES = [
    {id: 'r2r', bit: 0, label: 'R2R'},
    {id: 'bco-dmo', bit: 1, label: 'BCO-DMO'},
    {id: 'cchdo', bit: 2, label: 'CCHDO'},
    {id: 'mgds', bit: 3, label: 'MGDS'},
    {id: 'usap-dc', bit: 4, label: 'USAP-DC'},
    {id: 'ncei', bit: 5, label: 'NOAA NCEI'},
    {id: 'other', bit: 6, label: 'Other verified archive'}
  ];
  const DS_DEVICES = [
    {id: 'multibeam', bit: 7, label: 'Multibeam sonar'},
    {id: 'ctd', bit: 8, label: 'CTD'},
    {id: 'adcp', bit: 9, label: 'ADCP'},
    {id: 'thermosalinograph', bit: 10, label: 'Thermosalinograph'},
    {id: 'fluorometer', bit: 11, label: 'Fluorometer'},
    {id: 'gravity', bit: 12, label: 'Gravity'},
    {id: 'magnetics', bit: 13, label: 'Magnetics'},
    {id: 'met-nav', bit: 14, label: 'Meteorology and navigation'},
    {id: 'subbottom', bit: 15, label: 'Subbottom profiler'},
    {id: 'xbt', bit: 16, label: 'XBT'},
    {id: 'expendable-probe', bit: 17, label: 'Expendable probe'},
    {id: 'singlebeam', bit: 18, label: 'Singlebeam sonar'},
    {id: 'splitbeam', bit: 19, label: 'Splitbeam sonar'},
    {id: 'oxygen', bit: 20, label: 'Oxygen'},
    {id: 'carbonate', bit: 21, label: 'Carbonate'},
    {id: 'optics', bit: 22, label: 'Optics'},
    {id: 'water-temperature', bit: 23, label: 'Water temperature'},
    {id: 'sound-speed', bit: 24, label: 'Sound speed'},
    {id: 'nitrate', bit: 25, label: 'Nitrate'},
    {id: 'hdss', bit: 26, label: 'HDSS'},
    {id: 'flow', bit: 27, label: 'Flow'},
    {id: 'wave-radar', bit: 28, label: 'Wave radar'},
    {id: 'support-device', bit: 29, label: 'Support device'},
    {id: 'unmapped', bit: 30, label: 'Unclassified R2R device'}
  ];
  const DS_PRIMARY_DEVICES = ['multibeam', 'ctd', 'adcp'];
  const DS_ACTIVITIES = [
    {code: 'water-column', group: 'water column', label: 'Water column'},
    {code: 'meteorology', group: 'meteorology', label: 'Meteorology'},
    {code: 'seismic', group: 'seismic', label: 'Seismic'},
    {code: 'biological', group: 'biological', label: 'Biological'},
    {code: 'vehicles', group: 'vehicles', label: 'Vehicles'},
    {code: 'seafloor-mapping', group: 'seafloor mapping', label: 'Seafloor mapping'},
    {code: 'seafloor-sampling', group: 'seafloor sampling', label: 'Seafloor sampling'},
    {code: 'moorings', group: 'moorings', label: 'Moorings'},
    {code: 'floats-and-drifters', group: 'floats and drifters', label: 'Floats and drifters'}
  ];
  const DS_ACTIVITY_GROUPS = [
    'water column', 'meteorology', 'underway', 'seismic', 'biological',
    'vehicles', 'seafloor mapping', 'seafloor sampling', 'moorings', 'floats and drifters'
  ];
  function ownDict(src) {
    const out = Object.create(null);
    Object.keys(src || {}).forEach(key => { out[key] = src[key]; });
    return out;
  }

  function dictHas(map, key) {
    return !!map && Object.prototype.hasOwnProperty.call(map, key);
  }

  const DS_CODE_GROUP = ownDict({
    'water-column': 'water column',
    meteorology: 'meteorology',
    underway: 'underway',
    seismic: 'seismic',
    biological: 'biological',
    vehicles: 'vehicles',
    'seafloor-mapping': 'seafloor mapping',
    'seafloor-sampling': 'seafloor sampling',
    moorings: 'moorings',
    'floats-and-drifters': 'floats and drifters'
  });
  const DS_EVIDENCE = ownDict({ 'archived dataset': true, documented: true });
  const DS_OWNED = ownDict({dsV: 1, dsArchive: 1, dsDevice: 1, dsActivity: 1});
  const DS_BASE = ownDict({id: 1, year: 1, type: 1, cruise: 1});
  const DS_NOTE_COVER = 'Activity classifications are based on available archive records and cruise documentation. An unlisted activity does not necessarily mean it was not performed.';
  const DS_NOTE_BOTH = 'A cruise that matches both a selected archive and a selected activity has data in that archive and has that activity recorded. The match does not mean that the selected archive holds the data for that activity.';
  const ARCHIVE_BY_ID = Object.create(null);
  const DEVICE_BY_ID = Object.create(null);
  const ACTIVITY_BY_CODE = Object.create(null);
  DS_ARCHIVES.forEach(item => { ARCHIVE_BY_ID[item.id] = item; });
  DS_DEVICES.forEach(item => { DEVICE_BY_ID[item.id] = item; });
  DS_ACTIVITIES.forEach(item => { ACTIVITY_BY_CODE[item.code] = item; });

  let datasetMaster = true;
  let activitySwitch = true;
  let activityAllow = null;
  const sidecarDoc = new Map();
  const sidecarP = new Map();
  let dsBound = false;
  let dsPopBound = false;
  let dsRevision = 0;
  let dsOpen = false;
  let dsDraft = null;
  let dsCommitted = emptySelection();
  let dsParsed = null;
  let dsView = 'idle';
  let dsIndexState = 'idle';
  let dsSidecarState = 'idle';
  let dsMatchIds = null;
  let dsAnnounced = '';
  let dsPreviewTimer = 0;
  let dsLastPreview = '';
  let dsHostWatch = null;
  let dsIndexGen = 0;
  let dsSidecarGen = 0;
  let dsAnnotating = false;
  let dsTrackSize = 0;

  function emptySelection() {
    return {archive: [], device: [], activity: []};
  }

  function copySelection(sel) {
    sel = sel || emptySelection();
    return {
      archive: (sel.archive || []).slice(),
      device: (sel.device || []).slice(),
      activity: (sel.activity || []).slice()
    };
  }

  function selectionCount(sel) {
    sel = sel || emptySelection();
    return sel.archive.length + sel.device.length + sel.activity.length;
  }

  function sameSelection(a, b) {
    a = a || emptySelection();
    b = b || emptySelection();
    return a.archive.join(',') === b.archive.join(',')
      && a.device.join(',') === b.device.join(',')
      && a.activity.join(',') === b.activity.join(',');
  }

  function activityEnabledFor(id) {
    if (!activitySwitch || !datasetMaster || !isPilot(id)) return false;
    if (activityAllow && !activityAllow.has(id)) return false;
    return true;
  }

  function decodeFormPart(s) {
    s = String(s == null ? '' : s);
    const ascii = s.replace(/[^\x00-\x7f]/gu, ch =>
      encodeURIComponent(ch.length === 1 && /[\ud800-\udfff]/.test(ch) ? '\ufffd' : ch));
    let lossy = '';
    try { lossy = new URLSearchParams('k=' + ascii).get('k') || ''; } catch (err) { lossy = ''; }
    let ok = true;
    try { decodeURIComponent(ascii); } catch (err) { ok = false; }
    return {ok: ok, value: lossy, lossy: lossy};
  }

  function rawQueryTokens(href) {
    let search = '';
    let hash = '';
    try {
      const url = new URL(href, typeof location !== 'undefined' ? location.href : 'https://researchvessels.org/vessel.html');
      search = url.search ? url.search.slice(1) : '';
      hash = url.hash || '';
    } catch (err) {
      return {tokens: [], hash: '', href: String(href || '')};
    }
    const tokens = [];
    if (search) {
      search.split('&').forEach(raw => {
        if (raw === '') return;
        const eq = raw.indexOf('=');
        const rawName = eq === -1 ? raw : raw.slice(0, eq);
        const rawValue = eq === -1 ? '' : raw.slice(eq + 1);
        const name = decodeFormPart(rawName);
        const value = decodeFormPart(rawValue);
        tokens.push({
          raw: raw,
          rawName: rawName,
          rawValue: rawValue,
          name: name.value,
          value: value.value,
          nameOk: name.ok,
          valueOk: value.ok
        });
      });
    }
    return {tokens: tokens, hash: hash, href: href};
  }

  function isDatasetNamespace(name) {
    return /^ds/i.test(String(name || ''));
  }

  function parseCodeList(raw, allowed, order) {
    if (typeof raw !== 'string' || raw === '' || raw.length > 512) return null;
    if (/\s/.test(raw)) return null;
    const parts = raw.split(',');
    const seen = new Set();
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const code = parts[i];
      if (!code || !dictHas(allowed, code)) return null;
      if (seen.has(code)) continue;
      seen.add(code);
      out.push(code);
    }
    if (!out.length) return null;
    out.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return out;
  }

  function parseDatasetHref(href, opt) {
    opt = opt || {};
    const split = rawQueryTokens(href);
    const grouped = Object.create(null);
    const unrelated = [];
    const rejectedDs = [];
    split.tokens.forEach(tok => {
      const name = tok.name;
      if (dictHas(DS_OWNED, name) || dictHas(DS_BASE, name)) {
        if (!Array.isArray(grouped[name])) grouped[name] = [];
        grouped[name].push(tok);
        return;
      }
      if (isDatasetNamespace(name)) {
        rejectedDs.push(tok);
        return;
      }
      unrelated.push(tok);
    });
    const ids = grouped.id || [];
    const years = grouped.year || [];
    const types = grouped.type || [];
    const cruises = grouped.cruise || [];
    const versions = grouped.dsV || [];
    const archives = grouped.dsArchive || [];
    const devices = grouped.dsDevice || [];
    const activities = grouped.dsActivity || [];
    const hasDsActivityKey = activities.length > 0;
    const hasDatasetKey = versions.length + archives.length + devices.length + activities.length + rejectedDs.length > 0;
    const result = {
      tokens: split.tokens,
      hash: split.hash,
      unrelated: unrelated,
      rejectedDs: rejectedDs,
      grouped: grouped,
      hasDatasetKey: hasDatasetKey,
      hasDsActivityKey: hasDsActivityKey,
      id: ids.length === 1 ? ids[0].value : '',
      year: years.length === 1 ? years[0].value : '',
      type: types.length === 1 ? types[0].value : '',
      cruise: cruises.length === 1 ? cruises[0].value : '',
      yearTokens: years,
      typeTokens: types,
      cruiseTokens: cruises,
      selection: emptySelection(),
      state: 'ok',
      reason: ''
    };
    if (ids.length !== 1 || !isPilot(result.id) || (opt.vesselId && result.id !== opt.vesselId)) {
      if (hasDatasetKey) {
        result.state = 'scope-error';
        result.reason = 'scope-error';
        return result;
      }
    }
    if (!datasetMaster && hasDatasetKey) {
      result.state = 'unavailable';
      result.reason = 'master-off';
      return result;
    }
    if (hasDsActivityKey && !activityEnabledFor(opt.vesselId || result.id)) {
      result.state = 'unavailable';
      result.reason = 'activity-off';
      return result;
    }
    if (!hasDatasetKey) return result;
    if (rejectedDs.length) {
      result.state = 'bad-ds';
      result.reason = 'bad-ds';
      return result;
    }
    if (versions.length !== 1 || versions[0].value !== '1' || !versions[0].valueOk) {
      result.state = 'bad-ds';
      result.reason = 'bad-ds';
      return result;
    }
    if (archives.length > 1 || devices.length > 1 || activities.length > 1) {
      result.state = 'bad-ds';
      result.reason = 'bad-ds';
      return result;
    }
    const archiveOrder = DS_ARCHIVES.map(item => item.id);
    const deviceOrder = DS_DEVICES.map(item => item.id);
    const activityOrder = DS_ACTIVITIES.map(item => item.code);
    if (archives.length === 1) {
      if (!archives[0].valueOk) { result.state = 'bad-ds'; return result; }
      const list = parseCodeList(archives[0].value, ARCHIVE_BY_ID, archiveOrder);
      if (!list) { result.state = 'bad-ds'; return result; }
      result.selection.archive = list;
    }
    if (devices.length === 1) {
      if (!devices[0].valueOk) { result.state = 'bad-ds'; return result; }
      const list = parseCodeList(devices[0].value, DEVICE_BY_ID, deviceOrder);
      if (!list) { result.state = 'bad-ds'; return result; }
      result.selection.device = list;
    }
    if (activities.length === 1) {
      if (!activities[0].valueOk) { result.state = 'bad-ds'; return result; }
      const list = parseCodeList(activities[0].value, ACTIVITY_BY_CODE, activityOrder);
      if (!list) { result.state = 'bad-ds'; return result; }
      result.selection.activity = list;
    }
    if (!selectionCount(result.selection)) {
      result.state = 'bad-ds';
      result.reason = 'bad-ds';
    }
    return result;
  }

  function encodeOwned(value) {
    return new URLSearchParams([['k', value]]).toString().slice(2);
  }

  function withOwnedQuery(href, bits, hash) {
    const url = new URL(href, typeof location !== 'undefined' ? location.href : 'https://researchvessels.org/vessel.html');
    if (/^\/\//.test(url.pathname)) url.pathname = '/' + url.pathname.replace(/^\/+/, '');
    url.search = bits.join('&');
    if (hash != null) url.hash = String(hash || '').replace(/^#/, '');
    return url;
  }

  function serializeDatasetHref(href, sel, opt) {
    opt = opt || {};
    const parsed = parseDatasetHref(href, {vesselId: opt.vesselId || vesselId});
    const id = opt.vesselId || vesselId || parsed.id;
    const bits = ['id=' + encodeOwned(id)];
    parsed.unrelated.forEach(tok => { bits.push(tok.raw); });
    const year = opt.year != null ? opt.year : (parsed.yearTokens.length > 1 ? null : parsed.year);
    const type = opt.type != null ? opt.type : (parsed.typeTokens.length > 1 ? null : parsed.type);
    if (parsed.yearTokens.length > 1 && opt.keepRejectedBase) parsed.yearTokens.forEach(tok => bits.push(tok.raw));
    else if (year && year !== 'all') bits.push('year=' + encodeOwned(year));
    if (parsed.typeTokens.length > 1 && opt.keepRejectedBase) parsed.typeTokens.forEach(tok => bits.push(tok.raw));
    else if (type && type !== 'all') bits.push('type=' + encodeOwned(type));
    const cruise = opt.cruise != null ? opt.cruise : (parsed.cruiseTokens.length === 1 ? parsed.cruise : '');
    if (parsed.cruiseTokens.length > 1 && opt.keepRejectedBase) parsed.cruiseTokens.forEach(tok => bits.push(tok.raw));
    else if (cruise) bits.push('cruise=' + encodeOwned(cruise));
    sel = sel || emptySelection();
    if (selectionCount(sel)) {
      bits.push('dsV=1');
      if (sel.archive.length) bits.push('dsArchive=' + encodeOwned(sel.archive.join(',')));
      if (sel.device.length) bits.push('dsDevice=' + encodeOwned(sel.device.join(',')));
      if (sel.activity.length) bits.push('dsActivity=' + encodeOwned(sel.activity.join(',')));
    }
    const hash = opt.hash != null ? opt.hash : parsed.hash;
    const url = withOwnedQuery(href, bits, hash);
    return url.pathname + url.search + (url.hash || '');
  }

  function stripDatasetNamespace(href, opt) {
    opt = opt || {};
    const parsed = parseDatasetHref(href, {vesselId: opt.vesselId || vesselId});
    const id = opt.vesselId || vesselId || parsed.id;
    const bits = ['id=' + encodeOwned(id)];
    parsed.tokens.forEach(tok => {
      if (dictHas(DS_OWNED, tok.name) || isDatasetNamespace(tok.name) || tok.name === 'id') return;
      if (!opt.keepBase && dictHas(DS_BASE, tok.name) && tok.name !== 'cruise') return;
      bits.push(tok.raw);
    });
    if (opt.selection && selectionCount(opt.selection)) {
      const sel = opt.selection;
      bits.push('dsV=1');
      if (sel.archive.length) bits.push('dsArchive=' + encodeOwned(sel.archive.join(',')));
      if (sel.device.length) bits.push('dsDevice=' + encodeOwned(sel.device.join(',')));
      if (sel.activity.length) bits.push('dsActivity=' + encodeOwned(sel.activity.join(',')));
    }
    const hash = opt.hash != null ? opt.hash : parsed.hash;
    const url = withOwnedQuery(href, bits, hash);
    return url.pathname + url.search + (url.hash || '');
  }

  function sidecarPath(release, id) {
    if (!RELEASE_RE.test(release) || !isPilot(id)) return '';
    return 'data/cruise_summaries/' + release + '/' + id + '/activity_groups.json';
  }

  function validateSidecar(doc, index) {
    if (!isObj(doc) || !index) return null;
    if (doc.schema !== 'rv-cruise-activity-groups/1' || index.schema !== 'rv-cruise-index/1') return null;
    if (doc.release !== index.release || doc.as_of !== index.as_of || doc.vessel_id !== index.vessel_id) return null;
    if (!plain(doc.vessel_name, 200)) return null;
    if (typeof doc.source_index_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(doc.source_index_sha256)) return null;
    if (!keysOk(doc, ['schema', 'release', 'as_of', 'vessel_id', 'vessel_name', 'source_index_sha256', 'groups', 'filter_excluded_groups', 'rows'])) return null;
    if (!Array.isArray(doc.groups) || doc.groups.length !== DS_ACTIVITY_GROUPS.length) return null;
    for (let i = 0; i < DS_ACTIVITY_GROUPS.length; i++) if (doc.groups[i] !== DS_ACTIVITY_GROUPS[i]) return null;
    if (!Array.isArray(doc.filter_excluded_groups) || doc.filter_excluded_groups.length !== 1 || doc.filter_excluded_groups[0] !== 'underway') return null;
    if (!Array.isArray(doc.rows) || doc.rows.length !== index.rows.length) return null;
    const seen = new Set();
    const rows = [];
    const byId = new Map();
    for (let i = 0; i < doc.rows.length; i++) {
      const raw = doc.rows[i];
      const indexRow = index.rows[i];
      if (!isObj(raw) || !keysOk(raw, ['cruise_id', 'activity_groups'])) return null;
      if (typeof raw.cruise_id !== 'string' || raw.cruise_id !== indexRow.cruise_id) return null;
      if (seen.has(raw.cruise_id) || index.byId.size !== index.rows.length) return null;
      seen.add(raw.cruise_id);
      if (!Array.isArray(raw.activity_groups) || raw.activity_groups.length > 10) return null;
      const codes = [];
      const codeSeen = new Set();
      for (let j = 0; j < raw.activity_groups.length; j++) {
        const entry = raw.activity_groups[j];
        if (!isObj(entry) || !keysOk(entry, ['group', 'code', 'evidence_levels', 'filter_choice'])) return null;
        if (typeof entry.group !== 'string' || typeof entry.code !== 'string') return null;
        if (!dictHas(DS_CODE_GROUP, entry.code) || DS_CODE_GROUP[entry.code] !== entry.group) return null;
        if (codeSeen.has(entry.code)) return null;
        codeSeen.add(entry.code);
        if (typeof entry.filter_choice !== 'boolean') return null;
        if (entry.code === 'underway') {
          if (entry.filter_choice !== false) return null;
        } else if (entry.filter_choice !== true) return null;
        if (!Array.isArray(entry.evidence_levels) || !entry.evidence_levels.length || entry.evidence_levels.length > 2) return null;
        const evSeen = new Set();
        for (let k = 0; k < entry.evidence_levels.length; k++) {
          const level = entry.evidence_levels[k];
          if (typeof level !== 'string' || !dictHas(DS_EVIDENCE, level) || evSeen.has(level)) return null;
          evSeen.add(level);
        }
        if (entry.filter_choice) codes.push(entry.code);
      }
      const row = {cruise_id: raw.cruise_id, codes: codes};
      rows.push(row);
      byId.set(row.cruise_id, row);
    }
    return {
      schema: doc.schema,
      release: doc.release,
      as_of: doc.as_of,
      vessel_id: doc.vessel_id,
      rows: rows,
      byId: byId
    };
  }

  function maskHas(mask, bit) {
    return ((mask >>> bit) & 1) === 1;
  }

  function groupHits(mask, codes, table) {
    if (!codes.length) return true;
    for (let i = 0; i < codes.length; i++) {
      const item = dictHas(table, codes[i]) ? table[codes[i]] : null;
      if (item && maskHas(mask, item.bit)) return true;
    }
    return false;
  }

  function cruiseMatches(row, sidecarRow, sel, needActivity) {
    if (!row || !Number.isInteger(row.f)) return false;
    sel = sel || emptySelection();
    if (sel.archive.length || sel.device.length) {
      if (!groupHits(row.f, sel.archive, ARCHIVE_BY_ID)) return false;
      if (!groupHits(row.f, sel.device, DEVICE_BY_ID)) return false;
    }
    if (needActivity && sel.activity.length) {
      if (!sidecarRow) return false;
      let hit = false;
      for (let i = 0; i < sel.activity.length; i++) {
        if (sidecarRow.codes.indexOf(sel.activity[i]) !== -1) { hit = true; break; }
      }
      if (!hit) return false;
    }
    return true;
  }

  function matchingCruiseIds(index, sidecar, sel, needActivity) {
    const ids = [];
    if (!index) return ids;
    index.rows.forEach(row => {
      const side = sidecar && sidecar.byId ? sidecar.byId.get(row.cruise_id) : null;
      if (cruiseMatches(row, side, sel, needActivity)) ids.push(row.cruise_id);
    });
    return ids;
  }

  function loadSidecar(id, force) {
    if (!isPilot(id) || !activityEnabledFor(id)) return Promise.resolve(null);
    const key = DATASET_RELEASE + '|' + id;
    if (force) sidecarDoc.delete(key);
    else if (sidecarDoc.has(key)) return Promise.resolve(sidecarDoc.get(key));
    if (sidecarP.has(key)) return sidecarP.get(key);
    const path = sidecarPath(DATASET_RELEASE, id);
    if (!path) return Promise.resolve(null);
    stats.sidecarFetches += 1;
    const gen = ++dsSidecarGen;
    const p = loadIndex(id, false).then(index => {
      return fetchJson(path, {fresh: !!force}).then(doc => {
        const parsed = validateSidecar(doc, index);
        if (!parsed) throw new Error('sidecar');
        if (sidecarP.get(key) === p) {
          sidecarDoc.set(key, parsed);
          sidecarP.delete(key);
        }
        parsed.generation = gen;
        return parsed;
      });
    }).catch(err => {
      if (sidecarP.get(key) === p) sidecarP.delete(key);
      throw err;
    });
    sidecarP.set(key, p);
    return p;
  }

  function currentHref() {
    try { return location.href; } catch (err) { return 'vessel.html'; }
  }

  function datasetRestrictionActive() {
    const parsed = dsParsed || parseDatasetHref(currentHref(), {vesselId: vesselId});
    return !!(parsed && parsed.hasDatasetKey);
  }

  function sharingBlocked() {
    if (!datasetRestrictionActive() && dsView === 'idle') return false;
    if (dsView === 'bad-ds' || dsView === 'bad-year' || dsView === 'bad-type' || dsView === 'unavailable' || dsView === 'wait' || dsView === 'scope-error') return true;
    const parsed = dsParsed;
    if (!parsed) return false;
    if (parsed.yearTokens.length > 1 || parsed.typeTokens.length > 1 || parsed.cruiseTokens.length > 1) return true;
    if (parsed.cruiseTokens.length === 1) {
      const cid = parsed.cruise;
      if (!cid || !CRUISE_ID.test(cid)) return true;
      const index = indexDoc.get(vesselId);
      if (!index) return true;
      if (!index.byId.has(cid)) return true;
    }
    return false;
  }

  function canonicalShareHref() {
    if (sharingBlocked()) return '';
    const href = currentHref();
    const parsed = parseDatasetHref(href, {vesselId: vesselId});
    if (!parsed.hasDatasetKey) return href;
    const filters = urlFilters();
    return new URL(serializeDatasetHref(href, dsCommitted, {
      vesselId: vesselId,
      year: filters.year || '',
      type: filters.type || '',
      cruise: openId || '',
      hash: parsed.hash
    }), href).toString();
  }

  function applyTrackMembership() {
    const tk = tracks || (typeof window !== 'undefined' ? window.RV_VESSEL_TRACKS : null);
    if (!tk) return;
    tracks = tk;
    const blocked = dsView === 'bad-ds' || dsView === 'bad-year' || dsView === 'bad-type' || dsView === 'unavailable' || dsView === 'wait' || dsView === 'scope-error';
    tk.datasetBlock = blocked;
    if (blocked) {
      tk.datasetKeep = function () { return false; };
    } else if (dsMatchIds) {
      const allow = dsMatchIds;
      tk.datasetKeep = function (feature) {
        const cid = feature && feature.properties ? String(feature.properties.cruise_id || '') : '';
        return !!(cid && allow.has(cid));
      };
    } else {
      tk.datasetKeep = null;
      tk.datasetBlock = false;
    }
    if (typeof tk.apply === 'function') tk.apply();
  }

  function dsHost() {
    let host = document.getElementById('ds-host');
    if (host) return host;
    const cruises = document.getElementById('cruises') || document.getElementById('r2r-cr');
    if (!cruises || !window.RV || !RV.h) return null;
    host = h('div', {id: 'ds-host', class: 'mt-2', hidden: true});
    cruises.parentNode.insertBefore(host, cruises);
    return host;
  }

  function triggerLabel() {
    const n = selectionCount(dsCommitted);
    return n ? ('Datasets (' + n + ')') : 'Datasets';
  }

  function cruiseWord(n) {
    return n === 1 ? '1 cruise matched' : (String(n) + ' cruises matched');
  }

  function wouldMatchWord(n) {
    return n === 1 ? '1 cruise would match' : (String(n) + ' cruises would match');
  }

  function optionCount(index, sidecar, sel, group, code, baseIds) {
    const probe = copySelection(sel);
    probe[group] = [code];
    const needActivity = group === 'activity' || probe.activity.length > 0;
    if (needActivity && activityEnabledFor(vesselId) && !sidecar) return 0;
    let n = 0;
    index.rows.forEach(row => {
      if (baseIds && !baseIds.has(row.cruise_id)) return;
      const side = sidecar && sidecar.byId ? sidecar.byId.get(row.cruise_id) : null;
      if (group !== 'activity') probe.activity = sel.activity.slice();
      if (cruiseMatches(row, side, probe, needActivity && activityEnabledFor(vesselId))) n += 1;
    });
    return n;
  }

  function trackModel() {
    return tracks || (typeof window !== 'undefined' ? window.RV_VESSEL_TRACKS : null);
  }

  function trackLoadFailed() {
    const tk = trackModel();
    return !!(tk && tk.tracksFailed);
  }

  function tracksPending() {
    const tk = trackModel();
    if (!tk || !tk.byId || tk.tracksFailed) return false;
    return !tk.tracksReady;
  }

  function trackCountsReady() {
    return !tracksPending() && !trackLoadFailed();
  }

  let dsApplyDepth = 0;

  function datasetViewBlocked() {
    return dsView === 'bad-ds' || dsView === 'bad-year' || dsView === 'bad-type' || dsView === 'unavailable' || dsView === 'scope-error' || dsView === 'wait';
  }

  function hookTrackApply() {
    const tk = trackModel();
    if (!tk || typeof tk.apply !== 'function' || tk.apply.__dsWrapped) return;
    const orig = tk.apply;
    function wrapped() {
      const result = orig.apply(tk, arguments);
      if (dsApplyDepth) return result;
      /* bad-year and bad-type come from the year or type in the link. A later
         valid choice updates that link and calls apply, so settle again.
         bad-ds, unavailable, wait, and scope-error do not recover from a
         year or type change and stay as they are. */
      if (dsView === 'bad-year' || dsView === 'bad-type') {
        dsApplyDepth += 1;
        try { settleDataset(false); } finally { dsApplyDepth -= 1; }
        return result;
      }
      if (!(selectionCount(dsCommitted) && (dsView === 'ready' || dsView === 'none'))) return result;
      dsApplyDepth += 1;
      try { finishMatch(); } finally { dsApplyDepth -= 1; }
      return result;
    }
    wrapped.__dsWrapped = true;
    tk.apply = wrapped;
  }

  function refreshDatasetForTracks() {
    const tk = trackModel();
    if (tk) tracks = tk;
    hookTrackApply();
    if (datasetViewBlocked()) {
      settleDataset(false);
      return;
    }
    if (dsOpen) renderDatasetUi();
    if (selectionCount(dsCommitted) || dsView === 'ready' || dsView === 'none') finishMatch();
  }

  function baseEligibleIds() {
    const tk = trackModel();
    const ids = new Set();
    if (trackLoadFailed()) return ids;
    if (!tk || !tk.byId || !tk.tracksReady) {
      const index = indexDoc.get(vesselId);
      if (index) index.rows.forEach(row => ids.add(row.cruise_id));
      return ids;
    }
    tk.byId.forEach((feature, cid) => {
      const year = feature && feature.properties ? feature.properties.year : null;
      const type = feature && feature.properties ? feature.properties.type : null;
      if (tk.y && String(year) !== String(tk.y)) return;
      if (tk.t && type !== tk.t) return;
      ids.add(String(cid));
    });
    return ids;
  }

  function renderDatasetUi() {
    const host = dsHost();
    if (!host || !window.RV || !RV.h) return;
    if (!datasetMaster || !isPilot(vesselId)) {
      if (datasetRestrictionActive()) {
        host.hidden = false;
        host.replaceChildren(
          h('div', {id: 'ds-recovery', class: 'rv-ds-recovery alert alert-warning', role: 'status'},
            'Dataset filters unavailable'),
          h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-guard'}, 'Clear datasets')
        );
        const btn = host.querySelector('#ds-clear-guard');
        if (btn) btn.addEventListener('click', clearDatasets);
      } else {
        host.hidden = true;
        host.replaceChildren();
      }
      return;
    }
    host.hidden = false;
    const wrap = h('div', {class: 'rv-ds'});
    const trigger = h('button', {
      type: 'button',
      class: 'btn btn-outline-secondary rv-ds-trigger',
      id: 'ds-trigger',
      'aria-expanded': dsOpen ? 'true' : 'false',
      'aria-controls': 'ds-chooser'
    }, triggerLabel());
    wrap.append(trigger);
    const chooser = h('div', {id: 'ds-chooser', class: 'rv-ds-chooser', hidden: !dsOpen});
    chooser.append(h('h3', {class: 'h6'}, 'Datasets'));
    const draft = dsDraft || copySelection(dsCommitted);
    const index = indexDoc.get(vesselId);
    const sidecar = sidecarDoc.get(DATASET_RELEASE + '|' + vesselId);
    const baseIds = baseEligibleIds();
    chooser.append(buildGroup('Archive', 'archive', DS_ARCHIVES, draft, index, sidecar, baseIds, false));
    chooser.append(buildDeviceGroup(draft, index, sidecar, baseIds));
    if (activityEnabledFor(vesselId)) chooser.append(buildActivityGroup(draft, index, sidecar, baseIds));
    dsLastPreview = '';
    const preview = h('p', {id: 'ds-preview', class: 'rv-ds-status', role: 'status', 'aria-live': 'polite'});
    chooser.append(preview);
    const actions = h('div', {class: 'rv-ds-actions'});
    actions.append(
      h('button', {type: 'button', class: 'btn btn-primary', id: 'ds-apply'}, 'Apply'),
      h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-cancel'}, 'Cancel'),
      h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear'}, 'Clear datasets')
    );
    chooser.append(actions);
    wrap.append(chooser);
    const chips = h('div', {id: 'ds-active', class: 'rv-ds-chips'});
    appendChips(chips, dsCommitted);
    wrap.append(chips);
    if (dsCommitted.archive.length && dsCommitted.activity.length && activityEnabledFor(vesselId)) {
      wrap.append(h('p', {id: 'ds-both-note', class: 'rv-ds-note small'}, DS_NOTE_BOTH));
    }
    const recovery = h('div', {id: 'ds-recovery', class: 'rv-ds-recovery'});
    fillRecovery(recovery);
    wrap.append(recovery);
    const status = h('p', {id: 'ds-status', class: 'rv-ds-status', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true'});
    status.textContent = statusText();
    wrap.append(status);
    host.replaceChildren(wrap);
    bindDatasetUi(host);
    if (dsOpen) updatePreview();
  }

  function buildGroup(legend, group, items, draft, index, sidecar, baseIds, secondaryOnly) {
    const field = h('fieldset', {});
    field.append(h('legend', {}, legend));
    items.forEach(item => {
      const code = item.id;
      if (secondaryOnly && DS_PRIMARY_DEVICES.indexOf(code) !== -1) return;
      if (!secondaryOnly && group === 'device' && DS_PRIMARY_DEVICES.indexOf(code) === -1) return;
      const selected = draft[group].indexOf(code) !== -1;
      let count = '';
      const needSide = draft.activity.length > 0 && activityEnabledFor(vesselId);
      if (index && trackCountsReady() && (!needSide || sidecar)) count = String(optionCount(index, sidecar, draftWithout(draft, group), group, code, baseIds));
      if (code === 'xbt' && !selected && count === '0') return;
      field.append(choiceRow(code, item.label, selected, count, group));
    });
    return field;
  }

  function draftWithout(draft, group) {
    const next = copySelection(draft);
    next[group] = [];
    return next;
  }

  function buildDeviceGroup(draft, index, sidecar, baseIds) {
    const field = h('fieldset', {});
    field.append(h('legend', {}, 'Data type'));
    DS_DEVICES.forEach(item => {
      if (DS_PRIMARY_DEVICES.indexOf(item.id) === -1) return;
      const selected = draft.device.indexOf(item.id) !== -1;
      const needSide = draft.activity.length > 0 && activityEnabledFor(vesselId);
      const count = index && trackCountsReady() && (!needSide || sidecar) ? String(optionCount(index, sidecar, draftWithout(draft, 'device'), 'device', item.id, baseIds)) : '';
      field.append(choiceRow(item.id, item.label, selected, count, 'device'));
    });
    const more = h('details', {id: 'ds-more-types'});
    const anySecondary = DS_DEVICES.some(item => DS_PRIMARY_DEVICES.indexOf(item.id) === -1 && draft.device.indexOf(item.id) !== -1);
    if (anySecondary) more.open = true;
    more.append(h('summary', {}, 'More data types'));
    DS_DEVICES.forEach(item => {
      if (DS_PRIMARY_DEVICES.indexOf(item.id) !== -1) return;
      const selected = draft.device.indexOf(item.id) !== -1;
      const needSide = draft.activity.length > 0 && activityEnabledFor(vesselId);
      const count = index && trackCountsReady() && (!needSide || sidecar) ? String(optionCount(index, sidecar, draftWithout(draft, 'device'), 'device', item.id, baseIds)) : '';
      if (item.id === 'xbt' && !selected && count === '0') return;
      more.append(choiceRow(item.id, item.label, selected, count, 'device'));
    });
    field.append(more);
    return field;
  }

  function buildActivityGroup(draft, index, sidecar, baseIds) {
    const field = h('fieldset', {id: 'ds-activity-group'});
    field.append(h('legend', {}, 'Activity'));
    if (dsSidecarState === 'failed' && !dsCommitted.activity.length && !(dsDraft && dsDraft.activity.length)) {
      field.append(h('p', {id: 'ds-activity-fail'}, 'Activity choices unavailable'));
      field.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-retry-activity'}, 'Retry activities'));
      return field;
    }
    if (dsSidecarState === 'failed' && (dsCommitted.activity.length || (dsParsed && dsParsed.selection.activity.length))) {
      field.append(h('p', {id: 'ds-activity-fail'}, 'Activity filters unavailable'));
      return field;
    }
    const note = h('p', {id: 'ds-activity-note', class: 'small'}, DS_NOTE_COVER);
    field.append(note);
    field.setAttribute('aria-describedby', 'ds-activity-note');
    DS_ACTIVITIES.forEach(item => {
      const selected = draft.activity.indexOf(item.code) !== -1;
      const count = sidecar && index && trackCountsReady() ? String(optionCount(index, sidecar, draftWithout(draft, 'activity'), 'activity', item.code, baseIds)) : '';
      field.append(choiceRow(item.code, item.label, selected, count, 'activity'));
    });
    return field;
  }

  function choiceRow(code, label, selected, count, group) {
    const row = h('div', {class: 'rv-ds-choice'});
    const input = h('input', {type: 'checkbox', id: 'ds-choice-' + code, 'data-ds-group': group, 'data-ds-code': code});
    input.checked = !!selected;
    if (count !== '') input.setAttribute('aria-describedby', 'ds-num-' + code);
    const lab = h('label', {for: 'ds-choice-' + code}, label);
    row.append(input, lab);
    if (count !== '') row.append(h('span', {id: 'ds-num-' + code, class: 'rv-ds-count'}, count + (count === '1' ? ' cruise' : ' cruises')));
    return row;
  }

  function choiceCountText(n) {
    return String(n) + (n === 1 ? ' cruise' : ' cruises');
  }

  function updateChoiceCounts() {
    const index = indexDoc.get(vesselId);
    if (!index || !trackCountsReady()) return;
    const sidecar = sidecarDoc.get(DATASET_RELEASE + '|' + vesselId);
    const draft = dsDraft || readDraftFromDom();
    const baseIds = baseEligibleIds();
    function paint(group, code, needSidecar) {
      const span = document.getElementById('ds-num-' + code);
      if (!span) return;
      if (needSidecar && !sidecar) {
        if (span.textContent !== '') span.textContent = '';
        return;
      }
      const text = choiceCountText(optionCount(index, sidecar, draftWithout(draft, group), group, code, baseIds));
      if (span.textContent !== text) span.textContent = text;
    }
    const needSide = activityEnabledFor(vesselId) && draft.activity.length > 0;
    DS_ARCHIVES.forEach(item => paint('archive', item.id, needSide));
    DS_DEVICES.forEach(item => paint('device', item.id, needSide));
    if (activityEnabledFor(vesselId)) DS_ACTIVITIES.forEach(item => paint('activity', item.code, true));
  }

  function appendChips(host, sel) {
    function add(group, code, label, removeName) {
      const chip = h('span', {class: 'rv-ds-chip'});
      chip.append(h('span', {}, label));
      const btn = h('button', {
        type: 'button',
        class: 'btn btn-sm btn-outline-secondary',
        'data-ds-remove': group,
        'data-ds-code': code,
        'aria-label': removeName
      }, 'Remove');
      chip.append(btn);
      host.append(chip);
    }
    sel.archive.forEach(code => add('archive', code, ARCHIVE_BY_ID[code].label, 'Remove archive filter ' + ARCHIVE_BY_ID[code].label));
    sel.device.forEach(code => add('device', code, DEVICE_BY_ID[code].label, 'Remove data type filter ' + DEVICE_BY_ID[code].label));
    sel.activity.forEach(code => add('activity', code, ACTIVITY_BY_CODE[code].label, 'Remove activity filter ' + ACTIVITY_BY_CODE[code].label));
  }

  function fillRecovery(box) {
    if (dsView === 'unavailable' && dsParsed && dsParsed.reason === 'activity-off') {
      box.append(h('p', {role: 'status'}, 'Dataset filters unavailable'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-guard'}, 'Clear datasets'));
      return;
    }
    if (dsView === 'unavailable' && dsCommitted.activity.length) {
      box.append(h('p', {role: 'status'}, 'Activity filters unavailable'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-retry-activity'}, 'Retry activities'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-activity'}, 'Clear activities'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-guard'}, 'Clear datasets'));
      return;
    }
    if (dsView === 'unavailable') {
      box.append(h('p', {role: 'status'}, 'Dataset filters unavailable'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-retry-index'}, 'Retry'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-guard'}, 'Clear datasets'));
      return;
    }
    if (dsView === 'bad-ds') {
      box.append(h('p', {role: 'status'}, 'Check the dataset filters in this link'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-edit'}, 'Edit'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-guard'}, 'Clear datasets'));
      return;
    }
    if (dsView === 'bad-year') {
      box.append(h('p', {role: 'status'}, 'Check the year in this link'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-year'}, 'Clear year'));
      return;
    }
    if (dsView === 'bad-type') {
      box.append(h('p', {role: 'status'}, 'Check the type in this link'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-type'}, 'Clear type'));
      return;
    }
    if (dsView === 'none' && selectionCount(dsCommitted)) {
      box.append(h('p', {role: 'status'}, 'No cruise tracks match these filters.'));
      box.append(h('button', {type: 'button', class: 'btn btn-outline-secondary', id: 'ds-clear-guard'}, 'Clear datasets'));
    }
  }

  function statusText() {
    if (dsView === 'wait') return 'Loading dataset filters';
    if (dsView === 'unavailable') return dsCommitted.activity.length ? 'Activity filters unavailable' : 'Dataset filters unavailable';
    if (dsView === 'bad-ds') return 'Check the dataset filters in this link';
    if (dsView === 'bad-year') return 'Check the year in this link';
    if (dsView === 'bad-type') return 'Check the type in this link';
    if (dsView === 'none') return 'No cruise tracks match these filters.';
    if (selectionCount(dsCommitted) && dsMatchIds) return cruiseWord(dsMatchIds.size);
    return '';
  }

  function readDraftFromDom() {
    const next = emptySelection();
    DS_ARCHIVES.forEach(item => {
      const el = document.getElementById('ds-choice-' + item.id);
      if (el && el.checked) next.archive.push(item.id);
    });
    DS_DEVICES.forEach(item => {
      const el = document.getElementById('ds-choice-' + item.id);
      if (el && el.checked) next.device.push(item.id);
    });
    DS_ACTIVITIES.forEach(item => {
      const el = document.getElementById('ds-choice-' + item.code);
      if (el && el.checked) next.activity.push(item.code);
    });
    return next;
  }

  function bindDatasetUi(host) {
    const trigger = host.querySelector('#ds-trigger');
    if (trigger) trigger.addEventListener('click', toggleChooser);
    host.querySelectorAll('input[data-ds-code]').forEach(input => {
      input.addEventListener('change', () => {
        dsDraft = readDraftFromDom();
        schedulePreview();
      });
    });
    const applyBtn = host.querySelector('#ds-apply');
    if (applyBtn) applyBtn.addEventListener('click', applyDraft);
    const cancelBtn = host.querySelector('#ds-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', cancelDraft);
    const clearBtn = host.querySelector('#ds-clear');
    if (clearBtn) clearBtn.addEventListener('click', clearDatasets);
    host.querySelectorAll('[data-ds-remove]').forEach(btn => {
      btn.addEventListener('click', () => removeChip(btn.getAttribute('data-ds-remove'), btn.getAttribute('data-ds-code')));
    });
    const clearGuard = host.querySelector('#ds-clear-guard');
    if (clearGuard) clearGuard.addEventListener('click', clearDatasets);
    const edit = host.querySelector('#ds-edit');
    if (edit) edit.addEventListener('click', () => { dsDraft = emptySelection(); openChooser(true); });
    const retryIndex = host.querySelector('#ds-retry-index');
    if (retryIndex) retryIndex.addEventListener('click', retryDatasetLoad);
    const retryAct = host.querySelector('#ds-retry-activity');
    if (retryAct) retryAct.addEventListener('click', retryActivities);
    const clearAct = host.querySelector('#ds-clear-activity');
    if (clearAct) clearAct.addEventListener('click', clearActivities);
    const clearYear = host.querySelector('#ds-clear-year');
    if (clearYear) clearYear.addEventListener('click', () => clearBaseField('year'));
    const clearType = host.querySelector('#ds-clear-type');
    if (clearType) clearType.addEventListener('click', () => clearBaseField('type'));
  }

  function toggleChooser() {
    if (dsOpen) cancelDraft();
    else openChooser(true);
  }

  function openChooser(focusFirst) {
    dsOpen = true;
    dsDraft = dsDraft || copySelection(dsCommitted);
    const needIndex = datasetMaster && isPilot(vesselId);
    const needSide = activityEnabledFor(vesselId);
    renderDatasetUi();
    if (needIndex && dsIndexState !== 'ready') settleDataset(false);
    else if (needSide && dsSidecarState !== 'ready' && dsSidecarState !== 'failed') loadSidecarForUi();
    if (focusFirst) {
      const first = document.querySelector('#ds-chooser input[type="checkbox"]');
      if (first && first.focus) first.focus();
    }
  }

  function cancelDraft() {
    dsOpen = false;
    dsDraft = null;
    renderDatasetUi();
    const trigger = document.getElementById('ds-trigger');
    if (trigger && trigger.focus) trigger.focus();
  }

  function schedulePreview() {
    if (dsPreviewTimer) clearTimeout(dsPreviewTimer);
    dsPreviewTimer = setTimeout(updatePreview, 40);
  }

  function updatePreview() {
    const el = document.getElementById('ds-preview');
    if (!el) return;
    const index = indexDoc.get(vesselId);
    if (trackLoadFailed()) {
      if (el.textContent !== '' || dsLastPreview !== '') {
        dsLastPreview = '';
        el.textContent = '';
      }
      return;
    }
    if (tracksPending()) {
      if (el.textContent !== 'Loading cruise tracks') {
        dsLastPreview = 'Loading cruise tracks';
        el.textContent = 'Loading cruise tracks';
      }
      return;
    }
    if (!index) {
      dsLastPreview = '';
      el.textContent = '';
      return;
    }
    const sidecar = sidecarDoc.get(DATASET_RELEASE + '|' + vesselId);
    const draft = dsDraft || readDraftFromDom();
    if (draft.activity.length && activityEnabledFor(vesselId) && !sidecar) {
      const text = dsSidecarState === 'failed' ? 'Activity choices unavailable' : 'Loading activity filters';
      if (el.textContent !== text) {
        dsLastPreview = text;
        el.textContent = text;
      }
      updateChoiceCounts();
      return;
    }
    const ids = matchingCruiseIds(index, sidecar, draft, draft.activity.length > 0);
    const base = baseEligibleIds();
    const n = ids.filter(id => base.has(id)).length;
    const text = wouldMatchWord(n);
    if (el.textContent !== text) {
      dsLastPreview = text;
      el.textContent = text;
    }
    updateChoiceCounts();
  }

  function writeDatasetUrl(sel, mode, extra) {
    extra = extra || {};
    const href = currentHref();
    const filters = urlFilters();
    const next = extra.repair
      ? stripDatasetNamespace(href, {vesselId: vesselId, keepBase: true, selection: sel, hash: extra.hash})
      : serializeDatasetHref(href, sel, {
        vesselId: vesselId,
        year: extra.year != null ? extra.year : (filters.year || ''),
        type: extra.type != null ? extra.type : (filters.type || ''),
        cruise: extra.cruise != null ? extra.cruise : (openId || ''),
        hash: extra.hash != null ? extra.hash : (parseDatasetHref(href, {vesselId: vesselId}).hash),
        keepRejectedBase: true
      });
    const abs = new URL(next, href);
    const stored = {year: filters.year, type: filters.type};
    const scroll = window.scrollY || 0;
    /* A fresh visit often has no history.state. Snapshot the outgoing entry
       before any dataset push, including a dataset-only Apply, so Back can
       restore the year and type that were showing. Cruise open and close keep
       the same Back/Forward metadata as writeUrl. */
    if (mode === 'push') {
      const outgoing = stateCopy();
      outgoing.rvFilters = stored;
      if (extra.cruiseNav) outgoing.rvScroll = scroll;
      history.replaceState(outgoing, '', location.href);
    }
    const state = extra.cruiseNav && mode === 'push' ? {} : stateCopy();
    state.rvFilters = stored;
    if (extra.cruiseNav) {
      state.rvCruise = extra.cruise || '';
      state.rvScroll = scroll;
      state.rvPushed = mode === 'push';
    } else if (mode === 'push' && openId) {
      /* A dataset change while a cruise is open keeps that cruise in the new
         entry. Close must replace this entry, not Back into the previous one
         that still has the same cruise. */
      state.rvPushed = false;
      pushed = false;
    }
    if (mode === 'push') history.pushState(state, '', abs);
    else history.replaceState(state, '', abs);
  }

  function filtersFromHref(href) {
    try {
      const dest = href instanceof URL ? href : new URL(String(href), location.href);
      return {year: dest.searchParams.get('year') || '', type: dest.searchParams.get('type') || ''};
    } catch (err) {
      return {year: '', type: ''};
    }
  }

  function snapshotOutgoingFilters() {
    const filters = urlFilters();
    const outgoing = stateCopy();
    outgoing.rvFilters = {year: filters.year || '', type: filters.type || ''};
    history.replaceState(outgoing, '', location.href);
  }

  function pushDatasetHistory(state, url) {
    snapshotOutgoingFilters();
    const next = state || {};
    /* The copied state can still hold the outgoing year or type after Back.
       The new entry must describe its own URL. */
    next.rvFilters = filtersFromHref(url);
    if (openId) {
      next.rvPushed = false;
      pushed = false;
    }
    history.pushState(next, '', url);
  }

  function applyDraft() {
    const draft = readDraftFromDom();
    if (dsView === 'bad-ds' && !selectionCount(draft)) return;
    if (sameSelection(draft, dsCommitted) && dsView !== 'bad-ds') {
      dsOpen = false;
      dsDraft = null;
      renderDatasetUi();
      return;
    }
    dsCommitted = copySelection(draft);
    dsOpen = false;
    dsDraft = null;
    writeDatasetUrl(dsCommitted, 'push', {repair: dsView === 'bad-ds'});
    settleDataset(false);
    const trigger = document.getElementById('ds-trigger');
    if (trigger && trigger.focus) trigger.focus();
  }

  function removeChip(group, code) {
    const next = copySelection(dsCommitted);
    next[group] = next[group].filter(item => item !== code);
    dsCommitted = next;
    dsDraft = null;
    dsOpen = false;
    writeDatasetUrl(dsCommitted, 'push');
    settleDataset(false);
    const trigger = document.getElementById('ds-trigger');
    if (trigger && trigger.focus) trigger.focus();
  }

  function clearDatasets() {
    const href = currentHref();
    const next = stripDatasetNamespace(href, {vesselId: vesselId, keepBase: true});
    const abs = new URL(next, href);
    pushDatasetHistory(stateCopy(), abs);
    dsCommitted = emptySelection();
    dsDraft = null;
    dsOpen = false;
    dsMatchIds = null;
    dsView = 'idle';
    settleDataset(false);
    const trigger = document.getElementById('ds-trigger');
    if (trigger && trigger.focus) trigger.focus();
  }

  function clearActivities() {
    const next = copySelection(dsCommitted);
    next.activity = [];
    dsCommitted = next;
    writeDatasetUrl(dsCommitted, 'push');
    settleDataset(false);
    const trigger = document.getElementById('ds-trigger');
    if (trigger && trigger.focus) trigger.focus();
  }

  function retryFailedTracks() {
    const tk = trackModel();
    if (!trackLoadFailed() || !tk || typeof tk.retryTracks !== 'function') return Promise.resolve(!trackLoadFailed());
    return Promise.resolve(tk.retryTracks()).then(() => !trackLoadFailed(), () => false);
  }

  function retryDatasetLoad() {
    retryFailedTracks().then(() => settleDataset(true), () => settleDataset(true));
  }

  function retryActivities() {
    const resume = () => {
      dsSidecarState = 'pending';
      loadSidecar(vesselId, true).then(() => {
        dsSidecarState = 'ready';
        settleDataset(false);
        const first = document.getElementById('ds-choice-water-column');
        if (first && first.focus) first.focus();
      }).catch(() => {
        dsSidecarState = 'failed';
        settleDataset(false);
      });
    };
    if (trackLoadFailed()) retryFailedTracks().then(resume, resume);
    else resume();
  }

  function clearBaseField(field) {
    const url = new URL(location.href);
    url.searchParams.delete(field);
    pushDatasetHistory(stateCopy(), url);
    /* A blocked duplicate link can leave the dropdown and the track model out of
       step. Clear through the input handler so TK.y and TK.t follow the controls,
       and keep that restore from rewriting the URL a second time. */
    const wasRestoring = restoringBaseFilters;
    restoringBaseFilters = true;
    try {
      if (field === 'year') {
        const year = yearControl();
        const mapyr = mapYearControl();
        if (year) {
          year.value = '';
          year.dispatchEvent(new Event('input'));
        }
        if (mapyr) mapyr.value = '';
      }
      if (field === 'type') {
        const type = typeControl();
        if (type) {
          type.value = '';
          type.dispatchEvent(new Event('input'));
        }
      }
    } finally {
      restoringBaseFilters = wasRestoring;
    }
    restoreSavedFilters();
    settleDataset(false);
  }

  function loadSidecarForUi() {
    if (!activityEnabledFor(vesselId)) return;
    dsSidecarState = 'pending';
    const rev = dsRevision;
    loadSidecar(vesselId, false).then(() => {
      if (rev !== dsRevision) return;
      dsSidecarState = 'ready';
      if (dsOpen) renderDatasetUi();
      if (dsCommitted.activity.length) settleDataset(false);
    }).catch(() => {
      if (rev !== dsRevision) return;
      dsSidecarState = 'failed';
      if (dsOpen) renderDatasetUi();
      if (dsCommitted.activity.length) settleDataset(false);
    });
  }

  function unrestrictedBaseValue(value) {
    return !value || value === 'all';
  }

  function persistentBaseProblem(parsed) {
    if (!parsed) return '';
    if (parsed.yearTokens.length > 1) return 'bad-year';
    if (parsed.typeTokens.length > 1) return 'bad-type';
    if (parsed.yearTokens.length === 1) {
      const tok = parsed.yearTokens[0];
      if (!tok.nameOk || !tok.valueOk) return 'bad-year';
      /* yearTypeProblem treats an empty year and year=all as unrestricted.
         Keep that same pair here so restoreSavedFilters can still apply type. */
      if (!unrestrictedBaseValue(tok.value)) {
        if (!/^\d{4}$/.test(tok.value)) return 'bad-year';
        if (tok.rawValue !== tok.value && tok.rawValue !== encodeOwned(tok.value) && tok.rawValue !== encodeURIComponent(tok.value)) return 'bad-year';
      }
    }
    if (parsed.typeTokens.length === 1) {
      const tok = parsed.typeTokens[0];
      if (!tok.nameOk || !tok.valueOk) return 'bad-type';
      if (!unrestrictedBaseValue(tok.value)) {
        if (/[<>]/.test(tok.value) || /[\u0000-\u001f]/.test(tok.value)) return 'bad-type';
        const encoded = /%[0-9A-Fa-f]{2}/.test(tok.rawValue) || tok.rawValue.indexOf('+') !== -1;
        if (encoded && typeControl() && !optionValue(typeControl(), tok.value)) return 'bad-type';
      }
    }
    return '';
  }

  function yearTypeProblem(parsed) {
    if (!parsed || !parsed.hasDatasetKey) return '';
    if (parsed.yearTokens.length > 1) return 'bad-year';
    if (parsed.typeTokens.length > 1) return 'bad-type';
    if (parsed.yearTokens.length === 1) {
      const year = parsed.year;
      if (year && year !== 'all') {
        if (!/^\d{4}$/.test(year)) return 'bad-year';
        if (!yearStillLoading(year) && !optionValue(yearControl(), year) && !optionValue(mapYearControl(), year) && yearControl()) return 'bad-year';
      }
    }
    if (parsed.typeTokens.length === 1) {
      const type = parsed.type;
      if (type && type !== 'all') {
        if (/[<>]/.test(type) || /[\u0000-\u001f]/.test(type)) return 'bad-type';
        if (typeControl() && !optionValue(typeControl(), type)) return 'bad-type';
      }
    }
    return '';
  }

  function settleDataset(forceIndex) {
    const rev = ++dsRevision;
    dsParsed = parseDatasetHref(currentHref(), {vesselId: vesselId});
    if (!dsParsed.hasDatasetKey && !datasetMaster) {
      dsView = 'idle';
      dsMatchIds = null;
      dsCommitted = emptySelection();
      applyTrackMembership();
      renderDatasetUi();
      return;
    }
    if (dsParsed.state === 'scope-error' || dsParsed.state === 'unavailable' || dsParsed.state === 'bad-ds') {
      dsView = dsParsed.state;
      dsMatchIds = new Set();
      dsCommitted = emptySelection();
      applyTrackMembership();
      renderDatasetUi();
      annotateDatasetRows();
      return;
    }
    const baseProblem = yearTypeProblem(dsParsed) || persistentBaseProblem(dsParsed);
    if (baseProblem) {
      dsView = baseProblem;
      dsMatchIds = new Set();
      applyTrackMembership();
      renderDatasetUi();
      return;
    }
    dsCommitted = copySelection(dsParsed.selection);
    const needIndex = selectionCount(dsCommitted) > 0 || dsOpen;
    const needSide = activityEnabledFor(vesselId) && (dsCommitted.activity.length > 0 || dsOpen);
    if (!needIndex && !dsParsed.hasDatasetKey) {
      dsView = 'idle';
      dsMatchIds = null;
      applyTrackMembership();
      renderDatasetUi();
      annotateDatasetRows();
      return;
    }
    if (needIndex && !indexDoc.get(vesselId)) {
      dsView = selectionCount(dsCommitted) ? 'wait' : dsView;
      if (selectionCount(dsCommitted)) {
        dsMatchIds = new Set();
        applyTrackMembership();
      }
      renderDatasetUi();
      const gen = ++dsIndexGen;
      loadIndex(vesselId, !!forceIndex).then(() => {
        if (rev !== dsRevision || gen !== dsIndexGen) return;
        dsIndexState = 'ready';
        settleDataset(false);
      }).catch(() => {
        if (rev !== dsRevision || gen !== dsIndexGen) return;
        dsIndexState = 'failed';
        if (selectionCount(dsCommitted)) {
          dsView = 'unavailable';
          dsMatchIds = new Set();
          applyTrackMembership();
        }
        renderDatasetUi();
      });
      return;
    }
    dsIndexState = indexDoc.get(vesselId) ? 'ready' : dsIndexState;
    if (needSide && !sidecarDoc.get(DATASET_RELEASE + '|' + vesselId)) {
      if (dsCommitted.activity.length) {
        dsView = 'wait';
        dsMatchIds = new Set();
        applyTrackMembership();
        renderDatasetUi();
      }
      const gen = dsSidecarGen;
      loadSidecar(vesselId, false).then(() => {
        if (rev !== dsRevision) return;
        dsSidecarState = 'ready';
        settleDataset(false);
      }).catch(() => {
        if (rev !== dsRevision) return;
        dsSidecarState = 'failed';
        if (dsCommitted.activity.length) {
          dsView = 'unavailable';
          dsMatchIds = new Set();
          applyTrackMembership();
        }
        renderDatasetUi();
      });
      if (!dsCommitted.activity.length) {
        finishMatch();
      }
      return;
    }
    if (dsCommitted.activity.length && dsSidecarState === 'failed') {
      dsView = 'unavailable';
      dsMatchIds = new Set();
      applyTrackMembership();
      renderDatasetUi();
      annotateDatasetRows();
      return;
    }
    finishMatch();
  }

  function finishMatch() {
    const index = indexDoc.get(vesselId);
    const sidecar = sidecarDoc.get(DATASET_RELEASE + '|' + vesselId);
    if (!selectionCount(dsCommitted)) {
      dsView = 'idle';
      dsMatchIds = null;
      applyTrackMembership();
      renderDatasetUi();
      annotateDatasetRows();
      announceDataset();
      return;
    }
    if (trackLoadFailed()) {
      dsView = 'unavailable';
      dsMatchIds = new Set();
      applyTrackMembership();
      renderDatasetUi();
      annotateDatasetRows();
      announceDataset();
      return;
    }
    if (!index) {
      dsView = 'unavailable';
      dsMatchIds = new Set();
      applyTrackMembership();
      renderDatasetUi();
      return;
    }
    if (dsCommitted.activity.length && activityEnabledFor(vesselId) && !sidecar) {
      dsView = dsSidecarState === 'failed' ? 'unavailable' : 'wait';
      dsMatchIds = new Set();
      applyTrackMembership();
      renderDatasetUi();
      annotateDatasetRows();
      announceDataset();
      return;
    }
    const ids = matchingCruiseIds(index, sidecar, dsCommitted, dsCommitted.activity.length > 0);
    const base = baseEligibleIds();
    const kept = ids.filter(id => base.has(id));
    dsMatchIds = new Set(kept);
    dsView = kept.length ? 'ready' : 'none';
    applyTrackMembership();
    renderDatasetUi();
    annotateDatasetRows();
    announceDataset();
  }

  function announceDataset() {
    const text = statusText();
    if (!text || text === dsAnnounced) return;
    dsAnnounced = text;
    const status = document.getElementById('ds-status');
    if (status) status.textContent = text;
  }

  function annotateDatasetRows() {
    const host = document.getElementById('r2r-cr');
    if (!host || dsAnnotating) return;
    dsAnnotating = true;
    try { annotateDatasetRowsBody(host); } finally { dsAnnotating = false; }
  }

  function annotateDatasetRowsBody(host) {
    const index = indexDoc.get(vesselId);
    const restricted = selectionCount(dsCommitted) > 0 || dsView === 'bad-ds' || dsView === 'unavailable' || dsView === 'wait' || dsView === 'none';
    host.querySelectorAll('tr[data-cid]').forEach(tr => {
      const cid = tr.getAttribute('data-cid') || '';
      let note = tr.querySelector('[data-ds-row-note]');
      const hasTrack = tracks && tracks.ids && tracks.ids.has(cid);
      let text = '';
      if (restricted && !hasTrack) text = 'No track';
      else if (restricted && dsMatchIds && !dsMatchIds.has(cid)) text = 'Outside dataset filter';
      if (!text) {
        if (note) note.remove();
        return;
      }
      if (!note) {
        note = h('span', {class: 'rv-ds-row-note', 'data-ds-row-note': '1'});
        const td = tr.firstElementChild;
        if (td) td.append(note);
      }
      note.textContent = text;
    });
    if (openId && dsMatchIds && selectionCount(dsCommitted) && !dsMatchIds.has(openId)) {
      const rec = document.querySelector('#rv-cruise-record [data-cruise-note]');
      if (rec && !rec.textContent) rec.textContent = 'Track outside current filters';
    }
    void index;
  }

  function dsOnPop() {
    dsOpen = false;
    dsDraft = null;
    settleDataset(false);
  }

  function onDatasetGuardPop() {
    dsOnPop();
  }

  function dsHandleWrite(cid, mode) {
    if (dsView === 'bad-ds' || dsView === 'unavailable' || dsView === 'bad-year' || dsView === 'bad-type' || dsView === 'scope-error' || dsView === 'wait') {
      return {handled: true, pushed: false};
    }
    if (!datasetRestrictionActive() && !selectionCount(dsCommitted)) return null;
    writeDatasetUrl(dsCommitted, mode, {cruise: cid || '', hash: cid ? '#cruises' : parseDatasetHref(currentHref(), {vesselId: vesselId}).hash, cruiseNav: true});
    return {handled: true, pushed: mode === 'push'};
  }

  function dsCopyLink() {
    if (!datasetRestrictionActive() && !selectionCount(dsCommitted)) return false;
    const note = document.querySelector('#rv-cruise-record [data-cruise-note]');
    if (sharingBlocked()) {
      if (note) note.textContent = 'This link cannot be copied until the filters are valid.';
      return true;
    }
    const url = canonicalShareHref();
    if (!url) return true;
    const fallback = () => {
      if (!note) return;
      note.replaceChildren(document.createTextNode('Copy this link:'));
      const input = h('input', {type: 'text', readonly: true, value: url, class: 'form-control form-control-sm mt-1', 'aria-label': 'Cruise record link'});
      note.append(input);
      input.focus();
      if (input.select) input.select();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => { if (note) note.textContent = 'Link copied.'; }).catch(fallback);
    } else fallback();
    return true;
  }

  function onDatasetKey(ev) {
    if (ev.key !== 'Escape' || !dsOpen) return;
    ev.preventDefault();
    cancelDraft();
  }

  function mountDatasetFilters() {
    if (typeof document === 'undefined') return;
    dsParsed = parseDatasetHref(currentHref(), {vesselId: vesselId});
    if (dsParsed.hasDatasetKey) {
      window.RV_DATASET_GUARD = true;
      const tk = tracks || window.RV_VESSEL_TRACKS;
      if (tk) { tk.datasetBlock = true; tracks = tk; }
    }
    if (!dsBound) {
      dsBound = true;
      document.addEventListener('keydown', onDatasetKey);
    }
    settleDataset(false);
    const tk = tracks || window.RV_VESSEL_TRACKS;
    if (tk && typeof tk.onTracks !== 'function') tk.onTracks = refreshDatasetForTracks;
    hookTrackApply();
    if (!dsHostWatch && document.getElementById('maptools')) {
      dsHostWatch = new MutationObserver(() => {
        if (dsAnnotating) return;
        if (tracks !== window.RV_VESSEL_TRACKS && window.RV_VESSEL_TRACKS) tracks = window.RV_VESSEL_TRACKS;
        const ready = tracks && tracks.byId && tracks.byId.size;
        if (ready && dsTrackSize !== tracks.byId.size) {
          dsTrackSize = tracks.byId.size;
          refreshDatasetForTracks();
        }
      });
      dsHostWatch.observe(document.getElementById('maptools'), {childList: true});
    }
  }

  function setDatasetFlags(opt) {
    opt = opt || {};
    if (Object.prototype.hasOwnProperty.call(opt, 'master')) datasetMaster = !!opt.master;
    if (Object.prototype.hasOwnProperty.call(opt, 'activity')) activitySwitch = !!opt.activity;
    if (Object.prototype.hasOwnProperty.call(opt, 'activityVessels')) {
      activityAllow = opt.activityVessels ? new Set(opt.activityVessels) : null;
    }
    sidecarDoc.clear();
    sidecarP.clear();
    if (mounted) settleDataset(false);
  }

  function getDatasetFlags() {
    return {master: datasetMaster, activity: activitySwitch, activityVessels: activityAllow ? Array.from(activityAllow) : null};
  }

  function earlyDatasetGuard() {
    if (typeof location === 'undefined' || typeof window === 'undefined') return;
    let path = '';
    try { path = location.pathname || ''; } catch (err) { return; }
    if (!/(^|\/)vessel\.html$/.test(path)) return;
    const parsed = parseDatasetHref(location.href, {});
    if (parsed.hasDatasetKey) window.RV_DATASET_GUARD = true;
  }

  earlyDatasetGuard();

  window.RV_CRUISE_RECORDS = {
    PILOT: FLEET_IDS.slice(),
    DISCLAIMER: DISCLAIMER,
    LIMITED_NOTICE: LIMITED_NOTICE,
    isPilot: isPilot,
    scheduleCruiseId: scheduleCruiseId,
    scheduleMatch: scheduleMatch,
    recordHref: recordHref,
    allowArchiveUrl: allowArchiveUrl,
    validateDirectory: validateDirectory,
    validateIndex: validateIndex,
    validateSidecar: validateSidecar,
    parseDatasetHref: parseDatasetHref,
    serializeDatasetHref: serializeDatasetHref,
    matchingCruiseIds: matchingCruiseIds,
    cruiseMatches: cruiseMatches,
    setDatasetFlags: setDatasetFlags,
    getDatasetFlags: getDatasetFlags,
    validatePart: validatePart,
    summaryHref: summaryHref,
    mountVessel: mountVessel,
    vesselPopupLink: vesselPopupLink,
    open: open,
    close: close,
    resetCache: resetCache,
    getStats: getStats
  };
})();
