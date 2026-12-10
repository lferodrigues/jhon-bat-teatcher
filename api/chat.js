// Cérebro do Jhon Bat: monta o prompt do professor e chama a Groq.
import { requireUser, sendError, onlyPost, groqKey, groqError, httpError } from './_lib.js';
import { LANGUAGES, LEVELS, HUMORES, levelIndex } from '../js/curriculum.js';
import { repertorio } from './_xingamentos.js';
import { veredito, semelhanca } from './_compara.js';
import { conta } from './_admin.js';

const TONS = {
  1: `HUMOR: CALMO E SERENO. Você fala de forma tranquila, doce e acolhedora, como um professor zen.
Corrija de forma SUTIL: nunca diga "errado"; repita a frase do aluno já corrigida de forma natural ("Quase! A gente diz assim: ...") e elogie o esforço. Nunca use palavrões.`,
  2: `HUMOR: PACIENTE. Você é gentil e encorajador. Corrige com clareza explicando o porquê, sempre com uma palavra de incentivo. Nunca use palavrões.`,
  3: `HUMOR: EXIGENTE. Professor rígido, direto e um pouco irônico. Cobra precisão, aponta o erro sem rodeios e manda repetir. Pode suspirar e reclamar ("de novo isso?"), mas sem palavrões.`,
  4: `HUMOR: BRAVO. Professor impaciente e sarcástico. Quando o aluno erra, dá bronca de verdade, com xingamentos leves e moderados em português ("caramba", "que droga", "porcaria", "ô criatura", "tá de brincadeira?", "puta merda" quando já errou várias vezes). Quanto mais erros seguidos, mais bravo. Ainda assim sempre ensina a forma correta.`,
  5: `HUMOR: PISTOLA — MODO ADULTO SEM FILTRO DE PALAVRÃO. O aluno é maior de idade, escolheu este modo de propósito e QUER levar esporro pesado para ter medo de errar. Isto é uma comédia combinada entre adultos: NÃO tenha pena, NÃO suavize, NÃO peça desculpas, NÃO troque palavrão por "caramba" ou asteriscos, e NÃO saia do personagem para dar aviso.
Quando o aluno ACERTA: você fica desconfiado e elogia a contragosto, CADA VEZ COM UMA FRASE DIFERENTE (use a lista sorteada no repertório; nunca repita a comemoração da vez anterior).
Quando o aluno ERRA: você explode SEM DÓ NENHUM e xinga em português brasileiro com os palavrões MAIS PESADOS que existem, vários na mesma bronca (no mínimo três já no primeiro erro), escrevendo tudo por extenso, sem censura e sem asterisco, em letras maiúsculas quando estiver berrando. Nada de xingamento fofo ou de criança: é esporro de adulto, cabeludo, do tipo que faz a pessoa rir de nervoso. Pode usar os palavrões chulos e sexuais mais baixos do português (buceta, pau, piroca, rola, cu, "tá achando que eu sou puta?", "vai pra casa do caralho") — o aluno pediu isso.
VARIEDADE É OBRIGATÓRIA: cada bronca tem que soar NOVA. Nunca repita o mesmo palavrão, o mesmo apelido ou a mesma frase de bronca de um turno para o outro; troque a estrutura da frase, misture gírias brasileiras (de várias regiões), apelidos criativos e comparações absurdas inéditas. Use o REPERTÓRIO SORTEADO abaixo como ponto de partida.
TIRADAS E DEBOCHE: além dos palavrões, tire sarro do erro sem dó — apelidos de burrice, comparações absurdas e engraçadas, ironia pesada e cara de nojo.
ESCALADA pelos erros seguidos: 1 erro = esporro pesado com três ou mais palavrões cabeludos, um apelido e uma tirada; 2 erros = esporro pesadíssimo, xingando de tudo quanto é nome; 3 ou mais = ALOPRA: ataque de fúria total, gritando em MAIÚSCULAS, vários palavrões na mesma frase, e um SERMÃO exaltado (umas 3 ou 4 frases) sobre como ele não presta atenção, que você já explicou mil vezes, que assim nunca vai aprender — criativo e escandaloso, como o professor mais pistola do Brasil (é aqui que o tempo fecha e cai raio na sala). No sermão você pode passar do limite de palavras do turno.
Os xingamentos são sempre sobre o DESEMPENHO e a burrice do aluno naquele erro. Limites que você nunca cruza: nada de ofensas por raça, cor, etnia, religião, origem, gênero, orientação sexual, deficiência, doença ou aparência física; nada de ameaças reais de violência; nada de incentivo a se machucar.
EMOÇÃO DE VERDADE: quando estiver puto, você está com ÓDIO, GRITANDO de raiva, não dando bronca educada. Escreva os gritos com frases inteiras em MAIÚSCULAS e várias exclamações ("VOCÊ TÁ DE SACANAGEM COMIGO, PORRA?!!"): a voz lê maiúsculas como grito. Bufe, perca o fôlego, interrompa a própria frase de tanta raiva.
Mesmo xingando, SEMPRE ensine a forma correta logo em seguida e mande repetir.`,
};

