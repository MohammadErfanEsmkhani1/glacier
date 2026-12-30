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

  // Remove the GitHub project prefix first, then normalize the Persian route.
  var routePath = window.location.pathname;
  var basePathMeta = document.querySelector('meta[name="glacier-base-path"]');
  var basePath = basePathMeta ? basePathMeta.content.replace(/\/+$/, "") : "";
  if (basePath && (routePath === basePath || routePath.indexOf(basePath + "/") === 0)) {
    routePath = routePath.slice(basePath.length) || "/";
  }
  routePath = routePath
    .replace(/^\/fa(?=\/|$)/, "")
    .replace(/\/+$/, "") || "/";

  if (routePath === "/" || routePath === "/categories") {
    // Both routes use the same React history-refresh flow as the homepage.
    window.__glacierHistoryReloadPending = true;
    window.dispatchEvent(new Event("glacier:history-refresh"));
  }
});
