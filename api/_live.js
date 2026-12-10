// Voz do professor pela API Live do Gemini (modelos de áudio nativo, ex. "Gemini 2.5 Flash Native Audio Dialog").
// No nível grátis esses modelos não têm limite de pedidos por minuto e aguentam 1 milhão de tokens por minuto,
// bem mais que os modelos TTS (3 pedidos por minuto). Mas a Live é feita para conversar, não para ler texto:
// por isso o servidor pede para ler EXATAMENTE o texto e confere a transcrição do próprio áudio. Se o modelo
// inventar ou pular coisa, a fala é descartada e o app cai no Gemini TTS, depois na Azure.
import WebSocket from 'ws';
import { httpError } from './_lib.js';
import { geminiKey, NOMES, voz } from './_gemini.js';
import { semelhanca, normaliza } from './_compara.js';

const WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
// Usados se a lista de modelos da conta não puder ser lida.
const PADRAO = ['gemini-2.5-flash-native-audio-preview-12-2025', 'gemini-2.5-flash-native-audio-preview-09-2025', 'gemini-3.1-flash-live-preview'];
// A Live gera o áudio mais ou menos no ritmo da fala: uma fala de 20 s leva uns 20 s para chegar inteira.
// Por isso o limite é de silêncio (nada chegando) e não do tempo total.
const OCIOSO = 8_000;
const TEMPO_MAX = 50_000;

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

/** Texto gritado (muita MAIÚSCULA ou "!!")? Aí a voz também grita, mesmo que a raiva salva ainda não tenha subido. */
export function gritando(texto) {
  const t = String(texto || '');
  const letras = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
  const maius = letras.replace(/[^A-ZÀ-Þ]/g, '').length;
  return /!!/.test(t) || (letras.length > 12 && maius / letras.length > 0.35);
}

// Curta de propósito: cada sessão paga estes tokens de novo.
function instrucoes({ lang, raiva }, script = '') {
  const nome = NOMES[lang] || 'the target language';
  const humor = raiva >= 80 || gritando(script)
    ? 'FURIOUS: scream with real rage and hatred, loud, harsh, fast and explosive, like someone losing their temper; UPPERCASE words are shouted.'
    : raiva >= 50 ? 'Angry and impatient, raising the voice, sharp and sarcastic.' : 'Warm, friendly.';
  return `Text-to-speech only. Read ALL of the user text aloud, word for word, from the first to the last word, then stop. No replies or extra words. Portuguese parts: natural Brazilian teacher. ${nome} parts: native accent, slow and clear. Emotion: ${humor}`;
}

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/**
 * Uma sessão Live: manda o roteiro e repassa o áudio PCM e a transcrição conforme chegam.
 * ev.audio(buf, rate) e ev.texto(transcricaoAteAgora) podem devolver 'parar' para encerrar na hora.
 */
