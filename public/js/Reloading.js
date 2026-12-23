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

  if (routePath === "/" || routePath === "/categories") {
    // Both routes use the same React history-refresh flow as the homepage.
    window.__glacierHistoryReloadPending = true;
    window.dispatchEvent(new Event("glacier:history-refresh"));
  }
});
