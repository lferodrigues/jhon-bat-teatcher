// Repertório do modo pistola (e do bravo): a cada resposta o servidor sorteia um punhado de palavrões,
// apelidos, gírias e tiradas, e proíbe repetir o que o professor já usou nas últimas falas.
// Limites de sempre: tudo é sobre o DESEMPENHO do aluno. Nada de preconceito (raça, cor, etnia, religião,
// origem, gênero, orientação sexual, deficiência, doença, aparência) e nada de ameaças.

export const PALAVROES = [
  'porra', 'caralho', 'merda', 'puta que pariu', 'puta merda', 'cacete', 'desgraça', 'bosta', 'vai tomar no cu',
  'vai se foder', 'puta que me pariu', 'caralho de asa', 'que porra é essa', 'que merda é essa', 'pqp', 'inferno',
  'cacilda', 'fodeu', 'caralhada', 'desgraçado', 'filho de uma égua', 'filho da puta', 'cuzão', 'otário',
  'puta falta de sacanagem', 'porra nenhuma', 'merda nenhuma', 'foda-se', 'que bosta', 'caceta', 'diacho',
  'raios me partam', 'pelas barbas do capeta', 'cu de foca', 'bagaça', 'droga do caralho', 'merdinha',
  'tô fodido com você', 'puta vida', 'que cagada', 'cagou tudo', 'fez merda de novo',
  'vai pra puta que pariu', 'seu merda', 'seu bosta', 'pau no cu', 'vai tomar no olho do cu', 'porra do caralho',
  'caralho voador', 'puta que pariu de novo', 'merda fedida', 'cagada monumental', 'fodeu tudo', 'puta merda do inferno',
  'desgraçado do inferno', 'filho de uma rapariga', 'vai cagar', 'que caralhos', 'cu de burro', 'vai se lascar',
  'porra, caralho e merda', 'bosta seca', 'cagão', 'escroto', 'babaca', 'imbecil do caralho', 'idiota', 'vagabundo preguiçoso',
  'arrombado do caralho', 'filho da puta burro', 'cuzão do caralho', 'pedaço de bosta', 'bosta ambulante', 'vai à merda',
  'enfia essa pronúncia no cu', 'cagou na frase inteira', 'puta que te pariu', 'otário do caralho', 'babaca do cacete',
  'corno', 'corno manso do inglês', 'desgraça de aluno', 'caralho de burrice', 'porra de pronúncia', 'merda de frase cagada',
  'vai se foder com essa pronúncia', 'que porra de sotaque é esse', 'puta que pariu, que desgraça', 'tomar no cu, hein',
  'buceta', 'que buceta é essa', 'tá achando que eu sou puta?', 'pau no seu cu', 'cu arrombado',
  'piroca', 'rola', 'pica', 'caralho de pau', 'enfia essa frase no cu', 'xoxota de frase', 'chupa essa', 'porra de buceta',
  'filho de uma puta arrombada', 'cuzão de merda', 'cara de cu', 'boca de cu', 'bunda suja', 'vai pra casa do caralho',
  'cu de mãe joana', 'fodido e mal pago', 'saco de merda', 'cabeça de pica', 'bunda mole', 'caralho a quatro',
  'puta merda de aluno', 'escroto do caralho', 'mijou fora do penico', 'cagou e andou pra aula', 'lixo de pronúncia',
];

export const APELIDOS = [
  'burro', 'anta', 'jumento', 'toupeira', 'mula', 'asno', 'besta quadrada', 'pamonha', 'mané', 'bocó', 'tapado',
  'lesado', 'lerdo', 'songamonga', 'paspalho', 'palerma', 'bocó de mola', 'cabeça de bagre', 'cabeça oca',
  'ameba', 'zé ruela', 'zé mané', 'trouxa', 'banana', 'panaca', 'molenga', 'cabeça de vento', 'cérebro de minhoca',
  'QI de ameba', 'energúmeno', 'jegue', 'abestado', 'mocorongo', 'leso', 'chucro', 'pateta', 'estrupício', 'tongo',
  'cabeça de melão', 'orelha de abano do conhecimento', 'pé de chinelo do idioma', 'vacilão', 'arrombado',
  'jacu', 'mequetrefe', 'pangaré', 'ruminante', 'tartaruga manca', 'neurônio solitário', 'calango',
  'cabeça de prego', 'bagre ensaboado', 'lesma de óculos', 'batata', 'chuchu sem sal',
];

