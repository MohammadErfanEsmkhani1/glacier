window.addEventListener("pageshow", function (event) {
  var historyTraversal = event.persisted ||
    (typeof window.performance != "undefined" &&
      window.performance.navigation.type === 2);

  if (historyTraversal) {
    var navigationType = window.performance && window.performance.navigation
      ? window.performance.navigation.type
      : "unavailable";

    alert(
      "[Glacier debug 1] Reloading.js detected Back/Forward. " +
      "persisted=" + event.persisted +
      ", navigationType=" + navigationType +
      ", path=" + window.location.pathname +
      ". Sending Visit refresh request."
    );

    // Defer this request until React has mounted, if necessary.
    window.__glacierVisitReloadPending = true;
    window.dispatchEvent(new Event("glacier:history-refresh"));
  }
});
