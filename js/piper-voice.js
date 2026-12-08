// Vozes neurais Piper rodando NO NAVEGADOR (grátis, sem API e sem limite).
// O modelo de cada voz é baixado uma vez (~60 MB) e fica guardado no navegador (OPFS).
// John Bat sempre com voz masculina e Mary Bat sempre com voz feminina.
const RH = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';

// null = não existe voz Piper com esse gênero nesse idioma: o navegador usa a melhor voz local do gênero certo.
export const PIPER_VOICES = {
  pt: { john: 'pt_BR-faber-medium', mary: 'pt_BR-dii' },
  en: { john: 'en_US-ryan-medium', mary: 'en_US-hfc_female-medium' },
  es: { john: 'es_ES-davefx-medium', mary: 'es_AR-daniela-high' },
  it: { john: 'it_IT-riccardo-x_low', mary: 'it_IT-paola-medium' },
  la: { john: 'it_IT-riccardo-x_low', mary: 'it_IT-paola-medium' }, // latim com fonética italiana
  de: { john: 'de_DE-thorsten-medium', mary: 'de_DE-kerstin-low' },
  ru: { john: 'ru_RU-ruslan-medium', mary: 'ru_RU-irina-medium' },
  zh: { john: null, mary: 'zh_CN-huayan-medium' },
  ko: { john: null, mary: null },
};

// Todas as vozes vêm do repositório oficial do Piper (rhasspy) no Hugging Face.
const rh = (id) => {
  const [loc, name, q] = id.split('-');
  return `${RH}${loc.split('_')[0]}/${loc}/${name}/${q}/${id}.onnx`;
};
const EXTRA_PATHS = {
  'pt_BR-dii': 'https://huggingface.co/OpenVoiceOS/pipertts_pt-BR_dii/resolve/main/dii_pt-BR.onnx', // voz feminina (CC BY-NC-ND, TigreGotico)
};
for (const v of Object.values(PIPER_VOICES)) {
  for (const id of [v.john, v.mary]) if (id && !EXTRA_PATHS[id]) EXTRA_PATHS[id] = rh(id);
}

// Motor da voz servido pelo próprio site (sem depender de CDN).
const BASE = new URL('./vendor/', import.meta.url).href;
const WASM_PATHS = {
  onnxWasm: BASE + 'ort/',
  piperWasm: BASE + 'piper/piper_phonemize.wasm',
  piperData: BASE + 'piper/piper_phonemize.data',
};

let libPromise = null;
function lib() {
  if (!libPromise) {
    libPromise = import('./vendor/piper/piper-tts-web.js').then((m) => {
      Object.assign(m.PATH_MAP, EXTRA_PATHS);
      return m;
    });
  }
  return libPromise;
}

const sessions = new Map(); // voiceId -> Promise<TtsSession>
const ready = new Map(); // voiceId -> TtsSession já carregada
const broken = new Set();
const errors = new Map(); // voiceId -> mensagem do erro (para mostrar na tela)
const progress = new Map(); // voiceId -> % baixado
const SYNTH_TIMEOUT = 45000;

function emitProgress(voiceId, p) {
  if (!p || !p.total || !String(p.url).endsWith('.onnx')) return;
  const pct = Math.min(99, Math.round((p.loaded / p.total) * 100));
  progress.set(voiceId, pct);
  window.dispatchEvent(new CustomEvent('jb-voice-progress', { detail: { voiceId, pct } }));
}

/** Situação da voz humanizada de um idioma: none | loading | ready | broken. */
export function status(lang, persona) {
  const v = PIPER_VOICES[lang];
  const id = v ? v[persona === 'mary' ? 'mary' : 'john'] : null;
  if (!id || !supported()) return { state: 'none' };
  if (broken.has(id)) return { state: 'broken', id, error: errors.get(id) || 'erro desconhecido' };
  if (ready.has(id)) return { state: 'ready', id };
  return { state: sessions.has(id) ? 'loading' : 'idle', id, pct: progress.get(id) || 0 };
}

export function voiceFor(lang, persona) {
  const v = PIPER_VOICES[lang];
  const id = v ? v[persona === 'mary' ? 'mary' : 'john'] : null;
  return id && !broken.has(id) ? id : null;
}

function session(voiceId) {
  if (!sessions.has(voiceId)) {
    const p = lib().then(async (m) => {
      const s = new m.TtsSession({
        voiceId,
        wasmPaths: WASM_PATHS,
        progress: (pr) => emitProgress(voiceId, pr),
        logger: (msg) => console.debug('Piper:', msg),
      });
      await s.waitReady;
      // aquece o motor (phonemizer + primeira inferência) para a 1ª fala sair rápida
      await s.predict('Olá.').catch((e) => { throw e; });
      ready.set(voiceId, s);
      console.info('Piper: voz pronta', voiceId);
      window.dispatchEvent(new CustomEvent('jb-voice-progress', { detail: { voiceId, pct: 100, ready: true } }));
      return s;
    });
    p.catch((e) => {
      console.warn('Piper: voz indisponível', voiceId, e);
      errors.set(voiceId, String(e?.message || e).slice(0, 160));
      broken.add(voiceId);
      sessions.delete(voiceId);
      window.dispatchEvent(new CustomEvent('jb-voice-progress', { detail: { voiceId, pct: 100, failed: true } }));
    });
    sessions.set(voiceId, p);
  }
  return sessions.get(voiceId);
}

