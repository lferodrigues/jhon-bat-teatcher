// Voz do professor (TTS) e gravação da fala do aluno (STT via /api/transcribe).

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
  if (persona === 'mary') { if (isF) s += 3; if (isM) s -= 3; } else { if (isM) s += 3; if (isF) s -= 3; }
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

let externalTTS = null; // null = ainda não testado; false = indisponível
let currentAudio = null;

async function speakExternal(text, persona, token) {
  if (externalTTS === false) return false;
  try {
    const r = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text, persona }),
    });
    if (r.status === 501 || r.status === 404) { externalTTS = false; return false; }
    if (!r.ok) return false;
    externalTTS = true;
    const url = URL.createObjectURL(await r.blob());
    await new Promise((resolve) => {
      currentAudio = new Audio(url);
      currentAudio.onended = currentAudio.onerror = () => { URL.revokeObjectURL(url); resolve(); };
      currentAudio.play().catch(resolve);
    });
    return true;
  } catch {
    return false;
  }
}

function speakBrowser(text, lang, persona, rate) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang, persona);
    if (v) u.voice = v;
    u.lang = v?.lang || lang;
    u.rate = rate;
    u.pitch = persona === 'mary' ? 1.05 : 0.95;
    let done = false;
    const finish = () => { if (!done) { done = true; clearInterval(keep); resolve(); } };
    u.onend = finish; u.onerror = finish;
    // Contorna o bug do Chrome que corta falas longas.
    const keep = setInterval(() => { if (!speechSynthesis.speaking) finish(); else { speechSynthesis.pause(); speechSynthesis.resume(); } }, 10000);
    speechSynthesis.speak(u);
  });
}

let speakToken = 0;
export function stopSpeaking() {
  speakToken++;
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }
}

/**
 * Fala uma lista de trechos [{idioma: 'pt'|'alvo', texto}].
 * opts: { targetLang: 'en-US', persona, getToken, slow, onTalk(bool) }
 */
export async function speakSegments(segments, opts) {
  stopSpeaking();
  const my = ++speakToken;
  const token = opts.getToken ? await opts.getToken() : null;
  opts.onTalk?.(true);
  try {
    for (const seg of segments) {
      if (my !== speakToken) return;
      const clean = seg.texto.replace(/[*_#`]/g, '');
      const lang = seg.idioma === 'alvo' ? opts.targetLang : 'pt-BR';
      const rate = seg.idioma === 'alvo' && opts.slow ? 0.72 : seg.idioma === 'alvo' ? 0.92 : 1.0;
      const usedExternal = token && !opts.slow ? await speakExternal(clean, opts.persona, token) : false;
      if (!usedExternal) await speakBrowser(clean, lang, opts.persona, rate);
    }
  } finally {
    if (my === speakToken) opts.onTalk?.(false);
  }
}

// ---------- Gravação ----------
export class Recorder {
  constructor() { this.rec = null; this.chunks = []; this.stream = null; }
  static supported() { return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder); }
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = [];
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start();
    this.startedAt = Date.now();
  }
  stop() {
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
