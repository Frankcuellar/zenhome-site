/* ZenHome · menú móvil. La medición de contacto va aparte, en cada página. */
(function () {
  var b = document.querySelector('.cab__menu'), n = document.getElementById('menu');
  if (!b || !n) return;
  function poner(v) { n.classList.toggle('abierto', v); b.setAttribute('aria-expanded', v); b.setAttribute('aria-label', v ? 'Cerrar menú' : 'Abrir menú'); }
  b.addEventListener('click', function () { poner(!n.classList.contains('abierto')); });
  n.addEventListener('click', function (e) { if (e.target.closest('a')) poner(false); });
  document.addEventListener('click', function (e) { if (!e.target.closest('.cab')) poner(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && n.classList.contains('abierto')) { poner(false); b.focus(); } });
})();
