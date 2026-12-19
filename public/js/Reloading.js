window.addEventListener("pageshow", function (event) {
  var navigationType = "navigate";

  if (typeof window.performance !== "undefined") {
    var navigationEntries = window.performance.getEntriesByType
      ? window.performance.getEntriesByType("navigation")
      : [];
    if (navigationEntries && navigationEntries.length > 0) {
      navigationType = navigationEntries[0].type;
    } else if (window.performance.navigation) {
      navigationType = window.performance.navigation.type === 2
        ? "back_forward"
        : "navigate";
    }
  }

  var historyTraversal = event.persisted || navigationType === "back_forward";
  if (!historyTraversal) return;

  // Normalize the optional Persian route prefix so both locales follow the
  // same history-restoration path.
  var routePath = window.location.pathname
    .replace(/^\/fa(?=\/|$)/, "")
    .replace(/\/+$/, "") || "/";

  if (routePath === "/") {
    // React waits for the homepage preloader, then remounts only the Visit section.
    // No document reload is performed here.
    window.__glacierVisitReloadPending = true;
    window.dispatchEvent(new Event("glacier:history-refresh"));
  }

  if (routePath === "/categories") {
    // The category page can be restored from bfcache with stale favourite state.
    // Ask React to refresh the shared personal-list snapshot without a full reload.
    window.__glacierCategoryReloadPending = true;
    window.dispatchEvent(new Event("glacier:category-history-refresh"));
  }
});
