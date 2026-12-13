window.addEventListener("pageshow", function (event) {
  var historyTraversal = event.persisted ||
    (typeof window.performance != "undefined" &&
      window.performance.navigation.type === 2);

  if (historyTraversal) {
    // Preserve the request if React's lazy HomePage has not mounted yet.
    window.__glacierVisitReloadPending = true;
    window.dispatchEvent(new Event("glacier:history-refresh"));
  }
});
