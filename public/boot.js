// Runs before anything is drawn. Without WebGL 2, or if the moon fails to rise, people get the plain version.
(function () {
  var root = document.documentElement, ok = false;
  try { ok = !!document.createElement('canvas').getContext('webgl2'); } catch (e) { ok = false; }
  if (!ok) return;
  root.classList.add('js');
  var plain = function () { if (!root.classList.contains('ready')) root.classList.remove('js'); };
  addEventListener('error', plain); addEventListener('unhandledrejection', plain); setTimeout(plain, 15000);
})();
