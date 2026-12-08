# 🦇 Jhon Bat — o seu professor de idiomas

Plataforma de estudo de idiomas com inteligência artificial em que um morcego professor (o **John Bat** ou a **Mary Bat**) dá aulas de conversação **por voz**, explicando em português e praticando no idioma escolhido, do básico à fluência.

**Idealizador:** Felipe Rodrigues · [feliperodrigues.net](https://feliperodrigues.net)

## O que tem aqui

- **Landing page** (`index.html`) com prints do sistema no computador e no celular (`img/prints/`), passo a passo de como funciona, os 6 níveis, a explicação de cada humor com exemplos e footer "Criado por Felipe Rodrigues" com a logo do feliperodrigues.net como botão. O mesmo selo aparece no rodapé do login e do app.
- **Login** com e-mail e senha, **recuperação de senha** e **login com o Google** (Firebase Authentication).
- **Cadastro** que salva no Firebase Realtime Database: nome, sobrenome, data de nascimento, e-mail, idiomas escolhidos, professor (John Bat masculino ou Mary Bat feminina) e humor da IA.
- **8 idiomas:** Inglês, Espanhol, Italiano, Coreano, Mandarim, Alemão, Latim e Russo. No cadastro o aluno escolhe **no máximo 2** para estudar (dá para trocar depois no perfil).
- **Entrevista inicial:** logo depois do cadastro, antes da primeira aula de cada idioma, o professor conversa (por texto ou voz) para conhecer o aluno: o que ele gosta daquele país (culinária, música, filmes...), estilos de música e bandas/cantores favoritos (e sugere alguns se ele não conhecer), e o objetivo (uso pessoal, viagem, profissional). As respostas ficam salvas e **as aulas usam esses gostos** nos exemplos, diálogos e vocabulário. Depois disso as aulas começam do zero (A1) até a fluência (C2).
- **6 níveis** (A1 Básico 1 → C2 Fluência), cada um com lições de conversação. A proporção de português cai a cada nível (80% no A1, 0% no C2).
- **Progresso salvo** por idioma: nível, lição, acertos, erros, raiva do professor, anotações da IA sobre seus pontos fracos e as últimas mensagens. Na próxima aula o professor continua de onde parou.
- **Aula por voz:** você clica no 🎤, fala, e a fala é transcrita pelo Whisper da Groq. O professor responde com voz (português com voz brasileira e o idioma-alvo com voz nativa). Também dá para digitar.
- **Morcegos animados em SVG** voando, batendo asas, piscando, mexendo a boca ao falar e mudando de expressão (sereno, feliz, pensativo, surpreso, irritado, furioso).
- **Tempestade:** quando o professor fica muito nervoso (raiva ≥ 80), o tempo fecha, chove e relampeja com trovões.
- **5 humores:** Calmo e sereno (correção sutil) · Paciente · Exigente · Bravo · **Pistola 🔞** (xinga em português quando você erra demais). O modo pistola só fica disponível para maiores de 18 anos, conferido pela data de nascimento no navegador e de novo no servidor.

## Estrutura

```
index.html             Landing page
img/prints/            Prints do sistema usados na landing
login.html             Entrar / cadastro / recuperar senha / Google
app.html               Painel de idiomas, perfil e sala de aula
css/style.css          Visual (céu noturno, morcegos, tempestade)
js/firebase.js         Config do Firebase + helpers de perfil/progresso
js/bat.js              Morcegos animados + tempestade com raios e trovão
js/voice.js            Voz do professor (TTS) e gravação do microfone
js/curriculum.js       Idiomas, níveis, lições e humores (usado no front e na API)
js/login.js, js/app.js, js/profile-form.js
api/chat.js            Função serverless: prompt do professor + Groq (LLM)
api/transcribe.js      Função serverless: Whisper da Groq (fala → texto)
api/tts.js             Função serverless opcional: vozes ElevenLabs
api/_lib.js            Verificação do token do Firebase e utilidades
database.rules.json    Regras de segurança do Realtime Database
vercel.json            Configuração da Vercel
```

Não há etapa de build: o front é HTML + JavaScript puro (módulos ES) usando o SDK do Firebase pelo CDN, e a pasta `api/` vira funções serverless na Vercel.

## Segurança da chave da Groq

A chave da Groq **nunca vai para o navegador**. O front chama `/api/chat` e `/api/transcribe` enviando o ID token do Firebase; a função na Vercel valida o token (assinatura do Google, emissor e projeto `john-bat`) e só então chama a Groq usando a variável de ambiente `GROQ_API_KEY`. Assim ninguém consegue usar sua cota sem estar logado.

A configuração web do Firebase (`apiKey` etc.) é pública por natureza; quem protege os dados são as regras do banco.

## Passo a passo para colocar no ar

### 1. Firebase

1. No [console do Firebase](https://console.firebase.google.com/), projeto **john-bat**:
2. **Authentication → Sign-in method:** ative **E-mail/senha** e **Google**.
3. **Authentication → Settings → Authorized domains:** adicione o domínio da Vercel (ex.: `jhon-bat.vercel.app`) e o seu domínio próprio, se tiver. Sem isso, o login com Google falha com `auth/unauthorized-domain`.
4. **Realtime Database:** crie o banco (se ainda não existir) e, na aba **Regras**, cole o conteúdo de `database.rules.json` e publique. Cada usuário só lê e escreve os próprios dados em `users/{uid}`.
5. Confira a **URL do banco** na aba Dados. Usei `https://john-bat-default-rtdb.firebaseio.com`, que é o padrão para bancos nos EUA. Se o seu banco estiver em outra região (ex.: `...europe-west1.firebasedatabase.app`), troque `databaseURL` em `js/firebase.js`.
6. (Opcional) **Authentication → Templates:** traduza o e-mail de redefinição de senha para português.

### 2. Groq

Crie uma chave em [console.groq.com/keys](https://console.groq.com/keys).

### 3. Vercel

1. Importe o repositório `lferodrigues/jhon-bat-teatcher` na Vercel (Framework preset: **Other**, sem build command, output = raiz).
2. Em **Settings → Environment Variables**, cadastre:

| Variável | Obrigatória | Padrão | Para que serve |
|---|---|---|---|
| `GROQ_API_KEY` | sim | — | Chave da Groq (chat + transcrição) |
| `FIREBASE_PROJECT_ID` | não | `john-bat` | Projeto usado para validar o login |
| `GROQ_MODEL` | não | `llama-3.3-70b-versatile` | Modelo de conversa (ex.: `openai/gpt-oss-120b`) |
| `GROQ_STT_MODEL` | não | `whisper-large-v3-turbo` | Modelo de transcrição (ou `whisper-large-v3`) |
| `ELEVENLABS_API_KEY` | **recomendada** | — | Vozes naturais em todos os idiomas (veja abaixo) |
| `ELEVENLABS_VOICE_JOHN` | não | `nPczCjzI2devNBz1zQrb` | Voz masculina |
| `ELEVENLABS_VOICE_MARY` | não | `EXAVITQu4vr4xnSDxMaL` | Voz feminina |
| `ELEVENLABS_MODEL` | não | `eleven_v4_turbo` | Modelo de voz (ou `eleven_flash_v2_5`) |
| `GROQ_TTS` | não | ligado | `off` desliga a voz Orpheus da Groq no inglês |
| `GROQ_TTS_VOICE_JOHN` / `GROQ_TTS_VOICE_MARY` | não | `troy` / `hannah` | Vozes Orpheus da Groq |

3. Faça o deploy. Para rodar localmente: `npm i -g vercel`, `npm install`, crie `.env.local` a partir de `.env.example` e rode `vercel dev`.

## Sobre as vozes

As vozes vêm de **API**, não do navegador, para soar natural e não robótico:

- **ElevenLabs (recomendado):** com `ELEVENLABS_API_KEY`, **todas** as falas, em português e nos 8 idiomas, usam o modelo `eleven_v4_turbo` (~100 ms de latência; se a conta recusar esse modelo, cai sozinho para `eleven_flash_v2_5`). A mesma voz fala português e o idioma-alvo, então o professor soa como uma pessoa só. Quando o morcego fica bravo, a voz fica mais expressiva.
- **Groq Orpheus:** a Groq também tem voz natural, mas hoje **só em inglês e árabe**, então não serve para as explicações em português. Sem a chave do ElevenLabs, os trechos em **inglês** usam o Orpheus da Groq (voz `troy` para o John, `hannah` para a Mary), com direções de humor (`[warm]`, `[exasperated]`, `[piercing shout]`).
- **Último recurso:** se nenhuma API cobrir o idioma, o navegador usa a melhor voz neural instalada, só para a aula não ficar muda.

**Para ser rápido:** o texto é dividido em frases, todas as frases são pedidas à API ao mesmo tempo, e a primeira começa a tocar enquanto o áudio ainda está chegando (streaming). O resto já está baixado quando chega a vez dele.

Os IDs de voz padrão do ElevenLabs (`nPczCjzI2devNBz1zQrb` para o John e `EXAVITQu4vr4xnSDxMaL` para a Mary) são palpites meus entre as vozes padrão da biblioteca. Teste e troque pelas que preferir na [Voice Library](https://elevenlabs.io/voice-library), usando as variáveis `ELEVENLABS_VOICE_JOHN` e `ELEVENLABS_VOICE_MARY`. O latim usa a pronúncia italiana.

## Sobre o modo Pistola 🔞

Modo adulto, escolhido de propósito: quando o aluno erra, o professor xinga em português **sem dó**, com palavrões pesados por extenso (porra, caralho, vai tomar no cu, etc.), e vai escalando a cada erro seguido até a fúria total com tempestade na tela. Mesmo furioso, sempre ensina a forma correta logo depois. Os únicos limites, definidos pelo Felipe: **nada de ofensas de preconceito** (raça, religião, gênero, orientação sexual, deficiência, aparência) **e nada de ameaças**. O modo exige 18+ pela data de nascimento, no navegador e no servidor. Se o modelo da Groq vier "educado demais", teste outro em `GROQ_MODEL`.

## Modelo de dados (Realtime Database)

```
users/{uid}/profile   { nome, sobrenome, nascimento, persona: "john"|"mary", humor: 1..5, idiomas: [até 2 códigos], email, criadoEm, atualizadoEm }
users/{uid}/progress/{en|es|it|ko|zh|de|la|ru}
                      { interesses: { gostos, musica, artistas, objetivo, resumo }, nivel: "A1".."C2", licao, acertos, erros, raiva, notas, recentes: [...], licoesConcluidas, atualizadoEm }
```

## Créditos

Idealizado por **Felipe Rodrigues** — [feliperodrigues.net](https://feliperodrigues.net).
