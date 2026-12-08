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
  // Limpa erros comuns de colagem: espaços, quebras de linha, aspas, "GROQ_API_KEY=" ou "Bearer ".
  const key = String(process.env.GROQ_API_KEY || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^GROQ_API_KEY\s*=\s*/i, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/^["']|["']$/g, '')
    .trim();
  if (!key) throw httpError(500, 'A variável GROQ_API_KEY não está configurada na Vercel (Settings > Environment Variables). Depois de salvar, faça um Redeploy.');
  return key;
}

/** Transforma um erro da Groq numa mensagem que diz o que fazer. */
export async function groqError(r, model) {
  const body = await r.text();
  console.error('groq', r.status, model, body);
  let msg = '';
  let code = '';
  try { const j = JSON.parse(body); msg = j.error?.message || ''; code = j.error?.code || ''; } catch { msg = body.slice(0, 200); }
  if (r.status === 401) return httpError(502, 'A Groq recusou a chave: a GROQ_API_KEY na Vercel é inválida ou foi apagada. Gere uma nova em console.groq.com/keys, salve na Vercel e faça um Redeploy.');
  if (r.status === 403) return httpError(502, `A Groq bloqueou a conexão do servidor (${msg || 'acesso negado'}). Isso costuma ser a região do servidor da Vercel: o projeto deve rodar as funções em Washington (iad1). Região atual: ${process.env.VERCEL_REGION || 'desconhecida'}.`);
  if (r.status === 429) return httpError(429, 'O limite gratuito da Groq foi atingido por agora. Espere um pouco e tente de novo.');
  const e = httpError(502, `A Groq respondeu com erro ${r.status}${code ? ` (${code})` : ''}: ${msg || 'sem detalhes'}`);
  e.groqStatus = r.status;
  e.groqCode = code;
  e.failedGeneration = (() => { try { return JSON.parse(body).error?.failed_generation || ''; } catch { return ''; } })();
  return e;
}
