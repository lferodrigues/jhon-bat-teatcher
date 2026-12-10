import {
  auth, onAuthStateChanged, signOut, loadProfile, saveProfile, loadAllProgress, saveProgress, saveInterests, authErrorPt,
  hojeKey, loadUsoHoje, saveUsoHoje, marcaOnline, setPagina, ADMIN_EMAIL,
} from './firebase.js';
import { LANGUAGES, LEVELS, HUMORES, levelIndex, idade, flagImg } from './curriculum.js';
import { createBat, followCursor, moodFromAnger, setStorm, strike } from './bat.js';
import { speakSegments, stopSpeaking, Recorder, blobToBase64, splitText, SpeechListener, geminiOn, geminiMotivo } from './voice.js';
import { status as voiceStatus, prefetch as prefetchVoice } from './piper-voice.js';
import { mountProfileFields } from './profile-form.js';

const $ = (s) => document.querySelector(s);
const TOTAL_LESSONS = LEVELS.reduce((n, l) => n + l.licoes.length, 0);

const state = {
  user: null,
  profile: null,
  progress: {},
  lang: null,
  busy: false,
  muted: false,
  lastSegments: [],
  errosSeguidos: 0,
  mode: 'aula', // 'entrevista' (conhecer o aluno) ou 'aula'
  interviewHist: [],
};
let classBat = null;
let dashBat = null;
const recorder = new Recorder();
const listener = new SpeechListener();
let useWebSpeech = SpeechListener.supported() && localStorage.getItem('jb-webspeech') !== '0';
const isListening = () => recorder.recording || listener.active;
function stopListeningNow() {
  call.speechId++;
  listener.abort();
  listener.abort();
  if (recorder.recording) recorder.stop();
  call.listening = false;
}

// Frase que o professor pediu para o aluno falar no último turno.
function ultimaFraseAlvo(recentes = []) {
  for (let i = recentes.length - 1; i >= 0; i--) {
    if (recentes[i].role !== 'assistant') continue;
    try { return JSON.parse(recentes[i].content).frase_alvo || ''; } catch { return ''; }
  }
  return '';
}

// ---------- Navegação ----------
function show(id) {
  ['dashboard', 'settings', 'classroom', 'loading', 'voice-loader'].forEach((s) => $('#' + s).classList.toggle('hidden', s !== id));
  document.body.classList.toggle('in-call', id === 'classroom');
  if (id !== 'classroom') { stopSpeaking(); setStorm(false); endCall(); }
}

function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}

function defaultProgress() {
  return { nivel: 'A1', licao: 0, acertos: 0, erros: 0, raiva: 0, notas: '', recentes: [], licoesConcluidas: 0 };
}
function prog(lang) {
  const p = { ...defaultProgress(), ...(state.progress[lang] || {}) };
  if (!Array.isArray(p.recentes)) p.recentes = Object.values(p.recentes || {});
  return p;
}
function percent(p) {
  const li = levelIndex(p.nivel);
  const before = LEVELS.slice(0, li).reduce((n, l) => n + l.licoes.length, 0);
  return Math.round(((before + p.licao) / TOTAL_LESSONS) * 100);
}

// ---------- Tempo de aula por dia ----------
const uso = { seg: 0, dia: hojeKey(), salvo: 0 };
const limiteSeg = () => (Number(state.profile?.limiteMin) === 30 ? 30 : 15) * 60; // planos: 15 (padrão) ou 30 min por dia
function virouDia() {
  if (uso.dia !== hojeKey()) { uso.dia = hojeKey(); uso.seg = 0; uso.salvo = 0; }
}
const minTxt = (seg) => `${Math.floor(seg / 60)} min`;
function limiteTxt() { return `${limiteSeg() / 60} min`; }
function renderUso() {
  virouDia();
  const pct = Math.min(100, Math.round((uso.seg / limiteSeg()) * 100));
  const acabou = uso.seg >= limiteSeg();
  const resta = Math.max(0, limiteSeg() - uso.seg);
  $('#uso-txt').innerHTML = acabou
    ? `<strong>Seu tempo de aula de hoje acabou</strong> (${limiteTxt()}). O morcego te espera amanhã! 🦇💤`
    : `Hoje: <strong>${minTxt(uso.seg)}</strong> de ${limiteTxt()} · faltam ${Math.ceil(resta / 60)} min`;
  $('#uso-bar').style.width = pct + '%';
  $('#uso-card').classList.toggle('acabou', acabou);
  $('#pm-uso-txt').textContent = `${minTxt(uso.seg)} / ${limiteTxt()}`;
  $('#pm-uso-bar').style.width = pct + '%';
}
async function salvaUso(force = false) {
  if (!state.user || (!force && uso.seg === uso.salvo)) return;
  const v = uso.seg;
  try { await saveUsoHoje(state.user.uid, v, uso.dia); uso.salvo = v; } catch (e) { console.warn('uso', e); }
}
function limiteAtingido() {
  clearInterval(call.usoTimer);
  call.usoTimer = null;
  salvaUso(true);
  stopSpeaking();
  toast(`⏱️ Acabou o seu tempo de aula de hoje (${limiteTxt()}). Até amanhã! 🦇`);
  renderDashboard();
}
// Faltando 2 minutos, o professor avisa que a aula está acabando, que o progresso fica salvo e que amanhã continua.
let despedidaDia = '';
function despedidaTick() {
  const resta = limiteSeg() - uso.seg;
  if (!call.timer || resta > 120 || resta < 20 || despedidaDia === uso.dia) return;
  // espera o professor terminar de falar e a IA terminar de responder
  if (state.busy || document.body.classList.contains('speaking')) return;
  despedidaDia = uso.dia;
  if (isListening()) stopListeningNow();
  send('__DESPEDIDA__');
}
function contaUso() {
  clearInterval(call.usoTimer);
  call.usoTimer = setInterval(() => {
    virouDia();
    if (document.visibilityState !== 'visible') return;
    uso.seg++;
    if (uso.seg % 15 === 0) salvaUso();
    despedidaTick();
    if (uso.seg >= limiteSeg()) limiteAtingido();
  }, 1000);
}
window.addEventListener('pagehide', () => salvaUso());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') salvaUso(); });

// ---------- Menu do perfil (canto superior esquerdo) ----------
function fechaMenu() { $('#profile-menu').classList.add('hidden'); $('#btn-profile').setAttribute('aria-expanded', 'false'); }
$('#btn-profile').addEventListener('click', (e) => {
  e.stopPropagation();
  const abrir = $('#profile-menu').classList.contains('hidden');
  if (abrir) { renderUso(); $('#profile-menu').classList.remove('hidden'); $('#btn-profile').setAttribute('aria-expanded', 'true'); } else fechaMenu();
});
document.addEventListener('click', (e) => { if (!e.target.closest('.profile-wrap')) fechaMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechaMenu(); });

