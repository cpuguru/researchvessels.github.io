/* GLODAP and CARINA cruise rows for the interactive vessel page.
   Data: data/glodap_carina/cruises.js (window.RV_GLODAP_CARINA_CRUISES),
   built by tools/build_glodap_carina_cruises.py.
   Strings are text nodes through RV.h. Cruise links open in a new tab. */
(function () {
  "use strict";
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const SOURCE = "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/GLODAPv2/cruise_table.html";
  const ALLOWED = [
    "https://cchdo.ucsd.edu/cruise/",
    "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/GLODAPv2/cruise_table.html",
    "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/CARINA/Carina_table.html",
  ];

  function doc() {
    const data = window.RV_GLODAP_CARINA_CRUISES;
    return data && data.schema === "rv-glodap-carina-cruises/1" ? data : null;
  }

  function cruiseHref(row) {
    if (!row || !window.RV) return "";
    const href = RV.safeUrl(row.url);
    if (!href) return "";
    if (href === ALLOWED[1] || href === ALLOWED[2]) return href;
    if (href.indexOf(ALLOWED[0]) === 0) return href;
    return "";
  }

  function day(value) {
    const text = value == null ? "" : String(value);
    return DAY.test(text) ? text : "unknown";
  }

  function render(id) {
    const host = document.getElementById("glodap-carina-cruises");
    if (!host || !window.RV || !RV.h) return;
    const data = doc();
    const bucket = data && data.vessels ? data.vessels[id] : null;
    const cruises = bucket && Array.isArray(bucket.cruises) ? bucket.cruises : [];
    if (!cruises.length) {
      host.hidden = true;
      host.replaceChildren();
      return;
    }
    const h = RV.h;
    const names = Array.isArray(bucket.display_ship_names)
      ? bucket.display_ship_names.map((name) => String(name)).filter(Boolean)
      : [];
    const probableN = cruises.filter((row) => row && row.confidence === "probable").length;
    const retrieved = data && DAY.test(String(data.retrieved || "")) ? String(data.retrieved) : "";
    const intro =
      String(cruises.length) +
      (cruises.length === 1 ? " GLODAP or CARINA cruise" : " GLODAP or CARINA cruises") +
      " " +
      (cruises.length === 1 ? "links" : "link") +
      " to this ship." +
      (retrieved ? " Cruise tables retrieved " + retrieved + "." : "");
    const body = h("div", { class: "card-body" }, h("h2", { id: "glodap-carina-h", class: "h5 card-title" }, "GLODAP and CARINA cruises"));
    body.append(h("p", { class: "mb-2" }, intro));
    if (names.length) {
      body.append(h("p", { class: "mb-2" }, "The cruise tables list this ship as " + names.join(", ") + "."));
    }
    if (probableN) {
      body.append(
        h(
          "p",
          { class: "mb-2" },
          String(probableN) +
            (probableN === 1 ? " cruise is" : " cruises are") +
            " a probable match. Probable matches are labeled Probable."
        )
      );
    }
    const notes = [];
    cruises.forEach((row) => {
      const note = row && typeof row.match_note === "string" ? row.match_note.trim() : "";
      if (note && notes.indexOf(note) === -1) notes.push(note);
    });
    notes.forEach((note) => body.append(h("p", { class: "mb-2" }, note)));
    const tbody = h("tbody");
    cruises.forEach((row) => {
      if (!row) return;
      const href = cruiseHref(row);
      const cruiseId = row.cruise_id == null ? "unknown" : String(row.cruise_id);
      const idCell = href ? h("a", { href: href, target: "_blank", rel: "noopener" }, cruiseId) : cruiseId;
      let match = "unknown";
      if (row.confidence === "probable") {
        match = h("span", { class: "badge text-bg-warning" }, "Probable");
      } else if (row.confidence === "high") {
        match = "High";
      }
      if (row.match_note) {
        match = [match, h("div", { class: "small text-body-secondary" }, String(row.match_note))];
      }
      tbody.append(
        h(
          "tr",
          {},
          h("td", { "data-label": "Cruise" }, idCell),
          h("td", { class: "text-nowrap", "data-label": "Start" }, day(row.start)),
          h("td", { class: "text-nowrap", "data-label": "End" }, day(row.end)),
          h("td", { "data-label": "Program" }, row.program ? String(row.program) : "unknown"),
          h("td", { "data-label": "Match" }, match)
        )
      );
    });
    body.append(
      h(
        "div",
        { class: "table-responsive" },
        h(
          "table",
          { class: "table table-sm small bg-body border mb-2 rv-glodap-carina-table" },
          h("caption", { class: "visually-hidden" }, "GLODAP and CARINA cruises linked to this ship"),
          h(
            "thead",
            { class: "table-light" },
            h(
              "tr",
              {},
              h("th", { scope: "col" }, "Cruise"),
              h("th", { scope: "col" }, "Start"),
              h("th", { scope: "col" }, "End"),
              h("th", { scope: "col" }, "Program"),
              h("th", { scope: "col" }, "Match")
            )
          ),
          tbody
        )
      )
    );
    const source = RV.safeUrl((data && data.source_url) || SOURCE) || SOURCE;
    body.append(
      h(
        "p",
        { class: "small text-body-secondary mb-0" },
        "Source: ",
        h("a", { href: source, target: "_blank", rel: "noopener" }, "GLODAP cruise table"),
        ". Unknown dates stay unknown."
      )
    );
    host.hidden = false;
    host.replaceChildren(h("section", { class: "card", "aria-labelledby": "glodap-carina-h" }, body));
  }

  window.RV_GLODAP_CARINA = { render: render };
})();