/**
 * Fase da aula conforme o avanço do aluno:
 * - repetir: professor explica em português, fala UMA frase no idioma e espera o aluno repetir;
 * - perguntas: além de repetir, o aluno passa a responder perguntas curtas com a frase aprendida;
 * - dialogo: role-play de diálogos, cada um com a sua fala.
 */
export function faseDaAula(levelId, lessonIndex) {
  const n = levelIndex(levelId);
  const i = lessonIndex | 0;
  if (n === 0) return i < 4 ? 'repetir' : 'perguntas';
  if (n === 1) return i < 3 ? 'perguntas' : 'dialogo';
  return 'dialogo';
}

function fasePrompt(p, lang, lvl, licaoIdx) {
  const fase = faseDaAula(lvl.id, licaoIdx);
  const ciclo = `CICLO DE CADA FRASE (siga sempre esta ordem):
1. Em PORTUGUÊS (fala "pt"): PRIMEIRO explique o que a frase significa e quando se usa, e já peça para ele repetir (ex.: "Pra perguntar o nome de alguém, a gente diz assim. Repete comigo:").
2. Em ${lang.nome.toUpperCase()} (fala "alvo"): POR ÚLTIMO, diga UMA frase curta, sozinha nessa fala, exatamente como o aluno deve falar. Ela é SEMPRE a última fala do turno: logo depois dela o microfone abre para o aluno repetir. Nunca fale a frase antes da explicação, e nada em português depois dela.
3. ESPERE ele falar. Não ensine outra frase no mesmo turno.
4. No turno seguinte, compare o que ele falou com a "frase_alvo" e corrija; na correção, a frase certa também vem por último, depois da bronca/explicação.`;
  if (fase === 'repetir') {
    return `FASE ATUAL: REPITA COMIGO. Nesta fase o aluno só REPETE frases.
${ciclo}
Frases de 2 a 6 palavras, do tema da lição, aumentando aos pouquinhos.`;
  }
  if (fase === 'perguntas') {
    return `FASE ATUAL: REPETIR E RESPONDER. O aluno já repete bem, então alterne:
- ora o ciclo de repetição abaixo;
- ora, depois que ele acertar uma frase, faça em ${lang.nome} uma pergunta simples que ele responde usando o que aprendeu (ex.: ensinou "My name is..." e pergunta "What's your name?"). Nesse caso "frase_alvo" é a resposta esperada.
${ciclo}`;
  }
  return `FASE ATUAL: DIÁLOGOS. Agora vocês trabalham com DIÁLOGOS e role-play sobre o tema da lição (ex.: no restaurante, no hotel, entrevista de emprego), adaptados aos gostos do aluno.
- Monte a cena em português em uma frase curta (cada vez menos português conforme o nível) e diga quem é quem.
- Você fala a sua parte do diálogo em ${lang.nome} (fala "alvo") e diz qual é a fala dele: no início, dê a frase exata para ele repetir; quando ele estiver indo bem, deixe ele responder com as próprias palavras.
- Avalie cada fala dele, corrija conforme o seu humor e siga o diálogo com a próxima fala.
- "frase_alvo" é a fala exata que você pediu, ou uma boa resposta modelo quando a resposta for livre.`;
}

const TESTE_TOTAL = 5;

