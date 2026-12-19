/* SPDX-License-Identifier: AGPL-3.0-only */
/* Progressive enhancement for the validated fiscal sensitivity section.
 * All numbers come from window.LVD.data.fiskalni_citlivosti prepared by Python from
 * admitted composition findings. Static chart, exact tables and CSV remain without JS. */
(function () {
  "use strict";
  document.documentElement.classList.add("has-js");

  function el(tag, attrs, parent) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (key === "text") node.textContent = attrs[key];
        else if (key === "class") node.className = attrs[key];
        else node.setAttribute(key, attrs[key]);
      });
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function fmt(value, signed) {
    if (value === null || value === undefined || !isFinite(value)) return "—";
    var parts = Math.abs(value).toFixed(0).split(".");
    var whole = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
    var text = whole + (parts.length > 1 ? "," + parts[1] : "");
    if (value < 0) return "−" + text;
    if (signed && value > 0) return "+" + text;
    return text;
  }

  function amount(entry) {
    if (!entry || !entry.available) return "—";
    if (entry.bounded) {
      return fmt(entry.value_lower, true) + " až " + fmt(entry.value_upper, true) + "\u00a0Kč";
    }
    return fmt(entry.value, true) + "\u00a0Kč";
  }

  function barGeometry(variant, scale) {
    var left, width, signClass;
    if (variant.bounded) {
      var lower = Number(variant.value_lower || 0);
      var upper = Number(variant.value_upper || 0);
      if (lower > upper) { var swap = lower; lower = upper; upper = swap; }
      left = 50 + (lower / scale) * 50;
      width = ((upper - lower) / scale) * 50;
      signClass = "is-bounded" + (lower === upper ? " is-equal-bounds" : "");
    } else {
      var value = Number(variant.value || 0);
      var leftValue = Math.min(0, value);
      var rightValue = Math.max(0, value);
      left = 50 + (leftValue / scale) * 50;
      width = ((rightValue - leftValue) / scale) * 50;
      signClass = "is-exact " + (value > 0 ? "is-positive" : (value < 0 ? "is-negative" : "is-zero"));
    }
    left = Math.max(0, Math.min(100, left));
    width = Math.max(0, Math.min(width, 100 - left));
    return {left: left, width: width, cls: signClass};
  }

  function statusText(entry) {
    if (!entry || !entry.available) return "nedostupné";
    if (entry.bounded) return "podmíněné rozpětí";
    return "podmíněný odhad";
  }

  function variantKey(variant) {
    return String(variant.id || (variant.group_id + "|" + variant.assumption_value));
  }

  function init() {
    var root = document.querySelector(".fiscal-sensitivity");
    if (!root) return;
    var data = window.LVD && window.LVD.data && window.LVD.data.fiskalni_citlivosti;
    if (!data || data.status !== "available" || !data.scenarios || !data.scenarios.length) return;
    var scenarioSelect = root.querySelector(".fiscal-sensitivity-scenario");
    var variantsButton = root.querySelector(".fiscal-sensitivity-variants-button");
    var variantsPanel = root.querySelector(".fiscal-sensitivity-variants-panel");
    var staticFigure = root.querySelector(".fiscal-sensitivity-static-figure");
    var interactiveChart = root.querySelector(".fiscal-sensitivity-interactive-chart");
    var staticDefault = root.querySelector(".fiscal-sensitivity-static-default");
    var dynamicValues = root.querySelector(".fiscal-sensitivity-dynamic-values");
    var csvWrap = root.querySelector(".fiscal-sensitivity-csv-selection-wrap");
    var csvLink = root.querySelector(".fiscal-sensitivity-csv-selection");
    if (!scenarioSelect || !interactiveChart || !dynamicValues) return;
    var state = {
      scenario: data.reference_scenario || data.scenarios[0].id,
      selected: {}
    };
    var previousCsvUrl = null;

    function scenarioById(id) {
      for (var i = 0; i < data.scenarios.length; i++) {
        if (data.scenarios[i].id === id) return data.scenarios[i];
      }
      return data.scenarios[0];
    }

    function resetSelection(scenario) {
      var selected = {};
      (scenario.groups || []).forEach(function (group) {
        (group.variants || []).forEach(function (variant) {
          if (variant.available) selected[variantKey(variant)] = true;
        });
      });
      state.selected = selected;
    }

    function selectedVariants(scenario) {
      var result = [];
      (scenario.groups || []).forEach(function (group) {
        (group.variants || []).forEach(function (variant) {
          if (variant.available && state.selected[variantKey(variant)]) {
            result.push({group: group, variant: variant});
          }
        });
      });
      return result;
    }

    function renderPanel(scenario) {
      if (!variantsPanel) return;
      variantsPanel.textContent = "";
      el("p", {
        "class": "fiscal-sensitivity-panel-note",
        text: "Zaškrtněte varianty zobrazené v grafu a tabulce. Každá varianta se porovnává se základním fiskálním scénářem se stejným demografickým scénářem; varianty se mezi sebou nesčítají."
      }, variantsPanel);
      if (scenario.id === "constant_population_baseline") {
        el("p", {
          "class": "fiscal-sensitivity-panel-note",
          text: "Pro konstantní populaci nejsou školní a zaměstnanecké citlivosti modelovány; vstupy jsou již drženy na výchozí hodnotě."
        }, variantsPanel);
      }
      (scenario.groups || []).forEach(function (group) {
        var fs = el("fieldset", {"class": "fiscal-sensitivity-group-fieldset"}, variantsPanel);
        el("legend", {text: group.label || ""}, fs);
        el("p", {"class": "fiscal-sensitivity-panel-basis", text: group.comparison_basis || ""}, fs);
        (group.variants || []).forEach(function (variant) {
          if (!variant.available) return;
          var label = el("label", {"class": "fiscal-sensitivity-variant-option"}, fs);
          var input = el("input", {
            type: "checkbox",
            name: "fiscal-sensitivity-variant",
            value: variantKey(variant)
          }, label);
          input.checked = !!state.selected[variantKey(variant)];
          input.addEventListener("change", function () {
            if (input.checked) state.selected[variantKey(variant)] = true;
            else delete state.selected[variantKey(variant)];
            render();
          });
          el("span", {text: variant.assumption_label || ""}, label);
        });
      });
    }

    function renderChart(scenario, selected) {
      interactiveChart.textContent = "";
      if (!selected.length) {
        el("p", {
          text: "Vyberte alespoň jednu dostupnou citlivostní variantu. Všechny hodnoty zůstávají v tabulce a CSV."
        }, interactiveChart);
        return;
      }
      var maximum = 0;
      selected.forEach(function (item) {
        ["value", "value_lower", "value_upper"].forEach(function (key) {
          var value = item.variant[key];
          if (typeof value === "number" && isFinite(value)) maximum = Math.max(maximum, Math.abs(value));
        });
      });
      var scale = maximum > 0 ? maximum : 1;
      var chart = el("div", {"class": "fiscal-sensitivity-chart"}, interactiveChart);
      el("p", {
        "class": "fiscal-sensitivity-chart-title",
        text: "Citlivosti modelovaných sdílených daňových příjmů – " + scenario.label + ", " +
          (data.first_fiscal_year !== null && data.first_fiscal_year !== undefined ? data.first_fiscal_year + "–" : "") +
          data.horizon + " (" + (data.unit_label || "Kč") + ", reálné ceny roku " + data.tax_base_year + ")"
      }, chart);
      var currentGroup = null;
      var list = null;
      selected.forEach(function (item) {
        var variant = item.variant;
        var group = item.group;
        if (!currentGroup || currentGroup.id !== group.id) {
          currentGroup = group;
          var block = el("div", {"class": "fiscal-sensitivity-group"}, chart);
          el("h4", {text: group.label || ""}, block);
          var basis = el("p", {"class": "fiscal-sensitivity-basis"}, block);
          el("strong", {text: "Srovnávací varianta:"}, basis);
          basis.appendChild(document.createTextNode(" " + (group.comparison_basis || variant.comparison_basis || "—")));
          list = el("ul", {"class": "fiscal-sensitivity-bars", role: "list"}, block);
        }
        var geometry = barGeometry(variant, scale);
        var leftPct = geometry.left;
        var widthPct = geometry.width;
        var signClass = geometry.cls;
        var display = amount(variant);
        var aria = (variant.assumption_label || "") + ": " + display + "; srovnávací varianta: " + (variant.comparison_basis || "");
        var li = el("li", {"class": "fiscal-sensitivity-bar-item", title: aria}, list);
        el("span", {"class": "fiscal-sensitivity-bar-label", text: variant.assumption_label || ""}, li);
        el("strong", {"class": "fiscal-sensitivity-bar-value", text: display}, li);
        var track = el("span", {"class": "fiscal-sensitivity-bar-track", "aria-hidden": "true"}, li);
        el("span", {"class": "fiscal-sensitivity-zero-axis"}, track);
        var bar = el("span", {"class": "fiscal-sensitivity-bar " + signClass}, track);
        bar.style.left = leftPct.toFixed(4) + "%";
        bar.style.width = Math.max(0, widthPct).toFixed(4) + "%";
      });
      el("p", {
        "class": "fiscal-sensitivity-chart-note",
        text: "Sloupce ukazují rozdíl vůči základnímu fiskálnímu scénáři se stejným demografickým scénářem; nejde o součet s demografickým efektem proti konstantní populaci. Kladný rozdíl znamená vyšší modelované sdílené daňové příjmy než srovnávací varianta, záporný nižší. Plný pruh označuje přesnou podmíněnou hodnotu; šrafovaný nebo ohraničený pruh označuje podmíněné rozpětí mezi uvedenými mezemi, nikoli jediné číslo."
      }, chart);
    }

    function renderTable(scenario, selected) {
      dynamicValues.textContent = "";
      var caption = "Citlivosti – přesné hodnoty pro scénář " + scenario.label + " (" +
        (data.first_fiscal_year !== null && data.first_fiscal_year !== undefined ? data.first_fiscal_year + "–" : "") +
        data.horizon + ", " + (data.unit_label || "Kč") + ", reálné ceny roku " + data.tax_base_year + ")";
      if (!selected.length) {
        el("p", {text: "Není vybrána žádná dostupná citlivostní varianta."}, dynamicValues);
        return;
      }
      var wrap = el("div", {
        "class": "table-wrap wide-wrap",
        tabindex: "0",
        role: "region",
        "aria-label": caption + " – posuvná tabulka"
      }, dynamicValues);
      var table = el("table", {}, wrap);
      el("caption", {text: caption}, table);
      var thead = el("thead", {}, table);
      var headRow = el("tr", {}, thead);
      ["Skupina citlivosti", "Změněný předpoklad", "Srovnávací varianta", "Dopad na horizontu (Kč)", "Stav"].forEach(function (label, index) {
        el("th", {
          scope: "col",
          "class": index === 3 ? "num-head" : "",
          text: label
        }, headRow);
      });
      var tbody = el("tbody", {}, table);
      selected.forEach(function (item) {
        var variant = item.variant;
        var row = el("tr", {}, tbody);
        el("th", {scope: "row", "class": "text-cell", text: variant.group_label || item.group.label || "—"}, row);
        el("td", {"class": "text-cell", text: variant.assumption_label || "—"}, row);
        el("td", {"class": "text-cell", text: variant.comparison_basis || item.group.comparison_basis || "—"}, row);
        el("td", {"class": "num", text: amount(variant)}, row);
        el("td", {"class": "text-cell", text: statusText(variant)}, row);
      });
    }

    function renderCsv(scenario, selected) {
      if (!csvLink || !csvWrap) return;
      if (previousCsvUrl) {
        URL.revokeObjectURL(previousCsvUrl);
        previousCsvUrl = null;
      }
      if (!selected.length || typeof Blob === "undefined" || !window.URL) {
        csvWrap.hidden = true;
        return;
      }
      var fields = data.csv_fields || [];
      var lines = [fields.join(",")];
      selected.forEach(function (item) {
        var csvRow = item.variant.csv || {};
        lines.push(fields.map(function (field) {
          var cell = csvRow[field];
          var text = cell === null || cell === undefined ? "" : String(cell);
          return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
        }).join(","));
      });
      var blob = new Blob([lines.join("\n") + "\n"], {type: "text/csv;charset=utf-8"});
      previousCsvUrl = URL.createObjectURL(blob);
      csvLink.href = previousCsvUrl;
      csvWrap.hidden = false;
    }

    function render() {
      var scenario = scenarioById(state.scenario);
      var selected = selectedVariants(scenario);
      var index = 0;
      data.scenarios.forEach(function (item, i) { if (item.id === scenario.id) index = i; });
      var scenarioName = root.querySelector(".fiscal-sensitivity-scenario-name");
      var scenarioCount = root.querySelector(".fiscal-sensitivity-scenario-count");
      var availableCount = root.querySelector(".fiscal-sensitivity-available-count");
      var entryCount = root.querySelector(".fiscal-sensitivity-entry-count");
      var selectedCount = root.querySelector(".fiscal-sensitivity-selected-count");
      if (scenarioName) scenarioName.textContent = scenario.label;
      if (scenarioCount) scenarioCount.textContent = String(index + 1);
      if (availableCount) availableCount.textContent = String(scenario.available_variant_count);
      if (entryCount) entryCount.textContent = String(scenario.entry_count);
      if (selectedCount) selectedCount.textContent = String(selected.length);
      if (staticFigure) staticFigure.hidden = true;
      interactiveChart.hidden = false;
      if (staticDefault) staticDefault.hidden = true;
      dynamicValues.hidden = false;
      renderChart(scenario, selected);
      renderTable(scenario, selected);
      renderCsv(scenario, selected);
      root.classList.add("is-ready");
    }

    var initialScenario = scenarioById(state.scenario);
    scenarioSelect.value = initialScenario.id;
    resetSelection(initialScenario);
    renderPanel(initialScenario);
    function switchScenario(id) {
      if (!id || id === state.scenario) return;
      scenarioSelect.value = id;
      state.scenario = id;
      var scenario = scenarioById(id);
      resetSelection(scenario);
      renderPanel(scenario);
      render();
    }
    scenarioSelect.addEventListener("change", function () {
      switchScenario(scenarioSelect.value);
    });
    scenarioSelect.addEventListener("keydown", function (event) {
      var keys = ["ArrowDown", "ArrowUp", "Home", "End"];
      if (keys.indexOf(event.key) < 0) return;
      var index = 0;
      data.scenarios.forEach(function (item, i) {
        if (item.id === state.scenario) index = i;
      });
      if (event.key === "ArrowDown") index = (index + 1) % data.scenarios.length;
      else if (event.key === "ArrowUp") index = (index - 1 + data.scenarios.length) % data.scenarios.length;
      else if (event.key === "Home") index = 0;
      else if (event.key === "End") index = data.scenarios.length - 1;
      event.preventDefault();
      switchScenario(data.scenarios[index].id);
    });
    if (variantsButton && variantsPanel) {
      variantsButton.addEventListener("click", function () {
        var open = variantsPanel.hidden;
        variantsPanel.hidden = !open;
        variantsButton.setAttribute("aria-expanded", open ? "true" : "false");
        variantsButton.classList.toggle("is-open", open);
      });
      variantsPanel.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
          variantsPanel.hidden = true;
          variantsButton.setAttribute("aria-expanded", "false");
          variantsButton.classList.remove("is-open");
          variantsButton.focus();
        }
      });
    }
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