// ---------- Painel ----------
function renderDashboard() {
  const persona = state.profile.persona;
  $('#hello').textContent = `Olá, ${state.profile.nome}! 🦇`;
  $('#who').textContent = `${state.profile.nome} ${state.profile.sobrenome}`;
  $('#who-email').textContent = state.profile.email || state.user?.email || '';
  $('#avatar-ini').textContent = `${state.profile.nome?.[0] || ''}${state.profile.sobrenome?.[0] || ''}`.toUpperCase() || '🦇';
  renderUso();
  if (!dashBat || dashBat.persona !== persona) {
    $('#dash-bat').innerHTML = '';
    dashBat = createBat(persona);
    dashBat.persona = persona;
    $('#dash-bat').appendChild(dashBat.el);
    dashBat.setMood('feliz');
    followCursor(dashBat);
  }
  const grid = $('#lang-grid');
  grid.innerHTML = '';
  const chosen = Object.values(state.profile.idiomas || {}).filter((c) => LANGUAGES[c]);
  if (!chosen.length) {
    grid.innerHTML = `<div class="card"><h3>Escolha seus idiomas</h3><p class="muted">Você pode estudar até 2 dos 8 idiomas. Escolha no seu perfil para começar.</p><button class="btn small" id="pick-langs">Escolher idiomas</button></div>`;
    $('#pick-langs').addEventListener('click', () => $('#btn-settings').click());
  }
  for (const code of chosen) {
    const L = LANGUAGES[code];
    const p = prog(code);
    const started = !!state.progress[code]?.interesses;
    const lvl = LEVELS[levelIndex(p.nivel)];
    const card = document.createElement('div');
    card.className = 'card lang-card';
    card.innerHTML = `
      <div class="top"><span class="f">${flagImg(code)}</span><div><h3 style="margin:0">${L.nome}</h3><div class="muted" style="font-size:.85rem">${L.nativo}</div></div></div>
      <div class="progress"><div style="width:${percent(p)}%"></div></div>
      <div class="muted" style="font-size:.85rem">${started ? `${lvl.id} · ${lvl.nome} · lição ${p.licao + 1}/${lvl.licoes.length}` : 'Primeiro o professor quer te conhecer 🦇'}</div>
      <div class="actions">
        <button class="btn small go">${started ? 'Continuar ▶' : 'Começar ▶'}</button>
      </div>`;
    card.querySelector('.go').addEventListener('click', () => openClass(code));
    grid.appendChild(card);
  }
  show('dashboard');
  // As vozes de cada idioma só são baixadas quando o aluno abre a aula daquele idioma.
}

// ---------- Configurações ----------
let settingsForm = null;
$('#btn-settings').addEventListener('click', () => {
  fechaMenu();
  settingsForm = mountProfileFields($('#settings-fields'), state.profile);
  show('settings');
});
$('#settings-back').addEventListener('click', renderDashboard);
$('#settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const m = e.target.querySelector('.msg');
  const problem = settingsForm.validate();
  if (problem) { m.textContent = problem; m.className = 'msg error'; return; }
  try {
    const data = { ...settingsForm.values(), email: state.user.email || state.profile.email || '' };
    await saveProfile(state.user.uid, data);
    state.profile = { ...state.profile, ...data };
    toast('Perfil salvo!');
    renderDashboard();
  } catch (err) {
    m.textContent = authErrorPt(err); m.className = 'msg error';
  }
});
$('#btn-logout').addEventListener('click', async () => { await signOut(auth); location.replace('/'); });

// ---------- Sala de aula ----------
function teacherName() { return state.profile.persona === 'mary' ? 'Mary Bat' : 'John Bat'; }

function updateHeader() {
  const p = prog(state.lang);
  const L = LANGUAGES[state.lang];
  if (state.mode === 'teste') {
    const t = p.teste || { n: 0, erros: 0 };
    $('#lesson-title').innerHTML = `${flagImg(state.lang)} ${L.nome} · Teste de humor`;
    $('#lesson-sub').textContent = `Desafio ${Math.min(t.n + 1, 5)} de 5 · ${t.erros} erro(s). Vamos ver se você tira o professor do sério!`;
    $('#lesson-progress').style.width = `${(t.n / 5) * 100}%`;
    $('#stat-ok').textContent = p.acertos;
    $('#stat-bad').textContent = p.erros;
    return;
  }
  if (state.mode === 'entrevista') {
    $('#lesson-title').innerHTML = `${flagImg(state.lang)} ${L.nome} · Conhecendo você`;
    $('#lesson-sub').textContent = 'Responda por texto ou voz. Com isso o professor monta aulas do seu jeito.';
    $('#lesson-progress').style.width = '0%';
    return;
  }
  const lvl = LEVELS[levelIndex(p.nivel)];
  $('#lesson-title').innerHTML = `${flagImg(state.lang)} ${L.nome} · ${lvl.id} ${lvl.nome}`;
  $('#lesson-sub').textContent = `Lição ${p.licao + 1}/${lvl.licoes.length}: ${lvl.licoes[p.licao]}`;
  $('#lesson-progress').style.width = percent(p) + '%';
  $('#stat-ok').textContent = p.acertos;
  $('#stat-bad').textContent = p.erros;
}

function applyMood(raiva, expressao = 'sereno', resultado) {
  $('#anger-bar').style.width = raiva + '%';
  let mood = ['feliz', 'sereno', 'pensativo', 'surpreso', 'irritado', 'furioso'].includes(expressao) ? expressao : 'sereno';
  if (resultado === 'acerto' && raiva < 45) mood = 'feliz';
  mood = moodFromAnger(raiva, mood);
  // Humores calmos nunca chegam a "furioso"
  if (state.profile.humor <= 2 && (mood === 'furioso' || mood === 'irritado')) mood = 'pensativo';
  classBat.setMood(mood);
  setStorm(raiva >= 80, Math.min(1, (raiva - 70) / 30));
}

