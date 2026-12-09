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

/** Bloco do prompt com o repertório sorteado para ESTE turno. */
export function repertorio(humor, history) {
  const usados = jaUsados(history);
  const livre = (l) => l.filter((w) => !usados.includes(w.toLowerCase()));
  if (humor === 5) {
    return `REPERTÓRIO SORTEADO PARA ESTE TURNO (varie de verdade!):
- Palavrões (use vários, dos pesados): ${sorteia(livre(PALAVROES), 9).join(', ')}
- Apelidos/xingamentos: ${sorteia(livre(APELIDOS), 6).join(', ')}
- Gírias: ${sorteia(livre(GIRIAS), 5).join(', ')}
- Tiradas (adapte, não copie igual): ${sorteia(TIRADAS, 3).join(' | ')}
Use principalmente estes, misture e invente outros no mesmo espírito (gíria de várias regiões do Brasil vale).
${usados.length ? `PROIBIDO REPETIR neste turno o que você já usou nas últimas falas: ${usados.join(', ')}.` : ''}
Nunca comece duas broncas seguidas do mesmo jeito: varie a abertura (às vezes um grito, às vezes um silêncio irônico, às vezes uma pergunta retórica, às vezes uma gíria).`;
  }
  if (humor === 4) {
    const leves = ['caramba', 'que droga', 'porcaria', 'ô criatura', 'tá de brincadeira?', 'puta merda', 'cacilda', 'diacho', 'raios', 'que saco', 'credo', 'aff'];
    return `VARIE AS BRONCAS. Expressões sugeridas para este turno: ${sorteia(leves, 4).join(', ')}, ${sorteia(GIRIAS, 3).join(', ')}.${usados.length ? ` Não repita: ${usados.join(', ')}.` : ''}`;
  }
  return '';
}
