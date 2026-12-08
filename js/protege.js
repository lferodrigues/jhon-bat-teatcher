// Dificulta copiar e inspecionar o site: bloqueia o botão direito e os atalhos das ferramentas do navegador.
// Isso só atrapalha curiosos: quem souber mexer ainda consegue ver o código. As chaves ficam no servidor.
(() => {
  const campo = (el) => el && el.closest && el.closest('input, textarea, [contenteditable="true"]');
  document.addEventListener('contextmenu', (e) => { if (!campo(e.target)) e.preventDefault(); });
  document.addEventListener('dragstart', (e) => { if (e.target && e.target.tagName === 'IMG') e.preventDefault(); });
  document.addEventListener('keydown', (e) => {
    const k = (e.key || '').toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    const bloqueia =
      e.key === 'F12' ||
      (ctrl && e.shiftKey && ['i', 'j', 'c', 'k'].includes(k)) || // ferramentas de desenvolvedor / console / inspecionar
      (e.metaKey && e.altKey && ['i', 'j', 'c', 'u'].includes(k)) || // atalhos do Mac (Cmd+Option)
      (ctrl && !e.shiftKey && k === 'u') || // ver código-fonte
      (ctrl && !e.shiftKey && k === 's'); // salvar página
    if (bloqueia) { e.preventDefault(); e.stopPropagation(); }
  }, true);
})();
