// Voz do professor (TTS) e gravação da fala do aluno (STT via /api/transcribe).

import { synth as piperSynth } from './piper-voice.js';

// ---------- Fala ----------
let voices = [];
function refreshVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) {
  refreshVoices();
  speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
}

const FEMALE = /female|feminin|mulher|francisca|luciana|maria|vit[oó]ria|thalita|jenny|aria|ava|emma|sonia|elvira|isabella|elsa|katja|amala|sun-?hi|xiaoxiao|xiaoyi|svetlana|dariya|samantha|monica|paulina|alice|anna|yuna|ting-?ting|milena|helena|laura|google .*(español|italiano|deutsch)$/i;
const MALE = /\bmale\b|masculin|antonio|donato|guy|davis|andrew|brian|alvaro|diego|conrad|killian|injoon|yunxi|yunjian|dmitry|daniel|jorge|luca|diego|thomas|yuri|aaron|fred|reed|rocko/i;

function scoreVoice(v, lang, persona) {
  let s = 0;
  const vl = (v.lang || '').replace('_', '-').toLowerCase();
  const want = lang.toLowerCase();
  if (vl === want) s += 10; else if (vl.split('-')[0] === want.split('-')[0]) s += 6; else return -1;
  if (/natural|neural|online/i.test(v.name)) s += 8; // vozes neurais (Edge/Windows)
  if (/premium|enhanced|siri/i.test(v.name)) s += 6; // vozes premium (Apple)
  if (/google/i.test(v.name)) s += 4; // vozes de rede do Chrome
  if (/compact|espeak/i.test(v.name)) s -= 5;
  const isF = FEMALE.test(v.name);
  const isM = MALE.test(v.name);
  // gênero certo pesa mais que qualidade: John sempre masculino, Mary sempre feminina
  if (persona === 'mary') { if (isF) s += 12; if (isM) s -= 12; } else { if (isM) s += 12; if (isF) s -= 12; }
  return s;
}

export function pickVoice(lang, persona) {
  if (!voices.length) refreshVoices();
  let best = null; let bestScore = -1;
  for (const v of voices) {
    const sc = scoreVoice(v, lang, persona);
    if (sc > bestScore) { best = v; bestScore = sc; }
  }
  return best;
}

// ---------- Voz por API (natural) com fallback local ----------
const unavailable = new Set(); // idiomas sem voz por API no servidor (resposta 501)
let currentAudio = null;
let currentPcm = null; // fala do Google chegando aos pedaços (Web Audio)
let audioCtx = null;

/** Toca PCM 16 bits mono enquanto ele ainda chega do servidor. */
function pcmPlayer(rate, onComeco) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') audioCtx = new Ctx();
  const ctx = audioCtx;
  ctx.resume?.().catch(() => {});
  let t = 0;
  let resto = null;
  const fontes = new Set();
  let parado = false;
  let comecou = false;
  return {
    push(u8) {
      if (parado || !u8?.length) return;
      if (resto) { const j = new Uint8Array(resto.length + u8.length); j.set(resto); j.set(u8, resto.length); u8 = j; resto = null; }
      if (u8.length % 2) { resto = u8.slice(-1); u8 = u8.slice(0, -1); }
      const n = u8.length / 2;
      if (!n) return;
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.length);
      const buf = ctx.createBuffer(1, n, rate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < n; i++) ch[i] = dv.getInt16(i * 2, true) / 32768;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      // pequena folga no começo e quando a rede atrasa, para não picotar
      if (t < ctx.currentTime + 0.03) t = ctx.currentTime + (comecou ? 0.08 : 0.15);
      src.start(t);
      t += buf.duration;
      fontes.add(src);
      src.onended = () => fontes.delete(src);
      if (!comecou) { comecou = true; onComeco?.(); }
    },
    fim() {
      return new Promise((r) => {
        const espera = () => (parado || ctx.currentTime >= t - 0.02 ? r() : setTimeout(espera, 50));
        espera();
      });
    },
    parar() { parado = true; for (const f of fontes) { try { f.stop(); } catch { /* já parou */ } } fontes.clear(); },
  };
}

