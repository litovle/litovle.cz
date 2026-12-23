/* SPDX-License-Identifier: AGPL-3.0-only */
/* Progressive enhancement for the validated conditional age-composition section.
 * All values come from window.LVD.data.vekove_slozeni prepared by Python from gated
 * analytical findings. This script only selects, draws and prints them; without
 * JavaScript the static chart, exact tables and CSV remain available. */
(function () {
  "use strict";
  document.documentElement.classList.add("has-js");

  var NS = "http://www.w3.org/2000/svg";
  var COLORS = ["#1b64be", "#c05a1b", "#008a5a", "#8a3fa0", "#b58b00", "#4b6b8a"];
  var DASHES = ["", "7 4", "2 4", "10 4 2 4", "5 3", "1 5"];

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

  function seriesStyle(index) {
    return {
      color: COLORS[index % COLORS.length],
      dash: DASHES[Math.floor(index / COLORS.length) % DASHES.length]
    };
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
      if (!groups.length) {
        interactiveChart.appendChild(el("p", {
          text: "Vyberte alespoň jednu věkovou skupinu. Všechny hodnoty zůstávají v tabulce a CSV."
        }));
        return;
      }
      var series = [];
      var maximum = 0;
      var hasAny = false;
      groups.forEach(function (group) {
        var points = years.map(function (year) {
          var value = valueAt(group, year);
          if (value !== null && value !== undefined) {
            value = Number(value);
            maximum = Math.max(maximum, value);
            hasAny = true;
          } else {
            value = null;
          }
          return {year: year, value: value};
        });
        if (points.some(function (point) { return point.value !== null; })) {
          series.push({group: group, points: points});
        }
      });
      if (!hasAny || !series.length) {
        interactiveChart.appendChild(el("p", {
          text: "Pro vybraný scénář a období nejsou dostupné žádné hodnoty."
        }));
        return;
      }
      maximum = maximum || 1;
      var magnitude = Math.pow(10, Math.max(0, String(Math.floor(maximum)).length - 1));
      var step = Math.max(1, magnitude);
      while (step * 4 < maximum) step *= 2;
      var upper = step * (Math.floor(maximum / step) + 1);
      var width = 760, height = 360, left = 64, right = 112, top = 46, bottom = 42;
      var plotW = width - left - right, plotH = height - top - bottom;
      var xPos = function (index) {
        return years.length === 1 ? left + plotW / 2 : left + index * plotW / (years.length - 1);
      };
      var yPos = function (value) {
        return top + plotH - (Number(value) / upper) * plotH;
      };
      var title = "Podmíněný vývoj věkových skupin – " +
        (scenarioLabels[state.scenario] || state.scenario) + ", " + years[0] + "–" +
        years[years.length - 1] + " (osoby, stav k 31. 12.)";
      var svg = el("svg", {
        viewBox: "0 0 " + width + " " + height,
        width: "100%",
        role: "img",
        "aria-label": title + "; přesné hodnoty jsou v tabulce pod grafem",
        "font-size": "12",
        "class": "static-chart age-line-chart"
      }, null, true);
      el("text", {x: 8, y: 19, "font-weight": "600", text: title}, svg, true);
      var ticks = 4;
      for (var tick = 0; tick <= ticks; tick++) {
        var tickValue = upper * tick / ticks;
        var gy = yPos(tickValue);
        el("line", {
          x1: left, x2: width - right, y1: gy.toFixed(1), y2: gy.toFixed(1),
          stroke: "#dbe4ee", "stroke-width": "1"
        }, svg, true);
        el("text", {
          x: left - 8, y: (gy + 4).toFixed(1), "text-anchor": "end", fill: "#40536b",
          text: fmt(tickValue, 0)
        }, svg, true);
      }
      var maxLabels = Math.min(years.length, 10);
      var stride = Math.max(1, Math.floor(years.length / maxLabels));
      var labelIndices = [];
      for (var li = 0; li < years.length; li += stride) labelIndices.push(li);
      if (labelIndices[labelIndices.length - 1] !== years.length - 1) {
        labelIndices.push(years.length - 1);
      }
      labelIndices.forEach(function (index) {
        el("text", {
          x: xPos(index).toFixed(1), y: height - 14, "text-anchor": "middle",
          fill: "#40536b", text: String(years[index])
        }, svg, true);
      });
      series.forEach(function (item, seriesIndex) {
        var style = seriesStyle(seriesIndex);
        var color = style.color;
        var dash = style.dash;
        var segment = [];
        var segments = [];
        item.points.forEach(function (point, pointIndex) {
          if (point.value === null) {
            if (segment.length) segments.push(segment);
            segment = [];
          } else {
            segment.push({index: pointIndex, year: point.year, value: point.value});
          }
        });
        if (segment.length) segments.push(segment);
        segments.forEach(function (part) {
          var coords = part.map(function (point) {
            return xPos(point.index).toFixed(1) + "," + yPos(point.value).toFixed(1);
          }).join(" ");
          var polyAttrs = {
            points: coords, fill: "none", stroke: color, "stroke-width": "2.6",
            "stroke-linecap": "round", "stroke-linejoin": "round"
          };
          if (dash) polyAttrs["stroke-dasharray"] = dash;
          el("polyline", polyAttrs, svg, true);
          part.forEach(function (point) {
            var circle = el("circle", {
              cx: xPos(point.index).toFixed(1), cy: yPos(point.value).toFixed(1),
              r: "3.1", fill: color
            }, svg, true);
            el("title", {
              text: item.group.label + " – " + point.year + ": " + fmt(point.value, 1) + " osob"
            }, circle, true);
          });
        });
        var last = null;
        for (var pi = item.points.length - 1; pi >= 0; pi--) {
          if (item.points[pi].value !== null) { last = item.points[pi]; break; }
        }
        if (last && series.length <= 6) {
          el("text", {
            x: width - right + 7, y: (yPos(last.value) + 4).toFixed(1), fill: color,
            "font-weight": "600",
            text: (item.group.short_label || item.group.label) + " " + fmt(last.value, 0)
          }, svg, true);
        }
      });
      interactiveChart.appendChild(svg);
      var legend = el("ul", {
        "class": "age-legend",
        "aria-label": "Legenda vybraných věkových skupin"
      }, interactiveChart);
      series.forEach(function (item, seriesIndex) {
        var style = seriesStyle(seriesIndex);
        var color = style.color;
        var dash = style.dash;
        var li = el("li", {"class": "age-legend-item"}, legend);
        var swatch = el("svg", {
          "class": "age-legend-swatch",
          viewBox: "0 0 40 10",
          "aria-hidden": "true",
          focusable: "false"
        }, li, true);
        var lineAttrs = {
          x1: "1", x2: "39", y1: "5", y2: "5", stroke: color, "stroke-width": "2.6",
          "stroke-linecap": "round"
        };
        if (dash) lineAttrs["stroke-dasharray"] = dash;
        el("line", lineAttrs, swatch, true);
        el("span", {"class": "age-legend-label", text: item.group.label}, li);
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
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
