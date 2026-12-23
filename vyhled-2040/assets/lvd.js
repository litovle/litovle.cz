/* SPDX-License-Identifier: AGPL-3.0-only */
/* Interaktivní vrstva analytické publikace (progresivní rozšíření statického vydání).
 *
 * Skript jen vybírá, kreslí a vypisuje hodnoty, které připravil Python (publication/
 * edition_interactive.py) z ověřených exportů. Nic nepočítá: míry, mediány a kvartily jsou
 * v datech. Bez JavaScriptu zůstává celé vydání čitelné (statické grafy, tabulky, seznamy).
 * Žádné externí knihovny ani síťové požadavky. Licence: viz LICENSE-CODE.txt ve vydání.
 */
(function () {
  "use strict";
  document.documentElement.classList.add("has-js");
  var NS = "http://www.w3.org/2000/svg";
  var COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"];
  var MAX_EXTRA = 6;

  function el(tag, attrs, parent, svg) {
    var node = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "text") node.textContent = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function fmt(v, digits) {
    if (v === null || v === undefined) return "údaj chybí";
    // Czech format without relying on the browser's locale data: 12 345,6 and − for minus.
    var parts = Math.abs(v).toFixed(digits).split(".");
    var whole = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
    var s = parts.length > 1 ? whole + "," + parts[1] : whole;
    return (v < 0 && Number(parts.join(".")) !== 0 ? "−" : "") + s;
  }

  function niceTicks(lo, hi, count) {
    if (lo === hi) { lo -= 1; hi += 1; }
    var span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span / count)));
    var err = (count * step) / span;
    if (err <= 0.15) step *= 10; else if (err <= 0.35) step *= 5; else if (err <= 0.75) step *= 2;
    var start = Math.floor(lo / step) * step, ticks = [];
    for (var t = start; t <= hi + step * 0.5; t += step) ticks.push(Math.round(t / step) * step);
    return ticks;
  }

  function uid(prefix) {
    uid.n = (uid.n || 0) + 1;
    return prefix + "-" + uid.n;
  }

  /* ------------------------------------------------------------ explorer */

  function Explorer(root) {
    this.root = root;
    this.cfg = JSON.parse(root.getAttribute("data-config"));
    this.data = window.LVD && LVD.data && LVD.data[this.cfg.dataset];
    if (!this.data) return;
    root.classList.add("is-ready");
    var nojs = root.querySelector(".lvd-nojs");
    if (nojs) nojs.remove();
    this.state = this.initialState();
    this.build();
    this.render();
  }

  Explorer.prototype.defaults = function () {
    var d = this.cfg.defaults;
    return {
      indicator: d.indicator,
      dims: Object.assign({}, d.dims || {}),
      entities: (d.entities || [this.data.highlight]).slice(),
      band: d.band || "",
      from: d.from || this.data.years[0],
      to: d.to || this.data.years[this.data.years.length - 1]
    };
  };

  Explorer.prototype.initialState = function () {
    var state = this.defaults();
    var key = "#" + this.root.id + "=";
    if (location.hash.indexOf(key) === 0) {
      try {
        var parts = decodeURIComponent(location.hash.slice(key.length)).split(";");
        var self = this;
        parts.forEach(function (p) {
          var kv = p.split(":"), k = kv[0], v = kv[1];
          if (k === "i" && self.cfg.indicators.indexOf(v) >= 0) state.indicator = v;
          else if (k === "e") state.entities = v.split(",").filter(function (c) {
            return self.data.entities[c];
          });
          else if (k === "b") state.band = self.data.groups[v] ? v : "";
          else if (k === "f") state.from = +v;
          else if (k === "t") state.to = +v;
          else if (k.indexOf("d.") === 0) state.dims[k.slice(2)] = v;
        });
        if (state.entities.indexOf(this.data.highlight) < 0) {
          state.entities.unshift(this.data.highlight);
        }
      } catch (e) { state = this.defaults(); }
    }
    return state;
  };

  Explorer.prototype.hash = function () {
    var s = this.state, dims = Object.keys(s.dims).map(function (k) {
      return "d." + k + ":" + s.dims[k];
    });
    return "#" + this.root.id + "=" + encodeURIComponent(
      ["i:" + s.indicator, "e:" + s.entities.join(","), "b:" + s.band, "f:" + s.from,
        "t:" + s.to].concat(dims).join(";"));
  };

  Explorer.prototype.variantKey = function (indicator, dims) {
    var ind = this.data.indicators[indicator];
    var keys = this.data.dims.map(function (d) { return dims[d.id]; });
    var exact = keys.join("|");
    if (ind.variants[exact]) return exact;
    for (var i = keys.length - 1; i >= 0; i--) {
      var alt = keys.slice(); alt[i] = "*";
      if (ind.variants[alt.join("|")]) return alt.join("|");
    }
    return null;
  };

  Explorer.prototype.optionAvailable = function (dimId, value) {
    var dims = Object.assign({}, this.state.dims);
    dims[dimId] = value;
    return this.variantKey(this.state.indicator, dims) !== null;
  };

  Explorer.prototype.fixDims = function () {
    var self = this;
    if (this.variantKey(this.state.indicator, this.state.dims)) return;
    this.data.dims.forEach(function (d) {
      if (self.variantKey(self.state.indicator, self.state.dims)) return;
      for (var i = 0; i < d.options.length; i++) {
        if (self.optionAvailable(d.id, d.options[i][0])) {
          self.state.dims[d.id] = d.options[i][0];
          if (self.variantKey(self.state.indicator, self.state.dims)) return;
        }
      }
    });
  };

  // Line-end labels must stay whole words: "F: počet obyvatel…" becomes "F" (the legend
  // carries the full name), "Skutečnost podle ČSÚ" becomes "Skutečnost".
  function shortLabel(text, max) {
    if (text.length <= max) return text;
    var code = /^([A-Z0-9]{1,3}):\s/.exec(text);
    if (code) return code[1];
    var cut = text.lastIndexOf(" ", max);
    return cut > 3 ? text.slice(0, cut) : text.slice(0, max - 1) + "…";
  }

  /* A collapsible settings panel opened by a button (S33 §1). The panel follows the button,
   * so opening it never moves content above the reader's position. Esc closes it. */
  function settings(root, toolbar, label) {
    var id = uid("nastaveni");
    var btn = el("button", { type: "button", class: "lvd-settings-btn", "aria-expanded": "false",
      "aria-controls": id }, toolbar);
    btn.innerHTML = '<span aria-hidden="true">⚙</span> ' + label;
    var panel = el("div", { class: "lvd-settings", id: id, hidden: "hidden" }, root);
    function set(open) {
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.classList.toggle("is-open", open);
    }
    btn.addEventListener("click", function () { set(panel.hidden); });
    panel.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { set(false); btn.focus(); }
    });
    var close = el("button", { type: "button", class: "lvd-linkbtn lvd-close",
      text: "Zavřít nastavení" }, null);
    close.addEventListener("click", function () { set(false); btn.focus(); });
    return { panel: panel, button: btn, close: close, set: set };
  }

  Explorer.prototype.build = function () {
    var self = this, d = this.data, root = this.root;
    var intro = root.querySelector(".lvd-intro");
    this.maxExtra = this.cfg.maxExtra || MAX_EXTRA;

    // Always visible: the indicator and the settings button, then a one-line state summary.
    var toolbar = el("div", { class: "lvd-toolbar" }, root);
    var f1 = el("div", { class: "lvd-field lvd-main" }, toolbar);
    var idInd = uid("ind");
    el("label", { for: idInd, text: "Ukazatel" }, f1);
    this.indSelect = el("select", { id: idInd }, f1);
    this.cfg.indicators.forEach(function (key) {
      el("option", { value: key, text: d.indicators[key].label }, self.indSelect);
    });
    this.indSelect.addEventListener("change", function () {
      self.state.indicator = this.value; self.fixDims(); self.render();
    });
    var panelCtl = settings(root, toolbar, "Nastavení");
    this.current = el("p", { class: "lvd-current" }, root);
    this.currentText = el("span", null, this.current);
    var reset = el("button", { type: "button", class: "lvd-linkbtn", text: "Obnovit nastavení" }, null);
    reset.addEventListener("click", function () { self.state = self.defaults(); self.render(); });
    this.share = el("a", { class: "lvd-share", text: "Sdílet zobrazení" }, null);
    var tools = el("span", { class: "lvd-tools" }, this.current);
    tools.appendChild(reset);
    tools.appendChild(document.createTextNode(" · "));
    tools.appendChild(this.share);
    root.insertBefore(panelCtl.panel, null);

    var form = el("form", { class: "lvd-controls", "aria-label": "Nastavení grafu" },
      panelCtl.panel);
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    this.dimInputs = {};
    d.dims.forEach(function (dim) {
      if (dim.options.length < 2) return;
      var fs = el("fieldset", { class: "lvd-field lvd-seg" }, form);
      el("legend", { text: dim.label }, fs);
      self.dimInputs[dim.id] = [];
      var name = uid("dim");
      dim.options.forEach(function (opt) {
        var lab = el("label", null, fs);
        var inp = el("input", { type: "radio", name: name, value: opt[0] }, lab);
        el("span", { text: opt[1] }, lab);
        inp.addEventListener("change", function () {
          self.state.dims[dim.id] = this.value; self.fixDims(); self.render();
        });
        self.dimInputs[dim.id].push(inp);
      });
    });

    if (Object.keys(d.groups).length) {
      var f2 = el("div", { class: "lvd-field" }, form);
      var idBand = uid("band");
      el("label", { for: idBand, text: "Srovnávací pásmo" }, f2);
      this.bandSelect = el("select", { id: idBand }, f2);
      el("option", { value: "", text: "bez pásma" }, this.bandSelect);
      Object.keys(d.groups).forEach(function (g) {
        el("option", { value: g, text: d.groups[g].label }, self.bandSelect);
      });
      this.bandSelect.addEventListener("change", function () {
        self.state.band = this.value; self.render();
      });
    }

    // Period as one compact row: "Období [od] – [do]".
    var f3 = el("fieldset", { class: "lvd-field lvd-period" }, form);
    el("legend", { text: "Období" }, f3);
    var idFrom = uid("from"), idTo = uid("to");
    el("label", { for: idFrom, class: "lvd-sr", text: "Od roku" }, f3);
    this.fromSelect = el("select", { id: idFrom }, f3);
    el("span", { "aria-hidden": "true", text: "–" }, f3);
    el("label", { for: idTo, class: "lvd-sr", text: "Do roku" }, f3);
    this.toSelect = el("select", { id: idTo }, f3);
    d.years.forEach(function (y) {
      el("option", { value: y, text: y }, self.fromSelect);
      el("option", { value: y, text: y }, self.toSelect);
    });
    this.fromSelect.addEventListener("change", function () {
      self.state.from = Math.min(+this.value, self.state.to); self.render();
    });
    this.toSelect.addEventListener("change", function () {
      self.state.to = Math.max(+this.value, self.state.from); self.render();
    });

    // Municipalities or scenarios: removable chips plus one "add" list instead of a long
    // checkbox group. Featured entities come first in the list.
    var fs4 = el("fieldset", { class: "lvd-field lvd-entities" }, form);
    el("legend", { text: this.cfg.entityLabel || "Obce v grafu" }, fs4);
    this.chips = el("ul", { class: "lvd-chips" }, fs4);
    var add = el("div", { class: "lvd-add" }, fs4);
    var idAdd = uid("add");
    el("label", { for: idAdd, text: "Přidat do grafu" }, add);
    this.addSelect = el("select", { id: idAdd }, add);
    this.addSelect.addEventListener("change", function () {
      if (this.value) self.toggle(this.value, true);
      this.value = "";
    });
    var foot = el("div", { class: "lvd-actions" }, form);
    foot.appendChild(panelCtl.close);

    this.message = el("p", { class: "lvd-message", role: "status" }, root);
    var fig = el("figure", { class: "lvd-figure" }, root);
    this.title = el("figcaption", { class: "lvd-title" }, fig);
    this.svg = el("svg", {
      class: "lvd-chart", role: "img", tabindex: "0", viewBox: "0 0 760 380",
      preserveAspectRatio: "xMidYMid meet"
    }, fig, true);
    this.tooltip = el("div", { class: "lvd-tooltip", hidden: "hidden" }, fig);
    this.legend = el("ul", { class: "lvd-legend" }, fig);
    this.live = el("p", { class: "lvd-live", "aria-live": "polite" }, fig);
    this.note = el("p", { class: "lvd-note" }, fig);
    // The explanatory text stays visible, below the chart instead of above it.
    if (intro) root.appendChild(intro);
    var details = el("details", { class: "lvd-table" }, root);
    el("summary", { text: "Tabulka hodnot zobrazených v grafu" }, details);
    this.tableWrap = el("div", { class: "table-wrap" }, details);
    this.bindPointer();
    // A static chart that answers the same question is replaced (it stays for print and
    // without JavaScript).
    Array.prototype.forEach.call(
      document.querySelectorAll('[data-enhanced-by="' + root.id + '"]'),
      function (n) { n.classList.add("is-replaced"); });
    var timer = null, lastWidth = fig.clientWidth;
    window.addEventListener("resize", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (Math.abs(fig.clientWidth - lastWidth) > 20) { lastWidth = fig.clientWidth; self.render(); }
      }, 150);
    });
  };

  Explorer.prototype.toggle = function (code, on) {
    var list = this.state.entities, i = list.indexOf(code);
    this.message.textContent = "";
    if (on && i < 0) {
      if (list.length - 1 >= this.maxExtra) {
        this.message.textContent = "Najednou lze zobrazit nejvýše " + this.maxExtra +
          " dalších položek. Nejdřív některou odeberte.";
        this.syncControls();
        return;
      }
      list.push(code);
    } else if (!on && i >= 0 && code !== this.data.highlight) {
      list.splice(i, 1);
    }
    this.render();
    if (!on && this.addSelect) this.addSelect.focus();
  };

  Explorer.prototype.syncControls = function () {
    var self = this, s = this.state, d = this.data;
    this.indSelect.value = s.indicator;
    Object.keys(this.dimInputs).forEach(function (dim) {
      self.dimInputs[dim].forEach(function (inp) {
        inp.checked = s.dims[dim] === inp.value;
        inp.disabled = !self.optionAvailable(dim, inp.value);
        inp.parentNode.classList.toggle("is-disabled", inp.disabled);
      });
    });
    if (this.bandSelect) this.bandSelect.value = s.band;
    this.fromSelect.value = s.from;
    this.toSelect.value = s.to;

    this.chips.innerHTML = "";
    s.entities.forEach(function (c) {
      var li = el("li", null, self.chips);
      if (c === d.highlight) {
        el("span", { class: "lvd-chip is-fixed", text: d.entities[c] }, li);
        return;
      }
      var b = el("button", { type: "button", class: "lvd-chip",
        "aria-label": "Odebrat z grafu: " + d.entities[c] }, li);
      b.textContent = d.entities[c] + " ×";
      b.addEventListener("click", function () { self.toggle(c, false); });
    });
    this.addSelect.innerHTML = "";
    el("option", { value: "", text: "– vyberte –" }, this.addSelect);
    var rest = Object.keys(d.entities).filter(function (c) { return s.entities.indexOf(c) < 0; });
    var featured = d.featured.filter(function (c) { return rest.indexOf(c) >= 0; });
    var others = rest.filter(function (c) { return featured.indexOf(c) < 0; }).sort(function (a, b) {
      return d.entities[a].localeCompare(d.entities[b], "cs");
    });
    [[featured, others.length ? "Nabízené" : ""], [others, "Další obce ze srovnání"]].forEach(
      function (grp) {
        if (!grp[0].length) return;
        var parent = grp[1] ? el("optgroup", { label: grp[1] }, self.addSelect) : self.addSelect;
        grp[0].forEach(function (c) { el("option", { value: c, text: d.entities[c] }, parent); });
      });
    this.addSelect.disabled = rest.length === 0;

    // One-line summary of the current state (indicator, unit and period are in the chart title).
    var names = s.entities.map(function (c) { return d.entities[c]; });
    var bits = [names.length > 4 ? names[0] + " a " + (names.length - 1) + " další" +
      (names.length - 1 >= 5 ? "ch" : "") + " (seznam v legendě)" : names.join(", ")];
    d.dims.forEach(function (dim) {
      if (dim.options.length < 2) return;
      dim.options.forEach(function (o) {
        if (o[0] === s.dims[dim.id] && self.dimInputs[dim.id] &&
          !self.dimInputs[dim.id].every(function (i) { return i.disabled || i.value === o[0]; })) {
          bits.push(o[1]);
        }
      });
    });
    if (s.band && d.groups[s.band]) bits.push("pásmo: " + d.groups[s.band].short);
    this.currentText.textContent = bits.join(" · ") + " ";
    this.share.setAttribute("href", this.hash());
  };

  Explorer.prototype.series = function () {
    var s = this.state, d = this.data, key = this.variantKey(s.indicator, s.dims);
    if (!key) return null;
    var v = d.indicators[s.indicator].variants[key];
    var i0 = d.years.indexOf(s.from), i1 = d.years.indexOf(s.to);
    var years = d.years.slice(i0, i1 + 1);
    var styles = d.styles || {};
    var lines = s.entities.map(function (code) {
      var vals = (v.values[code] || []).slice(i0, i1 + 1);
      return {
        code: code, name: d.entities[code], values: vals, color: COLORS[0],
        main: code === d.highlight, dash: styles[code] === "dash"
      };
    });
    var colorIndex = 1;
    lines.forEach(function (l) {
      if (!l.main) { l.color = COLORS[colorIndex % 7]; colorIndex += 1; }
    });
    var bandData = null;
    if (s.band && v.bands && v.bands[s.band]) {
      var b = v.bands[s.band];
      bandData = {
        median: b.median.slice(i0, i1 + 1), q1: b.q1.slice(i0, i1 + 1),
        q3: b.q3.slice(i0, i1 + 1), n: b.n.slice(i0, i1 + 1), label: d.groups[s.band].short
      };
    }
    return { years: years, lines: lines, band: bandData, unit: v.unit, digits: v.digits,
      zero: d.indicators[s.indicator].zero !== false };
  };

  Explorer.prototype.render = function () {
    this.fixDims();
    this.syncControls();
    var data = this.series(), svg = this.svg;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    this.legend.innerHTML = "";
    this.tooltip.hidden = true;
    var ind = this.data.indicators[this.state.indicator];
    if (!data) {
      this.message.textContent = "Pro tuto kombinaci nastavení nejsou data.";
      this.title.textContent = ind.label;
      this.tableWrap.innerHTML = "";
      return;
    }
    var all = [];
    data.lines.forEach(function (l) { l.values.forEach(function (v) { if (v !== null) all.push(v); }); });
    if (data.band) {
      ["q1", "q3", "median"].forEach(function (k) {
        data.band[k].forEach(function (v) { if (v !== null) all.push(v); });
      });
    }
    this.title.textContent = ind.label + " (" + data.unit + "), " + data.years[0] + "–" +
      data.years[data.years.length - 1];
    if (!all.length) {
      this.message.textContent = "Pro vybrané obce a roky nejsou v datech žádné hodnoty.";
      this.tableWrap.innerHTML = "";
      this.note.textContent = "";
      return;
    }
    var missing = data.lines.filter(function (l) {
      return l.values.every(function (v) { return v === null; });
    }).map(function (l) { return l.name; });
    this.message.textContent = missing.length ?
      "Bez údajů pro tento ukazatel: " + missing.join(", ") + "." : "";
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    if (data.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    var ticks = niceTicks(lo, hi, 5);
    lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    // Draw at the real width so that text stays readable on phones (12 px at scale 1).
    var avail = Math.round((this.svg.parentNode && this.svg.parentNode.clientWidth) || 760);
    var W = Math.max(300, Math.min(760, avail)), narrow = W < 520;
    var H = narrow ? 300 : 380;
    var m = narrow ? { l: 46, r: 92, t: 12, b: 30 } : { l: 70, r: 150, t: 14, b: 34 };
    // The left margin grows with the longest axis number so that "30 000" is never cut off.
    var longest = Math.max.apply(null, ticks.map(function (t) { return fmt(t, 0).length; }));
    m.l = Math.max(m.l, longest * 7 + 14);
    var maxLabel = narrow ? 12 : 22;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    this.width = W;
    var n = data.years.length;
    var x = function (i) { return m.l + (n === 1 ? 0 : (i * (W - m.l - m.r)) / (n - 1)); };
    var y = function (v) { return m.t + ((hi - v) * (H - m.t - m.b)) / (hi - lo); };
    this.geom = { x: x, y: y, data: data, m: m, W: W, H: H };
    var axes = el("g", { class: "lvd-axes" }, svg, true);
    ticks.forEach(function (t) {
      el("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: t === 0 ? "zero" : "grid" },
        axes, true);
      el("text", { x: m.l - 8, y: y(t) + 4, "text-anchor": "end", text: fmt(t, 0) }, axes, true);
    });
    var step = n > 30 ? 10 : n > 12 ? (narrow ? 10 : 5) : n > 6 ? 2 : 1;
    // Keep endpoint labels and use the rendered text widths to space interior labels.
    function yearLabel(i) {
      return el("text", { x: x(i), y: H - 10, "text-anchor": "middle",
        class: "lvd-year-tick", text: data.years[i] }, axes, true);
    }
    var firstYear = yearLabel(0);
    if (n > 1) {
      var lastYear = yearLabel(n - 1);
      var padding = 8;
      var previousRight = x(0) + firstYear.getComputedTextLength() / 2;
      var lastLeft = x(n - 1) - lastYear.getComputedTextLength() / 2;
      for (var i = 1; i < n - 1; i++) {
        if (data.years[i] % step !== 0) continue;
        var label = yearLabel(i);
        var half = label.getComputedTextLength() / 2;
        if (x(i) - half < previousRight + padding || x(i) + half > lastLeft - padding) {
          axes.removeChild(label);
        } else {
          previousRight = x(i) + half;
        }
      }
      axes.appendChild(lastYear);
    }
    function pathFor(vals) {
      var d = "", pen = false;
      vals.forEach(function (v, i) {
        if (v === null) { pen = false; return; }
        d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1);
        pen = true;
      });
      return d;
    }
    if (data.band) {
      var top = "", bottom = "";
      var segs = [], cur = [];
      data.years.forEach(function (_, i) {
        if (data.band.q1[i] === null || data.band.q3[i] === null) {
          if (cur.length) segs.push(cur); cur = [];
        } else cur.push(i);
      });
      if (cur.length) segs.push(cur);
      segs.forEach(function (seg) {
        top = seg.map(function (i, k) {
          return (k ? "L" : "M") + x(i).toFixed(1) + " " + y(data.band.q3[i]).toFixed(1);
        }).join("");
        bottom = seg.slice().reverse().map(function (i) {
          return "L" + x(i).toFixed(1) + " " + y(data.band.q1[i]).toFixed(1);
        }).join("");
        el("path", { d: top + bottom + "Z", class: "lvd-band" }, svg, true);
      });
      el("path", { d: pathFor(data.band.median), class: "lvd-median" }, svg, true);
    }
    var labels = [];
    data.lines.forEach(function (l) {
      var p = el("path", { d: pathFor(l.values), class: "lvd-line" + (l.main ? " main" : ""),
        stroke: l.color }, svg, true);
      if (l.dash) p.setAttribute("stroke-dasharray", "6 4");
      var last = -1;
      l.values.forEach(function (v, i) { if (v !== null) last = i; });
      if (last >= 0) labels.push({ y: y(l.values[last]), text: l.name, color: l.color,
        x: x(last) });
      l.values.forEach(function (v, i) {
        var prev = i > 0 ? l.values[i - 1] : null, next = i < n - 1 ? l.values[i + 1] : null;
        if (v !== null && prev === null && next === null) {
          el("circle", { cx: x(i), cy: y(v), r: 3.5, fill: l.color }, svg, true);
        }
      });
    });
    if (data.band) {
      var lastB = -1;
      data.band.median.forEach(function (v, i) { if (v !== null) lastB = i; });
      if (lastB >= 0) labels.push({ y: y(data.band.median[lastB]), x: x(lastB),
        text: "medián " + data.band.label, color: "#666666" });
    }
    // A line that ends before the last year (observed values next to scenarios) is labelled at
    // its end point, not at the right edge, so that no leader suggests a continuation.
    var inner = labels.filter(function (lab) { return lab.x < W - m.r - 2; });
    labels = labels.filter(function (lab) { return lab.x >= W - m.r - 2; });
    inner.forEach(function (lab) {
      var name = shortLabel(lab.text, maxLabel);
      el("text", { x: lab.x - 4, y: lab.y + 20, "text-anchor": "end", class: "lvd-label",
        text: name }, svg, true);
    });
    labels.sort(function (a, b) { return a.y - b.y; });
    for (var i = 1; i < labels.length; i++) {
      if (labels[i].y - labels[i - 1].y < 13) labels[i].y = labels[i - 1].y + 13;
    }
    labels.forEach(function (lab) {
      var name = shortLabel(lab.text, maxLabel);
      el("text", { x: W - m.r + 8, y: lab.y + 4, class: "lvd-label", text: name }, svg, true);
      el("line", { x1: lab.x + 3, x2: W - m.r + 5, y1: lab.y, y2: lab.y, stroke: lab.color,
        class: "lvd-leader" }, svg, true);
    });
    this.cursor = el("g", { class: "lvd-cursor", visibility: "hidden" }, svg, true);
    data.lines.forEach(function (l) {
      var item = el("li", null, this.legend);
      var sw = el("span", { class: "lvd-swatch" + (l.dash ? " dash" : ""), "aria-hidden": "true" },
        item);
      sw.style.borderColor = l.color;
      item.appendChild(document.createTextNode(l.name));
    }, this);
    if (data.band) {
      var bi = el("li", null, this.legend);
      el("span", { class: "lvd-swatch band", "aria-hidden": "true" }, bi);
      bi.appendChild(document.createTextNode(
        this.data.groups[this.state.band].label + ": medián a prostřední polovina obcí"));
    }
    var notes = [];
    if (!data.zero && lo > 0) notes.push("Svislá osa nezačíná nulou.");
    notes.push("Zdroj: " + this.data.source);
    this.note.textContent = notes.join(" ");
    svg.setAttribute("aria-label", this.title.textContent + ". " + this.summary(data) +
      " Přesné hodnoty jsou v tabulce pod grafem; šipkami doleva a doprava lze procházet roky.");
    this.table(data);
  };

  Explorer.prototype.summary = function (data) {
    var parts = data.lines.map(function (l) {
      var first = null, last = null, fy, ly;
      l.values.forEach(function (v, i) {
        if (v === null) return;
        if (first === null) { first = v; fy = data.years[i]; }
        last = v; ly = data.years[i];
      });
      if (first === null) return l.name + ": bez údajů";
      return l.name + " " + fmt(first, data.digits) + " (" + fy + ") a " +
        fmt(last, data.digits) + " (" + ly + ")";
    });
    return parts.join("; ") + ".";
  };

  Explorer.prototype.table = function (data) {
    var wrap = this.tableWrap;
    wrap.innerHTML = "";
    var t = el("table", null, wrap);
    el("caption", { text: this.title.textContent }, t);
    var head = el("tr", null, el("thead", null, t));
    el("th", { scope: "col", text: "Rok" }, head);
    data.lines.forEach(function (l) { el("th", { scope: "col", class: "num", text: l.name }, head); });
    if (data.band) {
      ["medián", "1. kvartil", "3. kvartil", "počet obcí"].forEach(function (h) {
        el("th", { scope: "col", class: "num", text: h + " (" + data.band.label + ")" }, head);
      });
    }
    var body = el("tbody", null, t);
    data.years.forEach(function (yr, i) {
      var tr = el("tr", null, body);
      el("th", { scope: "row", text: yr }, tr);
      data.lines.forEach(function (l) {
        el("td", { class: "num", text: fmt(l.values[i], data.digits) }, tr);
      });
      if (data.band) {
        el("td", { class: "num", text: fmt(data.band.median[i], data.digits) }, tr);
        el("td", { class: "num", text: fmt(data.band.q1[i], data.digits) }, tr);
        el("td", { class: "num", text: fmt(data.band.q3[i], data.digits) }, tr);
        el("td", { class: "num", text: fmt(data.band.n[i], 0) }, tr);
      }
    });
  };

  Explorer.prototype.showYear = function (i) {
    var g = this.geom;
    if (!g) return;
    var data = g.data, n = data.years.length;
    i = Math.max(0, Math.min(n - 1, i));
    this.cursorIndex = i;
    var c = this.cursor;
    while (c.firstChild) c.removeChild(c.firstChild);
    c.setAttribute("visibility", "visible");
    el("line", { x1: g.x(i), x2: g.x(i), y1: g.m.t, y2: g.H - g.m.b, class: "lvd-crosshair" }, c,
      true);
    var rows = [];
    data.lines.forEach(function (l) {
      var v = l.values[i];
      if (v !== null) {
        el("circle", { cx: g.x(i), cy: g.y(v), r: 4.5, fill: l.color, class: "lvd-dot" }, c, true);
      }
      rows.push([l.name, fmt(v, data.digits), l.color]);
    });
    if (data.band) rows.push(["medián " + data.band.label, fmt(data.band.median[i], data.digits),
      "#666666"]);
    var tip = this.tooltip;
    tip.innerHTML = "";
    el("strong", { text: String(data.years[i]) }, tip);
    var ul = el("ul", null, tip);
    rows.forEach(function (r) {
      var li = el("li", null, ul);
      var sw = el("span", { class: "lvd-swatch", "aria-hidden": "true" }, li);
      sw.style.borderColor = r[2];
      li.appendChild(document.createTextNode(r[0] + ": " + r[1]));
    });
    tip.hidden = false;
    var box = this.svg.getBoundingClientRect(), fig = this.svg.parentNode.getBoundingClientRect();
    var px = (g.x(i) / g.W) * box.width + (box.left - fig.left);
    tip.style.left = Math.max(0, Math.min(px + 12, fig.width - 220)) + "px";
    tip.style.top = (box.top - fig.top + 8) + "px";
    this.live.textContent = data.years[i] + ": " + rows.map(function (r) {
      return r[0] + " " + r[1];
    }).join(", ") + ".";
  };

  Explorer.prototype.hideYear = function () {
    if (this.cursor) this.cursor.setAttribute("visibility", "hidden");
    this.tooltip.hidden = true;
  };

  Explorer.prototype.bindPointer = function () {
    var self = this, svg = this.svg;
    function indexAt(evt) {
      var g = self.geom;
      if (!g) return null;
      var box = svg.getBoundingClientRect();
      var vx = ((evt.clientX - box.left) / box.width) * g.W;
      var n = g.data.years.length;
      var i = Math.round(((vx - g.m.l) * (n - 1)) / (g.W - g.m.l - g.m.r));
      return Math.max(0, Math.min(n - 1, i));
    }
    svg.addEventListener("pointermove", function (e) {
      var i = indexAt(e);
      if (i !== null) self.showYear(i);
    });
    svg.addEventListener("pointerdown", function (e) {
      var i = indexAt(e);
      if (i !== null) self.showYear(i);
    });
    svg.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse") self.hideYear();
    });
    svg.addEventListener("blur", function () { self.hideYear(); });
    svg.addEventListener("keydown", function (e) {
      if (!self.geom) return;
      var n = self.geom.data.years.length;
      var i = self.cursorIndex === undefined ? n - 1 : self.cursorIndex;
      if (e.key === "ArrowLeft") i -= 1;
      else if (e.key === "ArrowRight") i += 1;
      else if (e.key === "Home") i = 0;
      else if (e.key === "End") i = n - 1;
      else if (e.key === "Escape") { self.hideYear(); return; }
      else return;
      e.preventDefault();
      self.showYear(i);
    });
  };

  /* ------------------------------------------------------------ map */

  var STATUS_LABEL = {
    unresolved: "s nevyřešenou podstatnou podmínkou",
    conditional: "bez zjištěné nevyřešené podmínky (připravenost neověřena)",
    not_assessed: "kapacita neposuzována"
  };
  var TYPE_LABEL = { developable: "zastavitelná plocha", transformation: "plocha přestavby" };

  function AreaMap(root) {
    this.root = root;
    this.data = window.LVD && LVD.data && LVD.data.mapa;
    if (!this.data) return;
    root.classList.add("is-ready");
    var nojs = root.querySelector(".lvd-nojs");
    if (nojs) nojs.remove();
    this.view = { x: 0, y: 0, w: this.data.width, h: this.data.height };
    this.filters = { settlement: "", type: "", status: { unresolved: true, conditional: true,
      not_assessed: true } };
    this.build();
    this.applyFilters();
    var m = /^#mapa-(.+)$/.exec(location.hash);
    if (m) this.select(decodeURIComponent(m[1]), false);
  }

  AreaMap.prototype.build = function () {
    var self = this, d = this.data, root = this.root;
    var toolbar = el("form", { class: "lvd-toolbar", "aria-label": "Výběr na mapě" }, root);
    toolbar.addEventListener("submit", function (e) { e.preventDefault(); });
    var panelCtl = settings(root, toolbar, "Filtry a vrstvy");
    var form = el("form", { class: "lvd-controls", "aria-label": "Filtry a vrstvy mapy" },
      panelCtl.panel);
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    var settlements = [];
    d.areas.forEach(function (a) { if (settlements.indexOf(a.settlement) < 0) settlements.push(a.settlement); });
    settlements.sort(function (a, b) { return a.localeCompare(b, "cs"); });

    var f1 = el("div", { class: "lvd-field" }, toolbar);
    toolbar.insertBefore(f1, panelCtl.button);
    var idS = uid("cast");
    el("label", { for: idS, text: "Místní část" }, f1);
    this.settlementSelect = el("select", { id: idS }, f1);
    el("option", { value: "", text: "všechny" }, this.settlementSelect);
    settlements.forEach(function (s) { el("option", { value: s, text: s }, self.settlementSelect); });
    this.settlementSelect.addEventListener("change", function () {
      self.filters.settlement = this.value; self.applyFilters(true);
    });

    var f2 = el("div", { class: "lvd-field" }, form);
    var idT = uid("typ");
    el("label", { for: idT, text: "Druh plochy" }, f2);
    this.typeSelect = el("select", { id: idT }, f2);
    [["", "všechny"], ["developable", "zastavitelné plochy"],
      ["transformation", "plochy přestavby"]].forEach(function (o) {
      el("option", { value: o[0], text: o[1] }, self.typeSelect);
    });
    this.typeSelect.addEventListener("change", function () {
      self.filters.type = this.value; self.applyFilters(false);
    });

    var f3 = el("fieldset", { class: "lvd-field lvd-radios" }, form);
    el("legend", { text: "Stav podmínek" }, f3);
    Object.keys(STATUS_LABEL).forEach(function (k) {
      var lab = el("label", null, f3);
      var inp = el("input", { type: "checkbox", value: k, checked: "checked" }, lab);
      el("span", { class: "lvd-key status-" + k, "aria-hidden": "true" }, lab);
      lab.appendChild(document.createTextNode(" " + STATUS_LABEL[k]));
      inp.addEventListener("change", function () {
        self.filters.status[k] = this.checked; self.applyFilters(false);
      });
    });

    var f4 = el("fieldset", { class: "lvd-field lvd-radios" }, form);
    el("legend", { text: "Vrstvy" }, f4);
    this.layerNodes = {};
    Object.keys(d.layers).forEach(function (k) {
      var lab = el("label", null, f4);
      var inp = el("input", { type: "checkbox", value: k }, lab);
      if (k === "built") inp.checked = true;
      el("span", { class: "lvd-key layer-" + k, "aria-hidden": "true" }, lab);
      lab.appendChild(document.createTextNode(" " + d.layers[k].label));
      inp.addEventListener("change", function () {
        self.layerNodes[k].setAttribute("visibility", this.checked ? "visible" : "hidden");
      });
      self.layerInputs = self.layerInputs || {};
      self.layerInputs[k] = inp;
    });

    var f5 = el("div", { class: "lvd-field" }, toolbar);
    toolbar.insertBefore(f5, panelCtl.button);
    var idA = uid("plocha");
    el("label", { for: idA, text: "Plocha" }, f5);
    this.areaSelect = el("select", { id: idA }, f5);
    this.areaSelect.addEventListener("change", function () {
      if (this.value) self.select(this.value, true);
    });

    el("div", { class: "lvd-actions" }, form).appendChild(panelCtl.close);
    root.insertBefore(panelCtl.panel, null);

    var wrap = el("div", { class: "lvd-mapwrap" }, root);
    var stage = el("div", { class: "lvd-mapstage" }, wrap);
    // Map buttons sit on the map. Dragging pans with a mouse or pen; a finger scrolls the page,
    // so touch users pan and zoom with the buttons (S33 §4).
    var actions = el("div", { class: "lvd-mapbtns", role: "group", "aria-label": "Ovládání mapy" },
      stage);
    function pan(dx, dy) {
      return function () {
        self.view.x += self.view.w * dx; self.view.y += self.view.h * dy; self.updateView();
      };
    }
    [["+", "Přiblížit", function () { self.zoom(0.6); }],
      ["−", "Oddálit", function () { self.zoom(1 / 0.6); }],
      ["←", "Posunout mapu doleva", pan(-0.25, 0)],
      ["→", "Posunout mapu doprava", pan(0.25, 0)],
      ["↑", "Posunout mapu nahoru", pan(0, -0.25)],
      ["↓", "Posunout mapu dolů", pan(0, 0.25)],
      ["⤢", "Zobrazit celou obec", function () { self.reset(); }]].forEach(function (b) {
      var btn = el("button", { type: "button", "aria-label": b[1], title: b[1] }, actions);
      btn.textContent = b[0];
      btn.addEventListener("click", b[2]);
    });
    this.svg = el("svg", { class: "lvd-mapsvg", tabindex: "0", role: "img",
      "aria-label": "Mapa ploch územního plánu umožňujících bydlení. Plochu vyberte v seznamu " +
        "Plocha nebo kliknutím; šipkami mapu posunete, klávesami plus a minus přiblížíte." },
    stage, true);
    var defs = el("defs", null, this.svg, true);
    var pat = el("pattern", { id: "lvd-hatch", width: 24, height: 24,
      patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs, true);
    el("rect", { width: 24, height: 24, fill: "#f47230" }, pat, true);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 24, stroke: "#ffffff", "stroke-width": 8 }, pat, true);
    this.layerNodes = {};
    ["soil", "q100", "built"].forEach(function (k) {
      var g = el("path", { d: d.layers[k].d, class: "lvd-layer layer-" + k }, self.svg, true);
      g.setAttribute("visibility", k === "built" ? "visible" : "hidden");
      self.layerNodes[k] = g;
    });
    var order = ["soil", "q100", "built"];
    order.forEach(function (k) {
      if (self.layerInputs && self.layerInputs[k]) {
        self.layerNodes[k].setAttribute("visibility", self.layerInputs[k].checked ? "visible" :
          "hidden");
      }
    });
    this.areaNodes = {};
    var gAreas = el("g", { class: "lvd-areas" }, this.svg, true);
    d.areas.forEach(function (a) {
      var p = el("path", { d: a.d, class: "lvd-area status-" + a.status, "data-id": a.id },
        gAreas, true);
      el("title", { text: a.id + " – " + a.settlement + ", " + TYPE_LABEL[a.type] + ", " +
        STATUS_LABEL[a.status] }, p, true);
      p.addEventListener("click", function () { self.select(a.id, true); });
      self.areaNodes[a.id] = p;
    });
    var gLab = el("g", { class: "lvd-maplabels" }, this.svg, true);
    d.labels.forEach(function (l) {
      el("text", { x: l.x, y: l.y - 250, "text-anchor": "middle", text: l.name }, gLab, true);
    });
    this.scale = el("g", { class: "lvd-scale" }, this.svg, true);
    this.panel = el("div", { class: "lvd-panel", "aria-live": "polite", tabindex: "-1" }, wrap);
    this.panel.innerHTML = "<p>Vyberte plochu v mapě nebo v seznamu <strong>Plocha</strong>." +
      " Podrobnosti se zobrazí zde.</p>";
    this.bindPanZoom();
    this.updateView();
  };

  AreaMap.prototype.visible = function (a) {
    var f = this.filters;
    return (!f.settlement || a.settlement === f.settlement) && (!f.type || a.type === f.type) &&
      f.status[a.status];
  };

  AreaMap.prototype.applyFilters = function (fit) {
    var self = this, shown = [];
    this.data.areas.forEach(function (a) {
      var on = self.visible(a);
      self.areaNodes[a.id].setAttribute("visibility", on ? "visible" : "hidden");
      if (on) shown.push(a);
    });
    this.areaSelect.innerHTML = "";
    el("option", { value: "", text: shown.length ? "– vyberte plochu (" + shown.length + ") –" :
      "žádná plocha neodpovídá výběru" }, this.areaSelect);
    var groups = {};
    shown.forEach(function (a) {
      if (!groups[a.settlement]) {
        groups[a.settlement] = el("optgroup", { label: a.settlement }, self.areaSelect);
      }
      el("option", { value: a.id, text: a.id + " (" + TYPE_LABEL[a.type] + ")" },
        groups[a.settlement]);
    });
    if (fit && shown.length) this.fit(shown);
    if (!shown.length) fit = false;
  };

  AreaMap.prototype.fit = function (areas) {
    var xs = areas.map(function (a) { return a.x; }), ys = areas.map(function (a) { return a.y; });
    var pad = 900;
    var x0 = Math.min.apply(null, xs) - pad, x1 = Math.max.apply(null, xs) + pad;
    var y0 = Math.min.apply(null, ys) - pad, y1 = Math.max.apply(null, ys) + pad;
    var ratio = this.data.width / this.data.height;
    var w = Math.max(x1 - x0, (y1 - y0) * ratio, 1500), h = w / ratio;
    this.view = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w: w, h: h };
    this.updateView();
  };

  AreaMap.prototype.select = function (id, focusPanel) {
    var a = null;
    this.data.areas.forEach(function (x) { if (x.id === id) a = x; });
    if (!a) return;
    Object.keys(this.areaNodes).forEach(function (k) {
      this.areaNodes[k].classList.toggle("is-selected", k === id);
    }, this);
    this.areaSelect.value = this.visible(a) ? id : "";
    var source = document.getElementById("plocha-" + id);
    this.panel.innerHTML = "";
    if (source) {
      var body = source.querySelector(".area-body");
      var h = el("h3", { text: source.querySelector("summary").textContent }, this.panel);
      h.setAttribute("tabindex", "-1");
      if (body) this.panel.appendChild(body.cloneNode(true));
      var more = el("p", { class: "ids" }, this.panel);
      el("a", { href: "#plocha-" + id, text: "Tytéž údaje v seznamu ploch pod mapou" }, more);
    }
    if (history.replaceState) history.replaceState(null, "", "#mapa-" + encodeURIComponent(id));
    var w = Math.min(this.view.w, 4000), ratio = this.data.width / this.data.height;
    this.view = { x: a.x - w / 2, y: a.y - w / ratio / 2, w: w, h: w / ratio };
    this.updateView();
    if (focusPanel) this.panel.focus();
  };

  AreaMap.prototype.zoom = function (factor, cx, cy) {
    var v = this.view;
    cx = cx === undefined ? v.x + v.w / 2 : cx;
    cy = cy === undefined ? v.y + v.h / 2 : cy;
    var w = Math.max(600, Math.min(this.data.width * 1.2, v.w * factor));
    var h = w * (v.h / v.w);
    this.view = { x: cx - ((cx - v.x) * w) / v.w, y: cy - ((cy - v.y) * h) / v.h, w: w, h: h };
    this.updateView();
  };

  AreaMap.prototype.reset = function () {
    this.view = { x: 0, y: 0, w: this.data.width, h: this.data.height };
    this.updateView();
  };

  AreaMap.prototype.updateView = function () {
    var v = this.view;
    this.svg.setAttribute("viewBox", [v.x, v.y, v.w, v.h].map(function (n) {
      return Math.round(n);
    }).join(" "));
    var s = this.scale;
    while (s.firstChild) s.removeChild(s.firstChild);
    var len = v.w > 8000 ? 2000 : v.w > 3000 ? 1000 : v.w > 1500 ? 500 : 200;
    var x0 = v.x + v.w * 0.04, y0 = v.y + v.h * 0.95, k = v.w / 760;
    el("line", { x1: x0, x2: x0 + len, y1: y0, y2: y0, "stroke-width": 3 * k }, s, true);
    el("text", { x: x0 + len / 2, y: y0 - 6 * k, "text-anchor": "middle",
      "font-size": 12 * k, text: len >= 1000 ? len / 1000 + " km" : len + " m" }, s, true);
    this.svg.style.setProperty("--k", k);
  };

  AreaMap.prototype.bindPanZoom = function () {
    var self = this, svg = this.svg, drag = null;
    function toMap(evt) {
      var box = svg.getBoundingClientRect(), v = self.view;
      var scale = Math.max(v.w / box.width, v.h / box.height);
      var offX = (box.width - v.w / scale) / 2, offY = (box.height - v.h / scale) / 2;
      return { x: v.x + (evt.clientX - box.left - offX) * scale,
        y: v.y + (evt.clientY - box.top - offY) * scale, scale: scale };
    }
    svg.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "touch") return;
      if (e.target.classList && e.target.classList.contains("lvd-area")) return;
      drag = { x: e.clientX, y: e.clientY, view: Object.assign({}, self.view),
        scale: toMap(e).scale };
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointermove", function (e) {
      if (!drag) return;
      self.view = Object.assign({}, drag.view, {
        x: drag.view.x - (e.clientX - drag.x) * drag.scale,
        y: drag.view.y - (e.clientY - drag.y) * drag.scale });
      self.updateView();
    });
    svg.addEventListener("pointerup", function () { drag = null; });
    svg.addEventListener("pointercancel", function () { drag = null; });
    svg.addEventListener("wheel", function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      var p = toMap(e);
      self.zoom(e.deltaY > 0 ? 1.25 : 0.8, p.x, p.y);
    }, { passive: false });
    svg.addEventListener("keydown", function (e) {
      var v = self.view, step = v.w * 0.1;
      if (e.key === "ArrowLeft") v.x -= step;
      else if (e.key === "ArrowRight") v.x += step;
      else if (e.key === "ArrowUp") v.y -= step;
      else if (e.key === "ArrowDown") v.y += step;
      else if (e.key === "+" || e.key === "=") { self.zoom(0.7); e.preventDefault(); return; }
      else if (e.key === "-") { self.zoom(1 / 0.7); e.preventDefault(); return; }
      else if (e.key === "0") { self.reset(); e.preventDefault(); return; }
      else return;
      e.preventDefault();
      self.updateView();
    });
  };

  /* ------------------------------------------------------------ discoverability (S33 §3–4) */

  // Scrollable boxes get keyboard focus, a name and a visible hint while content is hidden in
  // the scroll direction. Native scrolling is untouched; the hint disappears at the end.
  function scrollHints() {
    var boxes = document.querySelectorAll(".table-wrap, .lvd-panel");
    Array.prototype.forEach.call(boxes, function (box) {
      if (box.getAttribute("data-hint")) return;
      box.setAttribute("data-hint", "1");
      var vertical = box.classList.contains("lvd-panel");
      if (!box.hasAttribute("tabindex")) box.setAttribute("tabindex", "0");
      if (!vertical) {
        box.setAttribute("role", "region");
        var cap = box.querySelector("caption");
        box.setAttribute("aria-label", (cap ? cap.textContent + " – " : "") + "posuvná tabulka");
      }
      var prev = box.previousElementSibling;
      var next = box.nextElementSibling;
      var hint = (prev && prev.classList && prev.classList.contains("table-hint")) ? prev :
        ((next && next.classList && next.classList.contains("table-hint")) ? next : null);
      var ownHint = !hint;
      if (!hint) {
        hint = el("p", { class: "lvd-scrollhint", "aria-hidden": "true",
          text: vertical ? "Další údaje níže – posuňte ↓" : "Tabulka pokračuje vpravo – posuňte →" });
        box.parentNode.insertBefore(hint, box.nextSibling);
      } else if (!vertical) {
        hint.textContent = "Tabulka pokračuje vpravo – posuňte → (na klávesnici šipkami).";
      }
      function update() {
        var more = vertical
          ? box.scrollHeight - box.clientHeight - box.scrollTop > 4
          : box.scrollWidth - box.clientWidth - box.scrollLeft > 4;
        var start = vertical ? box.scrollTop > 4 : box.scrollLeft > 4;
        hint.hidden = !more;
        if (ownHint) hint.classList.toggle("lvd-scrollhint", true);
        box.classList.toggle("is-more", more);
        box.classList.toggle("is-scrolled", start);
      }
      box.addEventListener("scroll", update, { passive: true });
      if (window.ResizeObserver) new ResizeObserver(update).observe(box);
      var det = box.closest("details");
      if (det) det.addEventListener("toggle", update);
      update();
      box._lvdUpdate = update;
    });
  }

  // The page contents are open on wide screens (shown beside the text) and collapsed on narrow
  // ones; the reader can still toggle them.
  function contents() {
    var toc = document.getElementById("obsah-stranky");
    if (!toc || !window.matchMedia) return;
    var wide = window.matchMedia("(min-width: 1360px)");
    function apply() { toc.open = wide.matches; }
    apply();
    if (wide.addEventListener) wide.addEventListener("change", apply);
    toc.addEventListener("click", function (e) {
      if (e.target.tagName === "A" && !wide.matches) toc.open = false;
    });
  }


  /* ------------------------------------------------------------ validated composition maps */
  function normalizeSearch(value) {
    var text = String(value === null || value === undefined ? "" : value);
    try { text = text.normalize("NFD").replace(/[̀-ͯ]/g, ""); } catch (err) { /* older browser */ }
    return text.toLowerCase().replace(/\s+/g, " ").trim();
  }

  function addMapPatternDefs(defs, style, prefix) {
    var pattern = style && style.pattern;
    if (!pattern) return "";
    var id = uid((prefix || "geo") + "-" + pattern);
    var node = el("pattern", { id: id, patternUnits: "userSpaceOnUse", width: "8", height: "8" }, defs, true);
    var fill = style.fill || "#1b64be";
    var stroke = style.stroke || fill;
    var opacity = typeof style.fill_opacity === "number" ? style.fill_opacity : 0.16;
    el("rect", {
      width: "8", height: "8", fill: fill,
      "fill-opacity": Math.max(0.03, opacity * 0.42).toFixed(3)
    }, node, true);
    function linePath(d) {
      el("path", { d: d, stroke: stroke, "stroke-opacity": "0.9", "stroke-width": "1.25", fill: "none" }, node, true);
    }
    function dot(cx, cy) {
      el("circle", { cx: String(cx), cy: String(cy), r: "1.15", fill: stroke, "fill-opacity": "0.92" }, node, true);
    }
    if (pattern === "hatch_dense" || pattern === "hatch") linePath("M-2,6 L2,2 M0,8 L8,0 M6,10 L10,6");
    else if (pattern === "diagonal") linePath("M-2,8 L8,-2 M-1,9 L9,-1 M-2,2 L2,-2 M6,10 L10,6");
    else if (pattern === "diagonal_reverse") linePath("M-2,2 L8,10 M-1,1 L9,9 M-2,8 L2,10 M6,-2 L10,2");
    else if (pattern === "crosshatch") linePath("M-2,8 L8,-2 M-2,2 L8,10 M-1,9 L9,-1 M-1,1 L9,9");
    else if (pattern === "dots") { dot(2, 2); dot(6, 6); }
    else if (pattern === "horizontal") linePath("M0,2.5 L8,2.5 M0,6.5 L8,6.5");
    else if (pattern === "vertical") linePath("M2.5,0 L2.5,8 M6.5,0 L6.5,8");
    else linePath("M-2,8 L8,-2 M-2,2 L8,10 M-1,9 L9,-1 M-1,1 L9,9");
    return id;
  }

  function mapSwatchSvg(style, description, accessible) {
    style = style || {};
    var svg = el("svg", { class: "geo-swatch", viewBox: "0 0 36 20", width: "36", height: "20",
      focusable: "false" }, null, true);
    if (accessible) {
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", description || "legenda vrstvy");
    } else {
      svg.setAttribute("aria-hidden", "true");
    }
    if (description) {
      var title = el("title", null, svg, true);
      title.textContent = description;
    }
    var defs = el("defs", null, svg, true);
    var patternId = addMapPatternDefs(defs, style, "geo-swatch");
    var fill = style.fill || "#1b64be";
    var attrs = {
      x: "1", y: "1", width: "34", height: "18", rx: "2",
      fill: patternId ? "url(#" + patternId + ")" : fill,
      stroke: style.stroke || fill,
      "stroke-width": String(style.stroke_width || 1.4)
    };
    if (!patternId) attrs["fill-opacity"] = String(typeof style.fill_opacity === "number" ? style.fill_opacity : 0.16);
    if (style.stroke_dasharray) attrs["stroke-dasharray"] = String(style.stroke_dasharray);
    el("rect", attrs, svg, true);
    return svg;
  }

  function mapLayerStyle(layer, feature) {
    var props = (feature && feature.properties) || {};
    if (layer.class_styles) {
      var key = layer.class_property ? props[layer.class_property] : props.soil_protection_class;
      if (key && layer.class_styles[key]) return layer.class_styles[key];
      if (layer.class_styles.other) return layer.class_styles.other;
      if (layer.class_styles.neuvedena) return layer.class_styles.neuvedena;
    }
    return layer.style || {
      fill: layer.color || "#1b64be", fill_opacity: 0.12,
      stroke: layer.color || "#1b64be", stroke_width: 1.6,
      stroke_dasharray: "", pattern: ""
    };
  }

  function mapLegendEntries(layer) {
    if (layer.legend && layer.legend.length) return layer.legend;
    var style = layer.style || { fill: layer.color || "#1b64be", fill_opacity: 0.12,
      stroke: layer.color || "#1b64be", stroke_width: 1.6, stroke_dasharray: "", pattern: "" };
    return [{ key: "layer", label: layer.title || layer.id, style: style, pattern_label: "" }];
  }

  function mapSourceText(layer) {
    var sources = layer.source || [];
    if (!sources.length) return "ověřený zdroj podle registru zdrojů";
    var parts = [];
    sources.forEach(function (src) {
      var bit = src.provider || src.title || src.source_id || "zdroj";
      if (src.license) bit += " (" + src.license + ")";
      if (parts.indexOf(bit) === -1) parts.push(bit);
    });
    if (parts.length > 3) return parts.slice(0, 3).join("; ") + "; … celkem " + sources.length + " zdrojových záznamů";
    return parts.join("; ");
  }

  var MAP_AREA_TYPE_LABELS = {
    stabilized: "stabilizovaná plocha",
    development: "rozvojová plocha",
    redevelopment: "přestavbová nebo transformační plocha",
    other: "jiná plocha",
    unknown: "neurčený druh plochy"
  };
  var MAP_RESIDENTIAL_CLASS_LABELS = {
    existing_stabilized_residential: "stávající obytné plochy",
    designated_development: "rozvojové plochy bydlení",
    redevelopment_transformation: "přestavbové plochy bydlení",
    other: "ostatní plochy s přípustným bydlením",
    conditional: "podmíněná přípustnost bydlení"
  };
  function mapEligibilityLabel(value) {
    var text = String(value === null || value === undefined ? "" : value).trim().toLowerCase();
    if (text === "yes") return "ověřeně přípustné pro bydlení";
    if (text === "conditional") return "podmíněně přípustné pro bydlení – vyžaduje ověření podmínek";
    if (text === "no") return "bez ověřené přípustnosti bydlení";
    return mapValueLabel(value);
  }
  function mapAreaTypeLabel(value) {
    return MAP_AREA_TYPE_LABELS[String(value || "").trim()] || mapValueLabel(value);
  }
  function mapResidentialClassLabel(value) {
    return MAP_RESIDENTIAL_CLASS_LABELS[String(value || "").trim()] || mapValueLabel(value);
  }
  function mapCapacityInclusionText(props) {
    var status = props.capacity_eligibility_status;
    var reason = props.capacity_eligibility_reason;
    if (!status && !reason) return "";
    var parts = [];
    if (status) parts.push(mapValueLabel(status));
    if (reason) parts.push(mapValueLabel(reason));
    return parts.join(" – ") + ".";
  }
  function mapFeatureName(layer, feature) {
    var props = (feature && feature.properties) || {};
    if (props.area_name) return props.area_name;
    if (props.municipality_name) return props.municipality_name;
    if (props.cadastral_name) return props.cadastral_name;
    if (props.zsj_name) return props.zsj_name;
    if (layer.id === "constraint_soil_protection" || layer.class_property === "soil_protection_class") {
      return layer.title || "Ochrana zemědělské půdy";
    }
    if (layer.parent_layer === "constraint_layers") return layer.title || layer.id;
    return (layer.title || "Prvek mapy");
  }
  function mapFeatureKind(layer, feature) {
    var props = (feature && feature.properties) || {};
    if (layer.id === "development_areas") return "Plocha územního plánu – " + mapAreaTypeLabel(props.area_type);
    if (layer.id === "residential_permitted") {
      return "Plocha s přípustným bydlením – " + mapResidentialClassLabel(props.residential_class || props.residential_opportunity_type);
    }
    if (layer.id === "residential_conditional") {
      return "Plocha s podmíněnou přípustností bydlení";
    }
    if (layer.id === "capacity_areas") {
      return "Plocha posuzovaná pro výstavbu – " + mapAreaTypeLabel(props.area_type);
    }
    if (layer.id === "constraint_soil_protection" || layer.class_property === "soil_protection_class") {
      return layer.title + " – třída ochrany půdy " + (props.soil_protection_class || "neuvedena");
    }
    if (layer.parent_layer === "constraint_layers") return layer.title || layer.id;
    return layer.title || layer.id;
  }
  function mapFeatureListLabel(layer, feature) {
    var name = mapFeatureName(layer, feature);
    if (layer.id === "constraint_soil_protection" && feature.properties && feature.properties.soil_protection_class) {
      return name + " – třída ochrany půdy " + feature.properties.soil_protection_class;
    }
    return name;
  }

  var GEO_ZOOM_STEP = 0.85; /* view width factor: scale increases by 1/0.85 = +17.6 % */
  var GEO_WHEEL_SENSITIVITY = 0.0011; /* log-scale per normalised pixel of wheel/trackpad travel */
  var GEO_TRACKPAD_PINCH_SENSITIVITY = 0.03; /* macOS trackpad pinch arrives as ctrl+wheel with small deltaY */
  var GEO_PINCH_ZOOM_EXPONENT = 2.8; /* >1 makes two-finger pinch zoom faster */
  var GEO_GESTURE_ZOOM_EXPONENT = 1.5; /* Safari gesture events (macOS trackpad pinch) */
  var GEO_WHEEL_EVENT_LIMIT = 0.18;
  var GEO_WHEEL_FRAME_LIMIT = 0.25;

  function GeoMap(root) {
    this.root = root;
    this.cfg = JSON.parse(root.getAttribute("data-config") || "{}");
    this.data = window.LVD && LVD.data && LVD.data[this.cfg.dataset];
    if (!this.data || !this.data.layers || !this.data.layers.length) return;
    var container = root.closest(".geo-container") || root;
    container.classList.add("is-ready");
    root.classList.add("is-ready");
    var nojs = root.querySelector(".geo-nojs");
    if (nojs) nojs.remove();
    this.width = this.data.width || 1000;
    this.height = this.data.height || 650;
    this.view = { x: 0, y: 0, w: this.width, h: this.height };
    this.layerNodes = {};
    this.featureNodes = {};
    this.layerInputs = {};
    this.patternCache = {};
    this.patternNodes = [];
    this.pendingWheelLog = 0;
    this.wheelAnchor = null;
    this.wheelFrame = null;
    this.safariGestureActive = false;
    this.lastGestureScale = 1;
    this.currentHits = [];
    this.selected = null;
    this.focusReturn = null;
    this.mobileQuery = window.matchMedia ? window.matchMedia("(max-width: 959px)") : null;
    this.build();
    this.updateView();
    this.selectFromLocation();
  }

  // Select a plan area named in the page address (mapy.html?plocha=CODE), so
  // other pages can link to one area on the map.
  GeoMap.prototype.selectFromLocation = function () {
    var code = null;
    try { code = new URLSearchParams(window.location.search).get("plocha"); } catch (err) { code = null; }
    if (!code) return;
    var entry = (this.data.search_index || []).filter(function (item) {
      return String(item.code) === code;
    })[0];
    if (entry) this.selectSearchResult(entry, null);
  };

  GeoMap.prototype.el = function (tag, attrs, parent, svg) {
    return el(tag, attrs, parent, svg);
  };

  GeoMap.prototype.isMobile = function () {
    return !!(this.mobileQuery && this.mobileQuery.matches);
  };

  GeoMap.prototype.patternUrl = function (style) {
    if (!style || !style.pattern) return "";
    var key = [style.pattern, style.fill || "", style.stroke || "",
      style.fill_opacity === undefined ? "0.16" : String(style.fill_opacity)].join("|");
    if (this.patternCache[key]) return this.patternCache[key];
    var id = addMapPatternDefs(this.defs, style, "geo-map");
    this.patternCache[key] = id;
    var node = this.defs.lastElementChild || this.defs.lastChild;
    if (node && node.tagName && node.tagName.toLowerCase() === "pattern") this.patternNodes.push(node);
    this.updatePatternScale();
    return id;
  };

  GeoMap.prototype.updatePatternScale = function () {
    if (!this.patternNodes || !this.patternNodes.length) return;
    var scale = Math.min(1, Math.max(0.1, this.view.w / this.width));
    var value = "scale(" + scale.toFixed(3) + ")";
    this.patternNodes.forEach(function (node) { node.setAttribute("patternTransform", value); });
  };

  GeoMap.prototype.visibleLayers = function () {
    var list = this.data.layers.filter(function (layer) {
      return !!(this.layerNodes[layer.id] && this.layerNodes[layer.id].style.display !== "none");
    }, this);
    return list.sort(function (a, b) {
      var ao = Number(a.ui_order || 999), bo = Number(b.ui_order || 999);
      if (ao !== bo) return ao - bo;
      return String(a.title || a.id).localeCompare(String(b.title || b.id), "cs");
    });
  };

  GeoMap.prototype.layerLabel = function (layer, parent) {
    var self = this;
    var label = el("label", { class: "geo-layer-label", "data-layer-id": layer.id }, parent);
    var input = el("input", { type: "checkbox" }, label);
    input.checked = !!layer.default_visible;
    input.setAttribute("aria-label", "Zobrazit vrstvu " + layer.title + " (" + layer.feature_count + " prvků)");
    var entries = mapLegendEntries(layer);
    label.appendChild(mapSwatchSvg(entries[0].style, entries[0].pattern_label || "", false));
    var name = el("span", { class: "geo-layer-name" }, label);
    name.appendChild(document.createTextNode(layer.title));
    el("span", { class: "geo-count", text: "(" + layer.feature_count + ")" }, label);
    input.addEventListener("change", function () {
      self.setLayerVisible(layer.id, input.checked);
    });
    this.layerInputs[layer.id] = input;
    return label;
  };

  GeoMap.prototype.build = function () {
    var self = this, d = this.data, root = this.root, ui = d.ui || {};
    var app = this.app = el("div", { class: "geo-app" }, root);
    var main = el("div", { class: "geo-main" }, app);
    var topbar = el("div", { class: "geo-topbar" }, main);
    var searchWrap = el("div", { class: "geo-search", role: "search" }, topbar);
    var searchCfg = ui.search || {};
    var searchId = "geo-search-input-" + uid("map");
    this.searchInput = el("input", {
      id: searchId, type: "search", class: "geo-search-input",
      placeholder: searchCfg.placeholder || "Najít místo nebo plochu",
      "aria-label": searchCfg.label || "Najít místo nebo plochu",
      "aria-controls": searchId + "-results", "aria-expanded": "false",
      autocomplete: "off", spellcheck: "false"
    }, searchWrap);
    this.searchResults = el("div", { class: "geo-search-results", id: searchId + "-results", "aria-live": "polite" }, searchWrap);
    this.searchResults.hidden = true;
    this.layersToggle = el("button", {
      type: "button", class: "geo-layers-toggle",
      "aria-expanded": "false", "aria-controls": "geo-layers-panel"
    }, topbar);
    this.layersToggle.textContent = "Vrstvy";
    var stage = this.stage = el("div", { class: "geo-mapstage" }, main);
    var controls = el("div", { class: "geo-mapcontrols", role: "group", "aria-label": "Přiblížení a posun mapy" }, stage);
    [["+", "Přiblížit", function () { self.zoomStep(1); }],
      ["−", "Oddálit", function () { self.zoomStep(-1); }],
      ["⤢", "Zobrazit celou mapu", function () { self.reset(); }]].forEach(function (b) {
      var btn = el("button", { type: "button", class: "geo-mapbtn", "aria-label": b[1], title: b[1], text: b[0] }, controls);
      btn.addEventListener("click", b[2]);
    });
    this.svg = el("svg", { class: "geo-svg", tabindex: "0", role: "application",
      "aria-label": "Interaktivní mapa ověřených vrstev. Šipkami mapu posunete, plus a minus přiblížíte stejným krokem, 0 zobrazí celou mapu, Enter vybere prvky uprostřed zobrazené oblasti a Escape zavře detail. Kolečko myši a trackpad přibližují, kdykoli je ukazatel nad mapou.",
      viewBox: "0 0 " + this.width + " " + this.height }, stage, true);
    this.svg.setAttribute("width", "100%");
    this.defs = el("defs", null, this.svg, true);
    var under = el("div", { class: "geo-under-map" }, main);
    this.status = el("p", { class: "geo-status", role: "status" }, under);
    this.legend = el("div", { class: "geo-legend", role: "region", "aria-label": "Legenda zapnutých vrstev" }, under);
    this.availability = el("div", { class: "geo-availability" }, under);
    (ui.availability_notes || []).forEach(function (note) {
      el("p", { class: "geo-note", text: note }, self.availability);
    });
    if (!(ui.availability_notes || []).length) this.availability.hidden = true;
    el("p", { class: "geo-note geo-overlap-note", text: ui.overlap_note || "" }, under);
    var help = el("details", { class: "geo-help" }, under);
    el("summary", { text: "Ovládání mapy a hledání" }, help);
    el("p", { class: "geo-hint", text: ui.map_hint || "Tažením mapu posunete, tlačítky +/− nebo klávesami +/− a dvojklikem přiblížíte stejným krokem. Kolečko myši a trackpad přibližují mapu, kdykoli je ukazatel nad mapou; mimo mapu kolečko normálně posouvá stránku. Šipky posunují mapu, Enter vybere prvky uprostřed a Escape zavře detail." }, help);
    if (searchCfg.note) el("p", { class: "geo-note", text: searchCfg.note }, help);

    var side = this.side = el("aside", { class: "geo-side", id: "geo-side", "aria-label": "Vrstvy a detail místa" }, app);
    var layersPanel = this.layersPanel = el("div", { class: "geo-layers-panel", id: "geo-layers-panel" }, side);
    var layerHead = el("div", { class: "geo-side-head" }, layersPanel);
    el("h2", { class: "geo-side-title", text: "Vrstvy" }, layerHead);
    this.layersClose = el("button", { type: "button", class: "geo-close geo-close-layers", "aria-label": "Zavřít vrstvy", text: "Zavřít" }, layerHead);
    this.buildLayerSections(ui, layersPanel);
    this.detailPanel = el("section", { class: "geo-detail-panel", "aria-label": "Detail vybraného místa" }, side);
    var detailHead = el("div", { class: "geo-side-head" }, this.detailPanel);
    el("h2", { class: "geo-side-title", text: "Detail místa" }, detailHead);
    this.detailClose = el("button", { type: "button", class: "geo-close geo-close-detail", "aria-label": "Zavřít detail", text: "Zavřít detail" }, detailHead);
    this.detailClose.hidden = true;
    this.detailContent = el("div", { class: "geo-panel", "aria-live": "polite" }, this.detailPanel);
    this.resetDetailPlaceholder();

    d.layers.forEach(function (layer) {
      var g = el("g", { class: "geo-layer", "data-layer": layer.id }, self.svg, true);
      g.style.display = layer.default_visible ? "" : "none";
      self.layerNodes[layer.id] = g;
      layer.features.forEach(function (feature) {
        var node;
        var style = mapLayerStyle(layer, feature);
        if (feature.path) {
          var fill = style.pattern ? "url(#" + self.patternUrl(style) + ")" : (style.fill || layer.color);
          var attrs = {
            d: feature.path, class: "geo-feature",
            fill: fill,
            "fill-opacity": style.pattern ? "1" : String(style.fill_opacity === undefined ? 0.12 : style.fill_opacity),
            stroke: style.stroke || layer.color,
            "stroke-width": String(style.stroke_width || 1.4),
            "vector-effect": "non-scaling-stroke"
          };
          if (style.stroke_dasharray) attrs["stroke-dasharray"] = String(style.stroke_dasharray);
          node = el("path", attrs, g, true);
        } else if (feature.point) {
          var pts = feature.point;
          if (pts.length === 2 && typeof pts[0] === "number") pts = [pts];
          node = el("g", { class: "geo-feature-point" }, g, true);
          pts.forEach(function (pt) {
            var circle = { cx: pt[0], cy: pt[1], r: String(style.point_radius || 2.2), fill: layer.color, "fill-opacity": "0.75" };
            if (style.point_radius) {
              circle["fill-opacity"] = "0.95";
              circle.stroke = "#ffffff";
              circle["stroke-width"] = "1.2";
              circle["vector-effect"] = "non-scaling-stroke";
            }
            el("circle", circle, node, true);
          });
        } else {
          return;
        }
        node.setAttribute("data-feature-id", feature.id);
        var title = el("title", null, node, true);
        title.textContent = mapFeatureListLabel(layer, feature);
        self.featureNodes[layer.id + ":" + feature.id] = node;
      });
    });
    this.panelInner = this.detailContent;
    this.bindPanZoom();
    this.svg.addEventListener("click", function (e) {
      if (self.suppressClick) return;
      var point = self.clientToMap(e.clientX, e.clientY);
      self.openHitsAt(point, self.svg);
    });
    this.searchInput.addEventListener("input", function () { self.runSearch(); });
    this.searchInput.addEventListener("keydown", function (e) {
      var first = self.searchResults.querySelector(".geo-search-result");
      if (e.key === "ArrowDown") {
        if (!first && self.searchInput.value.trim().length >= 2) { self.runSearch(); first = self.searchResults.querySelector(".geo-search-result"); }
        if (first) { e.preventDefault(); first.focus(); }
      }
      else if (e.key === "Enter" && first) { e.preventDefault(); first.click(); }
      else if (e.key === "Escape") { e.preventDefault(); self.hideSearchResults(); }
    });
    this.searchResults.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.preventDefault();
        self.hideSearchResults();
        self.searchInput.focus();
      }
    });
    document.addEventListener("click", function (e) {
      if (!searchWrap.contains(e.target)) self.hideSearchResults();
    });
    this.layersToggle.addEventListener("click", function () { self.toggleLayers(); });
    this.layersClose.addEventListener("click", function () { self.closeLayers(true); });
    this.detailClose.addEventListener("click", function () { self.closeDetail(); });
    app.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (self.app.classList.contains("has-selection")) {
        e.preventDefault();
        self.closeDetail();
      } else if (self.app.classList.contains("is-layers-open")) {
        e.preventDefault();
        self.closeLayers(true);
      }
    });
    this.updateLegend();
  };

  GeoMap.prototype.buildLayerSections = function (ui, parent) {
    var self = this;
    var layersByGroup = {};
    this.data.layers.forEach(function (layer) {
      var group = layer.ui_group || "other_layers";
      if (!layersByGroup[group]) layersByGroup[group] = [];
      layersByGroup[group].push(layer);
    });
    Object.keys(layersByGroup).forEach(function (group) {
      layersByGroup[group].sort(function (a, b) {
        var ao = Number(a.ui_order || 999), bo = Number(b.ui_order || 999);
        if (ao !== bo) return ao - bo;
        return String(a.title || a.id).localeCompare(String(b.title || b.id), "cs");
      });
    });
    var sections = ui.sections && ui.sections.length ? ui.sections : [{
      key: "all", title: "Vrstvy", primary: true, groups: Object.keys(layersByGroup)
    }];
    var advanced = null;
    sections.forEach(function (section) {
      var groups = (section.groups || []).filter(function (group) { return layersByGroup[group] && layersByGroup[group].length; });
      if (!groups.length) return;
      var target;
      if (section.primary) {
        target = el("fieldset", { class: "geo-group" }, parent);
        el("legend", { text: section.title }, target);
        groups.forEach(function (group) {
          layersByGroup[group].forEach(function (layer) { self.layerLabel(layer, target); });
        });
      } else {
        if (!advanced) {
          advanced = el("details", { class: "geo-more" }, parent);
          el("summary", { text: (ui.advanced_title || "Další vrstvy a omezení") + " (" + self.data.layers.filter(function (layer) {
            var group = layer.ui_group || "other_layers";
            return !sections.some(function (s) { return s.primary && (s.groups || []).indexOf(group) !== -1; });
          }).length + ")" }, advanced);
          var advancedBody = el("div", { class: "geo-more-body" }, advanced);
          advanced._geoBody = advancedBody;
        }
        var block = el("div", { class: "geo-more-section" }, advanced._geoBody);
        el("h3", { class: "geo-subgroup-title", text: section.title }, block);
        groups.forEach(function (group) {
          layersByGroup[group].forEach(function (layer) { self.layerLabel(layer, block); });
        });
      }
    });
  };

  GeoMap.prototype.setLayerVisible = function (id, visible) {
    var g = this.layerNodes[id];
    if (g) g.style.display = visible ? "" : "none";
    var input = this.layerInputs[id];
    if (input && input.checked !== !!visible) input.checked = !!visible;
    if (this.selected && this.selected.layer.id === id && !visible) {
      this.closeDetail({ restoreFocus: false });
    }
    this.updateStatus();
  };

  GeoMap.prototype.updateStatus = function () {
    if (!this.status) return;
    var visible = this.visibleLayers().map(function (layer) { return layer.title; });
    this.status.textContent = visible.length ? "Zobrazené vrstvy: " + visible.join(", ") + "." :
      "Nejsou zapnuté žádné vrstvy.";
    this.updateLegend();
  };

  GeoMap.prototype.updateLegend = function () {
    if (!this.legend) return;
    var self = this;
    var ui = this.data.ui || {};
    this.legend.replaceChildren();
    var visible = this.visibleLayers();
    if (!visible.length) {
      el("p", { class: "geo-legend-empty", text: "Legenda: nejsou zapnuté žádné vrstvy." }, this.legend);
      return;
    }
    el("h3", { class: "geo-legend-title", text: ui.legend_title || "Legenda zapnutých vrstev" }, this.legend);
    var list = el("ul", { class: "geo-legend-list" }, this.legend);
    visible.forEach(function (layer) {
      var entries = mapLegendEntries(layer);
      var li = el("li", { class: "geo-legend-layer" }, list);
      if (entries.length === 1) {
        var entry = entries[0];
        li.appendChild(mapSwatchSvg(entry.style, entry.pattern_label || "", true));
        el("span", { class: "geo-legend-label", text: layer.title || entry.label || layer.id }, li);
        if (entry.label && entry.label !== layer.title) {
          el("span", { class: "geo-legend-style", text: entry.label }, li);
        }
      } else {
        el("strong", { class: "geo-legend-layer-title", text: layer.title || layer.id }, li);
        var sub = el("ul", { class: "geo-legend-sublist" }, li);
        entries.forEach(function (entry) {
          var sli = el("li", { class: "geo-legend-entry" }, sub);
          sli.appendChild(mapSwatchSvg(entry.style, entry.pattern_label || "", true));
          el("span", { class: "geo-legend-label", text: entry.label || layer.title || layer.id }, sli);
        });
      }
    });
  };

  GeoMap.prototype.toggleLayers = function () {
    var open = this.app.classList.toggle("is-layers-open");
    this.layersToggle.setAttribute("aria-expanded", open ? "true" : "false");
  };

  GeoMap.prototype.closeLayers = function (restoreFocus) {
    this.app.classList.remove("is-layers-open");
    this.layersToggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) this.layersToggle.focus();
  };

  GeoMap.prototype.hideSearchResults = function () {
    if (!this.searchResults) return;
    this.searchResults.hidden = true;
    this.searchResults.replaceChildren();
    this.searchInput.setAttribute("aria-expanded", "false");
  };

  GeoMap.prototype.runSearch = function () {
    var self = this;
    var query = normalizeSearch(this.searchInput.value);
    if (query.length < 2) { this.hideSearchResults(); return; }
    var tokens = query.split(" ").filter(Boolean);
    var results = (this.data.search_index || []).filter(function (entry) {
      var haystack = normalizeSearch([entry.type, entry.label, entry.code, entry.detail].join(" "));
      return tokens.every(function (token) { return haystack.indexOf(token) !== -1; });
    });
    results.sort(function (a, b) {
      var al = normalizeSearch(a.label), bl = normalizeSearch(b.label);
      var ast = al.indexOf(query) === 0 ? 0 : 1, bst = bl.indexOf(query) === 0 ? 0 : 1;
      if (ast !== bst) return ast - bst;
      return String(a.label).localeCompare(String(b.label), "cs");
    });
    this.searchResults.replaceChildren();
    this.searchResults.hidden = false;
    this.searchInput.setAttribute("aria-expanded", "true");
    if (!results.length) {
      el("p", { class: "geo-search-empty", text: "Nic jsme nenašli. Zkuste název obce, katastru, sídelní jednotky nebo název či kód plochy územního plánu." }, this.searchResults);
      return;
    }
    var shown = results.slice(0, 30);
    el("p", { class: "geo-search-count", text: results.length > shown.length ? "Nalezeno " + results.length + " výsledků, zobrazeno prvních " + shown.length + "." : "Nalezeno " + results.length + " výsledků." }, this.searchResults);
    var list = el("ul", { class: "geo-search-list", role: "list" }, this.searchResults);
    shown.forEach(function (entry) {
      var li = el("li", { role: "listitem" }, list);
      var btn = el("button", { type: "button", class: "geo-search-result" }, li);
      el("span", { class: "geo-search-type", text: entry.type }, btn);
      el("span", { class: "geo-search-label", text: entry.label }, btn);
      if (entry.detail) el("span", { class: "geo-search-detail", text: entry.detail }, btn);
      btn.addEventListener("click", function () { self.selectSearchResult(entry, btn); });
    });
  };

  GeoMap.prototype.selectSearchResult = function (entry, button) {
    var layer = null, feature = null;
    this.data.layers.forEach(function (item) {
      if (item.id !== entry.layer_id) return;
      layer = item;
      item.features.forEach(function (candidate) {
        if (String(candidate.id) === String(entry.feature_id)) feature = candidate;
      });
    });
    if (!layer || !feature) return;
    this.focusReturn = this.searchInput;
    if (this.layerInputs[layer.id]) this.layerInputs[layer.id].checked = true;
    this.setLayerVisible(layer.id, true);
    this.searchInput.value = entry.label;
    this.hideSearchResults();
    var node = this.featureNodes[layer.id + ":" + feature.id];
    this.zoomToFeature(layer, feature);
    this.selectFeature({ layer: layer, feature: feature, node: node }, { hits: [{ layer: layer, feature: feature, node: node }], trigger: this.searchInput });
  };

  GeoMap.prototype.zoomToFeature = function (layer, feature) {
    var node = this.featureNodes[layer.id + ":" + feature.id];
    if (!node) return;
    var minX, minY, maxX, maxY;
    if (node.tagName && node.tagName.toLowerCase() === "path") {
      var box;
      try { box = node.getBBox(); } catch (err) { return; }
      if (!box || !box.width || !box.height) return;
      minX = box.x; minY = box.y; maxX = box.x + box.width; maxY = box.y + box.height;
    } else {
      var pts = feature.point || [];
      if (pts.length === 2 && typeof pts[0] === "number") pts = [pts];
      if (!pts.length) return;
      minX = maxX = pts[0][0]; minY = maxY = pts[0][1];
      pts.forEach(function (pt) {
        minX = Math.min(minX, pt[0]); maxX = Math.max(maxX, pt[0]);
        minY = Math.min(minY, pt[1]); maxY = Math.max(maxY, pt[1]);
      });
      minX -= 8; maxX += 8; minY -= 8; maxY += 8;
    }
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var w = Math.max((maxX - minX) * 1.8, 90);
    var h = w * (this.height / this.width);
    if (h < (maxY - minY) * 1.8) {
      h = (maxY - minY) * 1.8;
      w = h * (this.width / this.height);
    }
    w = Math.min(w, this.width);
    h = Math.min(h, this.height);
    this.view = { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
    this.clampView();
    this.updateView();
  };

  GeoMap.prototype.featureAt = function (mapPoint) {
    var hits = [];
    var self = this;
    var scale = 1;
    try {
      var ctm = this.svg.getScreenCTM();
      if (ctm && ctm.a) scale = 1 / ctm.a;
    } catch (err) { /* fallback */ }
    this.data.layers.forEach(function (layer) {
      var g = self.layerNodes[layer.id];
      if (!g || g.style.display === "none") return;
      layer.features.forEach(function (feature) {
        var node = self.featureNodes[layer.id + ":" + feature.id];
        if (!node) return;
        var hit = false;
        if (node.tagName && node.tagName.toLowerCase() === "path") {
          var bbox = node._hitBBox;
          if (!bbox) {
            try { bbox = node.getBBox(); } catch (err) { bbox = null; }
            node._hitBBox = bbox;
          }
          if (!bbox) return;
          if (mapPoint.x < bbox.x - 1 || mapPoint.x > bbox.x + bbox.width + 1 ||
              mapPoint.y < bbox.y - 1 || mapPoint.y > bbox.y + bbox.height + 1) return;
          try {
            var pt = self.svg.createSVGPoint();
            pt.x = mapPoint.x; pt.y = mapPoint.y;
            hit = !!(node.isPointInFill && node.isPointInFill(pt));
            if (!hit && node.isPointInStroke) hit = !!node.isPointInStroke(pt);
          } catch (err) { hit = false; }
        } else {
          var pts = feature.point || [];
          if (pts.length === 2 && typeof pts[0] === "number") pts = [pts];
          var threshold = Math.max(0.006, 9 * scale);
          hit = pts.some(function (p) {
            var dx = p[0] - mapPoint.x, dy = p[1] - mapPoint.y;
            return dx * dx + dy * dy <= threshold * threshold;
          });
        }
        if (hit) hits.push({ layer: layer, feature: feature, node: node });
      });
    });
    var groupPriority = {
      plan: 0, housing: 1, capacity: 2, flood_primary: 3, flood_secondary: 4,
      soil_protection: 5, other_constraints: 6, other_layers: 7, base: 8
    };
    hits.sort(function (a, b) {
      var ap = groupPriority[a.layer.ui_group] === undefined ? 9 : groupPriority[a.layer.ui_group];
      var bp = groupPriority[b.layer.ui_group] === undefined ? 9 : groupPriority[b.layer.ui_group];
      if (ap !== bp) return ap - bp;
      var ao = Number(a.layer.ui_order || 999), bo = Number(b.layer.ui_order || 999);
      if (ao !== bo) return ao - bo;
      return String(a.feature.id).localeCompare(String(b.feature.id), "cs");
    });
    return hits;
  };

  GeoMap.prototype.openHitsAt = function (mapPoint, trigger) {
    this.focusReturn = trigger || this.svg;
    var hits = this.featureAt(mapPoint);
    if (!hits.length) {
      this.clearSelected();
      this.currentHits = [];
      var box = el("div", { class: "geo-panel-content" }, null);
      el("h3", { class: "geo-detail-heading", tabindex: "-1", text: "V tomto místě nejsou zobrazené ověřené prvky" }, box);
      el("p", { text: "Při zapnutých vrstvách zde není žádný ověřený prvek. Zkontrolujte zapnuté vrstvy nebo zkuste jiné místo." }, box);
      this.showDetailPanel(box, true);
      return;
    }
    if (hits.length === 1) {
      this.selectFeature(hits[0], { hits: hits, trigger: this.focusReturn });
      return;
    }
    this.showHitList(hits);
  };

  GeoMap.prototype.showHitList = function (hits) {
    var self = this;
    this.clearSelected();
    this.currentHits = hits;
    var box = el("div", { class: "geo-panel-content" }, null);
    el("h3", { class: "geo-detail-heading", tabindex: "-1", text: "V tomto místě je více zobrazených prvků (" + hits.length + ")" }, box);
    el("p", { class: "geo-detail-note", text: (this.data.ui && this.data.ui.overlap_note) || "Vizuální překryv v mapě ukazuje pouze polohu vrstev." }, box);
    el("p", { text: "Vyberte podklad, který chcete zobrazit. Plochu územního plánu můžete otevřít i tehdy, překrývá-li ji záplavová nebo jiná vrstva." }, box);
    var list = el("ul", { class: "geo-hit-list" }, box);
    hits.forEach(function (hit) {
      var li = el("li", null, list);
      var btn = el("button", { type: "button", class: "geo-hit-item" }, li);
      el("span", { class: "geo-hit-type", text: hit.layer.title || hit.layer.id }, btn);
      el("span", { class: "geo-hit-name", text: mapFeatureListLabel(hit.layer, hit.feature) }, btn);
      btn.addEventListener("click", function () {
        self.selectFeature(hit, { hits: hits, trigger: self.focusReturn, fromList: true });
      });
    });
    this.showDetailPanel(box, true);
  };

  GeoMap.prototype.clearSelected = function () {
    if (this.selected && this.selected.node) this.selected.node.classList.remove("is-selected");
    this.selected = null;
  };

  GeoMap.prototype.resetDetailPlaceholder = function () {
    var box = el("div", { class: "geo-panel-placeholder" }, null);
    el("p", { text: "Vyberte místo v mapě, plochu z výsledků hledání nebo prvek ze seznamu v místě." }, box);
    this.detailContent.replaceChildren(box);
    this.detailClose.hidden = true;
  };

  GeoMap.prototype.showDetailPanel = function (box, focusHeading) {
    this.detailContent.replaceChildren(box);
    this.detailClose.hidden = false;
    this.app.classList.add("has-selection");
    if (this.isMobile() && this.app.classList.contains("is-layers-open")) this.closeLayers(false);
    if (focusHeading) {
      if (this.detailClose && !this.detailClose.hidden) this.detailClose.focus();
    }
  };

  GeoMap.prototype.closeDetail = function (options) {
    options = options || {};
    this.clearSelected();
    this.currentHits = [];
    this.app.classList.remove("has-selection");
    this.resetDetailPlaceholder();
    if (options.restoreFocus === false) return;
    var target = this.focusReturn;
    var visible = !!(target && document.contains(target) &&
      (target.getClientRects ? target.getClientRects().length > 0 : target.offsetParent !== null));
    if (!visible) {
      target = this.searchInput || this.svg;
    }
    if (target && target.focus) target.focus();
  };

  GeoMap.prototype.addDlRows = function (parent, rows) {
    var filtered = rows.filter(function (row) { return row && row[1] !== null && row[1] !== undefined && String(row[1]).trim() !== ""; });
    if (!filtered.length) return;
    var dl = el("dl", { class: "geo-detail-list" }, parent);
    filtered.forEach(function (row) {
      el("dt", { text: row[0] }, dl);
      el("dd", { text: String(row[1]) }, dl);
    });
  };

  GeoMap.prototype.selectFeature = function (hit, options) {
    options = options || {};
    this.clearSelected();
    if (hit.node) hit.node.classList.add("is-selected");
    this.selected = hit;
    if (options.hits) this.currentHits = options.hits;
    if (options.trigger) this.focusReturn = options.trigger;
    var layer = hit.layer, feature = hit.feature, props = feature.properties || {};
    var box = el("div", { class: "geo-panel-content" }, null);
    el("h3", { class: "geo-detail-heading", tabindex: "-1", text: mapFeatureName(layer, feature) }, box);
    el("p", { class: "geo-detail-kind", text: mapFeatureKind(layer, feature) }, box);
    if (this.currentHits.length > 1) {
      var back = el("button", { type: "button", class: "geo-back-to-hits", text: "Zpět na seznam prvků v místě (" + this.currentHits.length + ")" }, box);
      back.addEventListener("click", function () {
        this.showHitList(this.currentHits);
      }.bind(this));
    }
    el("h4", { class: "geo-detail-section-title", text: "Co je na tomto místě zobrazeno" }, box);
    if (layer.description) el("p", { class: "geo-description", text: layer.description }, box);
    var shown = [];
    if (props.functional_use) shown.push("Funkční využití podle územního plánu: " + props.functional_use + ".");
    if (props.plan_name) shown.push("Plán: " + props.plan_name + ".");
    if (shown.length) el("p", { class: "geo-shown-here", text: shown.join(" ") }, box);
    var overlapNote = (this.data.ui && this.data.ui.overlap_note) || "";
    if (overlapNote) el("p", { class: "geo-detail-note geo-visual-overlap", text: overlapNote }, box);
    if (this.currentHits.length > 1) {
      var others = this.currentHits.filter(function (item) { return !(item.layer.id === layer.id && item.feature.id === feature.id); });
      var names = [];
      others.forEach(function (item) {
        var name = item.layer.title || item.layer.id;
        if (names.indexOf(name) === -1) names.push(name);
      });
      if (names.length) {
        el("p", { class: "geo-other-hits", text: "Na stejném místě je zobrazeno také: " + names.join(", ") + "." }, box);
      }
    }

    el("h4", { class: "geo-detail-section-title", text: "Stav podkladů" }, box);
    var statusRows = [];
    if (props.status) statusRows.push(["Stav ověření", mapValueLabel(props.status)]);
    if (props.residential_eligible) {
      statusRows.push(["Přípustnost bydlení podle ověřených podkladů", mapEligibilityLabel(props.residential_eligible)]);
    }
    if (props.soil_protection_class) {
      statusRows.push(["Třída ochrany půdy", props.soil_protection_class]);
    }
    if (props.residential_eligibility_status) {
      statusRows.push(["Stav ověření přípustnosti bydlení", mapValueLabel(props.residential_eligibility_status)]);
    }
    if ((layer.id === "capacity_areas" || String(props.capacity_relevant).toLowerCase() === "true") &&
        (props.capacity_eligibility_status || props.capacity_eligibility_reason)) {
      statusRows.push(["Proč je plocha v kapacitním modelu", mapCapacityInclusionText(props)]);
    }
    if (props.capacity_status) statusRows.push(["Stav kapacitního posouzení", mapValueLabel(props.capacity_status)]);
    if (props.capacity_relevant) statusRows.push(["Kapacitně relevantní", mapValueLabel(props.capacity_relevant)]);
    if (props.applicable_constraint_coverage_status) {
      statusRows.push(["Pokrytí omezení", mapValueLabel(props.applicable_constraint_coverage_status)]);
    }
    if (props.coverage_status) statusRows.push(["Stav ověřeného pokrytí", mapValueLabel(props.coverage_status)]);
    if (props.combined_constraint_coverage_status) {
      statusRows.push(["Pokrytí kombinovaných omezení", mapValueLabel(props.combined_constraint_coverage_status)]);
    }
    if (props.legal_status) statusRows.push(["Právní stav podle ověřených dat", mapValueLabel(props.legal_status)]);
    if (props.temporal_compatibility) {
      statusRows.push(["Časová srovnatelnost", mapValueLabel(props.temporal_compatibility)]);
    }
    if (props.residential_eligible === "conditional") {
      statusRows.push(["Podmíněná přípustnost", "Vyžaduje ověření podmínek podle ověřených podkladů; úplné znění podmínek je v podrobnostech."]);
    }
    if (layer.coverage_note) statusRows.push(["Pokrytí a omezení", layer.coverage_note]);
    this.addDlRows(box, statusRows);

    el("h4", { class: "geo-detail-section-title", text: "Zdroj a datum" }, box);
    var sourceRows = [["Zdroj a licence", mapSourceText(layer)]];
    var validity = layer.validity_note || "";
    if (props.bpej_valid_from || props.bpej_valid_to) {
      var range = props.bpej_valid_from && props.bpej_valid_to
        ? "od " + props.bpej_valid_from + " do " + props.bpej_valid_to
        : (props.bpej_valid_from ? "od " + props.bpej_valid_from : "do " + props.bpej_valid_to);
      validity = "Platnost BPEJ prvku podle zdrojových atributů: " + range + ". " + validity;
    }
    if (props.effective_date) validity = "Datum účinnosti plochy: " + props.effective_date + ". " + validity;
    if (props.source_reference_date) validity = "Referenční datum prvku: " + props.source_reference_date + ". " + validity;
    if (props.reference_date) validity = "Referenční datum: " + props.reference_date + ". " + validity;
    sourceRows.push(["Datum a platnost", validity || "V ověřených datech není uvedeno datum platnosti; datum sestavení webu ani datum územního plánu nejsou datem platnosti vrstvy."]);
    this.addDlRows(box, sourceRows);

    var keys = Object.keys(props).sort(function (a, b) {
      return mapPropLabel(a).localeCompare(mapPropLabel(b), "cs");
    });
    if (keys.length) {
      var details = el("details", { class: "geo-technical" }, box);
      el("summary", { text: "Oficiální kódy a metodické údaje" }, details);
      var techDl = el("dl", null, details);
      keys.forEach(function (key) {
        el("dt", { text: mapPropLabel(key) }, techDl);
        el("dd", { text: mapValueLabel(props[key]) }, techDl);
      });
    } else {
      el("p", { text: "K tomuto prvku nejsou další popisné údaje." }, box);
    }
    this.showDetailPanel(box, true);
  };

  var MAP_PROPERTY_LABELS = {
    applicable_as_of: "Použitelné k datu", area_id: "ID plochy", area_name: "Název plochy",
    area_type: "Typ plochy", bpej_code: "Kód BPEJ", bpej_valid_from: "Platnost BPEJ od",
    bpej_valid_to: "Platnost BPEJ do", building_id: "ID budovy", building_use: "Využití budovy",
    cadastral_code: "Kód katastru", cadastral_name: "Katastrální území",
    capacity_area_uid: "ID kapacitní plochy", capacity_eligibility_reason: "Důvod zařazení do kapacitního modelu",
    capacity_eligibility_status: "Stav způsobilosti pro kapacitní model",
    capacity_relevant: "Relevantní pro kapacitu", capacity_status: "Stav kapacity",
    category_status: "Stav kategorie", combined_constraint_coverage_status: "Pokrytí kombinovaných omezení",
    combined_constraint_uid: "ID kombinovaného omezení", completion_year: "Rok dokončení",
    constraint_descriptor_id: "ID deskriptoru omezení", constraint_family: "Rodina omezení",
    constraint_feature_uid: "ID prvku omezení", constraint_layer_count: "Počet vrstev omezení",
    constraint_layer_id: "ID vrstvy omezení", constraint_layer_name: "Vrstva omezení",
    constraint_source_id: "Zdroj omezení", construction_effect: "Stavební dopad",
    applicable_constraint_coverage_status: "Pokrytí omezení",
    coverage_semantics: "Význam pokrytí", coverage_status: "Stav pokrytí",
    effective_date: "Datum účinnosti", existing_dwelling_count: "Počet stávajících bytů",
    functional_use: "Funkční využití", functional_use_class: "Třída funkčního využití",
    functional_use_code: "Kód funkčního využití", geometry_status: "Stav geometrie",
    land_category_code: "Kód kategorie pozemku", legal_basis: "Právní základ",
    legal_status: "Právní stav", municipality_code: "Kód obce", municipality_name: "Obec",
    parcel_id: "Parcelní číslo", plan_id: "ID plánu", plan_name: "Název plánu",
    plan_status: "Stav plánu", reference_date: "Referenční datum",
    regulation_status: "Stav regulace", related_municipality_part_codes_inferred: "Odvozené části obce",
    residential_area_uid: "ID rezidenční plochy", residential_class: "Kategorie bydlení pro zobrazení",
    residential_eligible: "Přípustnost bydlení (příznak)",
    residential_eligibility_conditions: "Podmínky přípustnosti bydlení",
    residential_eligibility_status: "Stav ověření přípustnosti bydlení",
    residential_opportunity_type: "Typ příležitosti bydlení", residential_type: "Typ bydlení",
    rule_conditionality_status: "Stav podmíněnosti pravidel",
    area_specific_regulation_status: "Stav regulace konkrétní plochy",
    ruian_reference_date: "Datum RÚIAN", scenario_version: "Verze scénáře",
    soil_protection_class: "Třída ochrany půdy",
    source_date_status: "Stav data zdroje", source_feature_id: "ID prvku ve zdroji",
    spatial_inference_basis: "Způsob odvození", status: "Stav",
    temporal_compatibility: "Časová srovnatelnost", zsj_code: "Kód ZSJ", zsj_name: "Sídelní jednotka"
  };
  var MAP_VALUE_LABELS = {
    validated: "ověřeno", validated_with_limitations: "ověřeno s omezeními",
    mixed_reference_dates_conditional_cross_vintage: "smíšená data zdrojů – podmíněné srovnání",
    address_points_in_same_cadastre: "adresní body ve stejném katastru",
    address_points_in_zsj: "adresní body v sídelní jednotce",
    "true": "ano", "false": "ne", "True": "ano", "False": "ne",
    legally_binding: "právně závazné", potentially_limiting: "potenciálně omezující",
    advisory: "informativní", effective: "účinné", present: "uvedeno",
    partial: "částečné – chybějící nebo neúplné pokrytí není ověřenou nepřítomností",
    complete_registry: "úplný registr",
    available_with_overlap: "ověřené pokrytí s překryvem v obci",
    unavailable: "nedostupné – chybějící pokrytí není ověřenou nepřítomností",
    verified_absent: "ověřeně nepřítomno v ověřeném pokrytí",
    explicit_from_verified_regulation: "ověřeno z ověřené regulace",
    eligible_conditional_capacity: "podmíněně způsobilé pro kapacitní posouzení",
    verified_general_functional_eligibility_only: "zařazeno na základě ověřené obecné funkční způsobilosti plochy",
    not_eligible_for_additional_capacity: "nezahrnuje se do podmíněné nové kapacity",
    existing_stabilized_not_additional_capacity: "stávající stabilizované plochy – nejde o dodatkovou kapacitu",
    conditional_or_exception_residential_eligibility_not_modelled: "podmíněná nebo výjimečná přípustnost bydlení není v kapacitním modelu zahrnuta",
    regulation_prohibits_residential_use: "regulace nepřipouští obytné využití pro kapacitní model",
    conditional_on_unmodelled_area_specific_conditions: "podmíněné nezahrnutými podmínkami konkrétní plochy",
    conditional_on_unverified_area_specific_coverage: "podmíněné neověřeným pokrytím podmínek konkrétní plochy",
    not_supplied_unverified: "specifická regulace není dodána / neověřena",
    verified_rule: "ověřené pravidlo",
    designated_development: "rozvojové plochy bydlení",
    existing_stabilized_residential: "stávající obytné plochy",
    redevelopment_transformation: "přestavbové plochy bydlení",
    not_residential_eligible: "bez ověřené přípustnosti bydlení",
    conditional_restriction_not_modelled: "podmíněná přípustnost – vyžaduje ověření podmínek",
    conditional_capacity_partial_existing_stock_unmodelled_area_specific_conditions: "podmíněná kapacita s částečnými vstupy a neúplnou specifickou regulací",
    conditional_capacity_partial_existing_stock_unverified_area_specific_coverage: "podmíněná kapacita s částečnými vstupy a neověřenou regulací",
    conditional_capacity_partial_inputs_unmodelled_area_specific_conditions: "podmíněná kapacita s částečnými vstupy a nezahrnutou regulací",
    designated: "vymezeno", yes: "ano", no: "ne", conditional: "podmíněně",
    apartment: "bytové domy", family: "rodinné domy", residential_other: "ostatní bydlení",
    verified_polygon: "ověřený polygon", footprint_missing: "chybí stopa budovy",
    curved_footprint_excluded: "zakřivená stopa vyloučena",
    not_determined_by_overlay: "vizuální překryv neurčuje stavební dopad",
    service_metadata_undated: "zdroj bez uvedeného data platnosti",
    phase8a_field_level_reference_dates: "referenční data jednotlivých prvků podle fáze 8A",
    feature_validity_attributes_per_feature: "platnost uvedena u každého prvku",
    complete_cadastral_inventory: "úplný katastrální inventář",
    complete_national_agricultural_mapping: "úplné národní mapování zemědělské půdy",
    declared_designations_only: "pouze vyhlášená vymezení",
    official_declared_active_zone: "oficiálně vyhlášená aktivní zóna",
    descriptive_return_period_layer: "popisná vrstva návratové doby",
    official_protection_classification: "oficiální klasifikace ochrany půdy",
    registered_land_category: "registrovaná kategorie pozemku",
    official_designation_layer: "oficiálně vymezující vrstva",
    methodical_advisory_layer: "metodicky orientační vrstva",
    flood: "záplavové území", forest: "les", nature: "ochrana přírody",
    soil: "bonitovaná půdně ekologická jednotka", water_protection: "ochrana vody",
    mixed_use_residential: "smíšené využití s bydlením",
    mixed_use_other: "jiné smíšené využití", non_residential: "nebytové využití",
    development: "rozvojová plocha", redevelopment: "přestavbová plocha",
    stabilized: "stabilizovaná plocha", other: "jiná plocha", unknown: "neznámý typ"
  };
  function mapPropLabel(key) {
    if (MAP_PROPERTY_LABELS[key]) return MAP_PROPERTY_LABELS[key];
    return String(key).replace(/_/g, " ");
  }
  function mapValueLabel(value) {
    if (value === null || value === undefined) return "—";
    var text = String(value);
    return MAP_VALUE_LABELS[text] || text;
  }

  GeoMap.prototype.clientToMap = function (clientX, clientY) {
    var svg = this.svg;
    try {
      if (svg.createSVGPoint && svg.getScreenCTM) {
        var pt = svg.createSVGPoint();
        pt.x = clientX; pt.y = clientY;
        var ctm = svg.getScreenCTM();
        if (ctm) {
          var mapped = pt.matrixTransform(ctm.inverse());
          if (isFinite(mapped.x) && isFinite(mapped.y)) return { x: mapped.x, y: mapped.y };
        }
      }
    } catch (err) { /* fall back to bounding box */ }
    var box = svg.getBoundingClientRect();
    return {
      x: this.view.x + ((clientX - box.left) / (box.width || 1)) * this.view.w,
      y: this.view.y + ((clientY - box.top) / (box.height || 1)) * this.view.h
    };
  };

  GeoMap.prototype.clampView = function () {
    var padX = this.view.w * 0.25, padY = this.view.h * 0.25;
    this.view.x = Math.max(-padX, Math.min(this.width - this.view.w + padX, this.view.x));
    this.view.y = Math.max(-padY, Math.min(this.height - this.view.h + padY, this.view.y));
  };

  GeoMap.prototype.panByClient = function (dx, dy) {
    var sx = 1, sy = 1;
    try {
      var ctm = this.svg.getScreenCTM();
      if (ctm && ctm.a && ctm.d) { sx = ctm.a; sy = ctm.d; }
    } catch (err) { /* use fallback */ }
    if (!sx || !sy) {
      var box = this.svg.getBoundingClientRect();
      sx = box.width / this.view.w; sy = box.height / this.view.h;
    }
    this.view.x -= dx / sx;
    this.view.y -= dy / sy;
    this.clampView();
    this.updateView();
  };

  GeoMap.prototype.normalizedWheelDelta = function (e) {
    var delta = Number(e.deltaY);
    if (!isFinite(delta) || delta === 0) return 0;
    var mode = Number(e.deltaMode || 0);
    if (mode === 1) delta *= 16; /* DOM_DELTA_LINE */
    else if (mode === 2) delta *= Math.max(240, this.svg.clientHeight || 480); /* DOM_DELTA_PAGE */
    return delta;
  };

  GeoMap.prototype.applyWheelZoom = function () {
    this.wheelFrame = null;
    var total = this.pendingWheelLog;
    this.pendingWheelLog = 0;
    if (!total) return;
    var factor = Math.exp(total);
    if (!isFinite(factor) || factor <= 0.4 || factor >= 2.5) return;
    var anchor = this.wheelAnchor || { x: null, y: null };
    this.zoomAt(factor, anchor.x, anchor.y);
  };

  GeoMap.prototype.handleWheel = function (e) {
    var isTrackpadPinch = !!e.ctrlKey;
    if (this.safariGestureActive) {
      if (isTrackpadPinch) e.preventDefault();
      return true;
    }
    e.preventDefault();
    var delta = this.normalizedWheelDelta(e);
    if (!delta) return true;
    var sensitivity = isTrackpadPinch
      ? GEO_TRACKPAD_PINCH_SENSITIVITY
      : GEO_WHEEL_SENSITIVITY;
    var log = Math.max(
      -GEO_WHEEL_EVENT_LIMIT,
      Math.min(GEO_WHEEL_EVENT_LIMIT, delta * sensitivity)
    );
    this.pendingWheelLog = Math.max(
      -GEO_WHEEL_FRAME_LIMIT,
      Math.min(GEO_WHEEL_FRAME_LIMIT, this.pendingWheelLog + log)
    );
    this.wheelAnchor = { x: e.clientX, y: e.clientY };
    if (!this.wheelFrame) {
      var self = this;
      var schedule = window.requestAnimationFrame
        ? window.requestAnimationFrame.bind(window)
        : function (fn) { return setTimeout(fn, 16); };
      this.wheelFrame = schedule(function () { self.applyWheelZoom(); });
    }
    return true;
  };

  GeoMap.prototype.zoomStep = function (direction, clientX, clientY) {
    var factor = direction >= 0 ? GEO_ZOOM_STEP : 1 / GEO_ZOOM_STEP;
    this.zoomAt(factor, clientX, clientY);
  };

  GeoMap.prototype.zoomAt = function (factor, clientX, clientY) {
    var anchor = (clientX !== undefined && clientX !== null)
      ? this.clientToMap(clientX, clientY)
      : { x: this.view.x + this.view.w / 2, y: this.view.y + this.view.h / 2 };
    var w = this.view.w * factor, h = this.view.h * factor;
    if (!isFinite(w) || !isFinite(h) || w < 40 || w > this.width * 5) return;
    var fx = (anchor.x - this.view.x) / this.view.w;
    var fy = (anchor.y - this.view.y) / this.view.h;
    fx = Math.max(0, Math.min(1, fx));
    fy = Math.max(0, Math.min(1, fy));
    this.view = { x: anchor.x - fx * w, y: anchor.y - fy * h, w: w, h: h };
    this.clampView();
    this.updateView();
  };

  GeoMap.prototype.bindPanZoom = function () {
    var self = this, svg = this.svg, pointers = new Map(), drag = null, pinch = null;
    function capture(e) {
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* no-op */ }
    }
    function pinchState() {
      var values = Array.from(pointers.values());
      if (values.length < 2) return null;
      var a = values[0], b = values[1];
      return {
        dist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2
      };
    }
    svg.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      capture(e);
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY };
        svg.classList.add("is-dragging");
      } else if (pointers.size === 2) {
        drag = null;
        pinch = pinchState();
      }
      self.dragged = false;
    });
    svg.addEventListener("pointermove", function (e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        var next = pinchState();
        if (pinch && next) {
          var dxMid = next.cx - pinch.cx, dyMid = next.cy - pinch.cy;
          var factor = pinch.dist / next.dist;
          var pinchFactor = Math.pow(factor, GEO_PINCH_ZOOM_EXPONENT);
          if (Math.abs(pinchFactor - 1) > 0.001) self.zoomAt(pinchFactor, pinch.cx, pinch.cy);
          if (Math.abs(dxMid) + Math.abs(dyMid) > 0.25) self.panByClient(dxMid, dyMid);
          self.dragged = true;
        }
        pinch = next;
        return;
      }
      if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 1.5) self.dragged = true;
        if (dx || dy) self.panByClient(dx, dy);
        drag = { x: e.clientX, y: e.clientY };
      }
    });
    function release(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      try { svg.releasePointerCapture(e.pointerId); } catch (err) { /* no-op */ }
      if (pointers.size === 1) {
        var only = Array.from(pointers.values())[0];
        drag = { x: only.x, y: only.y };
        pinch = null;
      } else {
        drag = null;
        pinch = null;
        svg.classList.remove("is-dragging");
      }
      if (self.dragged) {
        self.suppressClick = true;
        setTimeout(function () { self.suppressClick = false; self.dragged = false; }, 80);
      }
    }
    svg.addEventListener("pointerup", release);
    svg.addEventListener("pointercancel", release);
    var wheelTarget = self.stage || svg;
    wheelTarget.addEventListener("wheel", function (e) {
      self.handleWheel(e);
    }, { passive: false });
    function gestureStart(e) {
      e.preventDefault();
      self.safariGestureActive = true;
      self.lastGestureScale = 1;
    }
    function gestureChange(e) {
      if (!self.safariGestureActive) gestureStart(e);
      else e.preventDefault();
      var scale = Number(e.scale || 1);
      if (!isFinite(scale) || scale <= 0) return;
      var ratio = self.lastGestureScale / scale;
      self.lastGestureScale = scale;
      var factor = Math.pow(ratio, GEO_GESTURE_ZOOM_EXPONENT);
      if (Math.abs(factor - 1) > 0.0005) {
        self.zoomAt(factor, e.clientX, e.clientY);
      }
    }
    function gestureEnd(e) {
      if (e && e.preventDefault) e.preventDefault();
      self.safariGestureActive = false;
      self.lastGestureScale = 1;
    }
    wheelTarget.addEventListener("gesturestart", gestureStart);
    wheelTarget.addEventListener("gesturechange", gestureChange);
    wheelTarget.addEventListener("gestureend", gestureEnd);
    svg.addEventListener("dblclick", function (e) {
      e.preventDefault();
      self.zoomStep(1, e.clientX, e.clientY);
    });
    svg.addEventListener("keydown", function (e) {
      var step = self.view.w * 0.12;
      if (e.key === "ArrowLeft") self.pan(-step, 0);
      else if (e.key === "ArrowRight") self.pan(step, 0);
      else if (e.key === "ArrowUp") self.pan(0, -step);
      else if (e.key === "ArrowDown") self.pan(0, step);
      else if (e.key === "+" || e.key === "=") self.zoomStep(1);
      else if (e.key === "-" || e.key === "_") self.zoomStep(-1);
      else if (e.key === "0") self.reset();
      else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        var box = svg.getBoundingClientRect();
        var point = self.clientToMap(box.left + box.width / 2, box.top + box.height / 2);
        self.focusReturn = svg;
        self.openHitsAt(point, svg);
        return;
      }
      else return;
      e.preventDefault();
    });
  };

  GeoMap.prototype.pan = function (dx, dy) {
    this.view.x += dx; this.view.y += dy; this.clampView(); this.updateView();
  };

  GeoMap.prototype.zoom = function (factor) {
    this.zoomAt(factor);
  };

  GeoMap.prototype.reset = function () {
    this.view = { x: 0, y: 0, w: this.width, h: this.height };
    this.updateView();
  };

  GeoMap.prototype.updateView = function () {
    this.svg.setAttribute("viewBox", [this.view.x, this.view.y, this.view.w, this.view.h]
      .map(function (n) { return n.toFixed(2); }).join(" "));
    this.updatePatternScale();
    this.updateStatus();
  };

  function ProfileChart(root) {
    this.root = root;
    this.cfg = JSON.parse(root.getAttribute("data-config") || "{}");
    this.dataset = window.LVD && LVD.data && LVD.data[this.cfg.dataset];
    this.data = this.dataset && this.dataset[this.cfg.profile];
    if (!this.data) return;
    root.classList.add("is-ready");
    var nojs = root.querySelector(".lvd-nojs");
    if (nojs) nojs.remove();
    this.state = {
      metric: (this.data.metrics && Object.keys(this.data.metrics)[0]) || "",
      group: ""
    };
    this.build();
    this.render();
    var self = this, timer = null, lastWidth = root.clientWidth;
    if (window.addEventListener) {
      window.addEventListener("resize", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          if (Math.abs(root.clientWidth - lastWidth) > 20) {
            lastWidth = root.clientWidth;
            self.render();
          }
        }, 150);
      });
    }
  };

  ProfileChart.prototype.build = function () {
    var self = this;
    var toolbar = el("div", { class: "lvd-toolbar" }, this.root);
    var f1 = el("div", { class: "lvd-field" }, toolbar);
    el("label", { text: "Ukazatel" }, f1);
    this.metricSelect = el("select", null, f1);
    Object.keys(this.data.metrics || {}).forEach(function (key) {
      el("option", { value: key, text: self.data.metrics[key].label }, self.metricSelect);
    });
    this.metricSelect.addEventListener("change", function () { self.state.metric = this.value; self.render(); });
    if (this.data.groups && this.data.groups.length > 1) {
      var f2 = el("div", { class: "lvd-field" }, toolbar);
      el("label", { text: "Scénář" }, f2);
      this.groupSelect = el("select", null, f2);
      el("option", { value: "", text: "Všechny scénáře" }, this.groupSelect);
      this.data.groups.forEach(function (g) {
        el("option", { value: g, text: (self.data.group_labels && self.data.group_labels[g]) || g }, self.groupSelect);
      });
      this.groupSelect.addEventListener("change", function () { self.state.group = this.value; self.render(); });
    }
    this.message = el("p", { class: "lvd-message", role: "status" }, this.root);
    this.figure = el("figure", { class: "lvd-figure" }, this.root);
    this.live = el("p", { class: "lvd-live", "aria-live": "polite" }, this.root);
  };

  ProfileChart.prototype.render = function () {
    var self = this, metric = this.data.metrics[this.state.metric];
    if (!metric) return;
    var groups = this.data.groups || [];
    if (this.state.group) groups = [this.state.group];
    var rows = [];
    groups.forEach(function (g) {
      var value = ((self.data.rows || {})[g] || {})[self.state.metric];
      if (value) rows.push({ group: g, value: value });
    });
    this.figure.replaceChildren();
    if (!rows.length) { this.message.textContent = "Pro vybraný ukazatel a scénář nejsou hodnoty."; return; }
    var avail = Math.round((this.figure && this.figure.clientWidth) ||
      (this.root && this.root.clientWidth) || 720);
    var W = Math.max(320, Math.min(980, avail));
    var numbers = [];
    rows.forEach(function (r) {
      if (r.value.value !== undefined && r.value.value !== null) numbers.push(+r.value.value);
      if (r.value.lower !== undefined && r.value.lower !== null) numbers.push(+r.value.lower);
      if (r.value.upper !== undefined && r.value.upper !== null) numbers.push(+r.value.upper);
    });
    if (!numbers.length) { this.message.textContent = "Vybraná hodnota není dostupná."; return; }
    var lo = Math.min.apply(null, numbers.concat([0])), hi = Math.max.apply(null, numbers.concat([0]));
    if (lo === hi) { hi = lo + 1; }
    var maxLabelLen = 6, maxValueLen = 4;
    rows.forEach(function (r) {
      var label = (self.data.group_labels && self.data.group_labels[r.group]) || r.group;
      maxLabelLen = Math.max(maxLabelLen, String(label).length);
      var v = r.value;
      if (v.value !== undefined && v.value !== null) maxValueLen = Math.max(maxValueLen, fmt(+v.value, metric.digits || 0).length);
      if (v.lower !== undefined && v.lower !== null && v.upper !== undefined && v.upper !== null) {
        maxValueLen = Math.max(maxValueLen, (fmt(+v.lower, metric.digits || 0) + "–" + fmt(+v.upper, metric.digits || 0)).length);
      }
    });
    var leftNeeded = Math.round(maxLabelLen * 6.9 + 20);
    var left = Math.max(72, Math.min(leftNeeded, Math.round(W * 0.56)));
    var labelChars = Math.max(6, Math.floor((left - 14) / 6.9));
    function fitLabel(text) {
      text = String(text);
      return text.length <= labelChars ? text : text.slice(0, labelChars - 1).trim() + "…";
    }
    var rightNeeded = Math.round(maxValueLen * 7.0 + 24);
    var right = Math.max(48, Math.min(rightNeeded, Math.round(W * 0.40)));
    var noteText = self.data.note || "Podmíněné hodnoty; meze nejsou přesné odhady.";
    function wrapText(text, maxChars) {
      var words = String(text).split(/\s+/), lines = [], cur = "";
      words.forEach(function (w) {
        var next = cur ? cur + " " + w : w;
        if (next.length <= maxChars || !cur) cur = next;
        else { lines.push(cur); cur = w; }
      });
      if (cur) lines.push(cur);
      return lines.length ? lines : [""];
    }
    var noteLines = wrapText(noteText, Math.max(20, Math.floor((W - 16) / 6.4)));
    var rowH = 32, top = 20;
    var H = top + rows.length * rowH + 22 + noteLines.length * 14;
    var span = hi - lo, plotW = Math.max(40, W - left - right);
    function x(v) { return left + (v - lo) * plotW / span; }
    function valueTextPos(xBase, text, insideBar) {
      var tw = String(text).length * 6.8;
      if (xBase + 4 + tw <= W - 2) return { x: xBase + 4, anchor: "start" };
      var tx = Math.max(left + 2, xBase - 4);
      if (tx - tw < 2) return { x: Math.min(W - 4, tw + 2), anchor: "start" };
      return { x: tx, anchor: "end" };
    }
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, class: "lvd-chart", width: "100%",
      role: "img", "aria-label": metric.label + "; přesné hodnoty jsou v tabulce pod grafem" }, this.figure, true);
    el("line", { x1: x(0), x2: x(0), y1: top - 8, y2: H - 26, stroke: "#888" }, svg, true);
    el("text", { x: 8, y: 14, "font-size": 13, "font-weight": 600, text: metric.label }, svg, true);
    rows.forEach(function (r, i) {
      var y = top + 6 + i * rowH;
      var label = (self.data.group_labels && self.data.group_labels[r.group]) || r.group;
      el("text", { x: left - 8, y: y + 16, "text-anchor": "end", "font-size": 12, text: fitLabel(label) }, svg, true);
      var v = r.value;
      if (v.value !== undefined && v.value !== null) {
        var x1 = Math.min(x(0), x(+v.value)), x2 = Math.max(x(0), x(+v.value));
        el("rect", { x: x1, y: y, width: Math.max(2, x2 - x1), height: 18, fill: "#1b64be", rx: 2 }, svg, true);
        var vt = fmt(+v.value, metric.digits || 0);
        var vp = valueTextPos(x2, vt, true);
        el("text", { x: vp.x, y: y + 13, "font-size": 12, "text-anchor": vp.anchor, text: vt }, svg, true);
      } else if (v.lower !== undefined && v.upper !== undefined && v.lower !== null && v.upper !== null) {
        var a = Math.min(x(+v.lower), x(+v.upper)), b = Math.max(x(+v.lower), x(+v.upper));
        el("rect", { x: a, y: y + 4, width: Math.max(3, b - a), height: 10, fill: "#1b64be",
          "fill-opacity": "0.35", stroke: "#1b64be", "stroke-width": 1.5 }, svg, true);
        var rt = fmt(+v.lower, metric.digits || 0) + "–" + fmt(+v.upper, metric.digits || 0);
        var rp = valueTextPos(b, rt, false);
        el("text", { x: rp.x, y: y + 13, "font-size": 12, "text-anchor": rp.anchor, text: rt }, svg, true);
      }
    });
    noteLines.forEach(function (line, i) {
      el("text", { x: 8, y: H - 6 - (noteLines.length - 1 - i) * 14, "font-size": 12, fill: "#555",
        text: line }, svg, true);
    });
    this.live.textContent = metric.label + ": " + rows.map(function (r) {
      var v = r.value;
      var text = v.value !== undefined && v.value !== null ? fmt(+v.value, metric.digits || 0) :
        (v.lower !== undefined && v.lower !== null ? fmt(+v.lower, 0) + "–" + fmt(+v.upper, 0) : "nedostupné");
      return r.group + " " + text;
    }).join(", ") + ".";
    this.message.textContent = "";
  };

  function start() {
    contents();
    Array.prototype.forEach.call(document.querySelectorAll(".lvd-explorer"), function (n) {
      try { new Explorer(n); } catch (err) { n.classList.add("has-error"); }
    });
    Array.prototype.forEach.call(document.querySelectorAll(".lvd-map"), function (n) {
      try { new AreaMap(n); } catch (err) { n.classList.add("has-error"); }
    });
    Array.prototype.forEach.call(document.querySelectorAll(".geo-map"), function (n) {
      try { new GeoMap(n); } catch (err) { n.classList.add("has-error"); }
    });
    Array.prototype.forEach.call(document.querySelectorAll(".lvd-profile"), function (n) {
      try { new ProfileChart(n); } catch (err) { n.classList.add("has-error"); }
    });
    scrollHints();
    // Tables built later (explorer value tables, map details) get hints when they appear.
    if (window.MutationObserver) {
      var pending = null;
      new MutationObserver(function () {
        clearTimeout(pending); pending = setTimeout(scrollHints, 50);
      }).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