/** Começa a baixar/carregar as vozes antes de precisar delas, uma de cada vez (a 1ª fica pronta antes). */
let chain = Promise.resolve();
export function warmup(langs, persona, now = false) {
  if (!supported()) return;
  navigator.storage?.persist?.().catch(() => {}); // pede para o navegador não apagar as vozes salvas
  for (const l of langs) {
    const id = voiceFor(l, persona);
    if (!id || sessions.has(id) || ready.has(id)) continue;
    if (now) session(id).catch(() => {}); // aula aberta: carrega já
    else chain = chain.then(() => download(id)).catch(() => {}); // painel: só deixa salvo no aparelho
  }
}

export function supported() {
  return typeof WebAssembly !== 'undefined' && !!navigator.storage?.getDirectory;
}

/**
 * Gera o áudio (Blob WAV) de um trecho com a voz humanizada.
 * Se a voz ainda estiver baixando, espera até `waitMs` (a tela mostra o progresso).
 * Devolve null quando não existe voz humanizada para o caso ou ela falhou.
 */
// Ritmo da fala (multiplica o length_scale do modelo: maior = mais devagar e mais claro).
const RITMO = { pt: 1.2, alvo: 1.3, lento: 1.7 }; // calibrado pelo vídeo de referência (~5 sílabas/s na fala)

export async function synth(text, lang, persona, waitMs = 0, ritmo = 'pt') {
  if (!supported()) return null;
  const id = voiceFor(lang, persona);
  if (!id) return null;
  const key = `${id}|${ritmo}|${text}`;
  if (memo.has(key)) { const p = memo.get(key); memo.delete(key); return p; }
  let s = ready.get(id);
  if (!s) {
    const p = session(id);
    if (!waitMs) { p.catch(() => {}); return null; }
    let t;
    s = await Promise.race([p, new Promise((r) => { t = setTimeout(() => r(null), waitMs); })]).catch(() => null);
    clearTimeout(t);
    if (!s) return null;
  }
  return run(id, s, text, ritmo);
}

/** Gera antes o áudio de uma frase que vai ser falada logo (enquanto a anterior toca). */
export function prefetch(text, lang, persona, ritmo = 'pt') {
  const id = voiceFor(lang, persona);
  const s = id && ready.get(id);
  if (!s) return;
  const key = `${id}|${ritmo}|${text}`;
  if (memo.has(key)) return;
  if (memo.size > 30) memo.clear();
  memo.set(key, run(id, s, text, ritmo));
}

const memo = new Map();
const locks = new Map(); // uma frase por vez em cada voz

function run(id, s, text, ritmo = 'pt') {
  const prev = locks.get(id) || Promise.resolve();
  const p = prev.then(() => predictSafe(id, s, text, RITMO[ritmo] || 1));
  locks.set(id, p.catch(() => {}));
  return p;
}

async function predictSafe(id, s, text, lengthScale = 1) {
  let timer;
  try {
    return await Promise.race([
      s.predict(text, { lengthScale, sentenceSilence: lengthScale > 1.4 ? 0.5 : 0.3 }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('tempo esgotado')), SYNTH_TIMEOUT); }),
    ]);
  } catch (e) {
    console.warn('Piper falhou nesta frase', id, e);
    if (e?.message !== 'tempo esgotado') {
      errors.set(id, String(e?.message || e).slice(0, 160));
      broken.add(id);
      ready.delete(id);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const downloads = new Map(); // voiceId -> Promise (arquivo salvo no aparelho)

/** Só baixa a voz para o aparelho, sem carregar na memória (economiza RAM no celular). */
export function download(voiceId) {
  if (!downloads.has(voiceId)) {
    const p = lib().then((m) => m.ensureDownloaded(voiceId, (pr) => emitProgress(voiceId, pr)));
    p.catch(() => downloads.delete(voiceId));
    downloads.set(voiceId, p);
  }
  return downloads.get(voiceId);
}

/**
 * Tela de carregamento: baixa para o aparelho as vozes de todos os idiomas (em paralelo, com retomada)
 * e deixa carregada na memória só a de português, que é a primeira a falar.
 * onRow(lang, {state, pct, error}) é chamado a cada mudança.
 */
export async function prepare(langs, persona, onRow) {
  navigator.storage?.persist?.().catch(() => {});
  const jobs = [];
  for (const lang of [...new Set(langs)]) {
    const v = PIPER_VOICES[lang];
    const raw = v ? v[persona === 'mary' ? 'mary' : 'john'] : null;
    if (raw && broken.has(raw) && !ready.has(raw)) { broken.delete(raw); errors.delete(raw); sessions.delete(raw); } // nova tentativa
    const id = supported() ? voiceFor(lang, persona) : null;
    if (!id) { onRow(lang, { state: 'none' }); continue; }
    if (ready.has(id)) { onRow(lang, { state: 'ready' }); continue; }
    onRow(lang, { state: 'loading', pct: progress.get(id) || 0 });
    const onProg = (e) => { if (e.detail.voiceId === id && !e.detail.ready && !e.detail.failed) onRow(lang, { state: 'loading', pct: e.detail.pct }); };
    window.addEventListener('jb-voice-progress', onProg);
    jobs.push(download(id).then(
      () => onRow(lang, { state: 'ready' }),
      (e) => {
        console.warn('Piper: download falhou', id, e);
        errors.set(id, String(e?.message || e).slice(0, 160));
        onRow(lang, { state: 'broken', error: String(e?.message || e) });
      },
    ).finally(() => window.removeEventListener('jb-voice-progress', onProg)));
  }
  await Promise.all(jobs);
  // Deixa prontas (carregadas) as vozes desta aula: português primeiro, depois o idioma.
  for (const lang of [...new Set(langs)]) {
    const id = voiceFor(lang, persona);
    if (id) await session(id).catch(() => {});
  }
}
