// Sets the theme before first paint. A file, not an inline script: the CSP allows only 'self'.
(function () {
  // The names older versions saved on this device keep working.
  var SAVED = new Map([['light', 'light'], ['blueprint', 'light'], ['dark', 'dark'], ['cyber-lab', 'dark'], ['terminal', 'dark']]);
  var device = window.matchMedia('(prefers-color-scheme: dark)');

  function applyTheme() {
    var saved;
    try {
      saved = SAVED.get(JSON.parse(localStorage.getItem('learning_hub_prefs')).theme);
    } catch (err) {
      // Nothing saved, unreadable, or storage blocked: follow the device.
    }
    document.documentElement.setAttribute('data-theme', saved || (device.matches ? 'dark' : 'light'));
  }

  applyTheme();
  device.addEventListener('change', applyTheme);
})();
