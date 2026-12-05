/*
 * Runs before the page paints (a plain same-origin script: the CSP forbids inline scripts).
 * It tells the splash in index.html which version to show:
 *   full  - the first visit in this browser (or ?intro in the address): the animated intro
 *   quick - every later visit, and the admin console: only a cream ground until the app is ready
 * React (src/components/LoadingScreen.tsx) dismisses the splash; the timer below is only a
 * safety net for a crash or a failed bundle, so the splash can never trap the page.
 */
(function () {
  var root = document.documentElement;
  var seen = false;
  try {
    seen = window.localStorage.getItem('ccis_intro_seen') === '1';
  } catch (error) {
    seen = false;
  }
  var forced = /[?&]intro(=|&|$)/.test(window.location.search);
  var admin = window.location.pathname.toLowerCase().indexOf('/admin') === 0;

  root.setAttribute('data-intro', (forced || !seen) && !admin ? 'full' : 'quick');
  root.setAttribute('data-booting', '');

  function release() {
    var splash = document.getElementById('boot-splash');
    if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
    root.removeAttribute('data-booting');
  }

  window.addEventListener('load', function () {
    window.setTimeout(release, 6000);
  });
})();