function addBubble(kind, html) {
  const b = document.createElement('div');
  b.className = `bubble ${kind}`;
  b.innerHTML = html;
  $('#log').appendChild(b);
  $('#log').scrollTop = $('#log').scrollHeight;
  return b;
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// O professor fala, não escreve: o texto fica escondido (legenda opcional).
state.showText = localStorage.getItem('jb-legenda') === '1';

function renderBot(data) {
  const html = data.falas.map((f) => (f.idioma === 'alvo' ? `<span class="alvo">${esc(f.texto)}</span>` : esc(f.texto))).join('\n');
  const fix = data.correcao ? `<span class="fix">✔ Forma correta: ${esc(data.correcao)}</span>` : '';
  const b = addBubble('bot voice', `
    <div class="voice-row"><button class="replay big" title="Ouvir de novo">🔊</button>
      <span class="voice-label">${esc(teacherName())} falou</span><span class="wave"><i></i><i></i><i></i><i></i><i></i></span>
      <button class="show-text" title="Mostrar o texto desta fala">📝</button></div>
    <div class="voice-text ${state.showText ? '' : 'hidden'}">${html}${fix}</div>`);
  b.querySelector('.replay').addEventListener('click', () => speak(data.falas));
  updatePhraseCard(data);
  $('#caption').innerHTML = html + fix;
  b.querySelector('.show-text').addEventListener('click', () => b.querySelector('.voice-text').classList.toggle('hidden'));
}

function applyLegendaButton() {
  $('#btn-legenda').classList.toggle('on', state.showText);
  $('#btn-legenda').title = state.showText ? 'Legenda ligada' : 'Legenda desligada';
  $('#caption').classList.toggle('hidden', !state.showText || !$('#caption').innerHTML);
}

// Cartão da frase: tradução, frase no idioma e pronúncia aproximada.
function updatePhraseCard(data) {
  const frase = data.frase_alvo || (data.falas || []).filter((f) => f.idioma === 'alvo').map((f) => f.texto).pop() || '';
  if (!frase) return;
  const L = LANGUAGES[state.lang];
  $('#pc-flag').innerHTML = `${flagImg(state.lang)} ${state.lang.toUpperCase()}`;
  $('#pc-pt').textContent = data.traducao || '';
  $('#pc-pt').classList.toggle('hidden', !data.traducao);
  const alvo = $('#pc-alvo');
  const changed = alvo.dataset.text !== frase;
  alvo.dataset.text = frase;
  alvo.innerHTML = marcaDestaque(frase, data.destaque);
  alvo.classList.remove('karaoke');
  if (changed) { const c = $('#phrase-card'); c.classList.remove('swap'); void c.offsetWidth; c.classList.add('swap'); }
  $('#pc-pron').textContent = data.pronuncia || '';
  $('#pc-pron').classList.toggle('hidden', !data.pronuncia);
  $('#phrase-card').classList.remove('hidden');
  state.lastPhrase = frase;
}

// Marca no cartão o trecho de pronúncia traiçoeira: riscado, com o som certo em cima.
function marcaDestaque(frase, d) {
  if (!d || !d.trecho) return esc(frase);
  const i = frase.toLowerCase().indexOf(d.trecho.toLowerCase());
  if (i < 0) return esc(frase);
  const t = frase.slice(i, i + d.trecho.length);
  const som = d.som ? `<span class="som">${esc(d.som)}</span>` : '';
  return `${esc(frase.slice(0, i))}<span class="hl">${som}<span class="risco">${esc(t)}</span></span>${esc(frase.slice(i + t.length))}`;
}

// Letreiro grande no topo (como legenda de vídeo): REPETE EM VOZ ALTA, SUA VEZ!, QUASE!...
let headlineTimer = null;
function setHeadline(text, kind = 'tip', ms = 0) {
  clearTimeout(headlineTimer);
  const el = $('#headline');
  el.textContent = text || '';
  el.className = `headline ${kind}`;
  if (text) { el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  if (ms) headlineTimer = setTimeout(() => setHeadline(call.tip, 'tip'), ms);
}
const ERROU = { 1: 'QUASE!', 2: 'QUASE!', 3: 'DE NOVO!', 4: 'ERROU, CRIATURA!', 5: 'QUE PORRA É ESSA?!' };
function headlineFor(data) {
  call.tip = data.chamada || (data.frase_alvo ? 'REPETE EM VOZ ALTA' : '');
  if (data.resultado === 'acerto') return setHeadline('ISSO! 🎉', 'good', 1800);
  if (data.resultado === 'parcial') return setHeadline('QUASE!', 'bad', 1800);
  if (data.resultado === 'erro') return setHeadline(ERROU[state.profile.humor] || 'QUASE!', 'bad', 2200);
  setHeadline(call.tip, 'tip');
}

// Modo "sua vez": fundo escurece, microfone aparece e a frase vai ficando verde enquanto você fala.
function yourTurn(on) {
  $('.call').classList.toggle('your-turn', on);
  const alvo = $('#pc-alvo');
  if (on) {
    call.fill = 0; call.lastT = performance.now();
    setHeadline('SUA VEZ!', 'turn');
    if (alvo.dataset.text) { alvo.textContent = alvo.dataset.text; alvo.classList.add('karaoke'); alvo.style.setProperty('--fill', '0%'); }
  } else {
    if (alvo.classList.contains('karaoke')) alvo.style.setProperty('--fill', '100%');
    setHeadline(call.tip, 'tip');
  }
}
function karaokeTick(level) {
  const now = performance.now();
  const dt = now - (call.lastT || now);
  call.lastT = now;
  const len = Math.max(4, ($('#pc-alvo').dataset.text || '').length);
  if (level > 0.16) call.fill = Math.min(96, (call.fill || 0) + (dt / (len * 70)) * 100);
  $('#pc-alvo').style.setProperty('--fill', call.fill.toFixed(1) + '%');
}

// ---------- Sua fala ao vivo (karaokê) ----------
const normaliza = (w) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}']/gu, '');
/** Mostra o que o aluno está falando, palavra por palavra; as que batem com a frase ficam verdes. */
function aoVivo(texto, frase = '') {
  const el = $('#ao-vivo');
  if (!texto) { el.classList.add('hidden'); el.innerHTML = ''; el.dataset.n = '0'; return 0; }
  const alvo = frase.split(/\s+/).map(normaliza).filter(Boolean);
  const resto = [...alvo];
  const palavras = texto.trim().split(/\s+/);
  const antes = Number(el.dataset.n || 0);
  let certas = 0;
  el.innerHTML = palavras.map((w, i) => {
    let cls = '';
    if (alvo.length) {
      const k = resto.indexOf(normaliza(w));
      if (k >= 0) { resto.splice(k, 1); certas++; cls = 'ok'; } else cls = 'fora';
    }
    if (i >= antes) cls += ' novo';
    return `<span class="${cls.trim()}">${esc(w)}</span>`;
  }).join(' ');
  el.dataset.n = String(palavras.length);
  el.classList.remove('hidden');
  return alvo.length ? certas / alvo.length : 0;
}

// ---------- Chamada de voz ----------
const call = { timer: null, start: 0, listening: false, auto: true, speechId: 0 };

function setStatus(text) { $('#call-status').textContent = text; }
function ouvidos() { return state.profile.persona === 'mary' ? 'Sou toda ouvidos' : 'Sou todo ouvidos'; }
function setMicState(kind) {
  const el = $('#mic-state');
  el.dataset.state = kind;
  el.querySelector('span').textContent = { open: 'Microfone aberto', closed: 'Microfone fechado', wait: 'Aguarde...' }[kind];
  const mic = $('#mic');
  const ouvindo = kind === 'open';
  if (mic.classList.contains('rec') !== ouvindo || !mic.dataset.pronto) {
    mic.dataset.pronto = '1';
    mic.classList.toggle('rec', ouvindo);
    // Ouvindo: o botão vira "parar" (quadradinho) e, ao tocar, encerra e envia o que você falou.
    mic.innerHTML = ouvindo ? '<span class="stop-ico" aria-hidden="true"></span>' : '🎤';
    mic.title = ouvindo ? 'Parar e enviar' : 'Falar';
    mic.setAttribute('aria-label', mic.title);
  }
  $('#bat-halo').classList.toggle('listening', kind === 'open');
  if (kind === 'open') yourTurn(true);
  else if ($('.call').classList.contains('your-turn')) yourTurn(false);
}

function startCall() {
  endCall();
  call.start = Date.now();
  const tick = () => {
    const s = Math.floor((Date.now() - call.start) / 1000);
    $('#call-timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  tick();
  call.timer = setInterval(tick, 1000);
  contaUso();
  $('#phrase-card').classList.add('hidden');
  $('#pc-alvo').dataset.text = '';
  call.tip = '';
  setHeadline('');
  $('.call').classList.remove('your-turn');
  $('#caption').innerHTML = '';
  applyLegendaButton();
  fillHumorSelect();
  setMicState('closed');
  setStatus('Conectando...');
}

function endCall() {
  setPagina(state.user?.uid, 'painel');
  pensando(false);
  aoVivo('');
  clearInterval(call.timer);
  call.timer = null;
  if (call.usoTimer) { clearInterval(call.usoTimer); call.usoTimer = null; salvaUso(); }
  call.speechId++;
  if (recorder.recording) recorder.stop();
  call.listening = false;
  document.querySelector('#classroom')?.classList.remove('show-transcript');
}

function fillHumorSelect() {
  const sel = $('#call-humor');
  const adulto = idade(state.profile.nascimento) >= 18;
  sel.innerHTML = Object.entries(HUMORES)
    .map(([k, h]) => `<option value="${k}" ${Number(k) === 5 && !adulto ? 'disabled' : ''}>${h.nome}</option>`).join('');
  sel.value = String(state.profile.humor || 2);
  $('#humor-emoji').textContent = (HUMORES[state.profile.humor] || HUMORES[2]).emoji;
}

$('#call-humor').addEventListener('change', async (e) => {
  const humor = Number(e.target.value);
  state.profile.humor = humor;
  $('#humor-emoji').textContent = HUMORES[humor].emoji;
  const p = prog(state.lang);
  p.raiva = Math.min(p.raiva || 0, HUMORES[humor].raivaMax);
  applyMood(p.raiva);
  toast(`Humor do professor: ${HUMORES[humor].emoji} ${HUMORES[humor].nome}`);
  try {
    await saveProfile(state.user.uid, { ...state.profile, idiomas: Object.values(state.profile.idiomas || {}) });
  } catch (err) { toast('Não consegui salvar o humor: ' + authErrorPt(err)); }
});

// Depois que o professor fala, o microfone abre sozinho (como numa chamada).
// A IA (Groq) falhou: em vez da mensagem de erro, botão de recarregar e recarga automática.
function recarregaEm(seg) {
  if ($('#recarrega')) return;
  const box = document.createElement('div');
  box.id = 'recarrega';
  box.className = 'recarrega';
  box.innerHTML = `<div class="recarrega-card"><div class="recarrega-bat">🦇</div>
    <p>O morcego se enrolou. Vou recarregar a página.</p>
    <button type="button" class="btn primary">Recarregar agora</button>
    <small>Recarregando em <b>${seg}</b> s...</small></div>`;
  document.body.appendChild(box);
  const vai = () => location.reload();
  box.querySelector('button').addEventListener('click', vai);
  const b = box.querySelector('b');
  let n = seg;
  const t = setInterval(() => { n--; b.textContent = String(Math.max(0, n)); if (n <= 0) { clearInterval(t); vai(); } }, 1000);
}

// Pegadinha de duplo sentido: tela preta, tempestade de raios e morcego pistolaço enquanto ele esbraveja.
let furiaTimer = null;
function furia() {
  if (state.profile.humor < 3) return; // humores calmos só debocham
  clearInterval(furiaTimer);
  document.body.classList.add('furia');
  setStorm(true, 1);
  classBat?.setMood('furioso');
  setHeadline('TÁ ME TIRANDO?!', 'bad');
  [0, 180, 420].forEach((ms) => setTimeout(() => strike(1), ms));
  let quieto = 0;
  furiaTimer = setInterval(() => {
    if (Math.random() < 0.45) strike(1);
    quieto = document.body.classList.contains('speaking') ? 0 : quieto + 400;
    if (quieto >= 2400) {
      clearInterval(furiaTimer);
      document.body.classList.remove('furia');
      const p = prog(state.lang);
      applyMood(p.raiva || 0, 'irritado');
      setHeadline(call.tip, 'tip');
    }
  }, 400);
}

// O que mostrar na tela quando a voz começar (ou na hora, se não houver voz).
let paraMostrar = [];
let mostrarTimer = null;
function mostraAgora() {
  clearTimeout(mostrarTimer);
  const fns = paraMostrar; paraMostrar = [];
  for (const fn of fns) { try { fn(); } catch (e) { console.warn(e); } }
}
function quandoFalar(fn) {
  paraMostrar.push(fn);
  if (state.muted || document.body.classList.contains('speaking')) return mostraAgora();
  clearTimeout(mostrarTimer);
  mostrarTimer = setTimeout(mostraAgora, 15000); // segurança: nunca fica sem mostrar
}

function afterSpeech(id) {
  mostraAgora();
  if (id === call.speechId) pensando(false);
  if (id !== call.speechId || !call.timer || state.busy) return;
  if (call.auto && !state.muted && Recorder.supported()) startListening(true);
  else { setStatus(ouvidos()); setMicState('closed'); }
}

// Resposta livre (entrevista, perguntas sobre você): ouve várias frases e espera uma pausa longa.
// Repetir a frase do cartão continua rápido: entrega assim que a frase fecha.
function respostaLivre() {
  if (state.mode === 'entrevista' || state.perguntando) return true;
  const cartao = !!state.lastPhrase && !$('#phrase-card').classList.contains('hidden');
  return !cartao || !/REPET/i.test(call.tip || '');
}

// Reconhecimento do próprio navegador: o texto sai na hora, sem enviar áudio.
function startWebSpeech(auto) {
  // ✋ Pergunta: ouve em português, sem pressa, e não compara com a frase do cartão.
  const naAula = !state.perguntando && (state.mode === 'aula' || state.mode === 'teste') && !!state.lastPhrase && !$('#phrase-card').classList.contains('hidden');
  const lang = naAula ? LANGUAGES[state.lang].voz : 'pt-BR';
  const phrase = state.perguntando ? '' : $('#pc-alvo').dataset.text || '';
  try {
    listener.start(lang, {
      longo: respostaLivre(),
      onInterim: (t) => {
        $('#bat-halo').style.setProperty('--lvl', '0.6');
        const acerto = aoVivo(t, phrase);
        if (phrase) {
          // A frase do cartão enche conforme você fala, e mais ainda com as palavras certas.
          call.fill = Math.min(96, Math.max(acerto * 100, Math.min(40, (t.length / phrase.length) * 40)));
          $('#pc-alvo').style.setProperty('--fill', call.fill.toFixed(1) + '%');
        }
        setStatus(respostaLivre() ? 'Ouvindo... pode continuar, toque no ■ quando terminar' : 'Ouvindo você... 👂');
      },
      onFinal: (t, conf) => {
        call.listening = false;
        // Pistola: reconheceu lixo (confiança baixa e nada a ver com a frase do cartão) = "tá com ovo na boca?"
        if (pistola() && !state.perguntando && conf > 0 && conf < 0.35 && (!phrase || aoVivo(t, phrase) < 0.3) && naoEntendi()) return;
        setMicState('wait'); send(t);
      },
      onNoSpeech: (info) => {
        call.listening = false;
        if (info?.falou && pistola() && naoEntendi()) return; // falou, mas o navegador não entendeu nada
        state.perguntando = false; $('#btn-pergunta').classList.remove('on'); call.listening = false; setMicState('closed'); setStatus('Toque no 🎤 quando quiser falar'); },
      onError: (err) => {
        call.listening = false;
        console.warn('Reconhecimento do navegador falhou:', err);
        if (['not-allowed', 'service-not-allowed', 'network', 'language-not-supported', 'audio-capture'].includes(err)) {
          useWebSpeech = false; // passa a usar gravação + Whisper
          if (err !== 'not-allowed') return startListening(auto);
        }
        setMicState('closed');
        setStatus('Toque no 🎤 para falar ou use o 💬');
        if (!auto && err === 'not-allowed') toast('Não consegui acessar o microfone. Verifique a permissão do navegador.');
      },
    });
    call.listening = true;
    setMicState('open');
    setStatus(respostaLivre() ? 'Pode falar à vontade 🗣️ Toque no ■ quando terminar' : ouvidos());
  } catch (e) {
    useWebSpeech = false;
    startListening(auto);
  }
}

async function startListening(auto = false) {
  if (isListening() || state.busy) return;
  call.speechId++;
  stopSpeaking();
  aoVivo('');
  if (useWebSpeech) return startWebSpeech(auto);
  try {
    await recorder.start({
      maxWait: 15000,
      silence: respostaLivre() ? 2500 : 900,
      onEnd: () => finishListening(),
      onTimeout: () => { recorder.stop(); call.listening = false; setMicState('closed'); setStatus('Toque no 🎤 quando quiser falar'); },
      onLevel: (v) => { $('#bat-halo').style.setProperty('--lvl', v.toFixed(2)); karaokeTick(v); },
    });
    call.listening = true;
    setMicState('open');
    setStatus(ouvidos());
  } catch {
    setMicState('closed');
    if (!auto) toast('Não consegui acessar o microfone. Verifique a permissão do navegador.');
    setStatus('Toque no 🎤 para falar ou use o 💬');
  }
}

// ---------- "Tá com ovo na boca?" ----------
// No pistola (18+), quando o aluno fala e o reconhecimento não entende nada, o professor esculacha e pede de novo.
const OVO = [
  'Tá com ovo na boca, seu filho da puta? Fala direito!',
  'Tá com ovo na boca, porra? Não entendi merda nenhuma!',
  'Que porra foi essa? Tira o ovo da boca e fala de novo, caralho!',
  'Engoliu o microfone, desgraçado? Repete essa merda!',
  'Tá falando com a boca cheia de quê, seu arrombado? Fala direito!',
  'Não entendi porra nenhuma! Tira essa batata quente da boca, filho da puta!',
  'Caralho, tá mastigando o quê? Abre essa boca e fala, porra!',
  'Fala direito, cacete! Parece que tá com um ovo cozido entalado!',
  'Que grunhido foi esse, seu animal? Repete, porra!',
  'Puta que pariu, ninguém entende essa merda! Fala de novo, desgraça!',
  'Tá falando pra dentro, seu bosta? Solta essa voz, caralho!',
  'Isso foi um arroto ou uma frase, filho da puta? De novo!',
];
const MARY_OVO = (t) => t.replace('seu filho da puta', 'sua filha da puta').replace('seu arrombado', 'sua arrombada').replace('seu animal', 'sua anta').replace('seu bosta', 'sua bosta').replace(/desgraçado/, 'desgraçada').replace(/, filho da puta/, ', filha da puta');
const ovoUsados = [];
function pistola() {
  return Number(state.profile.humor) === 5 && idade(state.profile.nascimento) >= 18 && ['aula', 'teste', 'entrevista'].includes(state.mode);
}
/** Fala um esculacho de "não entendi" e reabre o mic. Duas vezes seguidas no máximo (aluno ausente não vira loop). */
function naoEntendi() {
  if ((state.ovoSeguidos || 0) >= 2 || state.busy) return false;
  state.ovoSeguidos = (state.ovoSeguidos || 0) + 1;
  const livres = OVO.filter((t) => !ovoUsados.includes(t));
  const t = livres[Math.floor(Math.random() * livres.length)];
  ovoUsados.push(t); if (ovoUsados.length > 6) ovoUsados.shift();
  const texto = state.profile.persona === 'mary' ? MARY_OVO(t) : t;
  aoVivo('');
  state.perguntando = false; $('#btn-pergunta').classList.remove('on');
  classBat?.setMood('irritado');
  setHeadline('QUÊ?! 🥚', 'bad', 2200);
  addBubble('bot voice', `<div class="voice-row"><span class="voice-label">${esc(teacherName())} falou</span></div><div class="voice-text ${state.showText ? '' : 'hidden'}">${esc(texto)}</div>`);
  speak([{ idioma: 'pt', texto }]);
  return true;
}

async function speak(falas, slow = false) {
  state.lastSegments = falas;
  const id = ++call.speechId;
  if (state.muted) { setTimeout(() => afterSpeech(id), 0); return; }
  if (isListening()) { listener.abort(); if (recorder.recording) await recorder.stop(); call.listening = false; }
  setMicState('wait');
  setStatus(`${teacherName()} está falando...`);
  try {
    await speakAll(falas, slow);
  } finally {
    afterSpeech(id);
  }
}

function voiceOpts(slow) {
  return {
    targetLang: LANGUAGES[state.lang].voz,
    langCode: state.lang,
    raiva: prog(state.lang).raiva || 0,
    persona: state.profile.persona,
    slow,
    getToken: () => state.user.getIdToken(),
    onTalk: (on) => {
      if (on) { pensando(false); aoVivo(''); mostraAgora(); }
      if (on && call.t0) { console.info('Jhon Bat: começou a falar em', Math.round(performance.now() - call.t0), 'ms'); call.t0 = 0; }
      classBat?.talk(on); document.body.classList.toggle('speaking', on);
    },
    onEngine: (kind, code) => showEngine(kind, code),
  };
}


/** Fala inteira num pedido só de voz na nuvem (economiza a cota do Google e os caracteres da Azure). */
async function speakAll(falas, slow) {
  await speakSegments(falas, voiceOpts(slow));
}

/** Morcego "pensando" na hora em que o aluno termina de falar, até a voz sair. */
function pensando(on) {
  document.body.classList.toggle('thinking', !!on);
}

const warnedVoices = new Set();
// Mostra qual voz está tocando (e, se a humanizada falhou, o motivo).
function showEngine(kind, code) {
  const el = $('#voice-engine');
  if (kind === 'google') {
    el.className = 'voice-engine good';
    el.textContent = '🎙️ Voz humanizada (Google)';
    el.title = 'Voz do Gemini TTS do Google';
    return;
  }
  if (kind === 'azure') {
    el.className = 'voice-engine good';
    el.textContent = '🎙️ Voz humanizada (Microsoft)';
    el.title = 'A voz do Google não respondeu; usando a reserva da Microsoft Azure';
    return;
  }
  const st = voiceStatus(code, state.profile.persona);
  const nomeLang = code === 'pt' ? 'português' : LANGUAGES[code]?.nome.toLowerCase();
  if (kind === 'piper' || kind === 'api') {
    el.className = 'voice-engine good';
    el.textContent = `🎙️ Voz humanizada (${nomeLang})`;
    el.title = kind === 'api' ? 'Voz por API' : `Voz neural ${st.id || ''} rodando no seu navegador`;
    return;
  }
  el.className = 'voice-engine warn';
  // Primeiro, o motivo de não estar na voz do Google (é a voz principal).
  const g = geminiMotivo();
  if (g) {
    el.textContent = `🤖 Voz reserva (${g.texto})`;
    el.title = g.texto;
    return;
  }
  if (st.state === 'broken') {
    el.textContent = `🤖 Voz do navegador (${nomeLang}): a humanizada falhou`;
    el.title = st.error;
    console.warn('Voz humanizada falhou:', st.id, st.error);
    if (!warnedVoices.has(st.id)) warnedVoices.add(st.id), toast(`A voz humanizada (${nomeLang}) falhou: ${st.error}`);
  } else if (st.state === 'none') {
    el.textContent = `🤖 Voz do navegador (${nomeLang}): sem voz humanizada ${state.profile.persona === 'mary' ? 'feminina' : 'masculina'} grátis`;
    el.title = '';
  } else {
    el.textContent = `🤖 Voz do navegador por enquanto (${nomeLang}): baixando a humanizada${st.pct ? ` ${st.pct}%` : ''}`;
    el.title = '';
  }
}

function openClass(lang) {
  setPagina(state.user?.uid, `aula de ${LANGUAGES[lang]?.nome || lang}`);
  virouDia();
  if (uso.seg >= limiteSeg()) {
    toast(`⏱️ Você já usou seus ${limiteTxt()} de aula de hoje. Volta amanhã! 🦇`);
    renderDashboard();
    return;
  }
  state.lang = lang;
  state.errosSeguidos = 0;
  const p = prog(lang);
  p.raiva = Math.max(0, (p.raiva || 0) - 30); // o morcego descansou desde a última aula
  state.progress[lang] = p;

  $('#class-bat').innerHTML = '';
  classBat = createBat(state.profile.persona);
  $('#class-bat').appendChild(classBat.el);
  followCursor(classBat);
  $('#teacher-name').textContent = teacherName();
  const h = HUMORES[state.profile.humor] || HUMORES[2];
  $('#teacher-humor').textContent = '';
  startCall();
  $('#log').innerHTML = '';
  $('#btn-next').classList.add('hidden');
  applyMood(p.raiva);
  show('classroom');

  if (!p.interesses) {
    // Primeira vez neste idioma: entrevista antes das aulas
    state.mode = 'entrevista';
    state.interviewHist = [];
    updateHeader();
    send('__ENTREVISTA__');
    return;
  }
  // Primeira aula: antes de tudo, o teste de humor.
  if (!p.testeHumor && !(p.licoesConcluidas > 0) && !p.recentes.length && levelIndex(p.nivel) === 0 && !p.licao) {
    comecaTeste(p);
    return;
  }
  state.mode = 'aula';
  updateHeader();
  for (const m of p.recentes) {
    if (m.role === 'user') addBubble('me', esc(m.content));
    else { try { renderBot(JSON.parse(m.content)); } catch { /* ignora */ } }
  }
  send(p.recentes.length ? '__RETOMAR__' : '__INICIAR__');
}

function comecaTeste(p) {
  state.mode = 'teste';
  p.teste = { n: 0, erros: 0, hist: [] };
  state.progress[state.lang] = p;
  addBubble('system', '🧪 Teste de humor: 5 desafios rápidos antes da aula. Vamos ver se você tira o professor do sério!');
  updateHeader();
  send('__TESTE__');
}

// Lê a resposta do /api/chat (streaming SSE ou JSON) e avisa cada fala completa assim que ela chega.
async function readChat(r, onFala, onFalasFim) {
  const type = r.headers.get('Content-Type') || '';
  if (!type.includes('event-stream')) {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Falha ao falar com o professor.');
    return data;
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let text = '';
  let found = 0;
  let fechou = false;
  let final = null;
  const scan = () => {
    const i = text.indexOf('"falas"');
    if (i < 0) return;
    const objs = text.slice(i).match(/\{[^{}]*\}/g) || [];
    const falas = [];
    for (const o of objs) {
      try { const f = JSON.parse(o); if (typeof f.texto === 'string' && f.texto.trim()) falas.push(f); } catch { /* incompleto */ }
    }
    while (found < falas.length) {
      const f = falas[found++];
      onFala({ idioma: f.idioma === 'alvo' ? 'alvo' : 'pt', texto: f.texto.trim() });
    }
    // Lista de falas fechada: já dá para pedir a voz sem esperar o resto da resposta (correção, notas...).
    if (!fechou && /^"falas"\s*:\s*\[(?:\s*\{[^{}]*\}\s*,?)*\s*\]/.test(text.slice(i))) { fechou = true; onFalasFim?.(); }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let k;
    while ((k = buf.indexOf('\n\n')) >= 0) {
      const ev = buf.slice(0, k).trim();
      buf = buf.slice(k + 2);
      if (!ev.startsWith('data:')) continue;
      const msg = JSON.parse(ev.slice(5));
      if (msg.error) throw new Error(msg.error);
      if (msg.final) final = msg.final;
      if (msg.d) { text += msg.d; scan(); }
    }
  }
  if (!final) throw new Error('A resposta do professor veio cortada. Tente de novo.');
  if (final.ms) console.info('Jhon Bat: IA respondeu', final.ms);
  return final;
}

// Fala as frases na ordem em que chegam, sem esperar a resposta inteira.
function liveSpeaker() {
  const id = ++call.speechId;
  const spoken = [];
  const buffered = [];
  const segura = [];
  let chain = Promise.resolve();
  let started = false;
  return {
    push(f) {
      spoken.push(f);
      state.lastSegments = spoken.slice();
      if (state.muted) return;
      const google = geminiOn();
      if (!google) {
        const code = f.idioma === 'alvo' ? state.lang : 'pt';
        for (const t of splitText(f.texto.replace(/[*_#`]/g, ''))) prefetchVoice(t, code, state.profile.persona, f.idioma === 'alvo' ? 'alvo' : 'pt');
      }
      if (!started) {
        started = true;
        if (isListening()) { listener.abort(); if (recorder.recording) recorder.stop(); call.listening = false; }
        setMicState('wait');
        setStatus(`${teacherName()} está falando...`);
      }
      // Voz na nuvem: junta a fala inteira e pede o áudio uma vez só (gasta metade da cota).
      if (google) { buffered.push(f); return; }
      // Voz local: a frase no idioma espera a explicação em português (ela sempre fecha o turno).
      if (f.idioma === 'alvo') { segura.push(f); return; }
      chain = chain.then(() => (id === call.speechId ? speakAll([f], false) : null)).catch(() => {});
    },
    count: () => spoken.length,
    /** Todas as falas chegaram: pede a voz já (explicação primeiro, frase no idioma por último, como o servidor faz). */
    cedo() {
      if (!buffered.length || state.muted || id !== call.speechId) return;
      const pt = buffered.filter((f) => f.idioma !== 'alvo');
      const alvo = buffered.filter((f) => f.idioma === 'alvo');
      const ordem = alvo.length ? [...buffered.filter((f) => f !== alvo[alvo.length - 1]), alvo[alvo.length - 1]] : pt;
      buffered.length = 0;
      chain = chain.then(() => (id === call.speechId ? speakAll(ordem, false) : null)).catch(() => {});
    },
    async finish(finais) {
      // Ordem final do servidor (explicação primeiro, frase por último).
      if (finais?.length && buffered.length) buffered.splice(0, buffered.length, ...finais);
      if (finais?.length) state.lastSegments = finais.slice();
      if (segura.length && !state.muted && id === call.speechId) chain = chain.then(() => (id === call.speechId ? speakAll(segura.splice(0), false) : null)).catch(() => {});
      if (buffered.length && !state.muted && id === call.speechId) chain = chain.then(() => (id === call.speechId ? speakAll(buffered.splice(0), false) : null)).catch(() => {});
      await chain;
      afterSpeech(id);
    },
  };
}

async function send(message) {
  if (state.busy) return;
  state.busy = true;
  setComposer(false);
  const isSystem = message.startsWith('__');
  if (!isSystem) state.ovoSeguidos = 0;
  const pergunta = !isSystem && !!state.perguntando;
  state.perguntando = false;
  $('#btn-pergunta')?.classList.remove('on');
  if (isListening()) stopListeningNow();
  if (!isSystem) addBubble('me', esc(message));
  const typing = addBubble('typing', `${teacherName()} está pensando... 🦇`);
  setStatus('Pensando... 🦇');
  pensando(true);
  call.t0 = performance.now();
  setMicState('wait');
  const p = prog(state.lang);
  const entrevista = state.mode === 'entrevista';
  let nextMessage = null;
  let live = null;
  let naIA = true; // erro enquanto fala com a IA (Groq): recarrega a página
  try {
    const token = await state.user.getIdToken();
    const r = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        lang: state.lang,
        levelId: p.nivel,
        lessonIndex: p.licao,
        persona: state.profile.persona,
        humor: state.profile.humor,
        nome: state.profile.nome,
        idade: idade(state.profile.nascimento),
        raiva: p.raiva,
        errosSeguidos: state.errosSeguidos,
        notas: p.notas,
        history: entrevista ? state.interviewHist : state.mode === 'teste' ? (p.teste?.hist || []) : p.recentes,
        modo: state.mode,
        testeN: p.teste?.n || 0,
        testeErros: p.teste?.erros || 0,
        interesses: p.interesses || null,
        fraseAlvo: entrevista || isSystem ? '' : ultimaFraseAlvo(state.mode === 'teste' ? (p.teste?.hist || []) : p.recentes),
        message,
        pergunta,
        stream: true,
      }),
    });
    // Resposta em streaming: o professor já começa a falar a 1ª frase enquanto o resto chega.
    live = liveSpeaker();
    const data = await readChat(r, (fala) => { typing.remove(); live.push(fala); }, () => live.cedo());
    typing.remove();
    naIA = false;
    for (const f of data.falas.slice(live.count())) live.push(f);
    // Texto, cartão e letreiro aparecem junto com a voz, não antes.
    quandoFalar(() => {
      renderBot(data);
      if (!entrevista) headlineFor(data);
      if (data.pegadinha) furia();
      const alvoEl = $('#pc-alvo');
      if (alvoEl.classList.contains('karaoke')) { alvoEl.classList.remove('karaoke'); alvoEl.textContent = alvoEl.dataset.text || ''; }
    });

    if (entrevista) {
      if (!isSystem) state.interviewHist.push({ role: 'user', content: message });
      state.interviewHist.push({ role: 'assistant', content: JSON.stringify({ falas: data.falas }) });
      state.interviewHist = state.interviewHist.slice(-16);
      applyMood(0, 'feliz');
      if (data.concluida) {
        p.interesses = data.interesses;
        state.progress[state.lang] = p;
        await saveProgress(state.user.uid, state.lang, p);
        await saveInterests(state.user.uid, state.lang, data.interesses);
        if (!p.testeHumor && !(p.licoesConcluidas > 0)) {
          addBubble('system', '📝 Perfil de interesses salvo! Antes da aula, um teste de humor rapidinho. 🧪');
          state.mode = 'teste';
          p.teste = { n: 0, erros: 0, hist: [] };
          nextMessage = '__TESTE__';
        } else {
          addBubble('system', '📝 Perfil de interesses salvo! Agora começa a aula, do zero até a fluência.');
          state.mode = 'aula';
          nextMessage = '__INICIAR__';
        }
      }
      if (nextMessage) await live.finish(data.falas); // termina de falar antes de começar a aula
      else live.finish(data.falas);
      return;
    }

    // Teste de humor: conta os desafios e, no fim, salva o resultado e começa a aula.
    if (state.mode === 'teste') {
      const t = p.teste || (p.teste = { n: 0, erros: 0, hist: [] });
      if (!isSystem && data.resultado !== 'neutro') { t.n++; if (data.resultado === 'erro') t.erros++; }
      if (!isSystem) t.hist.push({ role: 'user', content: message });
      t.hist.push({ role: 'assistant', content: JSON.stringify({ falas: data.falas, resultado: data.resultado, frase_alvo: data.frase_alvo || '' }) });
      t.hist = t.hist.slice(-12);
      if (data.resultado === 'acerto') { p.acertos++; state.errosSeguidos = 0; }
      if (data.resultado === 'erro') { p.erros++; state.errosSeguidos++; }
      p.raiva = data.raiva;
      applyMood(p.raiva, data.expressao, data.resultado);
      if (data.teste_concluido || t.n >= 6) {
        p.testeHumor = { erros: t.erros, desafios: t.n, raiva: p.raiva, em: Date.now() };
        delete p.teste;
        addBubble('system', `🧪 Teste de humor concluído: ${t.erros} erro(s) em ${t.n} desafios. Agora começa a aula!`);
        state.mode = 'aula';
        state.errosSeguidos = 0;
        nextMessage = '__INICIAR__';
      }
      state.progress[state.lang] = p;
      updateHeader();
      const salvar = { ...p }; delete salvar.teste;
      saveProgress(state.user.uid, state.lang, salvar).catch(() => {});
      if (nextMessage) await live.finish(data.falas); else live.finish(data.falas);
      return;
    }

    // Atualiza o estado do aluno
    if (data.resultado === 'acerto') { p.acertos++; state.errosSeguidos = 0; }
    if (data.resultado === 'erro') { p.erros++; state.errosSeguidos++; }
    if (data.resultado === 'parcial') state.errosSeguidos = Math.max(0, state.errosSeguidos - 1);
    p.raiva = data.raiva;
    if (data.notas) p.notas = data.notas;
    if (!isSystem) p.recentes.push({ role: 'user', content: message });
    p.recentes.push({ role: 'assistant', content: JSON.stringify({ falas: data.falas, resultado: data.resultado, frase_alvo: data.frase_alvo || '' }) });
    p.recentes = p.recentes.slice(-16);
    applyMood(p.raiva, data.expressao, data.resultado);

    if (data.licao_concluida) completeLesson(p);
    state.progress[state.lang] = p;
    updateHeader();
    saveProgress(state.user.uid, state.lang, p).catch((e) => toast('Não consegui salvar o progresso: ' + authErrorPt(e)));
    live.finish(data.falas); // fala sem travar o aluno: ele pode responder a qualquer momento
  } catch (err) {
    typing.remove();
    pensando(false);
    if (naIA) {
      console.warn('IA falhou:', err);
      stopSpeaking();
      setMicState('closed');
      return recarregaEm(5);
    }
    addBubble('system', '⚠️ ' + esc(err.message || 'Erro inesperado.'));
    setStatus('⚠️ ' + (err.message || 'Erro inesperado.'));
    setMicState('closed');
  } finally {
    state.busy = false;
    setComposer(true);
    if (nextMessage) {
      $('#log').innerHTML = '';
      updateHeader();
      send(nextMessage);
    }
  }
}

function completeLesson(p) {
  const li = levelIndex(p.nivel);
  const lvl = LEVELS[li];
  p.licoesConcluidas = (p.licoesConcluidas || 0) + 1;
  p.recentes = [];
  if (p.licao + 1 < lvl.licoes.length) {
    p.licao++;
    addBubble('system', `🎉 Lição concluída! Próxima: "${lvl.licoes[p.licao]}"`);
  } else if (li + 1 < LEVELS.length) {
    p.nivel = LEVELS[li + 1].id;
    p.licao = 0;
    addBubble('system', `🏆 Você completou o nível ${lvl.id}! Agora é ${LEVELS[li + 1].id} · ${LEVELS[li + 1].nome}.`);
  } else {
    p.licao = lvl.licoes.length - 1;
    addBubble('system', '🦇👑 Você zerou o currículo! Agora é conversa livre de fluente para fluente.');
  }
  $('#btn-next').classList.remove('hidden');
}

function setComposer(on) {
  $('#text').disabled = !on;
  $('#composer button[type=submit]').disabled = !on;
  $('#mic').disabled = !on && !isListening();
}

// Composer
$('#composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = $('#text').value.trim();
  if (!t) return;
  $('#text').value = '';
  stopSpeaking();
  send(t);
});

if (!Recorder.supported()) $('#mic').classList.add('hidden');
$('#mic').addEventListener('click', () => {
  if (listener.active) return listener.stop();
  if (recorder.recording) return finishListening();
  if (state.busy) return;
  startListening(false);
});

async function finishListening() {
  if (!recorder.recording) return;
  call.listening = false;
  const blob = await recorder.stop();
  setMicState('wait');
  applyMood(prog(state.lang).raiva);
  if (!blob) { setMicState('closed'); setStatus('Não deu pra ouvir. Toque no 🎤 e fale de novo.'); return; }
  state.busy = true; setComposer(false);
  setStatus('Entendendo o que você falou... 👂');
  const hint = addBubble('typing', 'Ouvindo sua resposta... 👂');
  try {
    const token = await state.user.getIdToken();
    const r = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ audio: await blobToBase64(blob), mime: blob.type }),
    });
    const data = await r.json().catch(() => ({}));
    hint.remove();
    if (!r.ok) throw new Error(data.error || 'Falha na transcrição.');
    state.busy = false;
    if (!data.text && pistola() && naoEntendi()) return;
    if (!data.text) { setMicState('closed'); setStatus('Não ouvi nada. Toque no 🎤 e fale mais perto.'); return; }
    send(data.text);
  } catch (err) {
    hint.remove();
    state.busy = false;
    addBubble('system', '⚠️ ' + esc(err.message));
    setMicState('closed');
    setStatus('⚠️ ' + err.message);
  } finally {
    if (!state.busy) setComposer(true);
  }
}