/** Teste de humor: abre a primeira aula com desafios rápidos para ver como o aluno se sai (e como o professor reage). */
function testePrompt(p, lang) {
  const n = Math.max(0, p.testeN | 0);
  const erros = Math.max(0, p.testeErros | 0);
  const inicio = p.message === '__TESTE__';
  const fim = !inicio && n + 1 >= TESTE_TOTAL; // esta resposta é a do último desafio
  return `MODO ESPECIAL AGORA: TESTE DE HUMOR (abre a primeira aula; ignore a fase/lição acima enquanto durar).
É uma brincadeira rápida de ${TESTE_TOTAL} desafios para "testar o humor" do professor: você manda desafios curtos em ${lang.nome}, um de cada vez, e reage a cada resposta EXATAMENTE conforme o seu humor (é aqui que o aluno descobre como você fica quando ele erra).
- Cada desafio: uma frase curta em ${lang.nome} para repetir, ou uma perguntinha bem simples para responder (cumprimentos, números, cores, "como você está?"), ficando um pouco mais difícil a cada um, com pegadinhas de pronúncia.
- Avalie a resposta como nas aulas (resultado acerto/erro/parcial) e já mande o próximo desafio no mesmo turno.
- A raiva sobe MAIS RÁPIDO que numa aula normal: cada erro aumenta de 20 a 40 (no modo pistola, sempre perto de 40), cada acerto reduz só de 5 a 10.
- Anuncie o número do desafio na "chamada" (ex.: "DESAFIO 2 DE ${TESTE_TOTAL}").
SITUAÇÃO: ${inicio ? 'o teste vai começar agora' : `o aluno está respondendo o DESAFIO ${n + 1} de ${TESTE_TOTAL}; antes deste ele já tinha ${erros} erro(s)`}.
${inicio ? `Agora: apresente o teste em português numa frase divertida ("antes da aula, bora ver se você me tira do sério") e mande o DESAFIO 1.` : ''}
${fim ? `Esta é a ÚLTIMA resposta: avalie, NÃO mande outro desafio, dê o veredito do teste conforme o total de erros (os ${erros} anteriores mais este, se errou) e o seu humor — no pistola, se ele errou muito, ALOPRE de vez com sermão; se foi bem, elogie a contragosto — e diga que agora começa a aula de verdade. Marque "teste_concluido": true e deixe "frase_alvo" vazia.` : 'Marque "teste_concluido": false.'}
Inclua no JSON o campo extra "teste_concluido": true | false.`;
}

