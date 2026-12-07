'use strict';
// Interface do deck: desenha as barras e os "buracos" (slots) onde o processo
// principal posiciona cada painel do jogo. Textos vindos do jogo (nick) são
// sempre inseridos com textContent.

const $ = (s) => document.querySelector(s);
const deckEl = $('#deck');
let state = null;
let lastMetrics = null;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function btn(label, title, onClick, cls) {
  const b = el('button', cls, label);
  b.title = title;
  b.addEventListener('click', (ev) => { ev.stopPropagation(); onClick(); });
  // O painel troca de conta no mousedown: botões da barra (zoom, som etc.) não podem
  // trocar a conta que está na tela.
  b.addEventListener('mousedown', (ev) => ev.stopPropagation());
  return b;
}

const STATUS_CLASS = {
  ok: 'ok', carregando: 'mid', recarregando: 'mid', travado: 'bad',
  'sem rede': 'bad', descarregado: 'auto', 'na fila': 'auto',
};

// Quais contas aparecem e em que papel, conforme o layout.
function visibleAccounts(s) {
  const ids = s.accounts.map((a) => a.id);
  const active = ids.includes(s.activeId) ? s.activeId : ids[0];
  switch (s.layout) {
    case '1': return { cls: 'l-1', list: [{ id: active, role: 'main' }] };
    case '1x2': {
      const page = Math.floor(ids.indexOf(active) / 2);
      const list = ids.slice(page * 2, page * 2 + 2).map((id) => ({ id, role: 'grid' }));
      return { cls: list.length === 1 ? 'l-1' : 'l-1x2', list };
    }
    case 'tabs': return { cls: 'l-1', list: [{ id: active, role: 'main' }] };
    case 'focus': {
      const list = [{ id: active, role: 'main' }, ...ids.filter((i) => i !== active).map((id) => ({ id, role: 'thumb' }))];
      return { cls: list.length === 1 ? 'l-1' : 'l-focus', list };
    }
    default: {
      const list = ids.map((id) => ({ id, role: 'grid' }));
      return { cls: list.length === 1 ? 'l-1' : list.length === 2 ? 'l-1x2' : 'l-2x2', list };
    }
  }
}

function render() {
  if (!state) return;
  // barra de cima
  document.querySelectorAll('#layouts button[data-layout]').forEach((b) => {
    b.classList.toggle('on', b.dataset.layout === state.layout);
  });
  $('#add').disabled = state.accounts.length >= state.maxAccounts;
  $('#add').title = state.accounts.length >= state.maxAccounts
    ? `Limite de ${state.maxAccounts} contas (regra do pokeidle.io)` : 'Adicionar conta (máximo 4)';
  $('#fs').classList.toggle('on', !!state.fullScreen);

  // painéis
  const { cls, list } = visibleAccounts(state);
  deckEl.className = cls;
  deckEl.replaceChildren();
  renderTabs(list.map((x) => x.id));
  for (const item of list) {
    const a = state.accounts.find((x) => x.id === item.id);
    if (!a) continue;
    deckEl.appendChild(panelEl(a, item.role));
  }
  applyMetrics();
  queueSlots();
}

function panelEl(a, role) {
  const p = el('section', `panel ${role}${a.id === state.activeId ? ' active' : ''}`);
  p.dataset.id = a.id;
  const bar = el('div', 'bar');
  const name = el('span', 'name', a.name);
  name.title = 'Clique para focar esta conta';
  name.addEventListener('click', () => window.deck.focus(a.id));
  bar.append(el('span', 'num', `${a.id}`), name);

  const st = el('span', `pill ${STATUS_CLASS[a.status] || 'mid'}`, a.status);
  if (a.nextReloadAt) st.title = 'Watchdog vai recarregar em breve';
  bar.append(st);
  bar.append(el('span', 'spacer'));
  bar.append(el('span', 'ram', '— MB'));

  if (role !== 'thumb') {
    bar.append(
      btn('−', 'Diminuir zoom', () => window.deck.zoom(a.id, -0.05)),
      el('span', 'zoomv', a.zoom ? `${Math.round(a.zoom * 100)}%${a.zoomMode === 'auto' ? ' A' : ''}` : '—'),
      btn('+', 'Aumentar zoom', () => window.deck.zoom(a.id, +0.05)),
      btn('A', 'Zoom automático (mantém o layout largo do jogo)', () => window.deck.zoom(a.id, 'auto'), a.zoomMode === 'auto' ? 'on' : ''),
      btn(a.muted ? '🔇' : '🔊', a.muted ? 'Ativar som' : 'Mutar', () => window.deck.mute(a.id)),
      btn('⟳', 'Recarregar (Ctrl+Shift+R no painel focado)', () => window.deck.reload(a.id)),
      btn('⧉', 'Debug: salvar HTML + screenshot deste painel', () => window.deck.debugDump(a.id)),
      btn('⇄', 'Trocar a conta logada neste espaço (sai do jogo e do Google/Discord só aqui)', () => {
        if (confirm(`Trocar a conta do espaço ${a.id}?\n\nSai da conta do jogo e do Google/Discord SÓ neste espaço, para você logar outra conta aqui. Os outros espaços não mudam.`)) window.deck.switchLogin(a.id);
      }),
      btn('✕', 'Fechar este espaço (o login fica salvo; para logar outra conta use ⇄)', () => {
        if (confirm(`Fechar o espaço ${a.id}?\n\nO login NÃO é apagado: se você clicar em "+ Conta" de novo, este espaço volta com a mesma conta.\nPara colocar outra conta aqui, use o botão ⇄ (Trocar conta).`)) window.deck.removeAccount(a.id);
      }),
    );
  } else {
    // Miniatura (modo Foco): zoom compacto + recarregar.
    bar.append(
      btn('−', 'Diminuir zoom', () => window.deck.zoom(a.id, -0.05)),
      el('span', 'zoomv', a.zoom ? `${Math.round(a.zoom * 100)}%${a.zoomMode === 'auto' ? ' A' : ''}` : '—'),
      btn('+', 'Aumentar zoom', () => window.deck.zoom(a.id, +0.05)),
      btn('A', 'Zoom automático', () => window.deck.zoom(a.id, 'auto'), a.zoomMode === 'auto' ? 'on' : ''),
      btn('⟳', 'Recarregar', () => window.deck.reload(a.id)),
    );
  }
  p.append(bar);

  const slot = el('div', 'slot');
  slot.dataset.id = a.id;
  slot.dataset.thumb = role === 'thumb' ? '1' : '';
  if (a.status === 'descarregado') slot.append(el('div', 'placeholder', 'Painel descarregado'));
  if (a.status === 'na fila') slot.append(el('div', 'placeholder', 'Na fila para abrir (um painel por vez)…'));
  p.append(slot);
  p.addEventListener('mousedown', () => { if (a.id !== state.activeId) window.deck.focus(a.id); });
  return p;
}

