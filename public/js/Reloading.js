window.addEventListener("pageshow", function (event) {
  var historyTraversal = event.persisted ||
    (typeof window.performance != "undefined" &&
      window.performance.navigation.type === 2);

  if (historyTraversal) {
    // Ask React to reload only the Visit section.
    window.dispatchEvent(new Event("glacier:history-refresh"));
  }
});
