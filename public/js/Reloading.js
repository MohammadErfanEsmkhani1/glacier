window.addEventListener("pageshow", function (event) {
  var historyTraversal = event.persisted ||
    (typeof window.performance != "undefined" &&
      window.performance.navigation.type === 2);

  if (historyTraversal) {
    window.__glacierVisitReloadPending = true;
    window.__glacierHistoryRestorePending = true;
    window.dispatchEvent(new Event("glacier:history-refresh"));
  }
});
