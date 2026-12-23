/* SPDX-License-Identifier: AGPL-3.0-only */
/* Filtering and sorting for the table of modelled capacity areas.
   Without JavaScript the complete table stays readable as published. */
(function () {
  "use strict";

  function number(text) {
    var clean = String(text || "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".").replace("\u2212", "-");
    var match = /-?\d+(\.\d+)?/.exec(clean);
    return match ? parseFloat(match[0]) : null;
  }

  function enhance(table) {
    var body = table.tBodies[0];
    if (!body) return;
    var rows = Array.prototype.slice.call(body.rows);
    var total = rows.filter(function (row) { return row.cells[0] && row.cells[0].textContent.trim() === "Celkem"; })[0] || null;
    var data = rows.filter(function (row) { return row !== total; });
    var wrap = table.closest(".table-wrap") || table;
    var form = document.createElement("form");
    form.className = "ca-filter";
    form.setAttribute("aria-label", "Filtrovat plochy");
    form.addEventListener("submit", function (event) { event.preventDefault(); });

    var types = [];
    data.forEach(function (row) {
      var value = row.cells[1] ? row.cells[1].textContent.trim() : "";
      if (value && types.indexOf(value) < 0) types.push(value);
    });
    types.sort(function (a, b) { return a.localeCompare(b, "cs"); });

    var typeLabel = document.createElement("label");
    typeLabel.textContent = "Typ plochy ";
    var select = document.createElement("select");
    [["", "všechny"]].concat(types.map(function (t) { return [t, t]; })).forEach(function (pair) {
      var option = document.createElement("option");
      option.value = pair[0];
      option.textContent = pair[1];
      select.appendChild(option);
    });
    typeLabel.appendChild(select);
    form.appendChild(typeLabel);

    var searchLabel = document.createElement("label");
    searchLabel.textContent = "Hledat plochu ";
    var search = document.createElement("input");
    search.type = "search";
    search.placeholder = "např. SU.A034";
    searchLabel.appendChild(search);
    form.appendChild(searchLabel);

    var status = document.createElement("p");
    status.className = "ca-status";
    status.setAttribute("aria-live", "polite");
    form.appendChild(status);
    wrap.parentNode.insertBefore(form, wrap);

    function apply() {
      var type = select.value;
      var query = search.value.trim().toLowerCase();
      var shown = 0;
      data.forEach(function (row) {
        var matchType = !type || (row.cells[1] && row.cells[1].textContent.trim() === type);
        var matchQuery = !query || row.textContent.toLowerCase().indexOf(query) >= 0;
        row.hidden = !(matchType && matchQuery);
        if (!row.hidden) shown += 1;
      });
      if (total) total.hidden = shown !== data.length;
      status.textContent = "Zobrazeno " + shown + " z " + data.length + " ploch.";
    }
    select.addEventListener("change", apply);
    search.addEventListener("input", apply);

    var headers = Array.prototype.slice.call(table.tHead ? table.tHead.rows[0].cells : []);
    var sortState = { index: -1, ascending: true };
    headers.forEach(function (header, index) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "ca-sort";
      button.textContent = header.textContent;
      header.textContent = "";
      header.appendChild(button);
      header.setAttribute("aria-sort", "none");
      button.addEventListener("click", function () {
        var ascending = sortState.index === index ? !sortState.ascending : true;
        sortState = { index: index, ascending: ascending };
        var numeric = header.classList.contains("num-head");
        data.sort(function (a, b) {
          var at = a.cells[index] ? a.cells[index].textContent.trim() : "";
          var bt = b.cells[index] ? b.cells[index].textContent.trim() : "";
          var result;
          if (numeric) {
            var an = number(at), bn = number(bt);
            if (an === null && bn === null) result = 0;
            else if (an === null) return 1;
            else if (bn === null) return -1;
            else result = an - bn;
          } else {
            result = at.localeCompare(bt, "cs", { numeric: true });
          }
          return ascending ? result : -result;
        });
        data.forEach(function (row) { body.appendChild(row); });
        if (total) body.appendChild(total);
        headers.forEach(function (other) { other.setAttribute("aria-sort", "none"); });
        header.setAttribute("aria-sort", ascending ? "ascending" : "descending");
      });
    });
    apply();
  }

  // Open the collapsed list when a link points to one condition inside it.
  function revealTarget() {
    var id = decodeURIComponent(location.hash.slice(1));
    var target = id && document.getElementById(id);
    if (!target) return;
    var details = target.closest("details");
    if (details && !details.open) {
      details.open = true;
      target.scrollIntoView();
    }
  }

  function init() {
    var table = document.getElementById("kapacita-plochy-tabulka");
    if (table) enhance(table);
    revealTarget();
    window.addEventListener("hashchange", revealTarget);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
