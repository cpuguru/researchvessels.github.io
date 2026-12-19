/* Vessel ID copy controls for vessel.html. Mounts only on the five current identifier rows. */
(function () {
  const FIELDS = [
    {key: 'imo', label: 'IMO', numeric: true},
    {key: 'mmsi', label: 'MMSI', numeric: true},
    {key: 'cs', label: 'Call sign', numeric: false},
    {key: 'ices', label: 'ICES platform code', numeric: false},
    {key: 'id', label: 'Registry ID', numeric: false}
  ];
  const FALLBACK_MSG = 'Automatic copy unavailable. Copy the selected value using your keyboard or touch menu.';
  const SUCCESS_MS = 2000;
  const ICES_RE = /^[0-9A-Z]{4}$/;
  let watching = false;
  let pending = false;
  let actionToken = 0;
  let successTimer = 0;
  let fallbackBtn = null;

  function currentVessel() {
    if (!window.RV || typeof RV.qs !== 'function') return null;
    const reqId = RV.qs('id') || 'MV-0423';
    const palias = (RV.platformAlias && (RV.platformAlias(reqId) || RV.platformAlias(RV.resolveAlias(reqId)))) || '';
    if (palias) return null;
    const id = RV.resolveAlias ? RV.resolveAlias(reqId) : reqId;
    const table = RV.byId ? RV.byId() : {};
    return table[id] || null;
  }

  function hasControlChars(s) {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c < 32 || c === 127) return true;
    }
    return false;
  }

  function rejectedText(s) {
    const folded = s.toLowerCase();
    const compact = folded.replace(/\s+/g, '');
    if (compact === 'n/a' || compact === 'na' || folded === 'unknown' || folded === 'null' || folded === 'undefined') return true;
    if (s === '-') return true;
    return false;
  }

  function normalize(field, raw) {
    if (raw == null) return null;
    if (typeof raw === 'number') {
      if (!field.numeric) return null;
      if (!Number.isSafeInteger(raw) || raw <= 0) return null;
      return String(raw);
    }
    if (typeof raw !== 'string') return null;
    const s = raw.trim();
    if (!s || hasControlChars(s) || rejectedText(s)) return null;
    return s;
  }

  function displayedValue(dd) {
    const clone = dd.cloneNode(true);
    clone.querySelectorAll('button, .rv-id-fallback, .rv-newtab-sr, .visually-hidden').forEach(el => el.remove());
    return String(clone.textContent || '').trim();
  }

  function recordValue(vessel, field) {
    if (!vessel) return null;
    if (field.key === 'id') return vessel.id;
    if (field.key === 'ices') {
      const code = vessel.ices;
      if (typeof code !== 'string' || !ICES_RE.test(code)) return null;
      return code;
    }
    return vessel[field.key];
  }

  function statusEl() {
    return document.getElementById('rv-id-status');
  }

  function setStatus(text) {
    const el = statusEl();
    if (el) el.textContent = text || '';
  }

  function clearSuccess(token) {
    if (token !== actionToken) return;
    document.querySelectorAll('#specs-dl button.rv-id-copy.is-copied').forEach(btn => btn.classList.remove('is-copied'));
    setStatus('');
  }

  function markSuccess(btn, label) {
    const token = ++actionToken;
    if (successTimer) {
      clearTimeout(successTimer);
      successTimer = 0;
    }
    document.querySelectorAll('#specs-dl button.rv-id-copy.is-copied').forEach(other => {
      if (other !== btn) other.classList.remove('is-copied');
    });
    btn.classList.add('is-copied');
    setStatus('Copied ' + label);
    successTimer = setTimeout(() => {
      successTimer = 0;
      clearSuccess(token);
    }, SUCCESS_MS);
  }

  function hideFallback(restore) {
    const box = document.getElementById('rv-id-fallback');
    if (box) box.remove();
    const btn = fallbackBtn;
    fallbackBtn = null;
    if (restore && btn && btn.isConnected) btn.focus();
  }

  function showFallback(payload, label, btn) {
    hideFallback(false);
    fallbackBtn = btn;
    const host = statusEl();
    const box = document.createElement('div');
    box.id = 'rv-id-fallback';
    box.className = 'rv-id-fallback';
    const input = document.createElement('input');
    input.type = 'text';
    input.readOnly = true;
    input.value = payload;
    input.className = 'form-control form-control-sm';
    input.setAttribute('aria-label', label);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-outline-secondary rv-id-fallback-close';
    close.textContent = 'Close';
    close.addEventListener('click', () => hideFallback(true));
    box.append(input, close);
    if (host && host.parentNode) host.parentNode.insertBefore(box, host.nextSibling);
    else if (btn && btn.parentNode) btn.parentNode.append(box);
    setStatus(FALLBACK_MSG);
    input.focus();
    input.select();
    try { input.setSelectionRange(0, input.value.length); } catch (err) {}
  }

  function clipboardWriter() {
    try {
      if (!window.isSecureContext) return null;
      const clip = navigator.clipboard;
      if (!clip || typeof clip.writeText !== 'function') return null;
      return clip;
    } catch (err) {
      return null;
    }
  }

  function onCopyClick(ev) {
    const btn = ev.currentTarget;
    const dd = btn.closest('dd[data-rv-id-field]');
    const card = document.getElementById('specs-dl');
    if (!dd || !card || !card.contains(dd) || pending) return;
    const key = dd.getAttribute('data-rv-id-field');
    const field = FIELDS.find(f => f.key === key);
    const payload = btn.getAttribute('data-rv-id-value') || '';
    if (!field || !payload) return;
    const clip = clipboardWriter();
    if (!clip) {
      showFallback(payload, field.label, btn);
      return;
    }
    let wrote;
    try {
      wrote = clip.writeText(payload);
    } catch (err) {
      showFallback(payload, field.label, btn);
      return;
    }
    pending = true;
    Promise.resolve(wrote).then(() => {
      pending = false;
      if (!dd.isConnected || !btn.isConnected) return;
      hideFallback(false);
      markSuccess(btn, field.label);
    }, () => {
      pending = false;
      if (!dd.isConnected || !btn.isConnected) return;
      showFallback(payload, field.label, btn);
    });
  }

  function mountButton(dd, field, payload) {
    if (dd.querySelector(':scope > button.rv-id-copy')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rv-id-copy';
    btn.setAttribute('aria-label', 'Copy ' + field.label);
    btn.setAttribute('data-rv-id-copy', field.key);
    btn.setAttribute('data-rv-id-value', payload);
    btn.addEventListener('click', onCopyClick);
    const link = dd.querySelector(':scope > a');
    if (link) link.after(btn);
    else dd.appendChild(btn);
  }

  function mount() {
    const dl = document.getElementById('specs-dl');
    const vessel = currentVessel();
    if (!dl || !vessel) return false;
    FIELDS.forEach(field => {
      const dd = dl.querySelector('dd[data-rv-id-field="' + field.key + '"]');
      if (!dd) return;
      const payload = normalize(field, recordValue(vessel, field));
      if (!payload) return;
      if (displayedValue(dd) !== payload) return;
      mountButton(dd, field, payload);
    });
    return true;
  }

  function watch() {
    if (mount()) return;
    if (watching) return;
    const root = document.getElementById('v') || document.body;
    if (!root || typeof MutationObserver !== 'function') return;
    watching = true;
    const obs = new MutationObserver(() => {
      if (mount()) {
        obs.disconnect();
        watching = false;
      }
    });
    obs.observe(root, {childList: true, subtree: true});
  }

  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    if (!document.getElementById('rv-id-fallback')) return;
    ev.preventDefault();
    hideFallback(true);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();

  window.RV_VESSEL_ID_COPY = {mount: mount};
})();
