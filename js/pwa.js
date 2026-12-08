// App instalável (PWA) + pop-up do Jhon Bat avisando que dá para instalar.
// O pop-up aparece toda vez que o sistema é aberto pelo navegador (uma vez por visita), nunca no app instalado.
import { createBat } from './bat.js';

const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('PWA', e)));
}

let promptEvt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  promptEvt = e;
  document.querySelector('.pwa-pop .pwa-install')?.removeAttribute('hidden');
  document.querySelector('.pwa-pop .pwa-how')?.setAttribute('hidden', '');
});
window.addEventListener('appinstalled', () => { fechar(); localStorage.setItem('jb_pwa_instalado', '1'); });

const ua = navigator.userAgent;
const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const safariMac = !ios && /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(ua);
const firefox = /firefox|fxios/i.test(ua);

function comoInstalar() {
  if (ios) return 'No iPhone/iPad: toque em <b>Compartilhar</b> <span class="pwa-ico">⬆️</span> na barra do Safari e depois em <b>Adicionar à Tela de Início</b>.';
  if (safariMac) return 'No Safari do Mac: menu <b>Arquivo</b> → <b>Adicionar ao Dock</b>.';
  if (firefox) return 'No Firefox: abra o menu <b>⋮</b> e toque em <b>Instalar</b> ou <b>Adicionar à tela inicial</b>.';
  return 'Abra o menu <b>⋮</b> do navegador e escolha <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>). No computador, também dá pelo ícone <b>⊕</b> na barra de endereço.';
}

function fechar() {
  const el = document.querySelector('.pwa-pop');
  if (!el) return;
  el.classList.remove('show');
  setTimeout(() => el.remove(), 300);
}

function mostrar() {
  if (standalone() || document.querySelector('.pwa-pop')) return;
  if (document.body.classList.contains('in-call')) return; // não atrapalha uma aula em andamento
  const el = document.createElement('div');
  el.className = 'pwa-pop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'pwa-title');
  el.innerHTML = `
    <div class="pwa-card">
      <button class="pwa-x" type="button" aria-label="Fechar">✕</button>
      <div class="pwa-bat"></div>
      <h3 id="pwa-title">Tem Jhon Bat de app! 📲</h3>
      <p>Instale o aplicativo e abra suas aulas direto da tela do celular ou do computador, em tela cheia e sem procurar no navegador.</p>
      <button class="btn pwa-install" type="button" ${promptEvt ? '' : 'hidden'}>Instalar o app</button>
      <p class="pwa-how" ${promptEvt ? 'hidden' : ''}>${comoInstalar()}</p>
      <button class="btn ghost small pwa-later" type="button">Agora não</button>
    </div>`;
  document.body.appendChild(el);
  const bat = createBat(Math.random() < 0.5 ? 'john' : 'mary', { fly: true });
  el.querySelector('.pwa-bat').appendChild(bat.el);
  bat.setMood?.('feliz');
  el.querySelector('.pwa-x').onclick = fechar;
  el.querySelector('.pwa-later').onclick = fechar;
  el.addEventListener('click', (e) => { if (e.target === el) fechar(); });
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { fechar(); document.removeEventListener('keydown', esc); } });
  el.querySelector('.pwa-install').onclick = async () => {
    if (!promptEvt) return;
    promptEvt.prompt();
    const { outcome } = await promptEvt.userChoice.catch(() => ({}));
    promptEvt = null;
    if (outcome === 'accepted') fechar();
  };
  requestAnimationFrame(() => el.classList.add('show'));
}

// Toda vez que abrir pelo navegador: uma vez por visita (não a cada troca de página).
if (!standalone() && !sessionStorage.getItem('jb_pwa_pop')) {
  sessionStorage.setItem('jb_pwa_pop', '1');
  setTimeout(mostrar, 1500);
}
