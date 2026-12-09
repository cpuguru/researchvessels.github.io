/* JASADCP cruise tracks and explicit R2R ties.
   Year files stay out of the page until a map or vessel page asks for them.
   Strings become text nodes. External links use target _blank and rel noopener. */
(function () {
  const PAGE_RE = /^https:\/\/uhslc\.soest\.hawaii\.edu\/sadcp\/DATABASE\/(\d{4,8})\.html$/;
  const R2R_RE = /^https:\/\/www\.rvdata\.us\/search\/cruise\/[A-Za-z0-9%_.+-]{1,160}$/;
  const YEAR_FILE = /^data\/jasadcp_tracks\/(?:uncertain_)?y(\d{4})\.js$/;
  const SAC_RE = /^\d{4,8}$/;
  const SONAR_RE = /^[a-z]{2,4}\d{2,4}[a-z]{0,4}$/;
  const BASIS = {
    "adcp_cruises.json:r2r_url": 1,
    "jasadcp_inventory:CRUISE": 1
  };
  const loaded = Object.create(null);
  let sacIndex = Object.create(null);
  let r2rIndex = Object.create(null);

  function norm(id) {
    let s = String(id == null ? "" : id).replace(/[\u0000-\u001f]/g, "").trim().toLowerCase();
    const colon = s.indexOf(":");
    if (colon >= 0) {
      const tok = s.slice(colon + 1).trim().split(" ")[0].replace(/,+$/, "");
      if (SONAR_RE.test(tok)) s = s.slice(0, colon).trim();
    }
    return s.replace(/_leg\d+$/, "");
  }

  function pageUrl(url, sacs) {
    const list = (Array.isArray(sacs) ? sacs : []).map(String).filter(s => SAC_RE.test(s)).sort();
    const raw = String(url || "");
    const m = PAGE_RE.exec(raw);
    if (m && list.indexOf(m[1]) !== -1) return raw;
    return list.length ? "https://uhslc.soest.hawaii.edu/sadcp/DATABASE/" + list[0] + ".html" : "";
  }

  function r2rUrl(url, cid) {
    const raw = String(url || "");
    if (R2R_RE.test(raw)) return raw;
    const id = String(cid || "");
    if (!/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,80}$/.test(id)) return "";
    return "https://www.rvdata.us/search/cruise/" + encodeURIComponent(id);
  }

  function rebuild() {
    sacIndex = Object.create(null);
    r2rIndex = Object.create(null);
    const doc = window.RV_JASADCP_TIES;
    const ties = doc && Array.isArray(doc.ties) ? doc.ties : [];
    ties.forEach(tie => {
      if (!tie || typeof tie !== "object") return;
      const basis = Array.isArray(tie.basis) ? tie.basis.filter(b => BASIS[b]) : [];
      if (!basis.length) return;
      const sacs = (Array.isArray(tie.sac_ids) ? tie.sac_ids : []).map(String).filter(s => SAC_RE.test(s));
      if (!sacs.length) return;
      const page = pageUrl(tie.jasadcp_url, sacs);
      const r2r = r2rUrl(tie.r2r_url, tie.r2r_cruise_id);
      if (!page || !r2r) return;
      const clean = {
        sac_ids: sacs.slice().sort(),
        jasadcp_url: page,
        r2r_url: r2r,
        r2r_cruise_id: String(tie.r2r_cruise_id || ""),
        basis: basis
      };
      sacs.forEach(sac => {
        if (!sacIndex[sac]) sacIndex[sac] = [];
        sacIndex[sac].push(clean);
      });
      const key = norm(tie.r2r_cruise_id);
      if (!key) return;
      if (!r2rIndex[key]) r2rIndex[key] = [];
      r2rIndex[key].push(clean);
    });
  }

  function ext(href, label) {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = label;
    return a;
  }

  function unique(list, key) {
    const seen = Object.create(null);
    const out = [];
    list.forEach(item => {
      const k = item[key];
      if (seen[k]) return;
      seen[k] = 1;
      out.push(item);
    });
    return out;
  }

  function alsoR2R(sacIds) {
    const hits = [];
    (Array.isArray(sacIds) ? sacIds : [sacIds]).forEach(sac => {
      (sacIndex[String(sac)] || []).forEach(tie => hits.push(tie));
    });
    return unique(hits, "r2r_url")
      .sort((a, b) => a.r2r_cruise_id.localeCompare(b.r2r_cruise_id, "en"))
      .map(tie => ext(tie.r2r_url, "also in R2R"));
  }

  function alsoJasadcp(cruiseId) {
    const hits = (r2rIndex[norm(cruiseId)] || []).slice().sort((a, b) => a.sac_ids[0].localeCompare(b.sac_ids[0], "en"));
    return unique(hits, "jasadcp_url").map(tie => ext(tie.jasadcp_url, "also in JASADCP"));
  }

  function index() {
    const doc = window.RV_JASADCP_INDEX;
    return doc && typeof doc === "object" ? doc : null;
  }

  function hasShip(id) {
    const doc = index();
    if (!doc) return false;
    const key = String(id || "");
    return !!((doc.ships && doc.ships[key]) || (doc.uncertain_ships && doc.uncertain_ships[key]));
  }

  function shipInfo(id) {
    const doc = index();
    if (!doc) return null;
    const key = String(id || "");
    if (doc.ships && doc.ships[key]) return doc.ships[key];
    if (doc.uncertain_ships && doc.uncertain_ships[key]) return doc.uncertain_ships[key];
    return null;
  }

  function filesForShip(id) {
    const info = shipInfo(id);
    const doc = index();
    if (!info || !doc) return [];
    const uncertain = info.mapping === "uncertain";
    const block = uncertain ? doc.uncertain_years : doc.years;
    return (info.years || []).map(year => {
      const row = block && block[String(year)];
      return row && row.file;
    }).filter(file => YEAR_FILE.test(String(file || "")));
  }

  function filesForYear(year) {
    const doc = index();
    if (!doc) return [];
    const one = year != null && /^\d{4}$/.test(String(year)) ? String(year) : "";
    const out = [];
    function take(block) {
      Object.keys(block || {}).sort().forEach(key => {
        if (one && key !== one) return;
        const file = block[key] && block[key].file;
        if (YEAR_FILE.test(String(file || ""))) out.push(file);
      });
    }
    take(doc.years);
    take(doc.uncertain_years);
    return out;
  }

  function loadScript(src) {
    if (!YEAR_FILE.test(src)) return Promise.resolve(false);
    if (loaded[src]) return loaded[src];
    loaded[src] = new Promise(resolve => {
      const s = document.createElement("script");
      s.src = src;
      s.addEventListener("load", () => resolve(true));
      s.addEventListener("error", () => resolve(false));
      document.head.append(s);
    });
    return loaded[src];
  }

  function cleanGeom(geom) {
    if (!geom || (geom.type !== "MultiLineString" && geom.type !== "LineString")) return null;
    const lines = geom.type === "LineString" ? [geom.coordinates] : geom.coordinates;
    if (!Array.isArray(lines)) return null;
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!Array.isArray(line)) return null;
      const pts = [];
      for (let j = 0; j < line.length; j++) {
        const pt = line[j];
        if (!Array.isArray(pt) || pt.length < 2) return null;
        const lon = pt[0], lat = pt[1];
        if (typeof lon !== "number" || typeof lat !== "number" || !isFinite(lon) || !isFinite(lat)) return null;
        if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return null;
        pts.push([lon, lat]);
      }
      if (pts.length >= 2) out.push(pts);
    }
    return out.length ? {type: "MultiLineString", coordinates: out} : null;
  }

  function cleanFeature(f) {
    if (!f || f.type !== "Feature") return null;
    const geom = cleanGeom(f.geometry);
    const p = f.properties || {};
    if (!geom || p.source !== "JASADCP") return null;
    const sac = String(p.sac_id || "");
    const vid = String(p.vessel_id || "");
    if (!SAC_RE.test(sac) || !/^MV-\d{4}$/.test(vid)) return null;
    const url = pageUrl(p.url, [sac]);
    if (!url) return null;
    const year = /^\d{4}$/.test(String(p.year)) ? +p.year : null;
    return {
      type: "Feature",
      geometry: geom,
      properties: {
        cruise_id: String(p.cruise_id || "").slice(0, 80),
        inventory_cruise_id: String(p.inventory_cruise_id || p.cruise_id || "").slice(0, 80),
        year: year,
        dates: String(p.dates || "").slice(0, 40),
        source: "JASADCP",
        sac_id: sac,
        also_sac_ids: (Array.isArray(p.also_sac_ids) ? p.also_sac_ids : []).map(String).filter(s => SAC_RE.test(s)),
        url: url,
        vessel_id: vid,
        mapping: p.mapping === "uncertain" ? "uncertain" : "name",
        doi: p.doi === "10.25921/g961-ya97" ? p.doi : "",
        src: "jasadcp"
      }
    };
  }

  function featuresIn(file) {
    const m = YEAR_FILE.exec(file);
    if (!m) return [];
    const bag = file.indexOf("/uncertain_") !== -1 ? window.RV_JASADCP_UNCERTAIN : window.RV_JASADCP_TRACKS;
    const fc = bag && bag[m[1]];
    const feats = fc && Array.isArray(fc.features) ? fc.features : [];
    const out = [];
    feats.forEach(f => {
      const clean = cleanFeature(f);
      if (clean) out.push(clean);
    });
    return out;
  }

  function loadFiles(files) {
    let chain = Promise.resolve([]);
    files.forEach(file => {
      chain = chain.then(ok => loadScript(file).then(good => ok.concat(good ? [file] : [])));
    });
    return chain;
  }

  function featuresForShip(id) {
    const files = filesForShip(id);
    return loadFiles(files).then(() => {
      const want = String(id || "");
      const out = [];
      files.forEach(file => featuresIn(file).forEach(f => {
        if (f.properties.vessel_id === want) out.push(f);
      }));
      out.sort((a, b) => String(b.properties.dates).localeCompare(String(a.properties.dates), "en"));
      return out;
    });
  }

  /* year null loads every year file. A four-digit year loads only that year,
     including the unconfirmed-mapping file when one exists. */
  function loadIntoMap(year) {
    const files = filesForYear(year);
    return loadFiles(files).then(ok => {
      const out = [];
      ok.forEach(file => featuresIn(file).forEach(f => out.push(f)));
      return out;
    });
  }

  function mountVessel(id) {
    const host = document.getElementById("cruises") || document.getElementById("v");
    if (!host || document.getElementById("jasadcp-cr") || !hasShip(id)) return;
    const info = shipInfo(id);
    const box = document.createElement("div");
    box.id = "jasadcp-cr";
    host.append(box);
    featuresForShip(id).then(feats => {
      const h = window.RV && RV.h;
      if (!h || !feats.length) return;
      const uncertain = info && info.mapping === "uncertain";
      const body = h("tbody");
      feats.forEach(f => {
        const p = f.properties;
        const page = h("a", {href: p.url, rel: "noopener", target: "_blank"}, "JASADCP page");
        const also = alsoR2R([p.sac_id].concat(p.also_sac_ids || []));
        body.append(h("tr", {"data-cid": p.cruise_id, "data-sac": p.sac_id},
          h("td", {class: "text-nowrap"}, p.inventory_cruise_id || p.cruise_id),
          h("td", {class: "text-nowrap small"}, p.dates || ""),
          h("td", {}, page),
          h("td", {}, also.length ? also : "")
        ));
      });
      box.append(h("section", {class: "mt-5", "aria-labelledby": "jasadcp-h"},
        h("h2", {class: "h4 mb-1", id: "jasadcp-h"}, "JASADCP cruises ",
          h("span", {class: "text-body-secondary small fw-normal"}, "(", String(feats.length), ")")),
        h("p", {class: "small text-body-secondary"},
          "Shipboard ADCP cruise tracks from the UH Sea Level Center JASADCP inventory, one track per cruise. NCEI says some of this data is CC0 1.0, not the whole set.",
          uncertain ? " Ship mapping unconfirmed." : ""),
        h("div", {class: "table-responsive border rounded bg-body"},
          h("table", {class: "table table-sm align-middle mb-0"},
            h("thead", {class: "table-light"}, h("tr", {},
              h("th", {scope: "col"}, "Cruise"),
              h("th", {scope: "col"}, "Dates"),
              h("th", {scope: "col"}, "Record"),
              h("th", {scope: "col"}, "Also"))),
            body))
      ));
    });
  }

  rebuild();
  window.RV_JASADCP = {
    norm: norm,
    rebuild: rebuild,
    hasShip: hasShip,
    featuresForShip: featuresForShip,
    loadIntoMap: loadIntoMap,
    alsoR2R: alsoR2R,
    alsoJasadcp: alsoJasadcp,
    mountVessel: mountVessel
  };
})();
