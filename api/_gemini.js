// Voz do professor pelo Gemini TTS do Google (chave grátis do Google AI Studio em GEMINI_API_KEY).
// Uma chamada por fala inteira do professor (português + frase no idioma), para gastar pouco da cota grátis.
import { httpError } from './_lib.js';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
// Cada modelo tem a sua própria cota diária: se um estoura, tenta o próximo.
const MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview'];

export const NOMES = {
  en: 'English (British accent)', es: 'Spanish (Spain)', it: 'Italian', ru: 'Russian', de: 'German',
  ko: 'Korean', zh: 'Mandarin Chinese', la: 'Latin (ecclesiastical, Italian-style pronunciation)',
};

export function geminiKey() {
  return (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
}

function modelList() {
  const env = (process.env.GEMINI_TTS_MODEL || '').trim();
  return env ? [env, ...MODELS.filter((m) => m !== env)] : MODELS;
}

export function voz(persona) {
  // John sempre masculino, Mary sempre feminina.
  return persona === 'mary'
    ? process.env.GEMINI_VOICE_MARY || 'Sulafat'
    : process.env.GEMINI_VOICE_JOHN || 'Puck';
}

export function humorStyle(raiva) {
  if (raiva >= 80) return 'Now he is FURIOUS, screaming with real rage and hatred: very loud, harsh, fast and explosive, like someone losing his temper (UPPERCASE words are shouted), but still understandable.';
  if (raiva >= 50) return 'He is getting impatient and a bit annoyed, sighing, sarcastic.';
  return 'Warm, friendly, patient and encouraging, with a light smile in the voice.';
}

/** Monta o texto (com pausas) e um estilo para cada trecho. */
export function montaFala(segments, { lang, raiva, slow }) {
  const nome = NOMES[lang] || 'the target language';
  const grita = segments.some((s) => /!!/.test(s.texto || '') || (String(s.texto || '').replace(/[^A-Za-zÀ-ÿ]/g, '').length > 12 && String(s.texto || '').replace(/[^A-ZÀ-Þ]/g, '').length / String(s.texto || '').replace(/[^A-Za-zÀ-ÿ]/g, '').length > 0.35));
  const ptStyle = `A Brazilian language teacher on a voice call, speaking natural Brazilian Portuguese (pt-BR). ${grita ? humorStyle(100) : `Calm, fluid, conversational pace, never rushed, with natural breathing pauses. ${humorStyle(raiva)}`}`;
  const alvoStyle = slow
    ? `Say this ${nome} phrase very slowly and clearly, with native ${nome} pronunciation, like a teacher modeling it word by word for a student to repeat.`
    : `Say this ${nome} phrase slowly and clearly with native ${nome} pronunciation, like a teacher modeling it for a student to repeat.`;
  let text = '';
  const annotations = [];
  let prev = null;
  for (const s of segments) {
    const t = String(s.texto || '').replace(/[*_#`<>]/g, '').trim();
    if (!t) continue;
    const alvo = s.idioma === 'alvo';
    if (text) text += prev !== alvo ? ' <long pause> ' : ' <short pause> ';
    const start = Buffer.byteLength(text);
    text += t;
    annotations.push({ type: 'speech_metadata', style: alvo ? alvoStyle : ptStyle, start_index: start, end_index: Buffer.byteLength(text) });
    prev = alvo;
  }
  return { text, annotations };
}

async function pedir(model, key, { text, annotations }, persona) {
  return fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      store: false,
      input: [{ type: 'user_input', content: [{ type: 'text', text, annotations }] }],
      response_format: { type: 'audio', mime_type: 'audio/mp3' },
      generation_config: { speech_config: [{ voice: voz(persona) }] },
    }),
  });
}

function audioDe(json) {
  const steps = json?.steps || [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const st = steps[i];
    if (st.type !== 'model_output') continue;
    for (const c of st.content || []) if (c.type === 'audio' && c.data) return c;
  }
  return json?.output_audio?.data ? json.output_audio : null;
}

/** Devolve { audio: Buffer, mime, model } ou lança httpError (429 com .cota = 'dia' | 'minuto'). */
export async function geminiSpeech(segments, opts) {
  const key = geminiKey();
  if (!key) throw httpError(501, 'GEMINI_API_KEY não configurada.');
  const fala = montaFala(segments, opts);
  if (!fala.text) throw httpError(400, 'Texto vazio.');
  if (fala.text.length > 2500) throw httpError(400, 'Texto longo demais.');
  let cota = null;
  let ultimo = '';
  for (const model of modelList()) {
    let r = await pedir(model, key, fala, opts.persona);
    if (r.status === 400) {
      console.warn('gemini tts 400 com estilos, tentando sem', model, (await r.text()).slice(0, 300));
      r = await pedir(model, key, { text: fala.text, annotations: [] }, opts.persona);
    }
    if (r.ok) {
      const a = audioDe(await r.json());
      if (a) return { audio: Buffer.from(a.data, 'base64'), mime: a.mime_type || 'audio/mp3', model };
      ultimo = `${model}: resposta sem áudio`;
      continue;
    }
    const body = await r.text();
    ultimo = `${model}: ${r.status} ${body.slice(0, 300)}`;
    console.warn('gemini tts', ultimo);
    if (r.status === 429) { cota = /per[ _-]?day|daily/i.test(body) ? 'dia' : cota || 'minuto'; continue; }
    if (r.status === 404 || r.status === 400) continue; // modelo indisponível nesta conta: tenta o próximo
    if (r.status === 401 || r.status === 403) throw httpError(502, 'A chave do Gemini foi recusada (GEMINI_API_KEY).');
  }
  if (cota) { const e = httpError(429, 'Cota grátis do Gemini TTS esgotada.'); e.cota = cota; throw e; }
  throw httpError(502, `Gemini TTS falhou (${ultimo.slice(0, 200)})`);
}
