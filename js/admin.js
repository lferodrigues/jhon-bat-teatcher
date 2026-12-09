// Painel do administrador. O front só mostra; quem decide se é admin é o servidor (/api/admin).
import { auth, onAuthStateChanged, signOut, ADMIN_EMAIL } from './firebase.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (n) => Number(n || 0).toLocaleString('pt-BR');
const data = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const desde = (ms) => {
  if (!ms) return 'nunca';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 90) return 'agora';
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86400); return `há ${d} ${d === 1 ? "dia" : "dias"}`;
};
const NOMES_IDIOMA = { en: '🇬🇧', es: '🇪🇸', it: '🇮🇹', ko: '🇰🇷', zh: '🇨🇳', de: '🇩🇪', la: '🇻🇦', ru: '🇷🇺' };
const APIS = [
  ['groq', 'Groq (IA do professor)', [['pedidos', 'pedidos'], ['tokens', 'tokens']]],
  ['gemini_live', 'Google Gemini Live (voz, áudio nativo)', [['pedidos', 'falas'], ['tokens', 'tokens'], ['falhas', 'falhas']]],
  ['gemini', 'Google Gemini TTS (voz)', [['pedidos', 'falas'], ['chars', 'caracteres'], ['cota_estourada', 'cota estourada']]],
  ['azure', 'Microsoft Azure (voz)', [['pedidos', 'falas'], ['chars', 'caracteres'], ['falhas', 'falhas']]],
  ['whisper', 'Groq Whisper (ouvir)', [['pedidos', 'pedidos']]],
];

let user = null;
let dados = null;
let confirmando = null;

async function api(method = 'GET', body) {
  const token = await user.getIdToken();
  const r = await fetch('/api/admin', {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erro ${r.status}`);
  return j;
}

function aviso(html) {
  const el = $('#adm-aviso');
  el.innerHTML = html || '';
  el.classList.toggle('hidden', !html);
}

function somaMes(api, campo) {
  const mes = (dados.dia || '').slice(0, 7);
  return Object.entries(dados.dias || {}).filter(([d]) => d.startsWith(mes)).reduce((n, [, v]) => n + (v?.[api]?.[campo] || 0), 0);
}

function render() {
  const us = dados.usuarios || [];
  const online = us.filter((u) => u.online);
  const hoje = dados.dias?.[dados.dia] || {};
  const tokHoje = hoje.groq?.tokens || 0;
  const azMes = somaMes('azure', 'chars');
  $('#adm-cards').innerHTML = [
    ['🟢', 'Online agora', num(online.length), online.map((u) => esc(u.nome || u.email)).join(', ') || 'ninguém'],
    ['👥', 'Usuários', num(us.length), `${num(us.filter((u) => u.ultimoLogin && Date.now() - new Date(u.ultimoLogin) < 7 * 864e5).length)} entraram nos últimos 7 dias`],
    ['🧠', 'Tokens da Groq hoje', num(tokHoje), `${num(dados.total?.groq?.tokens)} no total`],
    ['🎙️', 'Caracteres da Azure no mês', num(azMes), `${Math.round((azMes / 500000) * 100)}% dos 500 mil grátis`],
  ].map(([i, t, v, s]) => `<div class="card adm-card"><div class="adm-card-i">${i}</div><div><div class="muted">${t}</div><div class="adm-card-v">${v}</div><div class="muted adm-card-s">${s}</div></div></div>`).join('');

  $('#adm-dia').textContent = `Hoje: ${dados.dia.split('-').reverse().join('/')}`;
  $('#adm-apis').innerHTML = `<thead><tr><th>API</th><th>Hoje</th><th>Este mês</th><th>Total</th></tr></thead><tbody>${
    APIS.map(([k, nome, campos]) => `<tr><td><strong>${nome}</strong></td>${[
      (c) => hoje[k]?.[c] || 0, (c) => somaMes(k, c), (c) => dados.total?.[k]?.[c] || 0,
    ].map((f) => `<td>${campos.map(([c, rot]) => `${num(f(c))} <span class="muted">${rot}</span>`).join('<br>')}</td>`).join('')}</tr>`).join('')
  }</tbody>`;

  const q = ($('#adm-busca').value || '').toLowerCase();
  const lista = us.filter((u) => !q || `${u.nome} ${u.email}`.toLowerCase().includes(q));
  $('#adm-users').innerHTML = `<thead><tr><th></th><th>Usuário</th><th>Idiomas</th><th>Hoje</th><th>Visto</th><th>Último login</th><th>Criado</th><th></th></tr></thead><tbody>${
    lista.map((u) => `<tr>
      <td><span class="adm-dot ${u.online ? 'on' : ''}" title="${u.online ? 'online' : 'offline'}"></span></td>
      <td><strong>${esc(u.nome || '(sem perfil)')}</strong>${u.admin ? ' <small class="adm-tag">ADMIN</small>' : ''}<br><span class="muted">${esc(u.email)}</span>${u.online && u.pagina ? `<br><small class="adm-pag">${esc(u.pagina)}</small>` : ''}</td>
      <td>${(u.idiomas || []).map((l) => NOMES_IDIOMA[l] || l).join(' ') || '—'}${u.humor === 5 ? ' 🤬' : ''}</td>
      <td>${Math.round((u.usoHojeSeg || 0) / 60)} min</td>
      <td>${desde(u.vistoEm)}</td>
      <td>${data(u.ultimoLogin)}</td>
      <td>${data(u.criado)}</td>
      <td>${u.admin ? '' : `<button class="btn small adm-del ${confirmando === u.uid ? 'confirma' : ''}" data-uid="${esc(u.uid)}" type="button">${confirmando === u.uid ? 'Confirmar exclusão' : 'Excluir'}</button>`}</td>
    </tr>`).join('') || '<tr><td colspan="8" class="muted">Nenhum usuário.</td></tr>'
  }</tbody>`;
}

async function carrega() {
  try {
    const j = await api();
    if (!j.configurado) {
      aviso('⚙️ Falta configurar a <strong>FIREBASE_SERVICE_ACCOUNT</strong> na Vercel para o painel ler os usuários e contar o uso das APIs. Veja o passo a passo que o Claude mandou.');
      return;
    }
    aviso('');
    dados = j;
    render();
  } catch (e) {
    aviso(`⚠️ ${esc(e.message)}`);
  }
}

$('#adm-busca').addEventListener('input', () => dados && render());
$('#adm-users').addEventListener('click', async (e) => {
  const b = e.target.closest('.adm-del');
  if (!b) return;
  const uid = b.dataset.uid;
  if (confirmando !== uid) { confirmando = uid; render(); setTimeout(() => { if (confirmando === uid) { confirmando = null; dados && render(); } }, 5000); return; }
  b.disabled = true; b.textContent = 'Excluindo...';
  try {
    await api('POST', { acao: 'excluir', uid });
    confirmando = null;
    dados.usuarios = dados.usuarios.filter((u) => u.uid !== uid);
    render();
  } catch (err) {
    aviso(`⚠️ Não consegui excluir: ${esc(err.message)}`);
    confirmando = null; render();
  }
});
$('#adm-sair').addEventListener('click', () => signOut(auth).then(() => location.replace('/login')));

onAuthStateChanged(auth, (u) => {
  if (!u) return location.replace('/login');
  if ((u.email || '').toLowerCase() !== ADMIN_EMAIL) return location.replace('/app');
  user = u;
  $('#adm-atual').textContent = u.email;
  carrega();
  setInterval(carrega, 30_000);
});