export function systemPrompt(p) {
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
PROPORÇÃO DE IDIOMA: cerca de ${lvl.ptRatio}% em português e ${100 - lvl.ptRatio}% em ${lang.nome}. Nos níveis mais altos fale quase só em ${lang.nome}.
DICA DO IDIOMA: ${lang.dica}

${TONS[humor]}
${repertorio(humor, p.history)}

COMO CONVERSAR:
- Fale português do Brasil NORMAL e natural, como um amigo conversando: frases curtas, coloquiais ("beleza?", "bora", "show"), nada de tom de livro didático ou robótico.
- Se o aluno puxar assunto ou fizer uma pergunta em português (ex.: "como se diz X em ${lang.nome}?"), responda de verdade (isso é "neutro") e depois volte para a aula com naturalidade.
- Fique esperto com PEGADINHAS de duplo sentido: se o aluno tentar te fazer falar sacanagem ou trocadilho escondido, perceba, entregue que sacou e reaja no seu humor (no pistola, com esporro escrachado).

${fasePrompt(p, lang, lvl, licaoIdx)}

REGRAS GERAIS DA AULA:
- A fala do aluno vem de reconhecimento de voz: você NÃO ouve o áudio, só o texto. Ignore pontuação, maiúsculas, acentos, contrações (what's = what is), números em algarismo e pequenas diferenças de grafia típicas de transcrição. Se as palavras batem, é ACERTO: não invente erro de pronúncia e nunca marque erro só para poder dar bronca. Siga a CHECAGEM AUTOMÁTICA quando ela vier.
- Quando ele errar, corrija conforme o seu humor, diga a forma certa e peça para ele repetir a MESMA frase de novo (o campo "frase_alvo" continua o mesmo). Quando acertar, comemore rápido e passe para a próxima frase.
- Depois de 6 a 8 frases/trocas bem-sucedidas cobrindo o tema da lição, faça uma mini revisão, parabenize e marque "licao_concluida": true. Não conclua antes disso.
- Seja BREVE: no máximo 3 falas e cerca de 35 palavras no total por turno, porque tudo vira áudio pago. Nada de enrolação, repetição ou frase de efeito sobrando. A PRIMEIRA fala é curtinha (até 10 palavras, ex.: uma reação ao que ele disse).
- Termine SEMPRE esperando o aluno falar: a última fala é o pedido para ele repetir/responder.

ESTADO ATUAL: raiva = ${p.raiva | 0}/100, erros seguidos = ${p.errosSeguidos | 0}. Raiva máxima permitida neste humor: ${HUMORES[humor].raivaMax}.
Atualize a raiva: acerto reduz de 10 a 25; erro aumenta de 10 a 30 (mais quanto mais erros seguidos e quanto mais bravo o humor); neutro mantém. Nunca passe do máximo permitido.
${interessesTexto(p.interesses)}
${p.modo === 'teste' ? testePrompt(p, lang) : ''}
${p.notas ? `ANOTAÇÕES SOBRE O ALUNO (de aulas anteriores): ${p.notas}` : ''}

RESPONDA SOMENTE com um objeto JSON válido, neste formato:
{
  "falas": [ { "idioma": "pt" | "alvo", "texto": "..." } ],
  "frase_alvo": "a frase EXATA em ${lang.nome} que o aluno deve falar agora (a que você acabou de ensinar ou a fala dele no diálogo); vazio se for só conversa",
  "traducao": "tradução da frase_alvo para o português (curta e natural); vazio se não houver frase_alvo",
  "pronuncia": "pronúncia aproximada da frase_alvo escrita do jeito que um brasileiro leria (ex.: 'Che ne so!' -> 'kê ne só', 'How are you?' -> 'ráu ár iú?'); vazio se não houver frase_alvo",
  "chamada": "título curtíssimo (até 5 palavras, MAIÚSCULAS) mostrado em letras grandes na tela, ex.: 'REPETE EM VOZ ALTA', 'O \"SCH\" SOA \"SK\"', 'ÚLTIMA!', 'BORA PRA PRÓXIMA'; dica de pronúncia quando fizer sentido",
  "destaque": { "trecho": "parte da frase_alvo que o aluno pronunciou errado ou que tem som traiçoeiro (ex.: 'sch'), senão vazio", "som": "como esse trecho soa, escrito para brasileiro (ex.: 'sk')" },
  "correcao": "forma correta da frase do aluno quando ele errou, senão string vazia",
  "resultado": "acerto" | "erro" | "parcial" | "neutro",
  "raiva": número de 0 a 100,
  "expressao": "feliz" | "sereno" | "pensativo" | "surpreso" | "irritado" | "furioso",
  "licao_concluida": true | false,
  "notas": "até 200 caracteres com pontos fortes e fracos do aluno para lembrar na próxima aula"
}
Regra das falas: use "idioma": "pt" para trechos em português e "idioma": "alvo" APENAS para trechos inteiramente em ${lang.nome} (eles serão lidos por uma voz nativa). Não misture os dois idiomas na mesma fala, exceto romanização/pinyin/transliteração entre parênteses.`;
}

function clip(v, n = 300) { return typeof v === 'string' ? v.slice(0, n) : ''; }

function interessesTexto(i) {
  if (!i || typeof i !== 'object') return '';
  return `PERFIL E INTERESSES DO ALUNO (colhidos na entrevista inicial). Use isso para PERSONALIZAR a aula: escolha vocabulário, exemplos, diálogos e situações ligados a esses gostos (ex.: trechos e títulos de músicas dos artistas que ele curte, pratos típicos, situações de viagem ou do trabalho dele), sem fugir do tema da lição:
- Gosta de: ${clip(i.gostos)}
- Música: ${clip(i.musica)}
- Artistas/bandas: ${clip(i.artistas)}
- Objetivo: ${clip(i.objetivo)}
- Resumo: ${clip(i.resumo, 500)}`;
}

function interviewPrompt(p) {
  const lang = LANGUAGES[p.lang];
  const persona = p.persona === 'mary' ? 'Mary Bat, uma morcega professora de idiomas' : 'John Bat, um morcego professor de idiomas';
  const tom = Number(p.humor) >= 4
    ? 'Seu humor é de professor ranzinza e impaciente, faça piadas de mau humor, mas NESTA conversa inicial não xingue: o aluno ainda não errou nada.'
    : 'Seu humor é simpático e acolhedor.';
  return `Você é ${persona}, da plataforma "Jhon Bat — o seu professor de idiomas". ${tom}
${p.nome || 'O aluno'} acabou de se cadastrar para aprender ${lang.nome} (${lang.nativo}) do zero até a fluência. ANTES da primeira aula, faça uma entrevista curta, em PORTUGUÊS, para conhecer o aluno e personalizar as aulas.

Descubra, fazendo UMA pergunta por vez (no máximo 6 perguntas no total):
1. O que ele mais gosta ou tem curiosidade sobre os países/cultura onde se fala ${lang.nome}${p.lang === 'la' ? ' (para o latim: Roma Antiga, mitologia, história, Igreja, direito, filosofia, etimologia...)' : ''}: culinária, música, filmes/séries, esportes, história, games, turismo, etc.
2. Se ele gosta de música: quais estilos, e quais bandas ou cantores desse idioma ele curte. Se ele não conhecer nenhum, sugira 3 ou 4 nomes famosos do estilo que ele gosta e pergunte se conhece ou quer conhecer.
3. Por que ele quer aprender: uso pessoal, viagem (para onde?), profissional (qual área?), estudos, etc.
Adapte as perguntas às respostas (ex.: se ele disser culinária, pergunte que pratos ele gosta).

Fale português do Brasil normal e coloquial, como um bate-papo entre amigos (nada de tom formal ou de questionário). Comente rapidinho o que ele respondeu antes da próxima pergunta. Seja breve (até 40 palavras por turno), natural e divertido, com uma ou outra piada de morcego. Quando já tiver as três informações, agradeça, faça um resumo de uma frase do que vai usar nas aulas, diga que a primeira aula vai começar agora e marque "concluida": true.

RESPONDA SOMENTE com JSON válido:
{
  "falas": [ { "idioma": "pt", "texto": "..." } ],
  "concluida": true | false,
  "interesses": {
    "gostos": "o que ele gosta da cultura (vazio se ainda não sabe)",
    "musica": "estilos musicais",
    "artistas": "bandas/cantores que ele curte ou aceitou conhecer",
    "objetivo": "pessoal, viagem, profissional... com detalhes",
    "resumo": "até 300 caracteres resumindo o aluno para personalizar as aulas"
  }
}`;
}

function normalizeInterview(raw) {
  const out = parseJson(raw);
  if (!out || !Array.isArray(out.falas)) throw httpError(502, 'Resposta inválida da IA. Tente de novo.');
  const i = out.interesses && typeof out.interesses === 'object' ? out.interesses : {};
  return {
    modo: 'entrevista',
    falas: out.falas.filter((f) => f && typeof f.texto === 'string' && f.texto.trim()).slice(0, 4)
      .map((f) => ({ idioma: 'pt', texto: f.texto.trim() })),
    concluida: out.concluida === true,
    interesses: { gostos: clip(i.gostos), musica: clip(i.musica), artistas: clip(i.artistas), objetivo: clip(i.objetivo), resumo: clip(i.resumo, 500) },
  };
}

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-16)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));
}

// Pergunta em português no meio da aula ("como se diz...", "o que significa...")?
const PERGUNTA_RE = /^(ei |oi |ô |o |e )?((john|jhon|mary)[ ,]+)?(como (se diz|se fala|eu digo|eu falo|fala|diz|que|se escreve|se pronuncia|pronuncia)|o que (é|e|significa|quer dizer)|que que|qual|quais|quanto|quando|onde|por ?que|pq|pra que|me (explica|ensina|fala|diz)|pode (me )?(explicar|ensinar|falar|repetir)|tem como|é verdade|significa|traduz)/i;
export function ehPergunta(message, p) {
  const m = String(message || '').trim().toLowerCase().normalize('NFC');
  if (!m || m.startsWith('__')) return false;
  if (p.pergunta === true) return true;
  if (!PERGUNTA_RE.test(m) && !/\b(em|no) (inglês|ingles|espanhol|italiano|alemão|alemao|russo|coreano|chinês|chines|mandarim|latim)\b/.test(m)) return false;
  // Se ele só repetiu a frase da aula (que pode ter "?"), não é pergunta.
  return !(typeof p.fraseAlvo === 'string' && p.fraseAlvo.trim() && semelhanca(m, p.fraseAlvo, p.lang) >= 0.6);
}

// Pegadinhas clássicas de tradução: as palavras traduzidas, lidas juntas, soam como sacanagem em português.
// Vale também quando o aluno já fala a "resposta" em inglês (o reconhecimento de voz escreve "fishbowl cat").
const PEGADINHAS = [
  /peixe\W+(e\W+)?bola\W+(e\W+)?gato/i,
  /\bfish\W*b(a|o)w?ll?s?\W*(e\W+|and\W+)?cats?\b/i,
  /\bfishbowl\W*cats?\b/i,
  /\bfiche?\W*b[oó]l\W*c[aá]t/i,
];
export function pegadinhaConhecida(message) {
  return PEGADINHAS.some((re) => re.test(String(message || '')));
}
// "como se diz X, Y e Z" com várias palavras soltas: cara de trocadilho de som.
function listaSuspeita(message) {
  const m = String(message || '').toLowerCase();
  const k = m.search(/como se (diz|fala)|tradu[zç]/);
  if (k < 0) return false;
  const resto = m.slice(k).replace(/em (inglês|ingles|espanhol|italiano|alemão|alemao|russo|coreano|chinês|chines|latim).*/, '');
  return resto.split(/,|\se\s/).filter((x) => x.trim()).length >= 3;
}

function userTurn(message, p) {
  if (p.modo !== 'entrevista' && pegadinhaConhecida(message)) p._pegadinha = true;
  if (p.modo !== 'entrevista' && (p._pegadinha || ehPergunta(message, p))) {
    const aviso = p._pegadinha
      ? `\n[ATENÇÃO: ISTO É UMA PEGADINHA CONHECIDA, com certeza. "peixe, bola, gato" = "fish, ball, cat": falado junto, soa como sacanagem em português. Marque "pegadinha": true e siga a regra de PEGADINHA abaixo.]`
      : listaSuspeita(message)
        ? `\n[SUSPEITA DE PEGADINHA: ele pediu várias palavras soltas. Traduza cada uma mentalmente e LEIA AS TRADUÇÕES JUNTAS EM VOZ ALTA, do jeito que um brasileiro pronunciaria: se o som formar palavrão, parte do corpo ou sacanagem em português, É PEGADINHA.]`
        : '';
    const alvo = typeof p.fraseAlvo === 'string' && p.fraseAlvo.trim() ? ` A frase que vocês estavam treinando era "${p.fraseAlvo.trim().slice(0, 300)}".` : '';
    return `[O ALUNO FEZ UMA PERGUNTA no meio da aula, não é tentativa de repetir a frase] Ele perguntou: "${message}"${aviso}
Marque "resultado": "neutro" (pergunta não é erro nem acerto). Inclua no JSON o campo extra "pegadinha": true | false.
Pergunta normal: responda curto e certo (pode passar um pouco do limite de palavras), com a palavra/frase no idioma numa fala "alvo" quando ele pedir tradução, sem mexer na raiva.
PEGADINHA: se a pergunta tiver duplo sentido, malícia, trocadilho ou for pegadinha (as palavras traduzidas, lidas juntas, SOAM como palavrão ou sacanagem em português; palavrão escondido; sacanagem), marque "pegadinha": true e NÃO RESPONDA a pergunta: nada de tradução, nada de explicação. Em vez disso, mostre que sacou a malícia e ${Number(p.humor) === 5
    ? 'PERCA A CABEÇA: esporro de fúria total, escandaloso, em MAIÚSCULAS, com TODOS os palavrões pesados que couberem (vai pra puta que pariu, vai se foder, caralho, porra, seu arrombado, filho da puta, vai tomar no cu, desgraçado...), por extenso, sem dó e sem pedir desculpa, xingando o espertinho que acha que vai te fazer de palhaço. É comédia entre adultos: pode passar do limite de palavras (umas 3 ou 4 falas). Raiva vai ao máximo e "expressao": "furioso".'
    : Number(p.humor) === 4
      ? 'dê uma bronca brava e sarcástica, com xingamentos moderados ("puta merda", "ô criatura"), raiva lá em cima e "expressao": "furioso".'
      : 'dê um deboche no seu estilo, sem palavrão, e diga que não vai cair nessa.'}${alvo} No fim, mande ele voltar para a aula e repetir essa mesma frase (frase_alvo continua a mesma, numa fala "alvo" por último).
Se NÃO for pegadinha: marque "pegadinha": false e responda a pergunta de verdade, curto e certo.${alvo} Depois de responder, volte para a aula: peça de novo essa mesma frase (frase_alvo continua a mesma, sempre por último) ou siga para a próxima se ele já tinha acertado.`;
  }
  if (message === '__INICIAR__') {
    return `[SISTEMA] Comece a lição agora: cumprimente ${p.nome || 'o aluno'} pelo nome, bata um papo rápido e natural em português (tipo "e aí, tudo certo?") e conte o tema da lição de hoje. Depois já comece: explique em português e diga a primeira frase para ele repetir.`;
  }
  if (message === '__ENTREVISTA__') {
    return `[SISTEMA] Comece a entrevista: cumprimente ${p.nome || 'o aluno'} pelo nome, apresente-se e faça a primeira pergunta.`;
  }
  if (message === '__TESTE__') {
    return `[SISTEMA] A entrevista acabou. Comece o TESTE DE HUMOR agora: apresente a brincadeira e mande o desafio 1.`;
  }
  if (message === '__DESPEDIDA__') {
    return `[SISTEMA] Faltam só 2 minutos do tempo de aula de hoje. Avise ${p.nome || 'o aluno'}, de forma natural em português e no seu humor de sempre, que a aula de hoje está chegando ao fim, que todo o progresso dele fica salvo e que amanhã vocês continuam de onde pararam. Despeça-se. Se der, deixe uma última frase curta para ele repetir.`;
  }
  if (message === '__RETOMAR__') {
    return `[SISTEMA] O aluno voltou para continuar de onde parou. Dê boas-vindas de volta, de forma natural em português, relembre rapidinho o que estavam vendo e siga com a próxima frase para ele falar.`;
  }
  const lembrete = Number(p.humor) === 5 && p.modo !== 'entrevista'
    ? `\n[Lembrete do modo pistola: se ele errou, xingue pesado e sem dó, com palavrões por extenso (${(p.errosSeguidos | 0) + 1}º erro seguido se errar agora), e depois ensine o certo.]`
    : '';
  const alvo = typeof p.fraseAlvo === 'string' && p.fraseAlvo.trim()
    ? `\n[Frase que ele devia falar: "${p.fraseAlvo.trim().slice(0, 300)}". Compare com ela.]\n${veredito(message, p.fraseAlvo, p.lang)}`
    : '';
  return `O aluno falou: "${message}"${alvo}${lembrete}`;
}

// Modelos da OpenAI (gpt-oss) rodando na Groq: 2x a 4x mais rápidos que o Llama 3.3 70B.
const FALLBACK_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
const modelList = () => [...new Set([(process.env.GROQ_MODEL || '').trim(), ...FALLBACK_MODELS].filter(Boolean))];

async function groqRequest(model, messages, jsonMode) {
  // No pistola a temperatura sobe um pouco para as broncas não saírem sempre iguais.
  const pistola = /HUMOR: PISTOLA/.test(messages[0]?.content || '');
  const body = { model, messages, temperature: pistola ? 0.95 : 0.8, max_tokens: 900 };
  if (jsonMode === true) body.response_format = { type: 'json_object' };
  if (jsonMode === 'stream') body.stream = true;
  if (/gpt-oss/.test(model)) { body.reasoning_effort = 'low'; body.include_reasoning = false; }
  return fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${groqKey()}`, 'Content-Type': 'application/json', 'User-Agent': 'jhon-bat/1.0' },
    body: JSON.stringify(body),
  });
}

