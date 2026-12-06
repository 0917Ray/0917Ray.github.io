(function () {
  var root = document.documentElement;
  var buttons = document.querySelectorAll('[data-theme-choice]');

  function setTheme(theme) {
    var normalized = theme === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', normalized);
    try {
      localStorage.setItem('theme', normalized);
      localStorage.setItem('ray-theme-mode', normalized);
    } catch (e) {}
    Array.prototype.forEach.call(buttons, function (button) {
      button.classList.toggle('is-active', button.getAttribute('data-theme-choice') === normalized);
    });
  }

  Array.prototype.forEach.call(buttons, function (button) {
    button.addEventListener('click', function () {
      setTheme(button.getAttribute('data-theme-choice'));
    });
  });

  window.addEventListener('storage', function (e) {
    if ((e.key === 'theme' || e.key === 'ray-theme-mode') && (e.newValue === 'dark' || e.newValue === 'light')) {
      setTheme(e.newValue);
    }
  });

  setTheme(root.getAttribute('data-theme') || 'light');
})();
