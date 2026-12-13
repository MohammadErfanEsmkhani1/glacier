// Source - https://stackoverflow.com/a/43043658
// Posted by Lyonya Vasilev, modified by community. See post 'Timeline' for change history
// Retrieved 2026-12-13, License - CC BY-SA 4.0

window.addEventListener( "pageshow", function ( event ) {
  var historyTraversal = event.persisted || 
                         ( typeof window.performance != "undefined" && 
                              window.performance.navigation.type === 2 );
  if ( historyTraversal ) {
    // Handle page restore.
    window.location.reload();
  }
});