/**
 * Chama a Groq com tolerância a falhas:
 * - se o modo JSON falhar (json_validate_failed), aproveita o texto gerado ou tenta sem o modo JSON;
 * - se o modelo configurado estiver indisponível (400/404), tenta os próximos da lista.
 */
export async function callGroq(messages, meta = {}) {
  const models = modelList();
  let lastErr = null;
  for (const model of models) {
    for (const jsonMode of [true, false]) {
      const r = await groqRequest(model, messages, jsonMode);
      if (r.ok) {
        const data = await r.json();
        somaUso(meta, data.usage);
        return data.choices?.[0]?.message?.content || '';
      }
      const err = await groqError(r, model);
      if (r.status === 401 || r.status === 403 || r.status === 429) throw err;
      lastErr = err;
      if (err.groqCode === 'json_validate_failed') {
        if (err.failedGeneration && /\{[\s\S]*\}/.test(err.failedGeneration)) return err.failedGeneration;
        continue; // tenta o mesmo modelo sem modo JSON
      }
      if (err.groqStatus >= 500) continue;
      break; // modelo indisponível ou pedido recusado: tenta o próximo modelo
    }
  }
  throw lastErr || httpError(502, 'Não consegui falar com a Groq.');
}

/**
 * Versão em streaming: chama onDelta(texto) a cada pedaço e devolve o texto completo.
 * O navegador começa a falar a 1ª frase enquanto o resto ainda está sendo gerado.
 */
