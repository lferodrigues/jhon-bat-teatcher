// Voz natural do professor, gerada por API (nada de voz robótica do navegador).
//
// Fala inteira (body.segments): Gemini TTS do Google, uma chamada por fala do professor.
// Trecho solto (body.text), ordem de provedores:
//  1. ElevenLabs (ELEVENLABS_API_KEY): todos os idiomas, incluindo português, em streaming e ~100 ms de latência.
//  2. Groq Orpheus (GROQ_TTS=on): só para trechos em inglês, quando não há ElevenLabs.
//     A Groq hoje só tem vozes em inglês e árabe, então não serve para o português.
// Sem nenhum dos dois para o idioma pedido, responde 501 e o navegador usa a voz local como último recurso.
import { requireUser, sendError, onlyPost, httpError } from './_lib.js';
import { geminiSpeech, geminiKey } from './_gemini.js';
import { azureSpeech, azureKey } from './_azure.js';
import { liveSpeech, liveStream, liveLigada } from './_live.js';
import { conta } from './_admin.js';

const LANG_CODES = { pt: 'pt', en: 'en', es: 'es', it: 'it', ko: 'ko', zh: 'zh', de: 'de', la: 'it', ru: 'ru' };
const FALLBACK_MODEL = 'eleven_flash_v2_5';
let geminiPausaAte = 0; // memória da instância quente da função
let livePausaAte = 0;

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
    const { text, persona, lang = 'pt', slow = false, raiva = 0, segments, stream = false } = req.body || {};
    if (Array.isArray(segments)) {
      await requireUser(req);
      if (segments.length > 12) throw httpError(400, 'Fala longa demais.');
      // Cadeia de vozes na nuvem: Google (Gemini) -> Microsoft (Azure). Se as duas falharem, o navegador usa a voz reserva local.
      const o = { lang, persona, slow: !!slow, raiva: Number(raiva) || 0 };
      // Google sempre primeiro. Se ele acabou de falhar (cota), esta instância pula direto para a Azure por 60 s
      // e depois tenta o Google de novo; o app não decide mais isso.
      const semGemini = Date.now() < geminiPausaAte;
      if (!geminiKey() && !azureKey()) throw httpError(501, 'Nenhuma voz na nuvem configurada.');
      let out = null;
      let gErr = null;
      let aErr = null;
      let lErr = null;
      // 1º: API Live do Gemini (áudio nativo, sem limite de pedidos por minuto no grátis).
      const tentaLive = liveLigada() && Date.now() >= livePausaAte;
      const chars = segments.reduce((n, s) => n + String(s?.texto || '').length, 0);
      if (tentaLive) {
        try {
          if (stream) {
            // Toca enquanto gera: o navegador recebe o áudio aos pedaços.
            const r = await liveStream(segments, o, res);
            await conta('gemini_live', { pedidos: 1, chars, tokens: r.tokens || 0 });
            return;
          }
          out = await liveSpeech(segments, o); out.live = true;
        } catch (e) {
          if (res.headersSent) { res.end(); return; }
          lErr = e; livePausaAte = Date.now() + (e.status === 429 ? 60_000 : 15_000);
        }
      }
      if (!out && geminiKey() && !semGemini) {
        try { out = await geminiSpeech(segments, o); } catch (e) { gErr = e; if (e.status === 429 && azureKey()) geminiPausaAte = Date.now() + 60_000; }
      }
      if (!out && azureKey()) {
        try { out = await azureSpeech(segments, o); } catch (e) { aErr = e; }
      }
      const contagem = Promise.all([
        tentaLive ? conta('gemini_live', out?.live ? { pedidos: 1, chars, tokens: out.tokens || 0 } : { falhas: 1, cota_estourada: lErr?.status === 429 ? 1 : 0 }) : null,
        !out?.live && !semGemini && geminiKey() ? conta('gemini', out && out.model !== 'azure' ? { pedidos: 1, chars } : { falhas: 1, cota_estourada: gErr?.status === 429 ? 1 : 0 }) : null,
        out?.model === 'azure' ? conta('azure', { pedidos: 1, chars }) : aErr ? conta('azure', { falhas: 1 }) : null,
      ]);
      if (!out) {
        await contagem;
        const e = gErr || aErr || lErr;
        const cota = gErr?.cota || (semGemini ? 'pulado' : null) || aErr?.cota;
        if (cota || e?.status === 429) {
          res.status(429).json({ error: [lErr?.message, gErr?.message, aErr?.message].filter(Boolean).join(' / ') || 'Vozes da nuvem indisponíveis.', cota: gErr?.cota || (semGemini ? 'pulado' : 'minuto'), azure: azureKey() ? 'falhou' : 'sem', azureErro: aErr?.message || '' });
          return;
        }
        throw e || httpError(502, 'Vozes da nuvem indisponíveis.');
      }
      res.setHeader('Content-Type', out.mime);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-TTS-Provider', out.model === 'azure' ? 'azure' : out.live ? `gemini-live:${out.model}` : `gemini:${out.model}`);
      if (lErr) res.setHeader('X-Live-Falhou', String(lErr.message || 'erro').replace(/[^\x20-\x7e]/g, '').slice(0, 150));
      if (gErr) res.setHeader('X-Gemini-Falhou', gErr.cota || String(gErr.status || 'erro'));
      res.status(200).send(out.audio);
      await contagem;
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
