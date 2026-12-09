// Firebase Admin (conta de serviço) para o painel do administrador e para contar o uso das APIs.
// Precisa de FIREBASE_SERVICE_ACCOUNT na Vercel: o JSON inteiro da conta de serviço (ou ele em base64).
// Sem ela, o app funciona normal; só o painel fica sem dados e o uso não é contado.
import { httpError, requireUser } from './_lib.js';

let pronto = null;

function credenciais() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    console.error('FIREBASE_SERVICE_ACCOUNT inválida (não é JSON)');
    return null;
  }
}

export function adminConfigurado() { return !!credenciais(); }

/** { auth, db, ServerValue } ou null se a conta de serviço não estiver configurada. */
export async function admin() {
  const sa = credenciais();
  if (!sa) return null;
  if (!pronto) {
    pronto = (async () => {
      const { initializeApp, cert, getApps } = await import('firebase-admin/app');
      const { getAuth } = await import('firebase-admin/auth');
      const { getDatabase, ServerValue } = await import('firebase-admin/database');
      const app = getApps()[0] || initializeApp({
        credential: cert(sa),
        databaseURL: process.env.FIREBASE_DATABASE_URL || 'https://john-bat-default-rtdb.firebaseio.com',
      });
      return { auth: getAuth(app), db: getDatabase(app), ServerValue };
    })().catch((e) => { pronto = null; throw e; });
  }
  return pronto;
}

const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10); // dia no horário de Brasília

/**
 * Soma o uso de uma API: conta('groq', { pedidos: 1, tokens: 900 }).
 * Nunca derruba a resposta: se falhar ou demorar, só não conta.
 */
export async function conta(api, valores) {
  try {
    const a = await admin();
    if (!a) return;
    const inc = {};
    for (const [k, v] of Object.entries(valores)) {
      const n = Math.round(Number(v) || 0);
      if (!n) continue;
      inc[`stats/total/${api}/${k}`] = a.ServerValue.increment(n);
      inc[`stats/dias/${hoje()}/${api}/${k}`] = a.ServerValue.increment(n);
    }
    if (!Object.keys(inc).length) return;
    await Promise.race([a.db.ref().update(inc), new Promise((r) => setTimeout(r, 2500))]);
  } catch (e) {
    console.warn('não consegui contar o uso', api, e.message);
  }
}

export const ADMIN_EMAIL = () => (process.env.ADMIN_EMAIL || 'adm@feliperodrigues.net').trim().toLowerCase();

/** Só passa o administrador (checado no servidor pelo token do Firebase). */
export async function requireAdmin(req) {
  const u = await requireUser(req);
  const uidOk = !process.env.ADMIN_UID || process.env.ADMIN_UID.trim() === u.uid;
  if ((u.email || '').toLowerCase() !== ADMIN_EMAIL() || !uidOk) throw httpError(403, 'Acesso só para o administrador.');
  return u;
}
