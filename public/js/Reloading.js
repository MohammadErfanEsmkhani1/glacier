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

  if (historyTraversal && window.location.pathname === "/") {
    // React listens for this signal and remounts only the Visit section.
    // No document reload is performed here.
    window.__glacierVisitReloadPending = true;
    window.dispatchEvent(new Event("glacier:history-refresh"));
  }
});
