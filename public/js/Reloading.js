/*
 * Glacier history restoration bridge.
 * jQuery is served locally by /js/jquery.min.js before this file.
 *
 * The React app owns the Visit section's DOM, so this script signals React
 * to refresh its shared data store instead of replacing that DOM with .load().
 */
(function ($) {
  'use strict';

  if (!$) {
    console.error('Glacier history refresh: local jQuery did not load.');
    return;
  }

  function dispatchHistoryRefresh() {
    window.dispatchEvent(new CustomEvent('glacier:history-refresh'));
  }

  function isHistoryTraversal(event) {
    var nativeEvent = event.originalEvent || event;
    var navigationEntry = window.performance &&
      typeof window.performance.getEntriesByType === 'function'
      ? window.performance.getEntriesByType('navigation')[0]
      : null;
    var legacyNavigation = window.performance && window.performance.navigation;

    return Boolean(
      nativeEvent.persisted ||
      (navigationEntry && navigationEntry.type === 'back_forward') ||
      (legacyNavigation && legacyNavigation.type === 2)
    );
  }

  $(window).on('pageshow.glacierHistoryRefresh', function (event) {
    if (isHistoryTraversal(event)) dispatchHistoryRefresh();
  });

  // Also cover same-document browser history navigation handled by React.
  $(window).on('popstate.glacierHistoryRefresh', dispatchHistoryRefresh);
})(window.jQuery);