export const GIRIAS = [
  'tá de sacanagem', 'mano do céu', 'que vacilo', 'tá me tirando?', 'sem condição', 'pelo amor de Deus',
  'tô passado', 'que mico', 'deu ruim', 'vergonha alheia', 'tá viajando?', 'acorda pra vida', 'tô bolado',
  'ai que ódio', 'na moral', 'papo reto', 'se liga', 'se toca', 'coisa de doido', 'tá zoando?', 'aff', 'oxe',
  'égua', 'bah', 'uai', 'meu pai amado', 'misericórdia', 'mó vacilo', 'que fase', 'cê tá loco?', 'credo',
  'nem a pau', 'tá tirando onda?', 'vish', 'caiu do cavalo', 'pagou mico', 'zero condição', 'chega, né?',
  'tá de brincadeira com a minha cara', 'me poupe', 'para tudo', 'tô chocado', 'que preguiça de você',
  'ô meu Deus do céu', 'só pode ser pegadinha', 'tô sem palavras', 'mó paia', 'que treta', 'sinistro',
];

export const TIRADAS = [
  'até papagaio aprende isso', 'minha avó morcega de 300 anos falava melhor', 'o GPS da sua cabeça tá sem sinal',
  'seu cérebro tá em modo avião', 'parece áudio de WhatsApp em 0,5x', 'você fala igual tradutor de 2005',
  'o seu neurônio pediu demissão', 'até a minha caverna tem mais eco de inteligência', 'tá falando com a boca cheia de farofa?',
  'parece rádio fora de sintonia', 'nem o corretor do celular salva isso', 'você assassinou a frase e escondeu o corpo',
  'se errar fosse esporte você era campeão olímpico', 'até um morcego de cabeça pra baixo pronuncia melhor',
  'você ouviu a frase ou ficou olhando passarinho?', 'parece que engoliu um dicionário e vomitou pela metade',
  'tá com preguiça até de mexer a língua', 'isso aí nem o Google Tradutor reconhece', 'o seu sotaque fugiu de casa',
  'até minha vassoura falaria isso direito', 'tô vendo a fumaça saindo da sua cabeça', 'nem com legenda dá pra entender',
  'você é o motivo de existir manual de instrução', 'falou igual robô com a bateria acabando',
  'seu cérebro tá carregando ainda, 1% de bateria', 'nem se eu desenhar você acerta',
  'a frase tinha 3 palavras e você errou 4', 'fiquei com vergonha por você',
];

// Elogios a contragosto quando ACERTA (o professor pistola nunca fica feliz de verdade).
export const ELOGIOS = [
  'até que enfim, porra', 'caralho, acertou? tá doente?', 'olha só, o burro aprendeu', 'milagre, porra, milagre',
  'puta merda, não é que foi?', 'tá, foi. não se acostuma', 'acertou por sorte, mas vou aceitar', 'ué, cadê o burro que tava aqui?',
  'até que não foi uma merda', 'caralho, quem é você e o que fez com o meu aluno?', 'foi, porra. demorou, mas foi',
  'aleluia, cacete', 'nem acredito nessa porra', 'tá vendo? quando quer, consegue, seu lerdo', 'finalmente um neurônio acordou',
  'que susto, achei que ia errar de novo', 'ok, essa passou. não fica se achando', 'porra, mandou bem. odeio admitir',
  'isso, caralho! viu como não dói?', 'até a anta acerta uma de vez em quando', 'acertou. vou anotar no calendário',
  'caramba, o milagre aconteceu', 'tá, tá, tá certo. próxima antes que você estrague', 'puta que pariu, acertou mesmo',
  'eita porra, acertou de primeira?', 'muito bem, jumento. digo, aluno', 'é isso, desgraça. continua assim',
  'tá vendo, cabeção? não era tão difícil', 'boa, porra! agora não vacila na próxima', 'acertou, mas não pensa que eu esqueci as outras',
  'olha o gênio aí, caralho', 'opa! finalmente prestou atenção', 'mandou bem, seu bosta. sério',
];

