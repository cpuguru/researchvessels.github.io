/* R2R Phase 1 link cells. One allowlist, dated snapshots only.
   Reads data/r2r/links/MV-XXXX.json from this site. Does not call R2R.
   Cruises present in data/r2r/cruises and absent from the link snapshot are listed
   with the R2R page and DOI from that cruise list. */
(function () {
  const ALLOW = /*rv-allow*/{
    "r2r_suffixes": ["rvdata.us"],
    "nsf_suffixes": ["nsf.gov"],
    "repo_hosts": [
      "app.geosamples.org",
      "bco-dmo.org",
      "cchdo.ucsd.edu",
      "data.aodn.org.au",
      "dla.whoi.edu",
      "doi.org",
      "ds.iris.edu",
      "dx.doi.org",
      "ecl.earthchem.org",
      "marine-geo.org",
      "osprey.bco-dmo.org",
      "snd.se",
      "thredds.aodn.org.au",
      "usap-dc.org",
      "walrus.wr.usgs.gov",
      "www.bco-dmo.org",
      "www.doi.org",
      "www.marine-geo.org",
      "www.ncei.noaa.gov",
      "www.ngdc.noaa.gov",
      "www.nodc.noaa.gov",
      "www.obsip.org",
      "www.usap-dc.org"
    ]
  }/*rv-allow*/;

  const CRUISE_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/;
  const MV_ID = /^MV-[0-9]{4}$/;
  const CRUISE_PAGE = "https://www.rvdata.us/search/cruise/";

  function hostKind(host) {
    const h = String(host || "").toLowerCase().replace(/\.$/, "");
    if (!h || h.indexOf("vesselconnect") !== -1) return "";
    for (let i = 0; i < ALLOW.r2r_suffixes.length; i++) {
      const s = ALLOW.r2r_suffixes[i];
      if (h === s || h.endsWith("." + s)) return "r2r";
    }
    for (let i = 0; i < ALLOW.nsf_suffixes.length; i++) {
      const s = ALLOW.nsf_suffixes[i];
      if (h === s || h.endsWith("." + s)) return "nsf";
    }
    if (ALLOW.repo_hosts.indexOf(h) !== -1) return "repo";
    return "";
  }

  function allowUrl(url) {
    if (url == null) return "";
    const raw = String(url).trim().replace(/[\u0000-\u001f\u007f]/g, "");
    if (!raw || /\s/.test(raw) || raw.indexOf("\\") !== -1) return "";
    if (raw.toLowerCase().indexOf("vesselconnect") !== -1) return "";
    let u;
    try { u = new URL(raw); } catch (err) { return ""; }
    if (u.protocol !== "https:") return "";
    if (u.username || u.password) return "";
    if (u.port && u.port !== "443") return "";
    const kind = hostKind(u.hostname);
    if (!kind) return "";
    if (kind === "nsf" && !/award/i.test(u.pathname + u.search)) return "";
    u.hash = "";
    return u.toString();
  }

  function unpack(row) {
    if (!Array.isArray(row) || !CRUISE_ID.test(String(row[0] || ""))) return null;
    let chief = null;
    const raw = row[5];
    if (Array.isArray(raw)) {
      const name = raw[0] == null ? "" : String(raw[0]);
      const inst = raw[1] == null ? "" : String(raw[1]);
      if (name || inst) chief = [name, inst];
    } else if (raw && typeof raw === "object") {
      const name = raw.name == null ? "" : String(raw.name);
      const inst = raw.institution == null ? "" : String(raw.institution);
      if (name || inst) chief = [name, inst];
    }
    const list = (v) => Array.isArray(v) ? v : [];
    return {
      id: String(row[0]),
      dep: typeof row[1] === "string" ? row[1] : "",
      reports: list(row[2]),
      awards: list(row[3]),
      data: list(row[4]),
      chief: chief
    };
  }

  function byCruise(doc) {
    const map = new Map();
    const rows = doc && Array.isArray(doc.links) ? doc.links : [];
    rows.forEach((row) => {
      const item = unpack(row);
      if (item) map.set(item.id, item);
    });
    return map;
  }

  function linkCell(items) {
    const h = window.RV.h;
    const td = h("td", {class: "small rv-r2r-link"});
    let n = 0;
    (items || []).forEach((pair) => {
      if (!Array.isArray(pair)) return;
      const href = allowUrl(pair[1]);
      const label = pair[0] == null ? "" : String(pair[0]).replace(/[\u0000-\u001f\u007f]/g, "").trim();
      if (!href || !label) return;
      if (n) td.append(h("br"));
      td.append(h("a", {href: href, rel: "noopener"}, label));
      n += 1;
    });
    return td;
  }

  function cells(item) {
    const row = item || {};
    return [linkCell(row.reports), linkCell(row.awards), linkCell(row.data)];
  }

  function chiefCell(item, fallbackName, fallbackInst) {
    const h = window.RV.h;
    const pair = item && item.chief;
    const name = fallbackName || (pair && pair[0]) || "";
    const inst = fallbackInst || (pair && pair[1]) || "";
    return h("td", {class: "small"},
      name || h("span", {class: "text-body-secondary"}, "not listed"),
      inst ? h("div", {class: "text-body-secondary"}, inst) : null);
  }

  function catalogSentence(counts) {
    const n = counts.cruises == null ? 0 : counts.cruises;
    const y0 = counts.first_year == null ? "" : String(counts.first_year);
    const y1 = counts.last_year == null ? "" : String(counts.last_year);
    const span = y0 && y1 ? (" from " + y0 + " to " + y1) : "";
    const doi = counts.with_doi == null ? 0 : counts.with_doi;
    return String(n) + " cruises" + span + ". " + String(doi) + " of " + String(n)
      + " have a DOI. " + String(counts.cruises_with_report || 0) + " have a report link, "
      + String(counts.cruises_with_award || 0) + " have an NSF award link, and "
      + String(counts.cruises_with_data || 0) + " have a data repository link.";
  }

  const CRUISE_SCHEMA = "rv-r2r-cruises/1";
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  function cleanText(value, max) {
    const text = value == null ? "" : String(value).replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (!text || text.indexOf("<") !== -1) return "";
    return text.slice(0, max);
  }

  function unpackCatalog(row) {
    if (!Array.isArray(row) || !CRUISE_ID.test(String(row[0] || ""))) return null;
    const doi = cleanText(row[5], 80);
    return {
      id: String(row[0]),
      name: cleanText(row[1], 240),
      type: cleanText(row[2], 40),
      dep: DAY.test(String(row[3] || "")) ? String(row[3]) : "",
      arr: DAY.test(String(row[4] || "")) ? String(row[4]) : "",
      doi: /^10\.\d{4,9}\/\S+$/.test(doi) ? doi : "",
      fromCatalog: true
    };
  }

  function catalogExtras(knownIds, cruiseDoc) {
    if (!cruiseDoc || cruiseDoc.schema !== CRUISE_SCHEMA || !Array.isArray(cruiseDoc.cruises)) return [];
    const known = knownIds instanceof Set ? knownIds : new Set(knownIds || []);
    const out = [];
    const seen = new Set();
    cruiseDoc.cruises.forEach((row) => {
      const item = unpackCatalog(row);
      if (!item || known.has(item.id) || seen.has(item.id)) return;
      seen.add(item.id);
      out.push(item);
    });
    return out;
  }

  function catalogAsOf(cruiseDoc) {
    const text = cruiseDoc && cruiseDoc.as_of != null ? String(cruiseDoc.as_of) : "";
    return DAY.test(text) ? text : "";
  }

  function catalogNote(n, cruiseDoc) {
    const count = Number(n) || 0;
    if (!count) return "";
    const when = catalogAsOf(cruiseDoc);
    const word = count === 1 ? "cruise" : "cruises";
    const verb = count === 1 ? "appears" : "appear";
    return String(count) + " " + word + " from the R2R cruise list"
      + (when ? " (as of " + when + ")" : "")
      + " " + verb + " in this table with the R2R page and DOI from that list.";
  }

  function loadCruises(id) {
    if (!MV_ID.test(String(id || ""))) return Promise.resolve(null);
    const index = window.RV_R2R_CRUISES;
    const listed = index && index.vessels && Object.prototype.hasOwnProperty.call(index.vessels, id);
    if (!listed) return Promise.resolve(null);
    return fetch("data/r2r/cruises/" + id + ".json", {credentials: "same-origin"})
      .then((res) => res.ok ? res.json() : null)
      .then((doc) => {
        if (!doc || doc.schema !== CRUISE_SCHEMA || doc.id !== id) return null;
        return doc;
      })
      .catch(() => null);
  }

  function renderTable(doc, cruiseDoc) {
    const h = window.RV.h;
    const host = document.getElementById("r2r-cr");
    if (!host || !doc || doc.schema !== "rv-r2r-links/1") return;
    if (arguments.length < 2) {
      loadCruises(doc.id).then((loaded) => renderTable(doc, loaded));
      return;
    }
    if (host.children.length) return;
    const linkRows = (Array.isArray(doc.links) ? doc.links : []).map(unpack).filter(Boolean);
    const extras = catalogExtras(linkRows.map((row) => row.id), cruiseDoc);
    const rows = linkRows.concat(extras);
    rows.sort((a, b) => (b.dep || "").localeCompare(a.dep || "") || a.id.localeCompare(b.id));
    const counts = doc.counts || {};
    const vesselHref = allowUrl(doc.vessel_url);
    if (!rows.length) {
      host.append(h("section", {class: "mt-5", "aria-labelledby": "r2rcr-h"},
        h("h2", {class: "h4 mb-1", id: "r2rcr-h"}, "R2R cruise catalog"),
        h("p", {class: "mb-2"}, catalogSentence(counts)),
        vesselHref ? h("p", {class: "small mb-2"}, h("a", {href: vesselHref, rel: "noopener"}, "R2R vessel record")) : null,
        h("p", {class: "small text-body-secondary mb-0"},
          "Data: ", h("a", {href: "https://www.rvdata.us/", rel: "noopener"}, "Rolling Deck to Repository (R2R)"),
          ", CC0. Snapshot as of ", String(doc.as_of || "unknown"), ".")));
      return;
    }
    const stored = linkRows.length > 0;
    const y0 = counts.first_year == null ? "" : String(counts.first_year);
    const y1 = counts.last_year == null ? "" : String(counts.last_year);
    const span = y0 && y1 ? (y0 + " to " + y1) : "";
    const tbody = h("tbody");
    const cchdoCite = window.RV_CCHDO ? RV_CCHDO.creditNode() : null;
    if (cchdoCite) cchdoCite.hidden = true;
    const catalogTr = (row) => {
      const cruiseHref = allowUrl(CRUISE_PAGE + encodeURIComponent(row.id));
      const doiHref = window.RV && RV.doiHref ? allowUrl(RV.doiHref(row.doi)) : "";
      const linkCells = cells(null);
      if (window.RV_CCHDO) RV_CCHDO.attach(linkCells[2], row.id);
      const idKids = [cruiseHref ? h("a", {href: cruiseHref, rel: "noopener", class: "fw-semibold"}, row.id) : row.id];
      if (doiHref) idKids.push(h("div", {}, h("a", {href: doiHref, rel: "noopener"}, "DOI")));
      return h("tr", {"data-cid": row.id, "data-catalog": "1"},
        h("td", {class: "text-nowrap"}, idKids),
        h("td", {class: "text-nowrap small"}, row.dep || ""),
        chiefCell(null, "", ""),
        linkCells[0], linkCells[1], linkCells[2]);
    };
    const draw = (year) => {
      const shown = rows.filter((row) => !year || String(row.dep || "").startsWith(year));
      tbody.replaceChildren(...shown.map((row) => {
        if (row.fromCatalog) return catalogTr(row);
        const cruiseHref = allowUrl(CRUISE_PAGE + encodeURIComponent(row.id));
        const also = window.RV_JASADCP ? RV_JASADCP.alsoJasadcp(row.id) : [];
        const linkCells = cells(row);
        if (window.RV_CCHDO) RV_CCHDO.attach(linkCells[2], row.id);
        return h("tr", {"data-cid": row.id},
          h("td", {class: "text-nowrap"}, cruiseHref ? h("a", {href: cruiseHref, rel: "noopener", class: "fw-semibold"}, row.id) : row.id, also.length ? h("div", {}, also) : null),
          h("td", {class: "text-nowrap small"}, row.dep || ""),
          chiefCell(row, "", ""),
          linkCells[0], linkCells[1], linkCells[2]);
      }));
      if (cchdoCite && window.RV_CCHDO) RV_CCHDO.fillCredit(cchdoCite, shown.map((row) => row.id));
    };
    const years = [];
    rows.forEach((row) => {
      const y = String(row.dep || "").slice(0, 4);
      if (/^\d{4}$/.test(y) && years.indexOf(y) === -1) years.push(y);
    });
    years.sort().reverse();
    const ysel = h("select", {class: "form-select", id: "r2rlinkyr"},
      h("option", {value: ""}, "All years"),
      years.map((y) => h("option", {value: y}, y)));
    ysel.addEventListener("input", () => draw(ysel.value));
    const n = counts.cruises == null ? rows.length : counts.cruises;
    const intro = stored
      ? catalogSentence(counts) + " The table lists cruises that have a stored link. Cruise IDs open the R2R cruise page."
      : catalogSentence(counts);
    host.append(h("section", {class: "mt-5", "aria-labelledby": "r2rcr-h"},
      h("h2", {class: "h4 mb-1", id: "r2rcr-h"}, stored ? "Cruise links (R2R)" : "R2R cruise catalog",
        stored && span ? h("span", {class: "text-body-secondary small fw-normal"}, " (", String(n), ", ", span, ")") : null),
      h("p", {class: stored ? "small text-body-secondary" : "mb-2"}, intro),
      !stored && vesselHref ? h("p", {class: "small mb-2"}, h("a", {href: vesselHref, rel: "noopener"}, "R2R vessel record")) : null,
      extras.length ? h("p", {class: "small text-body-secondary", "data-catalog-note": ""}, catalogNote(extras.length, cruiseDoc)) : null,
      h("div", {class: "card"}, h("div", {class: "card-body"},
        years.length ? h("div", {class: "row g-2 align-items-end mb-2"},
          h("div", {class: "col-6 col-sm-auto"}, h("label", {class: "form-label fw-semibold small mb-1", for: "r2rlinkyr"}, "Year"), ysel)) : null,
        h("div", {class: "table-responsive rv-scroll border rounded bg-body", style: "max-height:60vh"},
          h("table", {class: "table table-striped table-hover table-sm align-top mb-0"},
            h("thead", {class: "table-light"}, h("tr", {},
              ["Cruise", "Depart", "Chief scientist", "Report", "Award", "Data repository"].map((label) => h("th", {scope: "col"}, label)))),
            tbody)))),
      cchdoCite,
      h("p", {class: "small text-body-secondary mb-0 mt-2"},
        "Data: ", h("a", {href: "https://www.rvdata.us/", rel: "noopener"}, "Rolling Deck to Repository (R2R)"),
        ", CC0. Snapshot as of ", String(doc.as_of || "unknown"), ".")));
    draw("");
  }

  function load(id) {
    if (!MV_ID.test(String(id || ""))) return Promise.resolve(null);
    const known = window.RV_R2R_LINKS_INDEX;
    if (known && Array.isArray(known.ids) && known.ids.indexOf(id) === -1) return Promise.resolve(null);
    return fetch("data/r2r/links/" + id + ".json", {credentials: "same-origin"})
      .then((res) => res.ok ? res.json() : null)
      .then((doc) => {
        if (!doc || doc.schema !== "rv-r2r-links/1" || doc.id !== id) return null;
        return doc;
      })
      .catch(() => null);
  }

  window.RV_R2R_LINKS = {ALLOW: ALLOW, allowUrl: allowUrl, byCruise: byCruise, cells: cells, chiefCell: chiefCell, catalogExtras: catalogExtras, catalogNote: catalogNote, renderTable: renderTable, load: load, loadCruises: loadCruises};
})();