$('#btn-legenda').addEventListener('click', () => {
  state.showText = !state.showText;
  localStorage.setItem('jb-legenda', state.showText ? '1' : '0');
  document.querySelectorAll('.bubble.voice .voice-text').forEach((t) => t.classList.toggle('hidden', !state.showText));
  applyLegendaButton();
});
applyLegendaButton();
// Repetir / devagar: lê só a frase do cartão (é ela que o aluno precisa imitar).
const phraseOnly = () => (state.lastPhrase ? [{ idioma: 'alvo', texto: state.lastPhrase }] : state.lastSegments);
$('#btn-repeat').addEventListener('click', () => phraseOnly().length && speak(phraseOnly()));
// ✋ Perguntar: interrompe o professor e abre o microfone em português para uma pergunta livre.
$('#btn-pergunta').addEventListener('click', () => {
  if (state.busy) return;
  if (isListening()) { listener.abort(); if (recorder.recording) recorder.stop(); call.listening = false; }
  state.perguntando = true;
  $('#btn-pergunta').classList.add('on');
  setHeadline('PERGUNTA AÍ', 'tip');
  startListening(false);
});
$('#btn-slow').addEventListener('click', () => phraseOnly().length && speak(phraseOnly(), true));
$('#btn-mute').addEventListener('click', () => {
  state.muted = !state.muted;
  $('#btn-mute').textContent = state.muted ? '🔇' : '🔊';
  $('#btn-mute').title = state.muted ? 'Som desligado' : 'Som ligado';
  if (state.muted) stopSpeaking();
});
$('#btn-leave').addEventListener('click', renderDashboard);
$('#btn-hang').addEventListener('click', renderDashboard);
$('#btn-chat').addEventListener('click', () => {
  $('#classroom').classList.toggle('show-transcript');
  $('#log').scrollTop = $('#log').scrollHeight;
});
$('#btn-chat-close').addEventListener('click', () => $('#classroom').classList.remove('show-transcript'));
$('#btn-next').addEventListener('click', () => {
  $('#btn-next').classList.add('hidden');
  $('#log').innerHTML = '';
  updateHeader();
  send('__INICIAR__');
});