function wavDePcm(partes, rate) {
  const len = partes.reduce((n, p) => n + p.length, 0) & ~1;
  const h = new DataView(new ArrayBuffer(44));
  const w = (o, txt) => [...txt].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); h.setUint32(4, 36 + len, true); w(8, 'WAVE'); w(12, 'fmt ');
  h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true);
  w(36, 'data'); h.setUint32(40, len, true);
  return new Blob([h.buffer, ...partes], { type: 'audio/wav' });
}
let abortCtl = null;
let warnedAutoplay = false;

// ---------- Voz do Google (Gemini TTS): uma chamada por fala inteira ----------
const GEMINI_OFF = 'jb_gemini_off_ate';
let geminiSemChave = false;
const geminiMemo = new Map(); // fala -> Blob (para o "repetir" e o "devagar" não gastarem cota)
const geminiVoando = new Map(); // fala -> Promise<Blob> já pedida (pré-busca e fala usam o mesmo pedido)

const NUVEM_OFF = 'jb_nuvem_off_ate'; // Google e Azure fora: usa a voz reserva local até esse horário

/** true enquanto alguma voz da nuvem (Google ou, se ele cair, Azure) estiver disponível. */
export function geminiOn() {
  if (geminiSemChave) return false;
  const ate = Number(localStorage.getItem(NUVEM_OFF) || 0);
  return !ate || Date.now() > ate;
}

let ultimoProvedor = 'google';
let avisouTroca = false;
/** 'google' ou 'azure': quem gerou a última fala. */
export function provedorVoz() { return ultimoProvedor; }

let geminiErro = ''; // último motivo de falha da voz do Google (para mostrar na tela)

