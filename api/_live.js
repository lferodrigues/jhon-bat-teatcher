// Voz do professor pela API Live do Gemini (modelos de áudio nativo, ex. "Gemini 2.5 Flash Native Audio Dialog").
// No nível grátis esses modelos não têm limite de pedidos por minuto e aguentam 1 milhão de tokens por minuto,
// bem mais que os modelos TTS (3 pedidos por minuto). Mas a Live é feita para conversar, não para ler texto:
// por isso o servidor pede para ler EXATAMENTE o texto e confere a transcrição do próprio áudio. Se o modelo
// inventar ou pular coisa, a fala é descartada e o app cai no Gemini TTS, depois na Azure.
import WebSocket from 'ws';
import { httpError } from './_lib.js';
import { geminiKey, NOMES, humorStyle, voz } from './_gemini.js';
import { semelhanca, normaliza } from './_compara.js';

const WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
// Usados se a lista de modelos da conta não puder ser lida.
const PADRAO = ['gemini-2.5-flash-native-audio-preview-12-2025', 'gemini-2.5-flash-native-audio-preview-09-2025', 'gemini-3.1-flash-live-preview'];
const TEMPO_MAX = 15_000;

let modelosCache = null;
let modelosEm = 0;
const ruins = new Map(); // modelo -> até quando pular (não existe nesta conta ou leu errado demais)

export function liveLigada() {
  return !!geminiKey() && (process.env.GEMINI_LIVE || 'on') !== 'off';
}

function prioridade(nome) {
  if (/native-audio/.test(nome)) return 0; // o da tela do Felipe: 1M tokens/min
  if (/live/.test(nome) && !/translate|transcribe/.test(nome)) return 1;
  return 9;
}

/** Modelos Live disponíveis nesta chave, do mais indicado para o menos. */
async function modelos(key) {
  const env = (process.env.GEMINI_LIVE_MODEL || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (env.length) return env;
  if (modelosCache && Date.now() - modelosEm < 30 * 60_000) return modelosCache;
  let lista = [];
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
      headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(4000),
    });
    if (r.ok) {
      const j = await r.json();
      lista = (j.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('bidiGenerateContent'))
        .map((m) => String(m.name).replace(/^models\//, ''))
        .filter((n) => prioridade(n) < 9)
        .sort((a, b) => prioridade(a) - prioridade(b) || b.localeCompare(a));
    }
  } catch (e) { console.warn('live: lista de modelos falhou', e.message); }
  modelosCache = lista.length ? lista : PADRAO;
  modelosEm = Date.now();
  return modelosCache;
}

function limpa(t) {
  return String(t || '').replace(/[*_#`<>[\]{}]/g, '').replace(/\s+/g, ' ').trim();
}

function instrucoes({ lang, raiva, slow }) {
  const nome = NOMES[lang] || 'the target language';
  return [
    'You are a text-to-speech voice actor, NOT a chat assistant.',
    'Every user message is a script. Read the script aloud EXACTLY as written, word for word, in the same order.',
    'Never answer it, never react to it, never greet, never add or skip words, never translate, never comment. Do not say "okay" or "sure". Only read the script, then stop.',
    'The script mixes Brazilian Portuguese (pt-BR) and lines in ' + nome + '.',
    'Read the Portuguese parts as a Brazilian language teacher on a relaxed voice call: natural pt-BR accent, calm, fluid, conversational pace with natural pauses.',
    `Read the ${nome} parts with native ${nome} pronunciation, ${slow ? 'very slowly, word by word' : 'slowly and clearly'}, like a teacher modeling a phrase for the student to repeat. Pause briefly before and after them.`,
    'Emotion: ' + humorStyle(raiva),
  ].join('\n');
}

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** Uma sessão Live: manda o roteiro, junta o áudio PCM e a transcrição. */
function sessao(model, key, script, o) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(process.env.GEMINI_LIVE_WS || WS_URL, { headers: { 'x-goog-api-key': key } });
    const partes = [];
    let rate = 24000;
    let transcricao = '';
    let tokens = 0;
    let fim = false;
    const acaba = (err, val) => {
      if (fim) return; fim = true; clearTimeout(timer);
      try { ws.close(); } catch { /* já fechou */ }
      err ? reject(err) : resolve(val);
    };
    const timer = setTimeout(() => acaba(Object.assign(new Error('demorou demais'), { tipo: 'tempo' })), TEMPO_MAX);
    ws.on('open', () => {
      ws.send(JSON.stringify({
        setup: {
          model: `models/${model}`,
          generationConfig: {
            responseModalities: ['AUDIO'],
            temperature: 0.4,
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voz(o.persona) } } },
          },
          systemInstruction: { parts: [{ text: instrucoes(o) }] },
          outputAudioTranscription: {},
        },
      }));
    });
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.setupComplete) {
        const texto = `SCRIPT (read aloud exactly, nothing else):\n${script}`;
        if (/^gemini-2\./.test(model)) {
          ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: texto }] }], turnComplete: true } }));
        } else {
          ws.send(JSON.stringify({ realtimeInput: { text: texto } }));
        }
        return;
      }
      if (m.usageMetadata?.totalTokenCount) tokens = m.usageMetadata.totalTokenCount;
      const sc = m.serverContent;
      if (!sc) { if (m.goAway) acaba(new Error('sessão encerrada pelo Google')); return; }
      for (const p of sc.modelTurn?.parts || []) {
        const d = p.inlineData;
        if (d?.data && /^audio\/pcm/.test(d.mimeType || 'audio/pcm')) {
          const r = /rate=(\d+)/.exec(d.mimeType || '');
          if (r) rate = Number(r[1]);
          partes.push(Buffer.from(d.data, 'base64'));
        }
      }
      if (sc.outputTranscription?.text) transcricao += sc.outputTranscription.text;
      if (sc.turnComplete) acaba(null, { pcm: Buffer.concat(partes), rate, transcricao, tokens });
    });
    ws.on('close', (code, motivo) => {
      const txt = motivo?.toString() || '';
      if (!fim) acaba(Object.assign(new Error(`fechou ${code} ${txt}`.trim()), { code, motivo: txt }));
    });
    ws.on('error', (e) => acaba(e));
  });
}