window.addEventListener('jb-autoplay-blocked', () => {
  const b = addBubble('system', '🔇 O navegador bloqueou o som. Toque aqui: <button class="btn small" type="button">🔊 Ouvir o professor</button>');
  b.querySelector('button').addEventListener('click', () => { b.remove(); speak(state.lastSegments); });
});

// Progresso do download das vozes (só na primeira vez em cada idioma)
const voiceLoads = new Map();
window.addEventListener('jb-voice-progress', (e) => {
  const { voiceId, pct, ready, failed } = e.detail;
  if (ready || failed) voiceLoads.delete(voiceId); else voiceLoads.set(voiceId, pct);
  const el = $('#voice-status');
  if (!voiceLoads.size) {
    el.classList.add('hidden');
    if (e.detail.ready) {
      const eng = $('#voice-engine');
      if (eng.classList.contains('warn')) { eng.className = 'voice-engine good'; eng.textContent = '🎙️ Voz reserva pronta! Entra na próxima fala.'; }
    }
    return;
  }
  const avg = Math.round([...voiceLoads.values()].reduce((a, b) => a + b, 0) / voiceLoads.size);
  el.classList.remove('hidden');
  el.textContent = `🎧 Baixando a voz reserva: ${avg}% (só na primeira vez, depois fica salva)`;
});

