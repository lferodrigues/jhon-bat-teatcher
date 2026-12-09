// Diagnóstico rápido: abra /api/health no navegador para ver se a configuração do servidor está ok.
// Não mostra nenhuma chave, só se ela existe e se a Groq aceita.
import { groqKey } from './_lib.js';
import { geminiKey } from './_gemini.js';
import { azureKey } from './_azure.js';

export default async function handler(req, res) {
  const out = {
    regiao_da_funcao: process.env.VERCEL_REGION || 'desconhecida',
    groq_api_key: 'ausente',
    groq_model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b (padrão)',
    firebase_project_id: process.env.FIREBASE_PROJECT_ID || 'john-bat (padrão)',
    gemini_tts: geminiKey() ? 'configurado (voz do Google)' : 'NÃO configurado: crie GEMINI_API_KEY na Vercel (chave grátis do Google AI Studio)',
    azure_tts: azureKey() ? `configurado (reserva da Microsoft, região ${process.env.AZURE_SPEECH_REGION || 'brazilsouth'})` : 'não configurado: crie AZURE_SPEECH_KEY e AZURE_SPEECH_REGION na Vercel para ter a reserva da Microsoft',
    elevenlabs: process.env.ELEVENLABS_API_KEY ? 'configurado' : 'não configurado (usa Piper grátis no navegador)',
  };
  try {
    const key = groqKey();
    const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${key}`, 'User-Agent': 'jhon-bat/1.0' } });
    if (r.ok) {
      const ids = ((await r.json()).data || []).map((m) => m.id);
      out.groq_api_key = 'ok, aceita pela Groq';
      const want = (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim();
      out.groq_model_disponivel = ids.includes(want) ? 'sim' : `NÃO — modelos disponíveis: ${ids.filter((i) => !/whisper|tts|guard/i.test(i)).join(', ')}`;
    } else {
      out.groq_api_key = r.status === 401 ? 'INVÁLIDA (a Groq recusou a chave)' : `erro ${r.status} da Groq`;
    }
  } catch (e) {
    out.groq_api_key = e.message;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(out);
}
