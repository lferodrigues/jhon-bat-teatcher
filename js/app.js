import {
  auth, onAuthStateChanged, signOut, loadProfile, saveProfile, loadAllProgress, saveProgress, authErrorPt,
} from './firebase.js';
import { LANGUAGES, LEVELS, HUMORES, levelIndex, idade } from './curriculum.js';
import { createBat, followCursor, moodFromAnger, setStorm } from './bat.js';
import { speakSegments, stopSpeaking, Recorder, blobToBase64 } from './voice.js';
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
};
let classBat = null;
let dashBat = null;
const recorder = new Recorder();

// ---------- Navegação ----------
function show(id) {
  ['dashboard', 'settings', 'classroom', 'loading'].forEach((s) => $('#' + s).classList.toggle('hidden', s !== id));
  if (id !== 'classroom') { stopSpeaking(); setStorm(false); }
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

// ---------- Painel ----------
function renderDashboard() {
  const persona = state.profile.persona;
  $('#hello').textContent = `Olá, ${state.profile.nome}! 🦇`;
  $('#who').textContent = `${state.profile.nome} ${state.profile.sobrenome}`;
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
  for (const [code, L] of Object.entries(LANGUAGES)) {
    const p = prog(code);
    const started = !!state.progress[code];
    const lvl = LEVELS[levelIndex(p.nivel)];
    const card = document.createElement('div');
    card.className = 'card lang-card';
    card.innerHTML = `
      <div class="top"><span class="f">${L.bandeira}</span><div><h3 style="margin:0">${L.nome}</h3><div class="muted" style="font-size:.85rem">${L.nativo}</div></div></div>
      <div class="progress"><div style="width:${percent(p)}%"></div></div>
      <div class="muted" style="font-size:.85rem">${started ? `${lvl.id} · ${lvl.nome} · lição ${p.licao + 1}/${lvl.licoes.length}` : 'Ainda não começou'}</div>
      <div class="actions">
        <button class="btn small go">${started ? 'Continuar ▶' : 'Começar ▶'}</button>
        <select aria-label="Mudar nível" title="Mudar de nível">
          ${LEVELS.map((l) => `<option value="${l.id}" ${l.id === p.nivel ? 'selected' : ''}>${l.id} · ${l.nome}</option>`).join('')}
        </select>
      </div>`;
    card.querySelector('.go').addEventListener('click', () => openClass(code));
    card.querySelector('select').addEventListener('change', async (e) => {
      const novo = e.target.value;
      const np = { ...p, nivel: novo, licao: 0, recentes: [], raiva: 0 };
      state.progress[code] = np;
      await saveProgress(state.user.uid, code, np);
      toast(`${L.nome}: nível alterado para ${novo}.`);
      renderDashboard();
    });
    grid.appendChild(card);
  }
  show('dashboard');
}

// ---------- Configurações ----------
let settingsForm = null;
$('#btn-settings').addEventListener('click', () => {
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
  const lvl = LEVELS[levelIndex(p.nivel)];
  $('#lesson-title').textContent = `${L.bandeira} ${L.nome} · ${lvl.id} ${lvl.nome}`;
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

function renderBot(data) {
  const html = data.falas.map((f) => (f.idioma === 'alvo' ? `<span class="alvo">${esc(f.texto)}</span>` : esc(f.texto))).join('\n');
  const fix = data.correcao ? `<span class="fix">✔ Forma correta: ${esc(data.correcao)}</span>` : '';
  const b = addBubble('bot', `${html}${fix}<button class="replay" title="Ouvir de novo">🔊</button>`);
  b.querySelector('.replay').addEventListener('click', () => speak(data.falas));
}

async function speak(falas, slow = false) {
  state.lastSegments = falas;
  if (state.muted) return;
  await speakSegments(falas, {
    targetLang: LANGUAGES[state.lang].voz,
    persona: state.profile.persona,
    slow,
    getToken: () => state.user.getIdToken(),
    onTalk: (on) => classBat?.talk(on),
  });
}

function openClass(lang) {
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
  $('#teacher-humor').textContent = `${h.emoji} ${h.nome}`;
  $('#log').innerHTML = '';
  $('#btn-next').classList.add('hidden');
  updateHeader();
  applyMood(p.raiva);
  show('classroom');

  for (const m of p.recentes) {
    if (m.role === 'user') addBubble('me', esc(m.content));
    else { try { renderBot(JSON.parse(m.content)); } catch { /* ignora */ } }
  }
  send(p.recentes.length ? '__RETOMAR__' : '__INICIAR__');
}

async function send(message) {
  if (state.busy) return;
  state.busy = true;
  setComposer(false);
  const isSystem = message.startsWith('__');
  if (!isSystem) addBubble('me', esc(message));
  const typing = addBubble('typing', `${teacherName()} está pensando... 🦇`);
  const p = prog(state.lang);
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
        history: p.recentes,
        message,
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Falha ao falar com o professor.');
    typing.remove();
    renderBot(data);

    // Atualiza o estado do aluno
    if (data.resultado === 'acerto') { p.acertos++; state.errosSeguidos = 0; }
    if (data.resultado === 'erro') { p.erros++; state.errosSeguidos++; }
    if (data.resultado === 'parcial') state.errosSeguidos = Math.max(0, state.errosSeguidos - 1);
    p.raiva = data.raiva;
    if (data.notas) p.notas = data.notas;
    if (!isSystem) p.recentes.push({ role: 'user', content: message });
    p.recentes.push({ role: 'assistant', content: JSON.stringify({ falas: data.falas, resultado: data.resultado }) });
    p.recentes = p.recentes.slice(-16);
    applyMood(p.raiva, data.expressao, data.resultado);

    if (data.licao_concluida) completeLesson(p);
    state.progress[state.lang] = p;
    updateHeader();
    saveProgress(state.user.uid, state.lang, p).catch((e) => toast('Não consegui salvar o progresso: ' + authErrorPt(e)));
    await speak(data.falas);
  } catch (err) {
    typing.remove();
    addBubble('system', '⚠️ ' + esc(err.message || 'Erro inesperado.'));
  } finally {
    state.busy = false;
    setComposer(true);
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
  $('#mic').disabled = !on && !recorder.recording;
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
$('#mic').addEventListener('click', async () => {
  const mic = $('#mic');
  if (!recorder.recording) {
    if (state.busy) return;
    stopSpeaking();
    try {
      await recorder.start();
      mic.classList.add('rec'); mic.textContent = '⏹';
      classBat.setMood('surpreso');
    } catch {
      toast('Não consegui acessar o microfone. Verifique a permissão do navegador.');
    }
    return;
  }
  mic.classList.remove('rec'); mic.textContent = '🎤';
  const blob = await recorder.stop();
  applyMood(prog(state.lang).raiva);
  if (!blob) return toast('Gravação muito curta. Segure um pouco mais.');
  state.busy = true; setComposer(false);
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
    if (!data.text) return toast('Não ouvi nada. Tente falar mais perto do microfone.');
    send(data.text);
  } catch (err) {
    hint.remove();
    state.busy = false;
    addBubble('system', '⚠️ ' + esc(err.message));
  } finally {
    if (!state.busy) setComposer(true);
  }
});

$('#btn-repeat').addEventListener('click', () => state.lastSegments.length && speak(state.lastSegments));
$('#btn-slow').addEventListener('click', () => state.lastSegments.length && speak(state.lastSegments, true));
$('#btn-mute').addEventListener('click', () => {
  state.muted = !state.muted;
  $('#btn-mute').textContent = state.muted ? '🔇 Mudo' : '🔊 Som';
  if (state.muted) stopSpeaking();
});
$('#btn-leave').addEventListener('click', renderDashboard);
$('#btn-next').addEventListener('click', () => {
  $('#btn-next').classList.add('hidden');
  $('#log').innerHTML = '';
  updateHeader();
  send('__INICIAR__');
});

// ---------- Início ----------
onAuthStateChanged(auth, async (user) => {
  if (!user) return location.replace('/login');
  state.user = user;
  try {
    const profile = await loadProfile(user.uid);
    if (!profile) return location.replace('/login#cadastro');
    state.profile = profile;
    state.progress = await loadAllProgress(user.uid);
    renderDashboard();
  } catch (err) {
    $('#loading').textContent = '⚠️ ' + authErrorPt(err);
  }
});
