// Morceguinhos animados em SVG: John Bat (masculino) e Mary Bat (feminina).
const LEFT_WING = 'M104 82 C82 58 50 48 10 58 C24 70 22 84 16 96 C32 88 44 96 44 110 C56 98 68 102 74 116 C82 104 94 100 106 106 Z';
const LEFT_EAR = 'M104 70 L92 30 L116 60 Z';

// Espelha um path simples (só comandos absolutos M/C/L/Q/Z com pares x y) em torno de x = 120.
function mirror(d) {
  let isX = true;
  return d.replace(/-?\d+(\.\d+)?|[A-Za-z]/g, (t) => {
    if (/[A-Za-z]/.test(t)) { isX = true; return t; }
    const v = isX ? 240 - Number(t) : Number(t);
    isX = !isX;
    return String(v);
  });
}

const MOUTHS = {
  sereno: 'M110 110 Q120 117 130 110',
  feliz: 'M105 107 Q120 126 135 107',
  pensativo: 'M111 112 Q120 109 129 113',
  surpreso: 'M114 111 Q120 103 126 111 Q120 119 114 111',
  irritado: 'M109 115 Q120 108 131 115',
  furioso: 'M105 118 Q120 100 135 118',
};
const BROWS = {
  sereno: [0, 0, 0], feliz: [-8, 8, -4], pensativo: [-6, 10, 0], surpreso: [0, 0, -7],
  irritado: [18, -18, 1], furioso: [28, -28, 2],
};

export function moodFromAnger(raiva, fallback = 'sereno') {
  if (raiva >= 80) return 'furioso';
  if (raiva >= 45) return 'irritado';
  return fallback;
}

