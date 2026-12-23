// SPDX-License-Identifier: AGPL-3.0-only
// Household-profile slider for the housing-requirement page. Every profile's key number,
// explanation and chart are already in the page as validated values; this only shows
// the selected profile. Without JavaScript the published profile and the exact table of
// all profiles remain available.
(function () {
  document.querySelectorAll("[data-hp]").forEach(function (root) {
    var controls = root.querySelector(".hp-controls");
    var range = root.querySelector('input[type="range"]');
    var status = root.querySelector(".hp-status");
    var blocks = root.querySelectorAll(".hp-profile");
    if (!controls || !range || !blocks.length) return;
    controls.hidden = false;
    function show(step) {
      var label = "";
      blocks.forEach(function (block) {
        var selected = block.getAttribute("data-step") === String(step);
        block.hidden = !selected;
        if (selected) label = block.getAttribute("data-label") || "";
      });
      range.setAttribute("aria-valuetext", label);
      if (status) {
        status.textContent =
          "Profil " + (Number(step) + 1) + " z " + blocks.length + ": " + label;
      }
    }
    range.addEventListener("input", function () {
      show(range.value);
    });
    show(range.value);
  });
})();
