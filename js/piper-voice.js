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

// Vozes que não estão no espelho padrão da biblioteca: caminho completo.
const EXTRA_PATHS = {
  'pt_BR-dii': 'https://huggingface.co/OpenVoiceOS/pipertts_pt-BR_dii/resolve/main/dii_pt-BR.onnx', // voz feminina (CC BY-NC-ND, TigreGotico)
  'es_AR-daniela-high': RH + 'es/es_AR/daniela/high/es_AR-daniela-high.onnx',
  'it_IT-paola-medium': RH + 'it/it_IT/paola/medium/it_IT-paola-medium.onnx',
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
const SYNTH_TIMEOUT = 15000;

function emitProgress(voiceId, p) {
  if (!p || !p.total || !String(p.url).endsWith('.onnx')) return;
  window.dispatchEvent(new CustomEvent('jb-voice-progress', {
    detail: { voiceId, pct: Math.min(100, Math.round((p.loaded / p.total) * 100)) },
  }));
}

export function voiceFor(lang, persona) {
  const v = PIPER_VOICES[lang];
  const id = v ? v[persona === 'mary' ? 'mary' : 'john'] : null;
  return id && !broken.has(id) ? id : null;
}

function session(voiceId) {
  if (!sessions.has(voiceId)) {
    const p = lib().then(async (m) => {
      const s = new m.TtsSession({ voiceId, progress: (pr) => emitProgress(voiceId, pr) });
      await s.waitReady;
      ready.set(voiceId, s);
      console.info('Piper: voz pronta', voiceId);
      window.dispatchEvent(new CustomEvent('jb-voice-progress', { detail: { voiceId, pct: 100, ready: true } }));
      return s;
    });
    p.catch((e) => {
      console.warn('Piper: voz indisponível', voiceId, e);
      broken.add(voiceId);
      sessions.delete(voiceId);
      window.dispatchEvent(new CustomEvent('jb-voice-progress', { detail: { voiceId, pct: 100, failed: true } }));
    });
    sessions.set(voiceId, p);
  }
  return sessions.get(voiceId);
}

/** Começa a baixar/carregar as vozes antes de precisar delas. */
export function warmup(langs, persona) {
  if (!supported()) return;
  for (const l of langs) {
    const id = voiceFor(l, persona);
    if (id) session(id).catch(() => {});
  }
}

export function supported() {
  return typeof WebAssembly !== 'undefined' && !!navigator.storage?.getDirectory;
}

/**
 * Gera o áudio (Blob WAV) de um trecho, ou null se a voz Piper ainda não estiver pronta.
 * Nunca espera o download: enquanto a voz baixa, o app fala com a voz do navegador.
 */
export async function synth(text, lang, persona) {
  if (!supported()) return null;
  const id = voiceFor(lang, persona);
  if (!id) return null;
  const s = ready.get(id);
  if (!s) { session(id).catch(() => {}); return null; }
  let timer;
  try {
    return await Promise.race([
      s.predict(text),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('tempo esgotado')), SYNTH_TIMEOUT); }),
    ]);
  } catch (e) {
    console.warn('Piper falhou, usando voz do navegador', id, e);
    broken.add(id);
    ready.delete(id);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
