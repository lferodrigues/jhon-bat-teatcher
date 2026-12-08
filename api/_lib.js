// Utilidades compartilhadas pelas funções serverless (arquivos com "_" não viram rotas na Vercel).
import { createRemoteJWKSet, jwtVerify } from 'jose';

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'john-bat';
const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

/** Valida o ID token do Firebase Auth enviado no header Authorization: Bearer <token>. */
export async function requireUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw httpError(401, 'Faça login para continuar.');
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
    });
    if (!payload.sub) throw new Error('sem sub');
    return { uid: payload.sub, email: payload.email };
  } catch {
    throw httpError(401, 'Sessão expirada. Entre novamente.');
  }
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function sendError(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.status ? err.message : 'Erro interno. Tente de novo em instantes.' });
}

export function onlyPost(req) {
  if (req.method !== 'POST') throw httpError(405, 'Use POST.');
}

export function groqKey() {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw httpError(500, 'GROQ_API_KEY não configurada no servidor.');
  return key;
}