/** Por que a voz do Google não está tocando agora (ou null se ela está ok). */
export function geminiMotivo() {
  if (geminiSemChave) return { tipo: 'sem-chave', texto: 'chave do Gemini não configurada no servidor' };
  const ate = Number(localStorage.getItem(NUVEM_OFF) || 0);
  if (ate && Date.now() < ate) {
    const tipo = localStorage.getItem(GEMINI_OFF + '_tipo') || 'minuto';
    const hora = new Date(ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const az = localStorage.getItem(NUVEM_OFF + '_azure') || '';
    const ms = az === 'sem' ? 'Microsoft não configurada no servidor' : az ? `Microsoft: ${az}` : '';
    const g = tipo === 'dia' ? `Google: cota grátis de hoje acabou` : `Google: muitas falas seguidas`;
    return { tipo: tipo === 'dia' ? 'cota-dia' : 'cota-minuto', texto: `${g}${ms ? '; ' + ms : ''}. Tenta de novo às ${hora}` };
  }
  return geminiErro ? { tipo: 'erro', texto: geminiErro } : null;
}

function bloqueiaGemini(cota) {
  // Cota diária volta à meia-noite do horário do Pacífico (~5h da manhã em Brasília).
  let ate = Date.now() + 65_000;
  if (cota === 'dia') {
    const d = new Date(); d.setUTCHours(8, 5, 0, 0);
    if (d.getTime() <= Date.now()) d.setUTCDate(d.getUTCDate() + 1);
    ate = d.getTime();
  }
  localStorage.setItem(GEMINI_OFF, String(ate));
  localStorage.setItem(GEMINI_OFF + '_tipo', cota === 'dia' ? 'dia' : 'minuto');
}

async function chaveFala(body) {
  const data = new TextEncoder().encode(JSON.stringify(body));
  const h = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function geminiFala(segments, opts, token, signal, aoVivo = null) {
  const body = {
    segments: segments.map((s) => ({ idioma: s.idioma === 'alvo' ? 'alvo' : 'pt', texto: s.texto })),
    lang: opts.langCode, persona: opts.persona, slow: !!opts.slow,
    raiva: (opts.raiva || 0) >= 80 ? 80 : (opts.raiva || 0) >= 50 ? 50 : 0,
  };
  const key = await chaveFala(body).catch(() => null);
  if (key && geminiMemo.has(key)) { const b = geminiMemo.get(key); ultimoProvedor = b.prov || 'google'; return b; }
  if (key && geminiVoando.has(key)) return geminiVoando.get(key);
  const pr = geminiBusca(body, key, token, signal, aoVivo);
  if (!key) return pr;
  geminiVoando.set(key, pr);
  try { return await pr; } finally { geminiVoando.delete(key); }
}

/** Já pede a voz do Google de uma fala que vai tocar daqui a pouco (sem esperar a atual terminar). */
export function preGemini(segments, opts) {
  if (!geminiOn() || !opts.getToken || !segments.some((s) => s.texto?.trim())) return;
  Promise.resolve(opts.getToken()).then((t) => t && geminiFala(segments, opts, t)).catch(() => {});
}

async function geminiBusca(body, key, token, signal, aoVivo = null) {
  const cacheUrl = key && `${location.origin}/__voz-google/${key}`;
  const cache = key && self.caches ? await caches.open('jhonbat-falas-v1').catch(() => null) : null;
  const hit = cache && await cache.match(cacheUrl).catch(() => null);
  if (hit) { const b = await hit.blob(); b.prov = hit.headers.get('X-TTS-Provider') || 'google'; ultimoProvedor = b.prov; geminiMemo.set(key, b); return b; }
  const r = await fetch('/api/tts', {
    method: 'POST', signal: key ? undefined : signal, // pedido compartilhado: não cancela no meio (o áudio fica no cache)
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(aoVivo ? { ...body, stream: true } : body),
  }).catch((e) => { if (e?.name === 'AbortError') throw e; return null; });
  if (!r) { geminiErro = 'sem conexão com o servidor'; return null; }
  if (r.status === 501) { geminiSemChave = true; return null; }
  if (r.status === 429) {
    const j = await r.json().catch(() => ({}));
    if (j.cota !== 'pulado') bloqueiaGemini(j.cota);
    // Nenhuma voz da nuvem respondeu: voz reserva local até o Google voltar (ou 1 min, se a Azure só engasgou).
    const ateGoogle = Number(localStorage.getItem(GEMINI_OFF) || 0);
    localStorage.setItem(NUVEM_OFF, String(j.azure === 'falhou' ? Date.now() + 65_000 : Math.max(ateGoogle, Date.now() + 65_000)));
    localStorage.setItem(GEMINI_OFF + '_tipo', j.azure === 'falhou' ? 'minuto' : (j.cota === 'dia' || localStorage.getItem(GEMINI_OFF + '_tipo') === 'dia' ? 'dia' : 'minuto'));
    localStorage.setItem(NUVEM_OFF + '_azure', j.azure === 'sem' ? 'sem' : (j.azureErro || 'falhou'));
    window.dispatchEvent(new CustomEvent('jb-gemini-cota', { detail: j }));
    return null;
  }
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    let msg = txt;
    try { msg = JSON.parse(txt).error || txt; } catch { /* texto puro */ }
    geminiErro = `erro ${r.status}${msg ? ': ' + String(msg).slice(0, 160) : ''}`;
    console.warn('voz do Google falhou', r.status, txt);
    return null;
  }
  geminiErro = '';
  const prov = r.headers.get('X-TTS-Provider') || '';
  ultimoProvedor = prov.startsWith('azure') ? 'azure' : 'google';
  const gFalhou = r.headers.get('X-Gemini-Falhou');
  if (gFalhou && !avisouTroca) { // só avisa; a próxima fala tenta o Google de novo
    avisouTroca = true;
    window.dispatchEvent(new CustomEvent('jb-voz-troca', { detail: { cota: gFalhou } }));
  }
  if (!gFalhou && ultimoProvedor === 'google') avisouTroca = false;
  const tipo = r.headers.get('Content-Type') || '';
  let blob;
  if (tipo.startsWith('audio/pcm') && r.body) {
    // Google Live: toca já no 1º pedaço (se quem pediu vai tocar) e guarda tudo como WAV para repetir/devagar.
    const rate = Number(/rate=(\d+)/.exec(tipo)?.[1] || 24000);
    const player = aoVivo ? pcmPlayer(rate, aoVivo.comeco) : null;
    if (player) { currentPcm = player; aoVivo.player = player; }
    const partes = [];
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      partes.push(value);
      player?.push(value);
    }
    blob = wavDePcm(partes, rate);
    if (player) blob.tocado = true;
  } else {
    blob = await r.blob();
  }
  blob.prov = ultimoProvedor;
  if (key) {
    if (geminiMemo.size > 20) geminiMemo.delete(geminiMemo.keys().next().value);
    geminiMemo.set(key, blob);
    cache?.put(cacheUrl, new Response(blob, { headers: { 'Content-Type': blob.type || 'audio/mpeg', 'X-TTS-Provider': ultimoProvedor } })).catch(() => {});
  }
  return blob;
}

