/* WOCE cruise rows for the interactive vessel page.
   Data: data/woce/cruises.js (window.RV_WOCE_CRUISES), built by tools/build_woce_cruises.py.
   Strings are text nodes through RV.h. Cruise links stay on oceandata.org in the same tab. */
(function () {
  "use strict";
  const EXPO = /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const PAGE = "https://www.oceandata.org/woce-data/cruise/";
  const SOURCE = "https://www.oceandata.org/data/woce/cruises.json";

  function doc() {
    const data = window.RV_WOCE_CRUISES;
    return data && data.schema === "rv-woce-cruises/1" ? data : null;
  }

  function cruiseHref(row) {
    if (!row || !window.RV) return "";
    const expo = row.expocode == null ? "" : String(row.expocode);
    if (!EXPO.test(expo)) return "";
    const expect = PAGE + expo + "/";
    const href = RV.safeUrl(row.url);
    if (!href || href !== expect) return "";
    return expect;
  }

  function day(value) {
    const text = value == null ? "" : String(value);
    return DAY.test(text) ? text : "unknown";
  }

  function lines(value) {
    if (!Array.isArray(value) || !value.length) return "unknown";
    return value.map((item) => String(item)).filter(Boolean).join(", ") || "unknown";
  }

  function render(id) {
    const host = document.getElementById("woce-cruises");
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
      (cruises.length === 1 ? " cruise" : " cruises") +
      " in the oceandata.org WOCE cruise index " +
      (cruises.length === 1 ? "links" : "link") +
      " to this ship." +
      (retrieved ? " Index retrieved " + retrieved + "." : "");
    const body = h("div", { class: "card-body" }, h("h2", { id: "woce-h", class: "h5 card-title" }, "WOCE cruises"));
    body.append(h("p", { class: "mb-2" }, intro));
    if (names.length) {
      body.append(h("p", { class: "mb-2" }, "The index lists this ship as " + names.join(", ") + "."));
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
      const expo = row.expocode == null ? "unknown" : String(row.expocode);
      const expoCell = href ? h("a", { href: href }, expo) : expo;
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
          h("td", { "data-label": "Expocode" }, expoCell),
          h("td", { class: "text-nowrap", "data-label": "Start" }, day(row.start)),
          h("td", { class: "text-nowrap", "data-label": "End" }, day(row.end)),
          h("td", { "data-label": "Line" }, lines(row.lines)),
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
          { class: "table table-sm small bg-body border mb-2 rv-woce-table" },
          h("caption", { class: "visually-hidden" }, "WOCE cruises linked to this ship"),
          h(
            "thead",
            { class: "table-light" },
            h(
              "tr",
              {},
              h("th", { scope: "col" }, "Expocode"),
              h("th", { scope: "col" }, "Start"),
              h("th", { scope: "col" }, "End"),
              h("th", { scope: "col" }, "Line"),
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
        h("a", { href: source }, "oceandata.org WOCE cruise index"),
        ". Unknown dates and lines stay unknown."
      )
    );
    host.hidden = false;
    host.replaceChildren(h("section", { class: "card", "aria-labelledby": "woce-h" }, body));
  }

  window.RV_WOCE = { render: render };
})();
