// Transcreve a fala do aluno com o Whisper da Groq.
import { conta } from './_admin.js';
import { requireUser, sendError, onlyPost, groqKey, groqError, httpError } from './_lib.js';

const LANGS = { en: 'en', es: 'es', it: 'it', ko: 'ko', zh: 'zh', de: 'de', la: 'la', ru: 'ru', pt: 'pt' };

export default async function handler(req, res) {
  try {
    onlyPost(req);
    await requireUser(req);
    const { audio, mime = 'audio/webm', lang } = req.body || {};
    if (!audio || typeof audio !== 'string') throw httpError(400, 'Áudio ausente.');
    const buf = Buffer.from(audio, 'base64');
    if (buf.length > 3_500_000) throw httpError(413, 'Áudio muito longo. Fale frases mais curtas.');

    const ext = mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([buf], { type: mime }), `fala.${ext}`);
    form.append('model', process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo');
    form.append('response_format', 'json');
    form.append('temperature', '0');
    // Dica de idioma ajuda o Whisper quando o aluno fala o idioma-alvo.
    if (lang && LANGS[lang] && lang !== 'la') form.append('language', LANGS[lang]);

    const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${groqKey()}`, 'User-Agent': 'jhon-bat/1.0' },
      body: form,
    });
    if (!r.ok) throw await groqError(r, 'stt');
    const data = await r.json();
    res.status(200).json({ text: (data.text || '').trim() });
    await conta('whisper', { pedidos: 1 });
  } catch (err) {
    sendError(res, err);
  }
}