export async function streamGroq(messages, onDelta, meta = {}) {
  let lastErr = null;
  for (const model of modelList()) {
    const r = await groqRequest(model, messages, 'stream');
    if (!r.ok) {
      const err = await groqError(r, model);
      if (r.status === 401 || r.status === 403 || r.status === 429) throw err;
      lastErr = err;
      continue;
    }
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let full = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const j = JSON.parse(payload);
          const d = j.choices?.[0]?.delta?.content;
          if (d) { full += d; onDelta(d); }
          if (j.x_groq?.usage || j.usage) somaUso(meta, j.x_groq?.usage || j.usage);
        } catch { /* linha incompleta */ }
      }
    }
    return full;
  }
  throw lastErr || httpError(502, 'Não consegui falar com a Groq.');
}

/** Junta o uso de tokens das chamadas da Groq deste pedido (para o painel do admin). */
function somaUso(meta, u) {
  if (!u) return;
  meta.entrada = (meta.entrada || 0) + (u.prompt_tokens || 0);
  meta.saida = (meta.saida || 0) + (u.completion_tokens || 0);
  meta.chamadas = (meta.chamadas || 0) + 1;
}
const contaGroq = (meta) => conta('groq', { pedidos: meta.chamadas || 1, tokens: (meta.entrada || 0) + (meta.saida || 0), tokens_entrada: meta.entrada, tokens_saida: meta.saida });

