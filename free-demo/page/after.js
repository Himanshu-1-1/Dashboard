/* Small things that stand between the page and the shell it borrows. */
(() => {
  'use strict';
  const { h, btn } = window.FD_UI;
  document.body.append(h('div', 'fd-fab', btn('cc-ask-open', 'Make it yours', () => window.FD_PANEL.open())));
  /* on a phone Ask AI stands in the menu, where the shell looks for a button of this kind */
  window.addEventListener('load', () => { const a = document.querySelector('[data-more="ask"]'); if (a) { const n = a.cloneNode(true); n.hidden = false; n.addEventListener('click', () => { window.CC_NAV.close(); window.FD_UI.openAsk(); }); a.replaceWith(n); n.dataset.more = 'askai'; } });
})();
