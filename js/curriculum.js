// Currículo compartilhado entre o navegador e a função /api/chat.
export const LANGUAGES = {
  en: { nome: 'Inglês', nativo: 'English', bandeira: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', voz: 'en-US', dica: 'Use pronúncia americana como padrão e mostre diferenças britânicas quando úteis.' },
  es: { nome: 'Espanhol', nativo: 'Español', bandeira: '🇪🇸', voz: 'es-ES', dica: 'Aponte falsos cognatos com o português (ex.: "exquisito", "embarazada").' },
  it: { nome: 'Italiano', nativo: 'Italiano', bandeira: '🇮🇹', voz: 'it-IT', dica: 'Destaque consoantes dobradas e a musicalidade italiana.' },
  ko: { nome: 'Coreano', nativo: '한국어', bandeira: '🇰🇷', voz: 'ko-KR', dica: 'Sempre escreva em Hangul seguido da romanização entre parênteses nos níveis A1 e A2. Ensine níveis de formalidade (요, 습니다).' },
  zh: { nome: 'Mandarim', nativo: '中文', bandeira: '🇨🇳', voz: 'zh-CN', dica: 'Use caracteres simplificados com pinyin e marcas de tom entre parênteses até o B1. Treine os 4 tons.' },
  de: { nome: 'Alemão', nativo: 'Deutsch', bandeira: '🇩🇪', voz: 'de-DE', dica: 'Ensine artigos (der/die/das) junto com cada substantivo e explique os casos com calma.' },
  la: { nome: 'Latim', nativo: 'Latina', bandeira: '🇻🇦', voz: 'it-IT', dica: 'Use pronúncia clássica restaurada. Mostre a origem latina de palavras do português. A conversa pode envolver frases históricas, mitologia e textos clássicos simples.' },
  ru: { nome: 'Russo', nativo: 'Русский', bandeira: '🇷🇺', voz: 'ru-RU', dica: 'Escreva em cirílico seguido de transliteração entre parênteses no A1 e A2. Marque a sílaba tônica.' },
};

export const LEVELS = [
  {
    id: 'A1', nome: 'Básico 1', ptRatio: 80,
    licoes: ['Alfabeto, sons e saudações', 'Apresentar-se: nome, idade e de onde é', 'Números de 0 a 100', 'Família e pessoas', 'Cores, objetos e a casa', 'Comidas e bebidas: pedir no restaurante', 'Dias, meses e horas', 'Revisão geral do Básico 1'],
  },
  {
    id: 'A2', nome: 'Básico 2', ptRatio: 60,
    licoes: ['Rotina diária e verbos frequentes', 'Compras, preços e roupas', 'Direções e transporte na cidade', 'O passado: o que você fez ontem', 'Clima e estações do ano', 'Hobbies, gostos e preferências', 'No médico e no corpo humano', 'Revisão geral do Básico 2'],
  },
  {
    id: 'B1', nome: 'Intermediário 1', ptRatio: 40,
    licoes: ['Contar uma história no passado', 'Planos e futuro', 'Viagens e hotel', 'Trabalho e entrevista de emprego', 'Dar opinião e concordar/discordar', 'Comparações e superlativos', 'Resolver problemas e reclamar', 'Revisão geral do Intermediário 1'],
  },
  {
    id: 'B2', nome: 'Intermediário 2', ptRatio: 25,
    licoes: ['Hipóteses e condicionais', 'Discurso indireto', 'Notícias e atualidades', 'Expressões idiomáticas comuns', 'Tecnologia e sociedade', 'Negociação e argumentação', 'Cultura, cinema e música', 'Revisão geral do Intermediário 2'],
  },
  {
    id: 'C1', nome: 'Avançado', ptRatio: 10,
    licoes: ['Nuances de registro: formal x informal', 'Debate sobre temas complexos', 'Gírias e linguagem das ruas', 'Apresentações e falar em público', 'Humor e ironia', 'Escrita e fala acadêmica', 'Revisão geral do Avançado'],
  },
  {
    id: 'C2', nome: 'Fluência', ptRatio: 0,
    licoes: ['Conversa livre como nativo', 'Sotaques e variações regionais', 'Literatura e textos autênticos', 'Pensar no idioma: improviso', 'Desafio final de fluência'],
  },
];

export const HUMORES = {
  1: { nome: 'Calmo e sereno', emoji: '😌', raivaMax: 25 },
  2: { nome: 'Paciente', emoji: '🙂', raivaMax: 45 },
  3: { nome: 'Exigente', emoji: '🧐', raivaMax: 65 },
  4: { nome: 'Bravo', emoji: '😠', raivaMax: 85 },
  5: { nome: 'Pistola', emoji: '🤬', raivaMax: 100 },
};

export function levelIndex(id) {
  const i = LEVELS.findIndex((l) => l.id === id);
  return i < 0 ? 0 : i;
}

export function idade(nascimentoISO) {
  if (!nascimentoISO) return 0;
  const n = new Date(nascimentoISO + 'T00:00:00');
  const h = new Date();
  let a = h.getFullYear() - n.getFullYear();
  const m = h.getMonth() - n.getMonth();
  if (m < 0 || (m === 0 && h.getDate() < n.getDate())) a--;
  return a;
}

/** Bandeira em imagem (emoji de bandeira não aparece no Windows). */
export function flagImg(code, cls = 'flag-img') {
  const L = LANGUAGES[code];
  return L ? `<img class="${cls}" src="/img/flags/${code}.svg" alt="" width="32" height="24" loading="lazy" />` : '';
}
