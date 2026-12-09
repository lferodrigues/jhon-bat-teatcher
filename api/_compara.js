// Compara o que o reconhecimento de voz entendeu com a frase que o aluno devia falar.
// A IA não ouve o áudio, só o texto: então se o texto bate, a pronúncia foi boa o bastante.

const CONTRACOES_EN = {
  "what's": 'what is', "it's": 'it is', "i'm": 'i am', "you're": 'you are', "he's": 'he is', "she's": 'she is',
  "we're": 'we are', "they're": 'they are', "that's": 'that is', "there's": 'there is', "isn't": 'is not',
  "aren't": 'are not', "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "can't": 'cannot',
  "won't": 'will not', "i'll": 'i will', "you'll": 'you will', "i've": 'i have', "i'd": 'i would', "let's": 'let us',
  "where's": 'where is', "how's": 'how is', "who's": 'who is', "wanna": 'want to', "gonna": 'going to', "can not": 'cannot',
};
const NUM_EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export function normaliza(t, lang) {
  let s = String(t || '').toLowerCase().normalize('NFKC').replace(/[’‘`´]/g, "'");
  if (lang === 'en') {
    for (const [k, v] of Object.entries(CONTRACOES_EN)) s = s.replace(new RegExp(`\\b${k.replace("'", "'")}(?=\\b|$)`, 'g'), v);
    s = s.replace(/\b(\d{1,2})\b/g, (m, n) => NUM_EN[Number(n)] || m);
  }
  // tira acentos só para comparar (o reconhecimento de voz às vezes erra o acento)
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return s.replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/'/g, '').replace(/\s+/g, ' ').trim();
}

function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** 0 a 1: quanto o que ele falou parece a frase-alvo (letras e palavras, tolerante a erro de transcrição). */
export function semelhanca(falado, alvo, lang) {
  const a = normaliza(falado, lang), b = normaliza(alvo, lang);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const sa = a.replace(/\s/g, ''), sb = b.replace(/\s/g, '');
  const letras = 1 - lev(sa, sb) / Math.max(sa.length, sb.length);
  // palavras: cada palavra da frase-alvo conta se houver uma parecida (até 1 letra de diferença a cada 4)
  const wa = a.split(' '), wb = b.split(' ');
  const livres = [...wa];
  let ok = 0;
  for (const w of wb) {
    const k = livres.findIndex((x) => lev(x, w) <= Math.floor(w.length / 4));
    if (k >= 0) { ok++; livres.splice(k, 1); }
  }
  const palavras = ok / wb.length - Math.max(0, livres.length - 1) * 0.05; // fala a mais pesa pouco
  return Math.max(0, Math.min(1, Math.max(letras, palavras)));
}

/** Instrução para a IA conforme a semelhança medida. */
export function veredito(falado, alvo, lang) {
  const s = semelhanca(falado, alvo, lang);
  const pct = Math.round(s * 100);
  if (s >= 0.85) return `[CHECAGEM AUTOMÁTICA: ${pct}% igual à frase. Isso é ACERTO: marque "resultado": "acerto" e comemore. Você não ouve o áudio, só o texto do reconhecimento de voz; diferenças pequenas de grafia, pontuação, acento, contração ou número são do reconhecimento, NÃO do aluno. Não invente erro de pronúncia.]`;
  if (s >= 0.6) return `[CHECAGEM AUTOMÁTICA: ${pct}% igual à frase. Quase lá: se a diferença for só de grafia/transcrição, é ACERTO; se faltou ou trocou uma palavra de verdade, é "parcial". Aponte só a palavra que realmente mudou.]`;
  return `[CHECAGEM AUTOMÁTICA: só ${pct}% igual à frase: provavelmente errou ou falou outra coisa.]`;
}
