/* CCHDO cruise page links for GO-SHIP rows.
   Data: data/sources/cchdo_links.js (window.RV_CCHDO_LINKS), built by tools/import_cchdo_links.py.
   The vessel page adds the link in the existing data repository cell. The ship map uses match()
   for the same R2R id or DOI rule. Strings are text nodes through RV.h.
   URLs must be the stable cruise page. No map layer and no download URL. */
(function () {
  "use strict";
  const EXPO = /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const LICENSE = /^[A-Za-z0-9][A-Za-z0-9 .+/()-]{0,60}$/;
  const PAGE = "https://cchdo.ucsd.edu/cruise/";
  const HOME = "https://cchdo.ucsd.edu/";

  function doc() {
    const data = window.RV_CCHDO_LINKS;
    return data && data.schema === "rv-cchdo-links/1" ? data : null;
  }

  function byId() {
    const map = new Map();
    const data = doc();
    const rows = data && Array.isArray(data.links) ? data.links : [];
    rows.forEach((row) => {
      if (!row || row.r2r_id == null) return;
      map.set(String(row.r2r_id), row);
    });
    return map;
  }

  function cleanLicense(row) {
    const text = row && row.license == null ? "" : String(row.license).replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (!text || !LICENSE.test(text) || text.indexOf("@") !== -1 || /https?:/i.test(text)) return "CC0";
    return text;
  }

  function cruiseHref(row) {
    if (!row || !window.RV) return "";
    const expo = row.expocode == null ? "" : String(row.expocode);
    if (!EXPO.test(expo)) return "";
    const expect = PAGE + expo;
    const href = RV.safeUrl(row.url);
    if (!href || href.replace(/\/$/, "") !== expect) return "";
    if (href.indexOf("?") !== -1 || href.indexOf("#") !== -1 || /X-Amz-|Signature|AWSAccessKeyId/i.test(href)) return "";
    return expect;
  }

  function record(id) {
    const row = byId().get(String(id == null ? "" : id));
    if (!row || !cruiseHref(row)) return null;
    return row;
  }

  function bareDoi(value) {
    let text = value == null ? "" : String(value).trim();
    text = text.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    text = text.replace(/^doi:/i, "").trim();
    return text;
  }

  function recordByDoi(doi) {
    const want = bareDoi(doi);
    if (!want) return null;
    const data = doc();
    const rows = data && Array.isArray(data.links) ? data.links : [];
    const hits = [];
    rows.forEach((row) => {
      if (!row || bareDoi(row.doi) !== want || !cruiseHref(row)) return;
      hits.push(row);
    });
    return hits.length === 1 ? hits[0] : null;
  }

  /* An R2R id hit wins when the DOI is missing or agrees. A disagreement drops the link.
     When the id misses, a single DOI hit is used. */
  function match(id, doi) {
    const byIdHit = record(id);
    const byDoiHit = bareDoi(doi) ? recordByDoi(doi) : null;
    if (byIdHit && byDoiHit && String(byIdHit.r2r_id) !== String(byDoiHit.r2r_id)) return null;
    if (byIdHit && bareDoi(doi) && bareDoi(byIdHit.doi) && bareDoi(doi) !== bareDoi(byIdHit.doi)) return null;
    return byIdHit || byDoiHit || null;
  }

  function day(value) {
    const text = value == null ? "" : String(value);
    return DAY.test(text) ? text : "";
  }

  function dateNote(row) {
    const oursStart = day(row.r2r_start);
    const oursEnd = day(row.r2r_end);
    const theirStart = day(row.cchdo_start);
    const theirEnd = day(row.cchdo_end);
    if (!oursStart || !oursEnd || !theirStart || !theirEnd) return "";
    if (oursStart === theirStart && oursEnd === theirEnd) return "";
    return "CCHDO lists " + theirStart + " to " + theirEnd + ". This row uses the R2R dates.";
  }

  function samePage(a, b) {
    return String(a || "").replace(/\/$/, "") === String(b || "").replace(/\/$/, "");
  }

  function dropSamePage(td, href) {
    if (!td || !td.querySelectorAll) return;
    const anchors = Array.prototype.slice.call(td.querySelectorAll("a"));
    anchors.forEach((anchor) => {
      if (anchor.hasAttribute("data-cchdo-cruise")) return;
      if (!samePage(anchor.getAttribute("href"), href)) return;
      const prev = anchor.previousSibling;
      const next = anchor.nextSibling;
      if (prev && prev.tagName === "BR") prev.remove();
      else if (next && next.tagName === "BR") next.remove();
      anchor.remove();
    });
  }

  function attach(td, cruiseId) {
    const row = record(cruiseId);
    if (!row || !td || !window.RV) return false;
    const href = cruiseHref(row);
    if (!href) return false;
    if (td.querySelector && td.querySelector("[data-cchdo-link]")) return true;
    dropSamePage(td, href);
    const h = RV.h;
    const license = cleanLicense(row);
    const note = dateNote(row);
    const kids = [
      h("a", {
        href: href,
        target: "_blank",
        rel: "noopener",
        "data-cchdo-cruise": String(row.expocode)
      }, "CCHDO hydrographic data")
    ];
    if (license !== "CC0") kids.push(h("div", {class: "text-body-secondary"}, license));
    if (note) kids.push(h("div", {class: "text-body-secondary", "data-cchdo-dates": ""}, note));
    td.append(h("div", {class: "mt-1", "data-cchdo-link": String(row.expocode), "data-cchdo-license": license}, kids));
    return true;
  }

  function rowsFor(ids) {
    const map = byId();
    const list = [];
    const seen = new Set();
    (ids || []).forEach((id) => {
      const key = String(id == null ? "" : id);
      if (seen.has(key)) return;
      seen.add(key);
      const row = map.get(key);
      if (row && cruiseHref(row)) list.push(row);
    });
    return list;
  }

  function creditNode() {
    if (!window.RV) return null;
    return RV.h("p", {
      class: "small text-body-secondary mb-0 mt-2",
      "data-cchdo-cite": "",
      hidden: true
    });
  }

  function fillCredit(node, ids) {
    if (!node || !window.RV) return "";
    const rows = rowsFor(ids);
    node.replaceChildren();
    if (!rows.length) {
      node.hidden = true;
      return "";
    }
    const licenses = [];
    rows.forEach((row) => {
      const license = cleanLicense(row);
      if (licenses.indexOf(license) === -1) licenses.push(license);
    });
    const checked = rows.every((row) => day(row.checked) && row.checked === rows[0].checked) ? day(rows[0].checked) : "";
    const h = RV.h;
    node.append(
      "Hydrographic data: ",
      h("a", {href: HOME, target: "_blank", rel: "noopener"}, "CCHDO"),
      " (" + licenses.join(", ") + ")."
    );
    if (checked) node.append(" Checked " + checked + ".");
    node.hidden = false;
    return node.textContent;
  }

  window.RV_CCHDO = {record: record, match: match, dateNote: dateNote, attach: attach, creditNode: creditNode, fillCredit: fillCredit, cruiseHref: cruiseHref};
})();
