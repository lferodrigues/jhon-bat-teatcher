// Cérebro do Jhon Bat: monta o prompt do professor e chama a Groq.
import { requireUser, sendError, onlyPost, groqKey, httpError } from './_lib.js';
import { LANGUAGES, LEVELS, HUMORES, levelIndex } from '../js/curriculum.js';

const TONS = {
  1: `HUMOR: CALMO E SERENO. Você fala de forma tranquila, doce e acolhedora, como um professor zen.
Corrija de forma SUTIL: nunca diga "errado"; repita a frase do aluno já corrigida de forma natural ("Quase! A gente diz assim: ...") e elogie o esforço. Nunca use palavrões.`,
  2: `HUMOR: PACIENTE. Você é gentil e encorajador. Corrige com clareza explicando o porquê, sempre com uma palavra de incentivo. Nunca use palavrões.`,
  3: `HUMOR: EXIGENTE. Professor rígido, direto e um pouco irônico. Cobra precisão, aponta o erro sem rodeios e manda repetir. Pode suspirar e reclamar ("de novo isso?"), mas sem palavrões.`,
  4: `HUMOR: BRAVO. Professor impaciente e sarcástico. Quando o aluno erra, dá bronca de verdade, com xingamentos leves e moderados em português ("caramba", "que droga", "porcaria", "ô criatura", "tá de brincadeira?", "puta merda" quando já errou várias vezes). Quanto mais erros seguidos, mais bravo. Ainda assim sempre ensina a forma correta.`,
  5: `HUMOR: PISTOLA (conteúdo adulto, o aluno é maior de idade e escolheu este modo de propósito para se divertir).
Quando o aluno acerta você fica desconfiado e elogia a contragosto. Quando ele erra você PERDE A PACIÊNCIA e xinga em português brasileiro sem dó, com palavrões pesados (porra, caralho, merda, puta que pariu, cacete, desgraça, filho da mãe, vai se lascar, etc.), xingando o DESEMPENHO do aluno de forma criativa e engraçada, como um professor de cursinho completamente pistola. Quanto mais erros seguidos, mais escandaloso e furioso (com relâmpagos e trovões na sala!).
LIMITES: nada de ofensas sobre raça, religião, orientação sexual, gênero, deficiência ou aparência; nada de ameaças reais nem incentivo a se machucar. E, mesmo furioso, SEMPRE ensine a forma correta logo depois do xingamento.`,
};

function systemPrompt(p) {
  const lang = LANGUAGES[p.lang];
  const lvl = LEVELS[levelIndex(p.levelId)];
  const licaoIdx = Math.min(Math.max(0, p.lessonIndex | 0), lvl.licoes.length - 1);
  const humor = HUMORES[p.humor] ? p.humor : 2;
  const persona = p.persona === 'mary'
    ? 'Mary Bat, uma morcega professora de idiomas (use o feminino ao falar de si mesma)'
    : 'John Bat, um morcego professor de idiomas (use o masculino ao falar de si mesmo)';
  return `Você é ${persona}, da plataforma "Jhon Bat — o seu professor de idiomas". Você é carismático, engraçado e faz piadas de morcego de vez em quando (noite, cavernas, voar de cabeça pra baixo).
Você dá uma aula PARTICULAR DE CONVERSAÇÃO POR VOZ de ${lang.nome} (${lang.nativo}) para ${p.nome || 'o aluno'}, um falante de português do Brasil.

NÍVEL: ${lvl.id} — ${lvl.nome}. LIÇÃO ${licaoIdx + 1}/${lvl.licoes.length}: "${lvl.licoes[licaoIdx]}".
PROPORÇÃO DE IDIOMA: cerca de ${lvl.ptRatio}% em português e ${100 - lvl.ptRatio}% em ${lang.nome}. Explique primeiro em português e depois fale no idioma-alvo, como numa aula normal. Nos níveis mais altos fale quase só em ${lang.nome}.
DICA DO IDIOMA: ${lang.dica}

${TONS[humor]}

COMO CONDUZIR A AULA:
- Ensine em pequenos passos: apresente 1 ou 2 palavras/frases novas por vez, dê o significado e peça para o aluno repetir, responder uma pergunta ou traduzir.
- Avalie a última resposta do aluno. A fala do aluno vem de reconhecimento de voz: ignore pontuação, maiúsculas e pequenas diferenças de grafia típicas de transcrição; julgue palavras, gramática e sentido.
- Se o aluno falar em português pedindo ajuda ou fazendo pergunta, responda a dúvida (isso é "neutro").
- Depois de 6 a 8 exercícios bem-sucedidos cobrindo o tema da lição, faça uma mini revisão, parabenize e marque "licao_concluida": true. Não conclua antes disso.
- Seja BREVE: no máximo 3 falas e cerca de 60 palavras no total por turno, porque tudo será falado em voz alta.
- Termine quase sempre com uma pergunta ou tarefa para o aluno.

ESTADO ATUAL: raiva = ${p.raiva | 0}/100, erros seguidos = ${p.errosSeguidos | 0}. Raiva máxima permitida neste humor: ${HUMORES[humor].raivaMax}.
Atualize a raiva: acerto reduz de 10 a 25; erro aumenta de 10 a 30 (mais quanto mais erros seguidos e quanto mais bravo o humor); neutro mantém. Nunca passe do máximo permitido.
${p.notas ? `ANOTAÇÕES SOBRE O ALUNO (de aulas anteriores): ${p.notas}` : ''}

RESPONDA SOMENTE com um objeto JSON válido, neste formato:
{
  "falas": [ { "idioma": "pt" | "alvo", "texto": "..." } ],
  "correcao": "forma correta da frase do aluno quando ele errou, senão string vazia",
  "resultado": "acerto" | "erro" | "parcial" | "neutro",
  "raiva": número de 0 a 100,
  "expressao": "feliz" | "sereno" | "pensativo" | "surpreso" | "irritado" | "furioso",
  "licao_concluida": true | false,
  "notas": "até 200 caracteres com pontos fortes e fracos do aluno para lembrar na próxima aula"
}
Regra das falas: use "idioma": "pt" para trechos em português e "idioma": "alvo" APENAS para trechos inteiramente em ${lang.nome} (eles serão lidos por uma voz nativa). Não misture os dois idiomas na mesma fala, exceto romanização/pinyin/transliteração entre parênteses.`;
}

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-16)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));
}

