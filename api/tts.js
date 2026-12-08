// Voz ultra-realista OPCIONAL via ElevenLabs. Sem ELEVENLABS_API_KEY, responde 501
// e o navegador usa as vozes neurais locais (Web Speech API).
import { requireUser, sendError, onlyPost, httpError } from './_lib.js';

export default async function handler(req, res) {
  try {
    onlyPost(req);
    const key = process.env.ELEVENLABS_API_KEY;
    if (!key) throw httpError(501, 'TTS externo não configurado.');
    await requireUser(req);
    const { text, persona } = req.body || {};
    if (!text || typeof text !== 'string' || text.length > 1200) throw httpError(400, 'Texto inválido.');
    const voice = persona === 'mary'
      ? process.env.ELEVENLABS_VOICE_MARY || '21m00Tcm4TlvDNcAIGaX'
      : process.env.ELEVENLABS_VOICE_JOHN || 'pNInz6obpgDQGcFmaJgB';
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        model_id: process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2',
        voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true },
      }),
    });
    if (!r.ok) {
      console.error('elevenlabs', r.status, await r.text());
      throw httpError(502, 'Falha na voz externa.');
    }
    const audio = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(audio);
  } catch (err) {
    sendError(res, err);
  }
}