window.addEventListener('jb-gemini-cota', (e) => {
  const d = e.detail || {};
  if (d.azure === 'falhou') toast('As vozes do Google e da Microsoft não responderam agora. Usando a voz reserva por 1 minuto.');
  else toast(d.cota === 'dia'
    ? 'A cota grátis de hoje da voz do Google acabou. Até amanhã o professor usa a voz reserva.'
    : 'Muitas falas seguidas para a voz do Google. Usando a voz reserva por 1 minuto.');
});
window.addEventListener('jb-voz-troca', (e) => {
  toast(e.detail?.cota === 'dia'
    ? 'A voz do Google não respondeu: esta fala saiu com a voz da Microsoft. A próxima tenta o Google de novo. 🎙️'
    : 'A voz do Google engasgou: esta fala saiu com a voz da Microsoft. 🎙️');
});

// ---------- Início ----------
onAuthStateChanged(auth, async (user) => {
  if (!user) return location.replace('/login');
  if ((user.email || '').toLowerCase() === ADMIN_EMAIL) return location.replace('/admin');
  state.user = user;
  marcaOnline(user.uid, 'painel');
  try {
    const profile = await loadProfile(user.uid);
    if (!profile) return location.replace('/login#cadastro');
    state.profile = profile;
    state.progress = await loadAllProgress(user.uid);
    uso.seg = uso.salvo = await loadUsoHoje(user.uid).catch(() => 0);
    uso.dia = hojeKey();
    renderDashboard();
    // Logo após o cadastro, o professor já puxa a entrevista do primeiro idioma escolhido.
    if (new URLSearchParams(location.search).has('boasvindas')) {
      history.replaceState(null, '', '/app');
      const first = Object.values(profile.idiomas || {}).find((c) => !state.progress[c]?.interesses);
      if (first) openClass(first);
    }
  } catch (err) {
    $('#loading').textContent = '⚠️ ' + authErrorPt(err);
  }
});