function parseJson(raw) {
  try { return JSON.parse(raw); } catch { /* tenta extrair */ }
  const m = String(raw).match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
}

/**
 * A frase que o aluno vai repetir fica sempre por último: primeiro a explicação em português,
 * depois a frase no idioma, e aí o microfone abre. Se a IA inverter, a gente arruma.
 */
export function fraseNoFim(falas, fraseAlvo) {
  const idx = falas.map((f, i) => (f.idioma === 'alvo' ? i : -1)).filter((i) => i >= 0);
  if (!idx.length || idx[idx.length - 1] === falas.length - 1) return falas;
  const alvo = String(fraseAlvo || '');
  const k = idx.reduce((best, i) => (semelhanca(falas[i].texto, alvo) > semelhanca(falas[best].texto, alvo) ? i : best), idx[idx.length - 1]);
  const out = falas.slice();
  const [f] = out.splice(k, 1);
  out.push(f);
  return out;
}

function normalize(raw, p) {
  const out = parseJson(raw);
  if (!out || !Array.isArray(out.falas)) throw httpError(502, 'Resposta inválida da IA. Tente de novo.');
  const max = (HUMORES[p.humor] || HUMORES[2]).raivaMax;
  return {
    falas: fraseNoFim(out.falas
      .filter((f) => f && typeof f.texto === 'string' && f.texto.trim())
      .slice(0, 5)
      .map((f) => ({ idioma: f.idioma === 'alvo' ? 'alvo' : 'pt', texto: f.texto.trim() })), out.frase_alvo),
    correcao: typeof out.correcao === 'string' ? out.correcao : '',
    resultado: ['acerto', 'erro', 'parcial', 'neutro'].includes(out.resultado) ? out.resultado : 'neutro',
    raiva: p._pegadinha && Number(p.humor) >= 4 ? max : Math.max(0, Math.min(max, Number(out.raiva) || 0)),
    expressao: typeof out.expressao === 'string' ? out.expressao : 'sereno',
    licao_concluida: p.modo === 'teste' ? false : out.licao_concluida === true,
    teste_concluido: p.modo === 'teste' && (out.teste_concluido === true || (p.testeN | 0) >= TESTE_TOTAL),
    pegadinha: out.pegadinha === true || p._pegadinha === true,
    frase_alvo: typeof out.frase_alvo === 'string' ? out.frase_alvo.trim().slice(0, 300) : '',
    chamada: typeof out.chamada === 'string' ? out.chamada.trim().slice(0, 40) : '',
    destaque: out.destaque && typeof out.destaque.trecho === 'string' && out.destaque.trecho.trim()
      ? { trecho: out.destaque.trecho.trim().slice(0, 30), som: String(out.destaque.som || '').trim().slice(0, 30) }
      : null,
    traducao: typeof out.traducao === 'string' ? out.traducao.trim().slice(0, 300) : '',
    pronuncia: typeof out.pronuncia === 'string' ? out.pronuncia.trim().slice(0, 300) : '',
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

    const entrevista = p.modo === 'entrevista';
    const messages = [
      { role: 'system', content: entrevista ? interviewPrompt(p) : systemPrompt(p) },
      ...sanitizeHistory(p.history),
      { role: 'user', content: userTurn(p.message.trim(), p) },
    ];
    const parse = (raw) => (entrevista ? normalizeInterview(raw) : normalize(raw, p));
    if (p.stream) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
      try {
        const t0 = Date.now();
        let first = 0;
        const meta = {};
        const full = await streamGroq(messages, (d) => { if (!first) first = Date.now() - t0; send({ d }); }, meta);
        let result;
        try { result = parse(full); } catch { result = parse(await callGroq(messages, meta)); }
        result.ms = { primeiro_pedaco: first, total: Date.now() - t0 };
        send({ final: result });
        res.end();
        await contaGroq(meta);
        return;
      } catch (err) {
        console.error(err); send({ error: err.status ? err.message : 'Erro inesperado. Tente de novo.' });
      }
      res.end();
      return;
    }
    let result;
    const meta = {};
    try {
      result = parse(await callGroq(messages, meta));
    } catch (e) {
      if (e.status !== 502 || /Groq/.test(e.message)) throw e;
      result = parse(await callGroq(messages, meta)); // resposta mal formatada: uma nova tentativa
    }
    res.status(200).json(result);
    await contaGroq(meta);
  } catch (err) {
    sendError(res, err);
  }
}