/** Devolve { audio: Buffer WAV, mime, model, tokens } ou lança httpError (429 com .cota quando é limite). */
export async function liveSpeech(segments, opts) {
  const key = geminiKey();
  if (!key) throw httpError(501, 'GEMINI_API_KEY não configurada.');
  const script = segments.map((s) => limpa(s.texto)).filter(Boolean).join('\n');
  if (!script) throw httpError(400, 'Texto vazio.');
  const inicio = Date.now();
  let cota = false;
  let ultimo = '';
  for (const model of await modelos(key)) {
    if ((ruins.get(model) || 0) > Date.now()) continue;
    if (Date.now() - inicio > 6_000) break; // deixa tempo para o Gemini TTS / Azure
    try {
      const r = await sessao(model, key, script, opts);
      const seg = r.pcm.length / 2 / r.rate;
      const sim = r.transcricao ? semelhanca(r.transcricao, script, 'pt') : null;
      const porChar = seg / script.length;
      // Confere se leu o roteiro: pela transcrição do áudio ou, sem ela, pela duração.
      const sobra = r.transcricao ? normaliza(r.transcricao, 'pt').length / Math.max(1, normaliza(script, 'pt').length) : 1;
      const leu = seg > 0.4 && porChar < 0.25 && (sim === null ? porChar > 0.03 : sim >= 0.6 && sobra < 1.4);
      if (!leu) {
        ultimo = `${model}: não leu o texto (${sim === null ? `${seg.toFixed(1)} s` : Math.round(sim * 100) + '%'})`;
        console.warn('live', ultimo, '| ouviu:', r.transcricao.slice(0, 200));
        continue;
      }
      return { audio: wav(r.pcm, r.rate), mime: 'audio/wav', model, tokens: r.tokens, semelhanca: sim };
    } catch (e) {
      ultimo = `${model}: ${e.message}`.slice(0, 300);
      console.warn('live', ultimo);
      if (/quota|exceed|exhaust|rate limit|429/i.test(e.motivo || e.message)) { cota = true; continue; }
      if (/not found|not supported|unsupported|invalid|1007|1008|404/i.test(e.motivo || e.message)) ruins.set(model, Date.now() + 30 * 60_000);
      if (/api key|permission|unauthori|1008.*key/i.test(e.motivo || '')) throw httpError(502, 'A chave do Gemini foi recusada na API Live.');
    }
  }
  if (cota) { const e = httpError(429, 'Limite da API Live do Gemini atingido.'); e.cota = 'minuto'; throw e; }
  throw httpError(502, `Gemini Live falhou (${ultimo.slice(0, 200)})`);
}