/** Quebra o texto em frases curtas: a 1ª frase chega mais rápido e respeita o limite do Groq (200). */
export function splitText(text, max = 180) {
  const sentences = text.match(/[^.!?。！？…]+[.!?。！？…]*\s*/g) || [text];
  const out = [];
  for (let s of sentences) {
    s = s.trim();
    if (!s) continue;
    while (s.length > max) {
      let cut = Math.max(s.lastIndexOf(',', max), s.lastIndexOf('，', max), s.lastIndexOf(' ', max));
      if (cut < max / 3) cut = max;
      out.push(s.slice(0, cut + 1).trim());
      s = s.slice(cut + 1).trim();
    }
    if (s) out.push(s);
  }
  // junta frases muito curtas para não picotar a fala
  const merged = [];
  for (const c of out) {
    const last = merged[merged.length - 1];
    if (last && last.length + c.length < 90) merged[merged.length - 1] = `${last} ${c}`;
    else merged.push(c);
  }
  return merged;
}

function playElement(audio) {
  return new Promise((resolve) => {
    currentAudio = audio;
    audio.onended = audio.onerror = () => resolve();
    audio.play().catch(() => {
      if (!warnedAutoplay) {
        warnedAutoplay = true;
        window.dispatchEvent(new CustomEvent('jb-autoplay-blocked'));
      }
      resolve();
    });
  });
}

/** Toca MP3 enquanto ainda está chegando (MediaSource). */
async function playStreaming(response, signal) {
  const ms = new MediaSource();
  const url = URL.createObjectURL(ms);
  const audio = new Audio(url);
  await new Promise((r) => ms.addEventListener('sourceopen', r, { once: true }));
  const sb = ms.addSourceBuffer('audio/mpeg');
  const reader = response.body.getReader();
  const appended = () => new Promise((r) => sb.addEventListener('updateend', r, { once: true }));
  let playing = null;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || signal.aborted) break;
      sb.appendBuffer(value);
      await appended();
      if (!playing) playing = playElement(audio);
    }
    if (ms.readyState === 'open') ms.endOfStream();
    if (!playing) playing = playElement(audio);
    await playing;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function playBlob(blob, rate = 1) {
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.playbackRate = rate;
  try { await playElement(audio); } finally { URL.revokeObjectURL(url); }
}

const canStream = () => typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported?.('audio/mpeg');

function speakBrowser(text, lang, persona, rate) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang, persona);
    if (v) u.voice = v;
    u.lang = v?.lang || lang;
    u.rate = rate;
    u.pitch = persona === 'mary' ? 1.05 : 0.95;
    // Alguns navegadores nunca disparam onend: limite de segurança pelo tamanho do texto.
    const guard = setTimeout(resolve, 4000 + text.length * 110 / rate);
    u.onend = u.onerror = () => { clearTimeout(guard); resolve(); };
    if (speechSynthesis.paused) speechSynthesis.resume();
    speechSynthesis.speak(u);
  });
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

