// Configuração do Firebase (config web é pública por natureza; a segurança vem das regras do banco).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAnalytics, isSupported } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-analytics.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider, signOut, updateProfile,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, ref, get, set, update, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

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
  const snap = await get(ref(db, `users/${uid}/profile`));
  return snap.exists() ? snap.val() : null;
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