// Agenda o envio dos lugares. Com a janela na bandeja o navegador não desenha quadros
// (requestAnimationFrame não dispara), então usa um timer curto.
let slotsTimer = null;
function queueSlots() {
  if (slotsTimer) return;
  slotsTimer = setTimeout(() => { slotsTimer = null; reportSlots(); }, 30);
}

// Manda ao processo principal o lugar de TODAS as contas abertas. As que o layout não
// mostra ficam do mesmo tamanho, ATRÁS da conta ativa (front): continuam rodando igual,
// nunca ficam no modo "página escondida".
function reportSlots() {
  if (!state) return;
  const shown = [...document.querySelectorAll('.slot')].map((s) => {
    const r = s.getBoundingClientRect();
    return { id: Number(s.dataset.id), x: r.left, y: r.top, w: r.width, h: r.height, thumb: !!s.dataset.thumb };
  });
  if (!shown.length) return window.deck.reportSlots([]);
  const front = shown.find((s) => s.id === state.activeId) || shown[0];
  front.front = true;
  const shownIds = new Set(shown.map((s) => s.id));
  const behind = state.accounts.filter((a) => !shownIds.has(a.id))
    .map((a) => ({ id: a.id, x: front.x, y: front.y, w: front.w, h: front.h, behind: true }));
  window.deck.reportSlots([...behind, ...shown]);
}

// Barra de abas (layouts Abas e 1×2): uma aba por conta; as que estão na tela ficam marcadas.
function renderTabs(shownIds) {
  const bar = $('#tabs');
  const on = state.layout === 'tabs' || (state.layout === '1x2' && state.accounts.length > 2);
  bar.hidden = !on;
  bar.replaceChildren();
  if (!on) return;
  state.accounts.forEach((a) => {
    const t = el('button', 'tab' + (shownIds.includes(a.id) ? ' on' : '') + (a.id === state.activeId ? ' active' : ''));
    t.dataset.id = a.id;
    t.title = `Conta ${a.id} · ${a.status}\nCtrl+${a.id} abre esta conta · Ctrl+Tab próxima`;
    t.append(el('span', 'dot ' + (STATUS_CLASS[a.status] || 'mid')), el('span', 'num', `${a.id}`), el('span', 'tname', a.name), el('span', 'ram', ''));
    t.addEventListener('click', () => window.deck.focus(a.id));
    bar.append(t);
  });
}

function applyMetrics() {
  if (!lastMetrics) return;
  $('#ram').textContent = `RAM ${lastMetrics.totalMB} MB`;
  document.querySelectorAll('.tab').forEach((t) => {
    const m = lastMetrics.accounts[t.dataset.id];
    t.querySelector('.ram').textContent = m ? `${m.mb} MB` : '';
  });
  document.querySelectorAll('.panel').forEach((p) => {
    const m = lastMetrics.accounts[p.dataset.id];
    const r = p.querySelector('.ram');
    if (r) {
      r.textContent = m ? `${m.mb} MB` : '— MB';
      r.title = m ? `CPU ${m.cpu}%` : '';
    }
  });
}

let toastTimer = null;
function toast(t) {
  const e = $('#toast');
  e.textContent = (t.accountId ? `[conta ${t.accountId}] ` : '') + t.text;
  e.title = e.textContent;
  e.className = t.level || '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { e.textContent = ''; e.className = ''; }, t.level === 'info' ? 6000 : 20000);
}

// ------------------------------------------------------------------ eventos
document.querySelectorAll('#layouts button[data-layout]').forEach((b) => {
  b.addEventListener('click', () => window.deck.setLayout(b.dataset.layout));
});
$('#add').addEventListener('click', () => window.deck.addAccount());
$('#fs').addEventListener('click', () => window.deck.fullscreen());

new ResizeObserver(queueSlots).observe(deckEl);

window.deck.onState((s) => { state = s; render(); });
window.deck.onMetrics((m) => { lastMetrics = m; applyMetrics(); });
window.deck.onToast(toast);
window.deck.getState().then((s) => { if (s) { state = s; render(); } });
