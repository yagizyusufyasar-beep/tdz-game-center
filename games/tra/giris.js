(() => {
  'use strict';
  // Yaş/trafik kuralları kapısı kaldırıldı: oyun doğrudan yüklenmeye başlar.
  const id = s => document.getElementById(s);
  const ui = id('tra'), template = id('oyun');
  const lite = !id('canvas');
  document.documentElement.lang = 'tr';
  async function start() {
    if (!template || !template.isConnected) return;
    template.remove();
    if (lite) {
      ui.remove();
    } else {
      ui.dataset.view = 'load';
      const screen = id('screen');
      if (screen) screen.hidden = false;
      const foot = id('foot');
      if (foot) foot.hidden = false;
    }
    for (const node of document.body.children) node.inert = false;
    // Parser-created scripts inside a template do not run. Recreate them
    // sequentially so the UE gate, menu and loader see the same globals.
    const scripts = Array.from(template.content.querySelectorAll('script'));
    for (const script of scripts) script.remove();
    document.body.append(template.content);
    for (const source of scripts) {
      const script = document.createElement('script');
      for (const a of source.attributes) script.setAttribute(a.name, a.value);
      script.textContent = source.textContent;
      const done = script.src && new Promise(resolve => {
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
      });
      document.body.append(script);
      if (done && !await done) {
        if (id('phase')) id('phase').textContent = 'Oyun başlatılamadı. Sayfayı yenile.';
        break;
      }
    }
  }
  start();
})();