function sessao(model, key, script, o, ev = {}, tempoMax = TEMPO_MAX) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(process.env.GEMINI_LIVE_WS || WS_URL, { headers: { 'x-goog-api-key': key } });
    const partes = [];
    let rate = 24000;
    let transcricao = '';
    let tokens = 0;
    let fim = false;
    let continuou = false;
    const envia = (texto) => {
      if (/^gemini-2\./.test(model)) {
        ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: texto }] }], turnComplete: true } }));
      } else {
        ws.send(JSON.stringify({ realtimeInput: { text: texto } }));
      }
    };
    const acaba = (err) => {
      if (fim) return; fim = true; clearTimeout(timer); clearTimeout(ocioso);
      try { ws.close(); } catch { /* já fechou */ }
      err ? reject(err) : resolve({ pcm: Buffer.concat(partes), rate, transcricao, tokens });
    };
    const timer = setTimeout(() => acaba(Object.assign(new Error('demorou demais'), { tipo: 'tempo' })), tempoMax);
    let ocioso = null;
    const vivo = () => { clearTimeout(ocioso); ocioso = setTimeout(() => acaba(Object.assign(new Error('parou de responder'), { tipo: 'tempo' })), OCIOSO); };
    vivo();
    ws.on('open', () => {
      ws.send(JSON.stringify({
        setup: {
          model: `models/${model}`,
          generationConfig: {
            responseModalities: ['AUDIO'],
            temperature: 0.3,
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voz(o.persona) } } },
          },
          systemInstruction: { parts: [{ text: instrucoes(o, script) }] },
          outputAudioTranscription: {},
        },
      }));
    });
    ws.on('message', (raw) => {
      vivo();
      let m;
      try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.setupComplete) { envia(script); return; }
      if (m.usageMetadata?.totalTokenCount) tokens = m.usageMetadata.totalTokenCount;
      const sc = m.serverContent;
      if (!sc) { if (m.goAway) acaba(new Error('sessão encerrada pelo Google')); return; }
      for (const p of sc.modelTurn?.parts || []) {
        const d = p.inlineData;
        if (d?.data && /^audio\/pcm/.test(d.mimeType || 'audio/pcm')) {
          const r = /rate=(\d+)/.exec(d.mimeType || '');
          if (r) rate = Number(r[1]);
          const buf = Buffer.from(d.data, 'base64');
          partes.push(buf);
          if (ev.audio?.(buf, rate) === 'parar') return acaba();
        }
      }
      if (sc.outputTranscription?.text) {
        transcricao += sc.outputTranscription.text;
        if (ev.texto?.(transcricao) === 'parar') return acaba();
      }
      if (sc.turnComplete) {
        // Parou antes do fim do texto? Manda ler o resto na mesma sessão (uma vez).
        const resto = !continuou && faltou(transcricao, script);
        if (resto) { continuou = true; envia(resto); return; }
        acaba();
      }
    });
    ws.on('close', (code, motivo) => {
      const txt = motivo?.toString() || '';
      if (!fim) acaba(Object.assign(new Error(`fechou ${code} ${txt}`.trim()), { code, motivo: txt }));
    });
    ws.on('error', (e) => acaba(e));
  });
}

/** Se a transcrição cobriu bem menos que o roteiro, devolve o trecho que faltou ler (ou null). */
export function faltou(transcricao, script) {
  if (!transcricao) return null;
  const t = normaliza(transcricao, 'pt').split(' ').filter(Boolean).length;
  const palavras = String(script).split(/\s+/).filter(Boolean);
  if (palavras.length < 6 || t >= palavras.length * 0.6 || palavras.length - t < 3) return null;
  return palavras.slice(Math.max(0, t - 1)).join(' ');
}

/** Começo da transcrição bate com o começo do roteiro? (null = ainda não dá para dizer) */
function comecoBate(transcricao, script) {
  const t = normaliza(transcricao, 'pt').split(' ').filter(Boolean);
  if (t.length < 2) return null;
  const s = normaliza(script, 'pt').split(' ').filter(Boolean);
  const n = Math.min(t.length, s.length, 8);
  return semelhanca(t.slice(0, n).join(' '), s.slice(0, n).join(' '), 'pt') >= 0.5;
}

function trataErro(e, model, estado) {
  estado.ultimo = `${model}: ${e.message}`.slice(0, 300);
  console.warn('live', estado.ultimo);
  if (/quota|exceed|exhaust|rate limit|429/i.test(e.motivo || e.message)) { estado.cota = true; return; }
  if (/not found|not supported|unsupported|invalid|1007|1008|404/i.test(e.motivo || e.message)) ruins.set(model, Date.now() + 30 * 60_000);
  if (/api key|permission|unauthori/i.test(e.motivo || '')) throw httpError(502, 'A chave do Gemini foi recusada na API Live.');
}

function falhaFinal(estado) {
  if (estado.cota) { const e = httpError(429, 'Limite da API Live do Gemini atingido.'); e.cota = 'minuto'; return e; }
  return httpError(502, `Gemini Live falhou (${estado.ultimo.slice(0, 200)})`);
}

export function roteiro(segments) {
  return segments.map((s) => limpa(s.texto)).filter(Boolean).join(' ');
}

/**
 * Fala em streaming: assim que o começo da transcrição confirma que ele está lendo o roteiro,
 * manda o áudio PCM para o navegador aos pedaços (toca em ~1 s em vez de esperar a fala inteira).
 * Devolve { model, tokens } se mandou o áudio, ou lança erro ANTES de mandar qualquer coisa
 * (aí o chamador usa o Gemini TTS / Azure).
 */