export function createBat(persona = 'john', { fly = true } = {}) {
  const mary = persona === 'mary';
  const body = mary ? '#4b2a66' : '#33264f';
  const wing = mary ? '#6b3a86' : '#4a3570';
  const belly = mary ? '#8f5fa8' : '#6d5896';
  const ns = 'http://www.w3.org/2000/svg';
  const wrap = document.createElement('div');
  wrap.className = fly ? 'bat-fly' : '';
  wrap.style.width = '100%';
  wrap.style.height = '100%';
  wrap.innerHTML = `
  <svg class="bat mood-sereno" viewBox="0 0 240 180" xmlns="${ns}" role="img" aria-label="${mary ? 'Mary Bat' : 'John Bat'}">
    <defs>
      <radialGradient id="g-${persona}-body" cx="45%" cy="35%" r="70%">
        <stop offset="0%" stop-color="${belly}"/><stop offset="100%" stop-color="${body}"/>
      </radialGradient>
    </defs>
    <g class="steam" fill="#cbd5e1">
      <circle cx="92" cy="40" r="5"/><circle cx="148" cy="40" r="5"/>
    </g>
    <path class="wing left" d="${LEFT_WING}" fill="${wing}" stroke="#1e1533" stroke-width="2"/>
    <path class="wing right" d="${mirror(LEFT_WING)}" fill="${wing}" stroke="#1e1533" stroke-width="2"/>
    <path d="${LEFT_EAR}" fill="${body}" stroke="#1e1533" stroke-width="2"/>
    <path d="${mirror(LEFT_EAR)}" fill="${body}" stroke="#1e1533" stroke-width="2"/>
    <path d="M101 64 L96 42 L110 60 Z" fill="#f9a8d4" opacity=".55"/>
    <path d="${mirror('M101 64 L96 42 L110 60 Z')}" fill="#f9a8d4" opacity=".55"/>
    <ellipse cx="120" cy="98" rx="36" ry="40" fill="url(#g-${persona}-body)" stroke="#1e1533" stroke-width="2"/>
    <ellipse class="face-tint" cx="120" cy="96" rx="34" ry="36" fill="#ef4444"/>
    <ellipse cx="120" cy="120" rx="18" ry="14" fill="${belly}" opacity=".6"/>
    <!-- olhos -->
    <g>
      <ellipse cx="106" cy="90" rx="10" ry="11" fill="#fff"/>
      <ellipse cx="134" cy="90" rx="10" ry="11" fill="#fff"/>
      <circle class="pupil" cx="107" cy="91" r="5" fill="#1b1033"/>
      <circle class="pupil" cx="133" cy="91" r="5" fill="#1b1033"/>
      <circle cx="109" cy="88" r="1.8" fill="#fff"/><circle cx="135" cy="88" r="1.8" fill="#fff"/>
      <ellipse class="eye-lid" cx="106" cy="90" rx="11" ry="12" fill="${body}"/>
      <ellipse class="eye-lid" cx="134" cy="90" rx="11" ry="12" fill="${body}"/>
      ${mary ? `
      <path d="M96 84 l-5 -4 M97 88 l-6 -1 M144 84 l5 -4 M143 88 l6 -1" stroke="#1b1033" stroke-width="2" stroke-linecap="round"/>` : ''}
    </g>
    <rect class="brow left" x="96" y="73" width="18" height="4" rx="2" fill="#1b1033"/>
    <rect class="brow right" x="126" y="73" width="18" height="4" rx="2" fill="#1b1033"/>
    <ellipse class="cheek" cx="98" cy="106" rx="6" ry="3.5" fill="#f472b6" opacity="${mary ? '.55' : '0'}"/>
    <ellipse class="cheek" cx="142" cy="106" rx="6" ry="3.5" fill="#f472b6" opacity="${mary ? '.55' : '0'}"/>
    <!-- boca -->
    <ellipse class="mouth-open" cx="120" cy="113" rx="8" ry="7" fill="#7f1d1d"/>
    <path class="mouth" d="${MOUTHS.sereno}" fill="none" stroke="#1b1033" stroke-width="3" stroke-linecap="round"/>
    <path d="M113 110 L115.5 116 L118 110 Z M122 110 L124.5 116 L127 110 Z" fill="#fff"/>
    ${mary
      ? `<g transform="translate(140 60) rotate(18)">
           <path d="M0 0 L-16 -9 L-16 9 Z M0 0 L16 -9 L16 9 Z" fill="#ec4899" stroke="#9d174d" stroke-width="1.5"/>
           <circle r="4" fill="#f9a8d4" stroke="#9d174d" stroke-width="1.5"/></g>`
      : `<g transform="translate(120 136)">
           <path d="M0 0 L-14 -8 L-14 8 Z M0 0 L14 -8 L14 8 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.5"/>
           <circle r="3.5" fill="#f87171" stroke="#7f1d1d" stroke-width="1.5"/></g>`}
    <path d="M110 137 l-3 8 M114 138 l0 8 M130 137 l3 8 M126 138 l0 8" stroke="#1e1533" stroke-width="2.5" stroke-linecap="round"/>
    <g class="anger-mark" transform="translate(152 66)" stroke="#ef4444" stroke-width="3" stroke-linecap="round">
      <path d="M-6 -2 q4 2 0 -6 M6 -2 q-4 2 0 -6 M-6 2 q4 -2 0 6 M6 2 q-4 -2 0 6" fill="none"/>
    </g>
  </svg>`;
  const svg = wrap.querySelector('svg');
  const mouth = svg.querySelector('.mouth');
  const [browL, browR] = svg.querySelectorAll('.brow');
  let current = 'sereno';

  function setMood(mood) {
    if (!MOUTHS[mood]) mood = 'sereno';
    current = mood;
    svg.classList.remove(...Object.keys(MOUTHS).map((m) => 'mood-' + m));
    svg.classList.add('mood-' + mood);
    mouth.setAttribute('d', MOUTHS[mood]);
    const [l, r, y] = BROWS[mood];
    browL.style.transform = `translateY(${y}px) rotate(${l}deg)`;
    browR.style.transform = `translateY(${y}px) rotate(${r}deg)`;
    wrap.classList.toggle('shake', mood === 'furioso');
  }
  function talk(on) { svg.classList.toggle('talking', !!on); }
  // Os olhos acompanham levemente o cursor
  function look(dx, dy) {
    svg.querySelectorAll('.pupil').forEach((p, i) => {
      const cx = i === 0 ? 107 : 133;
      p.setAttribute('cx', cx + Math.max(-3, Math.min(3, dx)));
      p.setAttribute('cy', 91 + Math.max(-3, Math.min(3, dy)));
    });
  }
  return { el: wrap, svg, setMood, talk, look, get mood() { return current; } };
}

