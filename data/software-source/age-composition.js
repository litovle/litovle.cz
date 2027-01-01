/* SPDX-License-Identifier: AGPL-3.0-only */
/* Progressive enhancement for the validated conditional age-composition section.
 * All values come from window.LVD.data.vekove_slozeni prepared by Python from gated
 * analytical findings. This script only selects, draws and prints them; without
 * JavaScript the static chart, exact tables and CSV remain available. */
(function () {
  "use strict";
  document.documentElement.classList.add("has-js");

  var NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs, parent, svg) {
    var node = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (key === "text") node.textContent = attrs[key];
        else if (key === "hidden") node.hidden = !!attrs[key];
        else node.setAttribute(key, attrs[key]);
      });
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function fmt(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    var parts = Math.abs(value).toFixed(digits).split(".");
    var whole = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
    var text = parts.length > 1 ? whole + "," + parts[1] : whole;
    return (value < 0 && Number(parts.join(".")) !== 0 ? "−" : "") + text;
  }

  function overlaps(a, b) {
    return Math.max(a.age_low, b.age_low) < Math.min(a.age_high, b.age_high);
  }

  function init() {
    var root = document.querySelector(".age-composition");
    if (!root) return;
    var data = window.LVD && window.LVD.data && window.LVD.data.vekove_slozeni;
    if (!data || !data.groups || !data.groups.length || !data.years || !data.years.length) return;
    var scenarioSelect = root.querySelector(".age-scenario");
    var fromSelect = root.querySelector(".age-from");
    var toSelect = root.querySelector(".age-to");
    var groupsButton = root.querySelector(".age-groups-button");
    var groupsPanel = root.querySelector(".age-groups-panel");
    var selectedCount = root.querySelector(".age-selected-count");
    var scenarioCount = root.querySelector(".age-scenario-count");
    var selectedLabels = root.querySelector(".age-selected-labels");
    var summary = root.querySelector(".age-summary");
    var warning = root.querySelector(".age-overlap-warning");
    var staticFigure = root.querySelector(".age-static-figure");
    var interactiveChart = root.querySelector(".age-interactive-chart");
    var staticDefault = root.querySelector(".age-static-default");
    var dynamicValues = root.querySelector(".age-dynamic-values");
    var csvWrap = root.querySelector(".age-csv-selection-wrap");
    var csvLink = root.querySelector(".age-csv-selection");
    var checkboxes = Array.prototype.slice.call(
      root.querySelectorAll('input[name="age-group"]')
    );
    if (!scenarioSelect || !fromSelect || !toSelect || !interactiveChart || !dynamicValues) return;
    var groupById = {};
    data.groups.forEach(function (group) { groupById[group.id] = group; });
    var scenarioLabels = {};
    data.scenarios.forEach(function (item) { scenarioLabels[item.id] = item.label; });
    var previousCsvUrl = null;
    var firstSelection = null;
    var state = {
      scenario: scenarioLabels[data.reference_scenario] ? data.reference_scenario : data.scenarios[0].id,
      from: data.years[0],
      to: data.years[data.years.length - 1]
    };

    function selectedGroups() {
      var selected = [];
      checkboxes.forEach(function (box) {
        if (box.checked && groupById[box.value]) selected.push(groupById[box.value]);
      });
      return selected;
    }

    function yearsInRange() {
      return data.years.filter(function (year) {
        return year >= state.from && year <= state.to;
      });
    }

    function valueAt(group, year) {
      var index = data.years.indexOf(year);
      var values = groupValues(group);
      return index >= 0 && index < values.length ? values[index] : null;
    }

    function groupValues(group) {
      return (group.values && group.values[state.scenario]) || [];
    }

    function renderChart(groups, years) {
      interactiveChart.textContent = "";
      interactiveChart.hidden = false;
      var lines = groups.map(function (group) {
        return { name: group.label, values: years.map(function (year) {
          var value = valueAt(group, year);
          return value === null || value === undefined ? null : Number(value);
        }) };
      }).filter(function (line) {
        return line.values.some(function (value) { return value !== null; });
      });
      if (!lines.length) {
        el("p", { text: groups.length ?
          "Pro vybraný scénář a období nejsou dostupné žádné hodnoty." :
          "Vyberte alespoň jednu věkovou skupinu. Všechny hodnoty zůstávají v tabulce a CSV."
        }, interactiveChart);
        return;
      }
      var title = "Počet obyvatel podle věku – " +
        (scenarioLabels[state.scenario] || state.scenario) + ", " + years[0] + "–" +
        years[years.length - 1] + " (stav k 31. 12.)";
      el("p", { "class": "age-chart-title", text: title }, interactiveChart);
      var frame = el("div", null, interactiveChart);
      var svg = el("svg", { "class": "lvd-chart", role: "img",
        "aria-label": title + "; přesné hodnoty jsou v tabulce pod grafem" }, frame, true);
      var legend = el("ul", { "class": "lvd-legend",
        "aria-label": "Legenda vybraných věkových skupin" }, frame);
      window.LVD.lines.style(lines, 0);
      var geom = window.LVD.lines.draw(svg, legend,
        { years: years, lines: lines, digits: 0, zero: true });
      lines.forEach(function (line) {
        line.values.forEach(function (value, index) {
          if (value === null) return;
          var spot = el("circle", { cx: geom.x(index), cy: geom.y(value), r: 6,
            "class": "chart-hover" }, svg, true);
          el("title", { text: line.name + " – " + years[index] + ": " + fmt(value, 1) + " osob" },
            spot, true);
        });
      });
    }

    function renderTable(groups, years) {
      dynamicValues.textContent = "";
      var caption = "Věkové složení – přesné hodnoty (scénář " +
        (scenarioLabels[state.scenario] || state.scenario) + ", roky " +
        years[0] + "–" + years[years.length - 1] + ", osoby, stav k 31. 12.)";
      var wrap = el("div", {
        class: "table-wrap wide-wrap", tabindex: "0", role: "region",
        "aria-label": caption + " – posuvná tabulka"
      });
      var table = el("table");
      var cap = el("caption", {text: caption});
      table.appendChild(cap);
      var thead = el("thead");
      var headRow = el("tr");
      el("th", {scope: "col", "class": "num-head", text: "Stav k 31. 12."}, headRow);
      groups.forEach(function (group) {
        el("th", {scope: "col", "class": "num-head", text: group.label}, headRow);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      var tbody = el("tbody");
      years.forEach(function (year) {
        var row = el("tr");
        el("th", {scope: "row", "class": "num", text: String(year)}, row);
        groups.forEach(function (group) {
          el("td", {
            "class": "num",
            text: fmt(valueAt(group, year), 1)
          }, row);
        });
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      dynamicValues.appendChild(wrap);
    }

    function renderCsv(groups, years) {
      if (!csvLink || !csvWrap) return;
      if (previousCsvUrl) {
        URL.revokeObjectURL(previousCsvUrl);
        previousCsvUrl = null;
      }
      if (!groups.length || !years.length || typeof Blob === "undefined" || !window.URL) {
        csvWrap.hidden = true;
        return;
      }
      var lines = ["scenario,year,age_group,label,age_range,sex,population,unit,status"];
      groups.forEach(function (group) {
        years.forEach(function (year) {
          var value = valueAt(group, year);
          var status = value === null || value === undefined ? "unavailable" : "conditional_scenario";
          var row = [
            state.scenario,
            year,
            group.id,
            group.label,
            group.age_range,
            group.sex || "all",
            value === null || value === undefined ? "" : String(value),
            "people",
            status
          ];
          lines.push(row.map(function (cell) {
            var text = String(cell);
            return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
          }).join(","));
        });
      });
      var blob = new Blob(["\ufeff" + lines.join("\n") + "\n"], {type: "text/csv;charset=utf-8"});
      previousCsvUrl = URL.createObjectURL(blob);
      csvLink.href = previousCsvUrl;
      csvWrap.hidden = false;
    }

    function selection() {
      return [state.scenario, state.from, state.to].concat(
        selectedGroups().map(function (group) { return group.id; })
      ).join("|");
    }

    function render() {
      var groups = selectedGroups();
      var years = yearsInRange();
      if (!years.length) {
        state.to = state.from;
        toSelect.value = String(state.to);
        years = yearsInRange();
      }
      selectedCount.textContent = String(groups.length);
      scenarioCount.textContent = "1";
      selectedLabels.textContent = groups.length
        ? groups.map(function (group) { return group.label; }).join(", ")
        : "žádná skupina není vybrána";
      var collisions = [];
      for (var i = 0; i < groups.length; i++) {
        for (var j = i + 1; j < groups.length; j++) {
          if (overlaps(groups[i], groups[j])) collisions.push(groups[i].label + " a " + groups[j].label);
        }
      }
      if (collisions.length) {
        warning.hidden = false;
        warning.textContent = "Vybrané skupiny se věkově překrývají (" + collisions.join("; ") +
          "); zobrazují se odděleně a nelze je sčítat do společného celku.";
      } else {
        warning.hidden = true;
        warning.textContent = "";
      }
      if (staticFigure) staticFigure.hidden = true;
      interactiveChart.hidden = false;
      if (staticDefault) staticDefault.hidden = true;
      dynamicValues.hidden = false;
      if (groups.length && years.length) {
        var lastYear = years[years.length - 1];
        var parts = groups.map(function (group) {
          var value = valueAt(group, lastYear);
          return group.label + ": " + (value === null || value === undefined ? "—" : fmt(value, 0));
        });
        summary.textContent = "V posledním zobrazeném roce " + lastYear + " podle scénáře „" +
          (scenarioLabels[state.scenario] || state.scenario) + "“: " + parts.join("; ") + " osob.";
      } else {
        summary.textContent = "Není vybrána žádná dostupná věková skupina.";
      }
      // The cards above the chart already say this about the first selection.
      if (firstSelection === null) firstSelection = selection();
      summary.hidden = selection() === firstSelection;
      renderChart(groups, years);
      renderTable(groups, years);
      renderCsv(groups, years);
      root.classList.add("is-ready");
    }

    if (data.reference_scenario && scenarioLabels[data.reference_scenario]) {
      scenarioSelect.value = data.reference_scenario;
      state.scenario = data.reference_scenario;
    }
    fromSelect.value = String(state.from);
    toSelect.value = String(state.to);
    scenarioSelect.addEventListener("change", function () {
      state.scenario = scenarioSelect.value;
      render();
    });
    fromSelect.addEventListener("change", function () {
      state.from = Number(fromSelect.value);
      if (state.from > state.to) {
        state.to = state.from;
        toSelect.value = String(state.to);
      }
      render();
    });
    toSelect.addEventListener("change", function () {
      state.to = Number(toSelect.value);
      if (state.to < state.from) {
        state.from = state.to;
        fromSelect.value = String(state.from);
      }
      render();
    });
    if (groupsButton && groupsPanel) {
      groupsButton.addEventListener("click", function () {
        var open = groupsPanel.hidden;
        groupsPanel.hidden = !open;
        groupsButton.setAttribute("aria-expanded", open ? "true" : "false");
        groupsButton.classList.toggle("is-open", open);
      });
      groupsPanel.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
          groupsPanel.hidden = true;
          groupsButton.setAttribute("aria-expanded", "false");
          groupsButton.classList.remove("is-open");
          groupsButton.focus();
        }
      });
    }
    checkboxes.forEach(function (box) {
      box.addEventListener("change", render);
    });
    render();
    var resizing;
    window.addEventListener("resize", function () {
      clearTimeout(resizing);
      resizing = setTimeout(render, 150);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