export async function liveStream(segments, opts, res, headersExtras = {}) {
  const key = geminiKey();
  if (!key) throw httpError(501, 'GEMINI_API_KEY não configurada.');
  const script = roteiro(segments);
  if (!script) throw httpError(400, 'Texto vazio.');
  const inicio = Date.now();
  const estado = { cota: false, ultimo: '' };
  const limiteTexto = normaliza(script, 'pt').length * 2 + 60; // folga: transcrição de outro idioma sai maior
  for (const model of await modelos(key)) {
    if ((ruins.get(model) || 0) > Date.now()) continue;
    if (Date.now() - inicio > 5_000) break;
    let tocando = false;
    let rejeitou = false;
    let espera = [];
    let esperaSeg = 0;
    const comeca = (rate) => {
      tocando = true;
      res.setHeader('Content-Type', `audio/pcm;rate=${rate}`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-TTS-Provider', `gemini-live:${model}`);
      for (const [k, v] of Object.entries(headersExtras)) if (v) res.setHeader(k, v);
      res.status(200);
      for (const b of espera) res.write(b);
      espera = [];
    };
    try {
      const r = await sessao(model, key, script, opts, {
        audio(buf, rate) {
          if (tocando) { res.write(buf); return; }
          espera.push(buf);
          esperaSeg += buf.length / 2 / rate;
          if (esperaSeg > 1.0) comeca(rate); // sem transcrição ainda: não segura mais que 1 s
        },
        texto(t) {
          if (!tocando) {
            const ok = comecoBate(t, script);
            if (ok === false) { rejeitou = true; return 'parar'; }
            if (ok) comeca(24000);
          } else if (normaliza(t, 'pt').length > limiteTexto) return 'parar'; // começou a falar de mais: corta
        },
      });
      if (rejeitou) {
        estado.ultimo = `${model}: não leu o texto (${r.transcricao.slice(0, 60)})`;
        console.warn('live', estado.ultimo);
        continue;
      }
      if (!tocando) {
        // fala curta: terminou antes de dar para conferir o começo; confere inteira
        const sim = r.transcricao ? semelhanca(r.transcricao, script, 'pt') : 1;
        if (!r.pcm.length || sim < 0.6) { estado.ultimo = `${model}: não leu o texto`; continue; }
        espera = [r.pcm];
        comeca(r.rate);
      }
      res.end();
      return { model, tokens: r.tokens };
    } catch (e) {
      if (tocando) { res.end(); return { model, tokens: 0, cortou: true }; }
      trataErro(e, model, estado);
    }
  }
  throw falhaFinal(estado);
}

/** Fala inteira (sem streaming). Devolve { audio: Buffer WAV, mime, model, tokens } ou lança httpError. */
export async function liveSpeech(segments, opts) {
  const key = geminiKey();
  if (!key) throw httpError(501, 'GEMINI_API_KEY não configurada.');
  const script = roteiro(segments);
  if (!script) throw httpError(400, 'Texto vazio.');
  const inicio = Date.now();
  const estado = { cota: false, ultimo: '' };
  for (const model of await modelos(key)) {
    if ((ruins.get(model) || 0) > Date.now()) continue;
    if (Date.now() - inicio > 6_000) break;
    try {
      const r = await sessao(model, key, script, opts, {}, 25_000);
      const seg = r.pcm.length / 2 / r.rate;
      const sim = r.transcricao ? semelhanca(r.transcricao, script, 'pt') : null;
      const porChar = seg / script.length;
      const sobra = r.transcricao ? normaliza(r.transcricao, 'pt').length / Math.max(1, normaliza(script, 'pt').length) : 1;
      const leu = seg > 0.4 && porChar < 0.25 && (sim === null ? porChar > 0.03 : sim >= 0.6 && sobra < 1.4);
      if (!leu) { estado.ultimo = `${model}: não leu o texto`; console.warn('live', estado.ultimo, r.transcricao.slice(0, 200)); continue; }
      return { audio: wav(r.pcm, r.rate), mime: 'audio/wav', model, tokens: r.tokens };
    } catch (e) {
      trataErro(e, model, estado);
    }
  }
  throw falhaFinal(estado);
}