/** Faz o morcego seguir o mouse com o olhar. */
export function followCursor(bat) {
  window.addEventListener('pointermove', (e) => {
    const r = bat.svg.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / 60;
    const dy = (e.clientY - (r.top + r.height / 2)) / 60;
    bat.look(dx, dy);
  });
}

// ===================== Tempestade =====================
let stormEl = null;
let stormTimer = null;
let audioCtx = null;

function ensureStorm() {
  if (stormEl) return stormEl;
  stormEl = document.createElement('div');
  stormEl.className = 'storm';
  stormEl.setAttribute('aria-hidden', 'true');
  stormEl.innerHTML = `<div class="darken"></div><div class="clouds"></div><div class="rain"></div>
    <svg class="bolt" viewBox="0 0 120 600" preserveAspectRatio="none"><path d="M70 0 L52 120 L66 122 L38 250 L56 252 L22 400 L40 402 L8 600 L62 380 L44 378 L80 230 L62 228 L92 100 L76 98 L90 0 Z M56 252 L96 330 L70 300 Z M40 402 L84 470 L58 440 Z"/></svg>
    <svg class="bolt b2" viewBox="0 0 120 600" preserveAspectRatio="none"><path d="M60 0 L44 140 L60 142 L30 300 L50 302 L14 600 L70 280 L52 278 L78 120 L62 118 L76 0 Z M50 302 L92 380 L66 350 Z"/></svg>
    <div class="flash"></div>`;
  document.body.appendChild(stormEl);
  return stormEl;
}

function thunder(intensity = 1) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const len = audioCtx.sampleRate * 2.5;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // ruído marrom = ronco grave
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      data[i] = last * 3.5;
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;
    const gain = audioCtx.createGain();
    const t = audioCtx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.9 * intensity, t + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
    src.connect(filter).connect(gain).connect(audioCtx.destination);
    src.start();
  } catch { /* sem áudio, sem problema */ }
}

export function strike(intensity = 1) {
  const s = ensureStorm();
  const flash = s.querySelector('.flash');
  // Dois raios, um de cada lado da tela, atravessando de cima a baixo.
  const [b1, b2] = s.querySelectorAll('.bolt');
  const esq = Math.random() < 0.5;
  b1.style.left = (esq ? 2 + Math.random() * 22 : 62 + Math.random() * 26) + 'vw';
  b1.style.transform = `rotate(${Math.random() * 14 - 7}deg)`;
  b2.style.left = (esq ? 64 + Math.random() * 24 : 4 + Math.random() * 20) + 'vw';
  b2.style.transform = `rotate(${Math.random() * 14 - 7}deg) scaleX(${Math.random() < .5 ? -1 : 1})`;
  const dois = Math.random() < 0.7;
  flash.classList.remove('go'); b1.classList.remove('go'); b2.classList.remove('go');
  void flash.offsetWidth;
  flash.classList.add('go'); b1.classList.add('go');
  if (dois) setTimeout(() => b2.classList.add('go'), 90);
  setTimeout(() => thunder(intensity), 150 + Math.random() * 500);
}

/** Liga/desliga a tempestade. intensity 0..1 controla a frequência dos raios. */
export function setStorm(on, intensity = 1) {
  const s = ensureStorm();
  s.classList.toggle('on', on);
  clearTimeout(stormTimer);
  if (!on) return;
  const loop = () => {
    strike(intensity);
    stormTimer = setTimeout(loop, (2600 - 1600 * intensity) + Math.random() * 2500);
  };
  stormTimer = setTimeout(loop, 400);
}
