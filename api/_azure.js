// Voz reserva na nuvem: Microsoft Azure AI Speech (vozes neurais), usada quando o Gemini do Google
// estoura a cota ou falha. Chave grátis (plano F0) em AZURE_SPEECH_KEY + AZURE_SPEECH_REGION (ex.: brazilsouth).
// Uma chamada por fala inteira, em SSML: português com voz brasileira e a frase com voz nativa do idioma.
import { httpError } from './_lib.js';

// John sempre masculino, Mary sempre feminina.
const VOZES = {
  pt: ['pt-BR-AntonioNeural', 'pt-BR-FranciscaNeural'],
  en: ['en-GB-RyanNeural', 'en-GB-SoniaNeural'],
  es: ['es-ES-AlvaroNeural', 'es-ES-ElviraNeural'],
  it: ['it-IT-DiegoNeural', 'it-IT-ElsaNeural'],
  la: ['it-IT-DiegoNeural', 'it-IT-ElsaNeural'], // latim eclesiástico: pronúncia italiana
  ru: ['ru-RU-DmitryNeural', 'ru-RU-SvetlanaNeural'],
  de: ['de-DE-ConradNeural', 'de-DE-KatjaNeural'],
  ko: ['ko-KR-InJoonNeural', 'ko-KR-SunHiNeural'],
  zh: ['zh-CN-YunxiNeural', 'zh-CN-XiaoxiaoNeural'],
};

export function azureKey() {
  return (process.env.AZURE_SPEECH_KEY || '').trim();
}
function azureRegion() {
  return (process.env.AZURE_SPEECH_REGION || 'brazilsouth').trim().toLowerCase().replace(/\s+/g, '');
}

function voz(lang, persona) {
  const par = VOZES[lang] || VOZES.pt;
  const i = persona === 'mary' ? 1 : 0;
  const env = process.env[`AZURE_VOICE_${persona === 'mary' ? 'MARY' : 'JOHN'}_${lang.toUpperCase()}`];
  return (env || par[i]).trim();
}

const xml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

/** Monta o SSML da fala inteira. */
export function montaSsml(segments, { lang, persona, slow, raiva }) {
  const ptVoz = voz('pt', persona);
  const alvoVoz = voz(lang, persona);
  // Bravo fala um pouco mais rápido e mais alto; a frase no idioma sempre mais devagar.
  const ptRate = raiva >= 80 ? '+8%' : raiva >= 50 ? '+4%' : '-4%';
  const ptPitch = raiva >= 80 ? '+6%' : '+0%';
  const alvoRate = slow ? '-35%' : '-18%';
  let corpo = '';
  let prev = null;
  for (const s of segments) {
    const t = String(s.texto || '').replace(/[*_#`]/g, '').trim();
    if (!t) continue;
    const alvo = s.idioma === 'alvo';
    const pausa = prev === null ? '' : `<break time="${prev !== alvo ? 550 : 300}ms"/>`;
    corpo += alvo
      ? `<voice name="${alvoVoz}">${pausa}<prosody rate="${alvoRate}">${xml(t)}</prosody></voice>`
      : `<voice name="${ptVoz}">${pausa}<prosody rate="${ptRate}" pitch="${ptPitch}">${xml(t)}</prosody></voice>`;
    prev = alvo;
  }
  if (!corpo) return '';
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="pt-BR">${corpo}</speak>`;
}

/** Confere a chave e a região sem gastar caracteres (pede só um token de acesso). */
export async function azureTeste() {
  const key = azureKey();
  if (!key) return 'não configurado: crie AZURE_SPEECH_KEY e AZURE_SPEECH_REGION na Vercel e faça Redeploy';
  try {
    const r = await fetch(`https://${azureRegion()}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
      method: 'POST', headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Length': '0' },
    });
    if (r.ok) return `ok, chave aceita pela Microsoft (região ${azureRegion()})`;
    if (r.status === 401 || r.status === 403) return `RECUSADA (${r.status}): a chave não vale para a região "${azureRegion()}". Confira se AZURE_SPEECH_REGION é a mesma região do recurso (ex.: brazilsouth, eastus) e se copiou a Chave 1 inteira`;
    return `erro ${r.status} da Microsoft na região "${azureRegion()}"`;
  } catch (e) {
    return `não conectou na região "${azureRegion()}" (${e.message}): a região está escrita certo?`;
  }
}

/** Devolve { audio: Buffer, mime, model } ou lança httpError (429 com .cota quando estourar). */
export async function azureSpeech(segments, opts) {
  const key = azureKey();
  if (!key) throw httpError(501, 'AZURE_SPEECH_KEY não configurada.');
  const ssml = montaSsml(segments, opts);
  if (!ssml) throw httpError(400, 'Texto vazio.');
  const r = await fetch(`https://${azureRegion()}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'jhon-bat',
    },
    body: ssml,
  });
  if (r.ok) return { audio: Buffer.from(await r.arrayBuffer()), mime: 'audio/mpeg', model: 'azure' };
  const body = (await r.text().catch(() => '')).slice(0, 300);
  console.warn('azure tts', r.status, body);
  if (r.status === 401 || r.status === 403) throw httpError(502, 'A chave da Azure foi recusada (confira AZURE_SPEECH_KEY e AZURE_SPEECH_REGION).');
  if (r.status === 429) { const e = httpError(429, 'Limite da voz da Azure atingido.'); e.cota = 'minuto'; throw e; }
  throw httpError(502, `Azure TTS falhou (${r.status} ${body.slice(0, 120)})`);
}