const PALAVRAS = [...PALAVROES, ...APELIDOS, ...GIRIAS].map((w) => w.toLowerCase());

function sorteia(lista, n) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}

/** Palavrões, apelidos e gírias do repertório que o professor já usou nas últimas falas. */
export function jaUsados(history) {
  const txt = (Array.isArray(history) ? history : [])
    .filter((m) => m && m.role === 'assistant' && typeof m.content === 'string')
    .slice(-6)
    .map((m) => m.content.toLowerCase())
    .join(' ');
  if (!txt) return [];
  return [...new Set(PALAVRAS.filter((w) => w.length > 2 && new RegExp(`(^|[^a-zà-ú])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-zà-ú]|$)`, 'i').test(txt)))];
}

function textosDoProfessor(history) {
  return (Array.isArray(history) ? history : [])
    .filter((m) => m && m.role === 'assistant' && typeof m.content === 'string')
    .slice(-6)
    .map((m) => { try { return (JSON.parse(m.content).falas || []).map((f) => f.texto).join(' '); } catch { return m.content; } });
}
const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Comemorações que já saíram nas últimas falas e o começo das últimas falas (para não abrir igual). */
export function aberturasUsadas(history) {
  const textos = textosDoProfessor(history);
  const tudo = norm(textos.join(' '));
  const elogios = ELOGIOS.filter((e) => tudo.includes(norm(e).split(' ').slice(0, 3).join(' ')));
  const comecos = [...new Set(textos.slice(-4).map((t) => String(t).trim().split(/\s+/).slice(0, 3).join(' ')).filter(Boolean))];
  return { elogios, comecos };
}

/** Bloco do prompt com o repertório sorteado para ESTE turno. */
export function repertorio(humor, history) {
  const usados = jaUsados(history);
  const livre = (l) => l.filter((w) => !usados.includes(w.toLowerCase()));
  const { elogios, comecos } = aberturasUsadas(history);
  const elogiosLivres = ELOGIOS.filter((e) => !elogios.includes(e));
  const naoAbra = comecos.length ? `\nNÃO comece a fala com: ${comecos.map((c) => `"${c}"`).join(', ')} (já usou). Abra de um jeito diferente.` : '';
  if (humor === 5) {
    return `REPERTÓRIO SORTEADO PARA ESTE TURNO (varie de verdade!):
- Se ACERTOU, comemore a contragosto com uma destas (adapte, ou invente outra no mesmo estilo): ${sorteia(elogiosLivres, 4).join(' | ')}${elogios.length ? `. PROIBIDO repetir: ${elogios.map((e) => `"${e}"`).join(', ')}` : ''}
- Palavrões (se ERROU, use no mínimo TRÊS destes, dos pesados, por extenso): ${sorteia(livre(PALAVROES), 12).join(', ')}
- Apelidos/xingamentos: ${sorteia(livre(APELIDOS), 6).join(', ')}
- Gírias: ${sorteia(livre(GIRIAS), 5).join(', ')}
- Tiradas (adapte, não copie igual): ${sorteia(TIRADAS, 3).join(' | ')}
Use principalmente estes, misture e invente outros no mesmo espírito (gíria de várias regiões do Brasil vale).
${usados.length ? `PROIBIDO REPETIR neste turno o que você já usou nas últimas falas: ${usados.join(', ')}.` : ''}
Nunca comece duas broncas seguidas do mesmo jeito: varie a abertura (às vezes um grito, às vezes um silêncio irônico, às vezes uma pergunta retórica, às vezes uma gíria).
Nada de bronca "bonitinha": se ele errou, o esporro é cabeludo, com palavrão pesado já na primeira frase.${naoAbra}`;
  }
  if (humor === 4) {
    const leves = ['caramba', 'que droga', 'porcaria', 'ô criatura', 'tá de brincadeira?', 'puta merda', 'cacilda', 'diacho', 'raios', 'que saco', 'credo', 'aff'];
    return `VARIE AS BRONCAS. Expressões sugeridas para este turno: ${sorteia(leves, 4).join(', ')}, ${sorteia(GIRIAS, 3).join(', ')}.${usados.length ? ` Não repita: ${usados.join(', ')}.` : ''}${naoAbra}`;
  }
  return '';
}
