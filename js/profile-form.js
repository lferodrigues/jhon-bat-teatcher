// Campos de perfil reutilizados no cadastro e nas configurações.
import { createBat } from './bat.js';
import { HUMORES, LANGUAGES, idade, flagImg } from './curriculum.js';

export function mountProfileFields(container, initial = {}) {
  container.innerHTML = `
    <div class="row">
      <div><label for="pf-nome">Nome</label><input id="pf-nome" required maxlength="60" autocomplete="given-name" /></div>
      <div><label for="pf-sobrenome">Sobrenome</label><input id="pf-sobrenome" required maxlength="80" autocomplete="family-name" /></div>
    </div>
    <label for="pf-nasc">Data de nascimento</label>
    <input id="pf-nasc" type="date" required max="${new Date().toISOString().slice(0, 10)}" />
    <label>Quais idiomas você quer aprender? <small>(escolha 1 ou 2)</small></label>
    <div class="lang-pick">
      ${Object.entries(LANGUAGES).map(([c, l]) => `
        <label class="opt"><input type="checkbox" name="pf-lang" value="${c}" /><span class="opt-body"><span class="f">${flagImg(c)}</span>${l.nome}</span></label>`).join('')}
    </div>
    <label>Quem vai ser o seu professor?</label>
    <div class="persona-pick">
      <label class="opt"><input type="radio" name="pf-persona" value="john" /><span class="opt-body"><div class="mini-bat" data-p="john"></div><strong>John Bat</strong><br><small class="muted">versão masculina</small></span></label>
      <label class="opt"><input type="radio" name="pf-persona" value="mary" /><span class="opt-body"><div class="mini-bat" data-p="mary"></div><strong>Mary Bat</strong><br><small class="muted">versão feminina</small></span></label>
    </div>
    <label>Humor da IA</label>
    <div class="humor-pick">
      ${Object.entries(HUMORES).map(([k, h]) => `
        <label class="opt" data-h="${k}"><input type="radio" name="pf-humor" value="${k}" /><span class="opt-body"><span class="emoji">${h.emoji}</span>${h.nome}${k === '5' ? '<span class="badge18">18+</span>' : ''}</span></label>`).join('')}
    </div>
    <p class="muted" id="pf-humor-hint" style="font-size:.85rem;margin:8px 0 0"></p>
    <label>Quanto tempo de aula por dia?</label>
    <div class="limite-pick">
      ${[30, 45, 60].map((m) => `
        <label class="opt"><input type="radio" name="pf-limite" value="${m}" /><span class="opt-body"><strong>${m === 60 ? '1 hora' : `${m} min`}</strong><br><small class="muted">${{ 30: 'leve', 45: 'equilibrado', 60: 'intensivo' }[m]}</small></span></label>`).join('')}
    </div>
    <p class="muted" style="font-size:.85rem;margin:8px 0 0">Quando o tempo do dia acaba, a aula pausa e volta amanhã. Dá para mudar depois no perfil.</p>`;

  const bats = {};
  container.querySelectorAll('.mini-bat').forEach((el) => {
    const b = createBat(el.dataset.p);
    el.appendChild(b.el);
    bats[el.dataset.p] = b;
  });
  const $ = (s) => container.querySelector(s);
  $('#pf-nome').value = initial.nome || '';
  $('#pf-sobrenome').value = initial.sobrenome || '';
  $('#pf-nasc').value = initial.nascimento || '';
  (initial.idiomas ? Object.values(initial.idiomas) : []).forEach((c) => {
    const box = container.querySelector(`input[name=pf-lang][value=${c}]`);
    if (box) box.checked = true;
  });
  const persona = initial.persona || 'john';
  container.querySelector(`input[name=pf-persona][value=${persona}]`).checked = true;
  container.querySelector(`input[name=pf-humor][value="${initial.humor || 2}"]`).checked = true;
  const lim = [30, 45, 60].includes(Number(initial.limiteMin)) ? Number(initial.limiteMin) : (initial.nome ? 60 : 30);
  container.querySelector(`input[name=pf-limite][value="${lim}"]`).checked = true;

  const hints = {
    1: 'Fala com calma e corrige de forma sutil, quase sem você perceber.',
    2: 'Gentil e encorajador, explica cada erro.',
    3: 'Direto e rígido. Sem moleza.',
    4: 'Impaciente e sarcástico, dá bronca quando você erra.',
    5: 'Modo adulto: xinga em português quando você erra demais, e o tempo fecha com raios e trovões. Só para maiores de 18 anos.',
  };
  function syncLangs() {
    const checked = container.querySelectorAll('input[name=pf-lang]:checked').length;
    container.querySelectorAll('input[name=pf-lang]').forEach((b) => {
      b.disabled = !b.checked && checked >= 2;
      b.closest('label').style.opacity = b.disabled ? .4 : 1;
    });
  }
  function sync() {
    syncLangs();
    const h = container.querySelector('input[name=pf-humor]:checked')?.value;
    $('#pf-humor-hint').textContent = hints[h] || '';
    const adult = idade($('#pf-nasc').value) >= 18;
    const pistola = container.querySelector('input[name=pf-humor][value="5"]');
    pistola.disabled = !adult;
    pistola.closest('label').style.opacity = adult ? 1 : .4;
    pistola.closest('label').title = adult ? '' : 'Disponível só para maiores de 18 anos';
    if (!adult && pistola.checked) container.querySelector('input[name=pf-humor][value="4"]').checked = true;
    const mood = { 1: 'sereno', 2: 'feliz', 3: 'pensativo', 4: 'irritado', 5: 'furioso' }[h];
    Object.values(bats).forEach((b) => b.setMood(mood));
  }
  container.addEventListener('change', sync);
  sync();

  return {
    values() {
      return {
        nome: $('#pf-nome').value.trim(),
        sobrenome: $('#pf-sobrenome').value.trim(),
        nascimento: $('#pf-nasc').value,
        persona: container.querySelector('input[name=pf-persona]:checked').value,
        humor: Number(container.querySelector('input[name=pf-humor]:checked').value),
        limiteMin: Number(container.querySelector('input[name=pf-limite]:checked')?.value || 30),
        idiomas: [...container.querySelectorAll('input[name=pf-lang]:checked')].map((b) => b.value).slice(0, 2),
      };
    },
    validate() {
      const v = this.values();
      if (!v.nome || !v.sobrenome) return 'Preencha nome e sobrenome.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.nascimento)) return 'Informe sua data de nascimento.';
      const a = idade(v.nascimento);
      if (a < 5 || a > 120) return 'Data de nascimento inválida.';
      if (v.idiomas.length < 1) return 'Escolha pelo menos 1 idioma para aprender.';
      if (v.idiomas.length > 2) return 'Escolha no máximo 2 idiomas.';
      if (v.humor === 5 && a < 18) return 'O modo pistola é só para maiores de 18 anos.';
      return null;
    },
  };
}