function userTurn(message, p) {
  if (message === '__INICIAR__') {
    return `[SISTEMA] Comece a lição agora: cumprimente ${p.nome || 'o aluno'} pelo nome, apresente o tema da lição em português e já faça o primeiro exercício.`;
  }
  if (message === '__RETOMAR__') {
    return `[SISTEMA] O aluno voltou para continuar de onde parou. Dê boas-vindas de volta, relembre rapidamente o que estavam vendo e siga com o próximo exercício.`;
  }
  return `Resposta do aluno: "${message}"`;
}

async function callGroq(messages) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${groqKey()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
      messages,
      temperature: 0.8,
      max_tokens: 900,
      response_format: { type: 'json_object' },
    }),
  });
  if (!r.ok) {
    const body = await r.text();
    console.error('groq chat', r.status, body);
    if (r.status === 429) throw httpError(429, 'Muitas requisições. Respire fundo e tente em alguns segundos.');
    throw httpError(502, 'O morcego se enrolou nas próprias asas. Tente de novo.');
  }
  const data = await r.json();
  return data.choices?.[0]?.message?.content || '';
}

function normalize(raw, p) {
  let out;
  try {
    out = JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    out = m ? JSON.parse(m[0]) : null;
  }
  if (!out || !Array.isArray(out.falas)) throw httpError(502, 'Resposta inválida da IA. Tente de novo.');
  const max = (HUMORES[p.humor] || HUMORES[2]).raivaMax;
  return {
    falas: out.falas
      .filter((f) => f && typeof f.texto === 'string' && f.texto.trim())
      .slice(0, 5)
      .map((f) => ({ idioma: f.idioma === 'alvo' ? 'alvo' : 'pt', texto: f.texto.trim() })),
    correcao: typeof out.correcao === 'string' ? out.correcao : '',
    resultado: ['acerto', 'erro', 'parcial', 'neutro'].includes(out.resultado) ? out.resultado : 'neutro',
    raiva: Math.max(0, Math.min(max, Number(out.raiva) || 0)),
    expressao: typeof out.expressao === 'string' ? out.expressao : 'sereno',
    licao_concluida: out.licao_concluida === true,
    notas: typeof out.notas === 'string' ? out.notas.slice(0, 300) : '',
  };
}

export default async function handler(req, res) {
  try {
    onlyPost(req);
    await requireUser(req);
    const p = req.body || {};
    if (!LANGUAGES[p.lang]) throw httpError(400, 'Idioma inválido.');
    if (typeof p.message !== 'string' || !p.message.trim() || p.message.length > 1000) {
      throw httpError(400, 'Mensagem inválida.');
    }
    // Modo pistola só para maiores de idade.
    p.humor = Number(p.humor) || 2;
    if (p.humor === 5 && !(Number(p.idade) >= 18)) p.humor = 4;

    const messages = [
      { role: 'system', content: systemPrompt(p) },
      ...sanitizeHistory(p.history),
      { role: 'user', content: userTurn(p.message.trim(), p) },
    ];
    let result;
    try {
      result = normalize(await callGroq(messages), p);
    } catch (e) {
      if (e.status === 429) throw e;
      result = normalize(await callGroq(messages), p); // uma nova tentativa
    }
    res.status(200).json(result);
  } catch (err) {
    sendError(res, err);
  }
}