let speakToken = 0;
export function stopSpeaking() {
  speakToken++;
  abortCtl?.abort();
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }
  if (currentPcm) { currentPcm.parar(); currentPcm = null; }
}

/**
 * Fala uma lista de trechos [{idioma: 'pt'|'alvo', texto}].
 * opts: { langCode: 'en', targetLang: 'en-US', persona, raiva, getToken, slow, onTalk(bool) }
 * Pede o áudio de todas as frases em paralelo e toca em ordem; a primeira toca enquanto chega.
 */
export async function speakSegments(segments, opts) {
  stopSpeaking();
  const my = ++speakToken;
  const ctl = new AbortController();
  abortCtl = ctl;
  const token = opts.getToken ? await opts.getToken() : null;

  // 1º: voz do Google, a fala inteira de uma vez (fluida e com a mesma entonação do começo ao fim).
  if (token && geminiOn() && segments.some((s) => s.texto?.trim())) {
    let aoVivo = null;
    try {
      // "Devagar" reaproveita o mesmo áudio da fala normal tocado mais lento: nenhum pedido a mais.
      // Fala normal pede em streaming: o Google Live começa a tocar no 1º pedaço que chega.
      aoVivo = opts.slow ? null : { comeco: () => { if (my === speakToken) { opts.onEngine?.(ultimoProvedor, opts.langCode); opts.onTalk?.(true); } } };
      const blob = await geminiFala(segments, { ...opts, slow: false }, token, ctl.signal, aoVivo);
      if (my !== speakToken) { aoVivo?.player?.parar(); return; }
      if (blob) {
        if (aoVivo?.player && blob.tocado) {
          await aoVivo.player.fim(); // já está tocando: só espera acabar
          if (currentPcm === aoVivo.player) currentPcm = null;
          return;
        }
        opts.onEngine?.(ultimoProvedor, opts.langCode);
        opts.onTalk?.(true); // a boca só mexe quando o som sai de verdade
        await playBlob(blob, opts.slow ? 0.72 : 1);
        return;
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
      console.warn('voz do Google', e);
      // A conexão caiu no meio: deixa terminar o que já chegou e não fala de novo com outra voz.
      if (aoVivo?.player) { await aoVivo.player.fim(); return; }
    } finally {
      if (my === speakToken) opts.onTalk?.(false);
    }
    if (my !== speakToken) return;
  }

  const chunks = [];
  for (const seg of segments) {
    const clean = seg.texto.replace(/[*_#`]/g, '');
    const alvo = seg.idioma === 'alvo';
    for (const text of splitText(clean)) {
      chunks.push({ text, code: alvo ? opts.langCode : 'pt', voiceLang: alvo ? opts.targetLang : 'pt-BR', alvo });
    }
  }
  // Dispara todas as requisições já (em paralelo).
  for (const c of chunks) {
    if (!token || unavailable.has(c.code)) continue;
    c.req = fetch('/api/tts', {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: c.text, persona: opts.persona, lang: c.code, slow: !!opts.slow && c.alvo, raiva: opts.raiva || 0 }),
    }).catch(() => null);
  }
  // A partir da 2ª frase, já vai baixando o áudio inteiro enquanto a 1ª toca.
  chunks.forEach((c, i) => {
    if (i > 0 && c.req) c.blob = c.req.then((r) => (r && r.ok ? r.blob() : r)).catch(() => null);
  });
  // Voz Piper no navegador: gera a próxima frase enquanto a atual toca.
  const piperFor = (c) => {
    if (!c.piper) c.piper = piperSynth(c.text, c.code, opts.persona, opts.waitVoice ?? 0, c.alvo ? (opts.slow ? 'lento' : 'alvo') : 'pt');
    return c.piper;
  };

  opts.onTalk?.(true);
  try {
    for (let i = 0; i < chunks.length; i++) {
      if (my !== speakToken) return;
      const c = chunks[i];
      if (i > 0) await pausa(chunks[i - 1].alvo !== c.alvo ? 600 : 300); // respiro entre as frases
      let played = false;
      if (c.req) {
        if (i === 0) {
          const r = await c.req;
          if (r?.ok) {
            const type = r.headers.get('Content-Type') || '';
            if (type.includes('mpeg') && canStream()) await playStreaming(r, ctl.signal);
            else await playBlob(await r.blob());
            played = true;
            opts.onEngine?.('api', c.code);
          } else if (r?.status === 501) unavailable.add(c.code);
        } else {
          const b = await c.blob;
          if (b instanceof Blob) { opts.onEngine?.('api', c.code); await playBlob(b); played = true; } else if (b?.status === 501) unavailable.add(c.code);
        }
      }
      if (my !== speakToken) return;
      if (!played) {
        const next = chunks[i + 1];
        const wav = await piperFor(c);
        if (next && (!next.req || unavailable.has(next.code))) piperFor(next); // pré-gera a próxima
        if (my !== speakToken) return;
        if (wav) { opts.onEngine?.('piper', c.code); await playBlob(wav); played = true; }
      }
      if (!played) {
        const rate = c.alvo && opts.slow ? 0.65 : c.alvo ? 0.85 : 0.95;
        opts.onEngine?.('browser', c.code);
        await speakBrowser(c.text, c.voiceLang, opts.persona, rate);
      }
    }
  } catch (e) {
    if (e?.name !== 'AbortError') console.warn('voz', e);
  } finally {
    if (my === speakToken) opts.onTalk?.(false);
  }
}

// ---------- Gravação ----------
export class Recorder {
  constructor() { this.rec = null; this.chunks = []; this.stream = null; }
  static supported() { return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder); }
  /**
   * Começa a gravar. Com `vad`, detecta sozinho quando o aluno terminou de falar
   * (modo chamada de voz): chama vad.onEnd() após ~1,2 s de silêncio depois da fala,
   * ou vad.onTimeout() se ele não falar nada em vad.maxWait ms.
   */
  async start(vad = null) {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    if (vad) this.watchSilence(vad);
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    // áudio de voz não precisa de qualidade de música: arquivo menor = envio e transcrição mais rápidos
    this.rec = new MediaRecorder(this.stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 });
    this.chunks = [];
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start();
    this.startedAt = Date.now();
  }
  watchSilence({ onEnd, onTimeout, onLevel, maxWait = 15000, silence = 900 }) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      const src = this.ctx.createMediaStreamSource(this.stream);
      const an = this.ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      const t0 = performance.now();
      let spokeAt = 0; let lastLoud = 0; let floor = 0.01;
      const tick = () => {
        if (!this.rec) return;
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const rms = Math.sqrt(sum / buf.length);
        const now = performance.now();
        if (now - t0 < 500) floor = Math.max(floor, rms * 1.5); // ruído de fundo
        const loud = rms > Math.max(0.02, floor * 2);
        onLevel?.(Math.min(1, rms * 8));
        if (loud) { lastLoud = now; if (!spokeAt) spokeAt = now; }
        if (spokeAt && now - lastLoud > silence && lastLoud - spokeAt > 250) return onEnd?.();
        if (!spokeAt && now - t0 > maxWait) return onTimeout?.();
        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    } catch { /* sem detecção automática: o aluno toca no botão */ }
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    return new Promise((resolve) => {
      if (!this.rec) return resolve(null);
      this.rec.onstop = () => {
        this.stream.getTracks().forEach((t) => t.stop());
        const type = this.rec.mimeType || 'audio/webm';
        const blob = new Blob(this.chunks, { type });
        this.rec = null;
        resolve(Date.now() - this.startedAt < 400 ? null : blob);
      };
      this.rec.stop();
    });
  }
  get recording() { return !!this.rec; }
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

