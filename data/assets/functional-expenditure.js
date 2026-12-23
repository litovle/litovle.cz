// SPDX-License-Identifier: AGPL-3.0-only
// Year selector for expenditure by service function. Every year's chart and exact
// table are already in the page; this only shows the selected year. Without
// JavaScript the latest year and the all-years table remain available.
(function () {
  document.querySelectorAll("[data-fx]").forEach(function (root) {
    var controls = root.querySelector(".fx-controls");
    var select = root.querySelector("select[data-fx-year]");
    var status = root.querySelector(".fx-status");
    var blocks = root.querySelectorAll(".fx-year");
    if (!controls || !select || !blocks.length) return;
    controls.hidden = false;
    function show(year) {
      blocks.forEach(function (block) {
        block.hidden = block.getAttribute("data-year") !== year;
      });
      if (status) {
        status.textContent =
          "Zobrazen rok " + year + " z " + blocks.length + " dostupných let.";
      }
    }
    select.addEventListener("change", function () {
      show(select.value);
    });
    show(select.value);
  });
})();
