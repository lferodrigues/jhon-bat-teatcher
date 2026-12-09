import {
  auth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signInWithPopup, GoogleAuthProvider, updateProfile,
  loadProfile, saveProfile, authErrorPt, ADMIN_EMAIL,
} from './firebase.js';
import { mountProfileFields } from './profile-form.js';

const $ = (s) => document.querySelector(s);
const panes = document.querySelectorAll('[data-pane]');
const profile = mountProfileFields($('#profile-fields'));
let busy = false;
let completing = false;

function showTab(name) {
  panes.forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== name));
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelector('.tabs').classList.toggle('hidden', completing);
}
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
if (location.hash === '#cadastro') showTab('cadastro');

function msg(form, text, type = 'error') {
  const el = form.querySelector('.msg');
  el.textContent = text;
  el.className = `msg ${type}`;
}
function setLoading(form, on) {
  form.querySelectorAll('button').forEach((b) => (b.disabled = on));
}

function enterCompleteMode(user) {
  completing = true;
  const [nome, ...resto] = (user.displayName || '').split(' ');
  $('#pf-nome').value ||= nome || '';
  $('#pf-sobrenome').value ||= resto.join(' ');
  $('#cred-fields').classList.add('hidden');
  $('#cad-google').classList.add('hidden');
  $('#cad-complete-hint').classList.remove('hidden');
  $('#cad-title').textContent = `Olá${nome ? ', ' + nome : ''}! 🦇`;
  $('#cad-submit').textContent = 'Salvar e começar';
  showTab('cadastro');
}

async function routeAfterLogin(user) {
  if ((user.email || '').toLowerCase() === ADMIN_EMAIL) return location.replace('/admin');
  const p = await loadProfile(user.uid);
  if (p) location.replace('/app');
  else enterCompleteMode(user);
}

onAuthStateChanged(auth, (user) => {
  if (user && !busy) routeAfterLogin(user).catch((e) => msg($('#form-login'), authErrorPt(e)));
});

// Login com e-mail/senha
$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  setLoading(f, true);
  busy = true;
  try {
    const cred = await signInWithEmailAndPassword(auth, $('#l-email').value.trim(), $('#l-senha').value);
    await routeAfterLogin(cred.user);
  } catch (err) {
    msg(f, authErrorPt(err));
  } finally {
    busy = false;
    setLoading(f, false);
  }
});

// Google (login e cadastro)
document.querySelectorAll('.google').forEach((btn) => btn.addEventListener('click', async () => {
  const f = btn.closest('form');
  setLoading(f, true);
  busy = true;
  try {
    const cred = await signInWithPopup(auth, new GoogleAuthProvider());
    await routeAfterLogin(cred.user);
  } catch (err) {
    msg(f, authErrorPt(err));
  } finally {
    busy = false;
    setLoading(f, false);
  }
}));

// Cadastro (ou completar perfil após Google)
$('#form-cadastro').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const problem = profile.validate();
  if (problem) return msg(f, problem);
  const data = profile.values();
  setLoading(f, true);
  busy = true;
  try {
    let user = auth.currentUser;
    if (!completing) {
      const email = $('#c-email').value.trim();
      const senha = $('#c-senha').value;
      if (!email) throw new Error('Informe seu e-mail.');
      if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
      if (senha !== $('#c-senha2').value) throw new Error('As senhas não conferem.');
      user = (await createUserWithEmailAndPassword(auth, email, senha)).user;
      await updateProfile(user, { displayName: `${data.nome} ${data.sobrenome}` });
    }
    await saveProfile(user.uid, { ...data, email: user.email || '' });
    location.replace('/app?boasvindas=1');
  } catch (err) {
    msg(f, authErrorPt(err));
  } finally {
    busy = false;
    setLoading(f, false);
  }
});

// Recuperar senha
$('#form-recuperar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  setLoading(f, true);
  try {
    await sendPasswordResetEmail(auth, $('#r-email').value.trim() || $('#l-email').value.trim());
    msg(f, 'Pronto! Se existir uma conta com esse e-mail, o link de recuperação já está a caminho. Confira também o spam.', 'ok');
  } catch (err) {
    msg(f, authErrorPt(err));
  } finally {
    setLoading(f, false);
  }
});
