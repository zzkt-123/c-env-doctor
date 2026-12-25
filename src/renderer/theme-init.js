(function () {
  const allowed = ['light', 'midnight', 'obsidian', 'graphite'];
  let theme = 'midnight';
  try {
    const saved = localStorage.getItem('ic-theme');
    if (saved && allowed.includes(saved)) theme = saved;
  } catch (_e) {
    /* ignore */
  }
  document.documentElement.dataset.theme = theme;
})();