// ---------- Reconhecimento instantâneo do navegador (Chrome, Edge, Safari) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

/**
 * Ouve o aluno com o reconhecimento de fala do próprio navegador: o texto sai na hora,
 * sem gravar e enviar áudio. Se não existir ou falhar, o app usa a gravação + Whisper.
 */
export class SpeechListener {
  static supported() { return !!SR; }
  constructor() { this.rec = null; }
  get active() { return !!this.rec; }
  /**
   * longo: conversa livre (entrevista, perguntas abertas). Ouve várias frases seguidas, junta tudo e só
   * entrega depois de uma pausa longa (pausaMs) ou quando o aluno toca no botão de parar.
   */
  start(lang, { onInterim, onFinal, onNoSpeech, onError, longo = false, pausaMs = 2500, maxMs = 90000 }) {
    let done = false;
    let parou = false; // botão de parar ou pausa longa: entrega o que tiver
    let acumulado = ''; // texto das sessões anteriores (o navegador às vezes encerra sozinho no meio)
    let sessao = '';
    let lastInterim = '';
    let timer = null;
    let falou = false; // o navegador detectou voz (para separar silêncio de fala embolada)
    let conf = 1; // menor confiança entre as frases fechadas (0 = navegador não informa)
    const t0 = Date.now();
    const finish = (fn, arg, extra) => { if (done) return; done = true; clearTimeout(timer); this.rec = null; fn?.(arg, extra); };
    const total = () => `${acumulado} ${sessao}`.replace(/\s+/g, ' ').trim();
    const encerra = () => { parou = true; try { this.rec?.stop(); } catch { /* já parou */ } };
    const armaPausa = () => { clearTimeout(timer); timer = setTimeout(encerra, pausaMs); };
    this.kill = () => { done = true; clearTimeout(timer); };
    this.encerra = encerra;
    const abre = () => {
      const rec = new SR();
      this.rec = rec;
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = longo;
      rec.maxAlternatives = 1;
      rec.onspeechstart = () => { falou = true; };
      rec.onresult = (e) => {
        // Junta os resultados da sessão inteira (alguns Androids repetem o texto acumulado: não duplica).
        const finais = [];
        let interim = '';
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          const t = r[0].transcript.trim();
          if (!r.isFinal) { interim += ' ' + t; continue; }
          if (r[0].confidence > 0) conf = Math.min(conf, r[0].confidence);
          const ult = finais[finais.length - 1];
          if (ult && t.toLowerCase().startsWith(ult.toLowerCase())) finais[finais.length - 1] = t; else finais.push(t);
        }
        sessao = finais.join(' ');
        lastInterim = `${total()} ${interim}`.replace(/\s+/g, ' ').trim();
        onInterim?.(lastInterim);
        if (!longo) {
          // Frase fechada pelo navegador: entrega já, sem esperar o "fim" do reconhecimento (ganha uns 300–800 ms).
          if (sessao && !interim.trim()) { finish(onFinal, sessao, conf); try { rec.stop(); } catch { /* já parou */ } }
          return;
        }
        armaPausa();
      };
      rec.onerror = (e) => {
        if (longo && (e.error === 'no-speech' || e.error === 'network') && total() && !parou) return; // o onend decide
        if (e.error === 'no-speech' || e.error === 'aborted') return finish(onNoSpeech, { falou: falou && e.error !== 'aborted' });
        finish(onError, e.error);
      };
      rec.onend = () => {
        if (done) return;
        if (longo && !parou && Date.now() - t0 < maxMs) {
          // O navegador encerrou sozinho (fim de frase no Android, limite de tempo): continua ouvindo.
          acumulado = total() || lastInterim; sessao = '';
          try { abre(); return; } catch { /* não deu para reabrir: entrega o que tem */ }
        }
        const text = (total() || lastInterim).trim();
        if (text) finish(onFinal, text, conf); else finish(onNoSpeech, { falou });
      };
      rec.start();
    };
    if (longo) timer = setTimeout(encerra, 15000); // ninguém falou nada
    abre();
  }
  /** Para de ouvir e entrega o que já foi reconhecido. */
  stop() { if (this.encerra) this.encerra(); else try { this.rec?.stop(); } catch { /* já parou */ } }
  abort() { const r = this.rec; this.kill?.(); this.rec = null; try { r?.abort(); } catch { /* já parou */ } }
}
