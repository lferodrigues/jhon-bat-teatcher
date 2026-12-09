// Configuração do Firebase (config web é pública por natureza; a segurança vem das regras do banco).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAnalytics, isSupported } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-analytics.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider, signOut, updateProfile,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, ref, get, set, update, serverTimestamp, onDisconnect } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

const firebaseConfig = {
  apiKey: 'AIzaSyBdWBbztoMreaNHu01P65jBZKNOFRhgeSE',
  authDomain: 'john-bat.firebaseapp.com',
  // URL padrão do Realtime Database. Se o seu banco foi criado em outra região,
  // copie a URL exata do console (Realtime Database > Dados) e troque aqui.
  databaseURL: 'https://john-bat-default-rtdb.firebaseio.com',
  projectId: 'john-bat',
  storageBucket: 'john-bat.firebasestorage.app',
  messagingSenderId: '925407935572',
  appId: '1:925407935572:web:dd4cef86b4b59bd5ef41c1',
  measurementId: 'G-BXEEE37DLK',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'pt-BR';
export const db = getDatabase(app);
isSupported().then((ok) => ok && getAnalytics(app)).catch(() => {});

export {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider, signOut, updateProfile,
  ref, get, set, update, serverTimestamp,
};

export async function loadProfile(uid) {
  const [snap, lim, antigo] = await Promise.all([
    get(ref(db, `users/${uid}/profile`)),
    get(ref(db, `users/${uid}/limiteDiario`)).catch(() => null),
    get(ref(db, `users/${uid}/limiteMin`)).catch(() => null),
  ]);
  if (!snap.exists()) return null;
  const p = snap.val();
  // Planos: 15 ou 30 min por dia. Quem tinha 45 ou 60 (planos antigos) passa a ter 30.
  const v = lim?.exists() ? Number(lim.val()) : antigo?.exists() ? Number(antigo.val()) : null;
  if (v) p.limiteMin = v <= 15 ? 15 : 30;
  return p;
}

export async function saveProfile(uid, data) {
  const now = Date.now();
  const existing = await loadProfile(uid);
  await set(ref(db, `users/${uid}/profile`), {
    nome: data.nome.trim(),
    sobrenome: data.sobrenome.trim(),
    nascimento: data.nascimento,
    persona: data.persona,
    humor: Number(data.humor),
    idiomas: (data.idiomas || []).slice(0, 2),
    email: data.email,
    criadoEm: existing?.criadoEm || now,
    atualizadoEm: now,
  });
  // Limite diário fica fora do perfil (assim funciona mesmo com as regras antigas do banco).
  const lim = Number(data.limiteMin);
  // Fica em limiteDiario (chave nova, aceita pelas regras antigas e novas do banco).
  if ([15, 30].includes(lim)) await set(ref(db, `users/${uid}/limiteDiario`), lim);
}

export async function loadAllProgress(uid) {
  const snap = await get(ref(db, `users/${uid}/progress`));
  return snap.exists() ? snap.val() : {};
}

export async function saveInterests(uid, lang, interesses) {
  await set(ref(db, `users/${uid}/progress/${lang}/interesses`), { ...interesses, atualizadoEm: Date.now() });
}

export async function saveProgress(uid, lang, data) {
  await update(ref(db, `users/${uid}/progress/${lang}`), { ...data, atualizadoEm: Date.now() });
}

// ---------- Tempo de aula por dia ----------
export function hojeKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Segundos de aula já usados hoje. */
export async function loadUsoHoje(uid) {
  const snap = await get(ref(db, `users/${uid}/uso/${hojeKey()}`));
  return snap.exists() ? Number(snap.val()) || 0 : 0;
}

export async function saveUsoHoje(uid, segundos, dia = hojeKey()) {
  await set(ref(db, `users/${uid}/uso/${dia}`), Math.max(0, Math.min(86400, Math.round(segundos))));
}

/** Mensagens de erro do Firebase em português. */
export function authErrorPt(err) {
  const code = err?.code || '';
  const map = {
    'auth/invalid-email': 'E-mail inválido.',
    'auth/user-not-found': 'Não existe conta com esse e-mail.',
    'auth/wrong-password': 'Senha incorreta.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/email-already-in-use': 'Esse e-mail já está cadastrado. Faça login.',
    'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
    'auth/too-many-requests': 'Muitas tentativas. Espere um pouco e tente de novo.',
    'auth/popup-closed-by-user': 'A janela do Google foi fechada antes de concluir.',
    'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere pop-ups para este site.',
    'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase Auth (veja o README).',
    'auth/network-request-failed': 'Falha de conexão. Verifique sua internet.',
    PERMISSION_DENIED: 'Sem permissão no banco de dados. Publique as regras do database.rules.json.',
  };
  return map[code] || map[err?.message] || err?.message || 'Algo deu errado.';
}

// ---------- Presença (para o painel do administrador ver quem está online) ----------
export const ADMIN_EMAIL = 'adm@feliperodrigues.net'; // só para abrir o painel; quem libera o acesso é o servidor
let presencaTimer = null;
export function marcaOnline(uid, pagina = 'painel') {
  const r = ref(db, `users/${uid}/online`);
  const bate = () => set(r, { em: serverTimestamp(), pagina }).catch(() => {});
  onDisconnect(r).remove().catch(() => {});
  bate();
  clearInterval(presencaTimer);
  presencaTimer = setInterval(() => { if (document.visibilityState === 'visible') bate(); }, 60_000);
}
export function setPagina(uid, pagina) {
  if (uid) set(ref(db, `users/${uid}/online`), { em: serverTimestamp(), pagina }).catch(() => {});
}
