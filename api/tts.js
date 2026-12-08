// Voz natural do professor, gerada por API (nada de voz robótica do navegador).
//
// Fala inteira (body.segments): Gemini TTS do Google, uma chamada por fala do professor.
// Trecho solto (body.text), ordem de provedores:
//  1. ElevenLabs (ELEVENLABS_API_KEY): todos os idiomas, incluindo português, em streaming e ~100 ms de latência.
//  2. Groq Orpheus (GROQ_TTS=on): só para trechos em inglês, quando não há ElevenLabs.
//     A Groq hoje só tem vozes em inglês e árabe, então não serve para o português.
// Sem nenhum dos dois para o idioma pedido, responde 501 e o navegador usa a voz local como último recurso.
import { requireUser, sendError, onlyPost, httpError } from './_lib.js';
import { geminiSpeech } from './_gemini.js';

const LANG_CODES = { pt: 'pt', en: 'en', es: 'es', it: 'it', ko: 'ko', zh: 'zh', de: 'de', la: 'it', ru: 'ru' };
const FALLBACK_MODEL = 'eleven_flash_v2_5';

function elevenVoice(persona) {
  return persona === 'mary'
    ? process.env.ELEVENLABS_VOICE_MARY || 'EXAVITQu4vr4xnSDxMaL'
    : process.env.ELEVENLABS_VOICE_JOHN || 'nPczCjzI2devNBz1zQrb';
}

async function elevenRequest(model, { text, persona, lang, slow, raiva }) {
  const angry = raiva >= 60;
  const body = {
    text,
    model_id: model,
    voice_settings: {
      stability: angry ? 0.3 : 0.5,
      similarity_boost: 0.8,
      style: angry ? 0.6 : 0.25,
      use_speaker_boost: true,
      speed: slow ? 0.8 : 1.0,
    },
  };
  if (LANG_CODES[lang]) body.language_code = LANG_CODES[lang];
  return fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${elevenVoice(persona)}/stream?output_format=mp3_44100_64`,
    {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify(body),
    }
  );
}

async function pipe(res, upstream, contentType, provider) {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-TTS-Provider', provider);
  res.status(200);
  for await (const chunk of upstream.body) res.write(chunk);
  res.end();
}

async function viaElevenLabs(res, p) {
  const model = process.env.ELEVENLABS_MODEL || 'eleven_v4_turbo';
  let r = await elevenRequest(model, p);
  if ((r.status === 400 || r.status === 422) && model !== FALLBACK_MODEL) {
    console.warn('elevenlabs: modelo', model, 'recusou o pedido, usando', FALLBACK_MODEL, await r.text());
    r = await elevenRequest(FALLBACK_MODEL, p);
  }
  if (!r.ok) {
    console.error('elevenlabs', r.status, await r.text());
    throw httpError(502, 'Falha na voz.');
  }
  await pipe(res, r, 'audio/mpeg', 'elevenlabs');
}

async function viaGroq(res, { text, persona, raiva }) {
  // Direções de voz do Orpheus combinando com o humor do morcego.
  const tag = raiva >= 80 ? '[piercing shout] ' : raiva >= 45 ? '[exasperated] ' : '[warm] ';
  const voice = persona === 'mary'
    ? process.env.GROQ_TTS_VOICE_MARY || 'hannah'
    : process.env.GROQ_TTS_VOICE_JOHN || 'troy';
  const r = await fetch('https://api.groq.com/openai/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json', 'User-Agent': 'jhon-bat/1.0' },
    body: JSON.stringify({
      model: process.env.GROQ_TTS_MODEL || 'canopylabs/orpheus-v1-english',
      voice,
      input: (tag + text).slice(0, 200),
      response_format: 'wav',
    }),
  });
  if (!r.ok) {
    console.error('groq tts', r.status, await r.text());
    throw httpError(502, 'Falha na voz.');
  }
  await pipe(res, r, 'audio/wav', 'groq');
}

export default async function handler(req, res) {
  try {
    onlyPost(req);
    const { text, persona, lang = 'pt', slow = false, raiva = 0, segments } = req.body || {};
    if (Array.isArray(segments)) {
      await requireUser(req);
      if (segments.length > 12) throw httpError(400, 'Fala longa demais.');
      try {
        const out = await geminiSpeech(segments, { lang, persona, slow: !!slow, raiva: Number(raiva) || 0 });
        res.setHeader('Content-Type', out.mime);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-TTS-Provider', `gemini:${out.model}`);
        res.status(200).send(out.audio);
      } catch (e) {
        if (e.status === 429) { res.status(429).json({ error: e.message, cota: e.cota }); return; }
        throw e;
      }
      return;
    }
    const useEleven = !!process.env.ELEVENLABS_API_KEY;
    const useGroq = !useEleven && lang === 'en' && !!process.env.GROQ_API_KEY && process.env.GROQ_TTS === 'on';
    if (!useEleven && !useGroq) throw httpError(501, 'Sem voz por API para este idioma.');
    await requireUser(req);
    if (!text || typeof text !== 'string' || text.length > 600) throw httpError(400, 'Texto inválido.');
    const p = { text, persona, lang, slow: !!slow, raiva: Number(raiva) || 0 };
    if (useEleven) await viaElevenLabs(res, p);
    else await viaGroq(res, p);
  } catch (err) {
    if (res.headersSent) { res.end(); return; }
    sendError(res, err);
  }
}
