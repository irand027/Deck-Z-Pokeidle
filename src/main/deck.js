'use strict';
// O "deck": guarda o estado (layout, conta ativa, painéis), recebe da interface
// os retângulos onde cada painel deve aparecer, posiciona as WebContentsView,
// aplica zoom, visibilidade e manda métricas/estado de volta para a interface.

const { Notification } = require('electron');
const config = require('./config');
const logger = require('./logger');
const metrics = require('./metrics');
const debug = require('./debug');
const selectors = require('../game/selectors');
const dom = require('../game/dom-actions');
const { Panel } = require('./accounts');

// O pokeidle.io troca para o layout estreito abaixo de ~1281 px.
// O zoom automático faz cada painel "enxergar" pelo menos esta largura.
const WIDE_LAYOUT_PX = 1290;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 3;

let win = null;
const panels = new Map(); // id → Panel
const slotWidth = new Map(); // id → largura (px) do último retângulo
let broadcastTimer = null;
let metricsTimer = null;
let nickTimer = null;

const host = {
  get win() { return win; },
  onPanelChange: () => broadcast(),
  applyZoom: (p) => applyZoom(p),
  onFocus: (p) => { if (cfg().activeId !== p.id) commands.focus(p.id); },
};

function cfg() { return config.get(); }

// O espaço já foi usado alguma vez? (existe a pasta da partição com dados de login)
function partitionExists(id) {
  return require('fs').existsSync(require('path').join(require('electron').app.getPath('userData'), 'Partitions', `conta${id}`));
}

function enabledIds() {
  return cfg().accounts.filter((a) => a.enabled).map((a) => a.id);
}

function init(window) {
  win = window;
  // Abre os painéis um de cada vez (evita pico de CPU e de verificações da Cloudflare).
  const gap = cfg().staggerSeconds * 1000;
  enabledIds().forEach((id, i) => {
    const p = ensurePanel(id);
    p.status = 'na fila';
    setTimeout(() => { if (panels.get(id) === p && !p.view && config.account(id)?.enabled) p.load(); }, i * gap);
  });
  metricsTimer = setInterval(sendMetrics, 5000);
  nickTimer = setInterval(readNicks, 60_000);
  setTimeout(readNicks, 15_000);
}

function ensurePanel(id) {
  if (!panels.has(id)) panels.set(id, new Panel(id, host));
  return panels.get(id);
}

function panel(id) { return panels.get(id); }
function activePanel() { return panels.get(cfg().activeId); }
function allPanels() { return [...panels.values()]; }

// ------------------------------------------------------------------ estado

function publicState() {
  const c = cfg();
  return {
    layout: c.layout,
    lastGrid: c.lastGrid,
    activeId: c.activeId,
    fullScreen: !!(win && !win.isDestroyed() && win.isFullScreen()),
    maxAccounts: config.MAX_ACCOUNTS,
    accounts: c.accounts.filter((a) => a.enabled).map((a) => {
      const p = panels.get(a.id);
      const wc = p && p.wc();
      return {
        id: a.id,
        name: a.nick || a.label,
        muted: a.muted,
        zoomMode: a.zoom === null ? 'auto' : 'fixo',
        zoom: wc ? Number(wc.getZoomFactor().toFixed(2)) : null,
        status: p ? p.status : 'descarregado',
        nextReloadAt: p ? p.nextReloadAt : 0,
      };
    }),
  };
}

function broadcast() {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    if (win && !win.isDestroyed()) win.webContents.send('deck:state', publicState());
  }, 30);
}

function sendMetrics() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('deck:metrics', metrics.collect(allPanels()));
}

function notify(text, level = 'info', accountId = null) {
  if (win && !win.isDestroyed()) win.webContents.send('deck:toast', { text, level, accountId });
  if (level !== 'info' && Notification.isSupported()) {
    new Notification({ title: 'PokeIdle Deck', body: text, silent: level === 'warn' }).show();
  }
}

// ------------------------------------------------------------------ layout

// A interface manda [{id, x, y, w, h, thumb, behind}] para TODAS as contas abertas.
// behind = a conta não aparece no layout atual: fica do mesmo tamanho, ATRÁS da conta
// ativa. Ela continua "visível" para o Chromium (sem o modo página escondida, que reduz
// o ritmo da página), então roda igual a quando está na tela — só não dá para vê-la.
// Nenhuma conta é escondida por causa do layout.
function onSlots(slots) {
  if (!Array.isArray(slots)) return;
  const front = slots.find((s) => s && s.front) || slots.find((s) => s && !s.behind);
  const visible = new Set();
  for (const s of slots.slice(0, config.MAX_ACCOUNTS)) {
    const id = Number(s && s.id);
    const p = panels.get(id);
    if (!p || !p.view) continue;
    const r = {
      x: Math.max(0, Math.round(s.x)), y: Math.max(0, Math.round(s.y)),
      width: Math.max(0, Math.round(s.w)), height: Math.max(0, Math.round(s.h)),
    };
    if (!Number.isFinite(r.x + r.y + r.width + r.height) || r.width < 40 || r.height < 40) continue;
    p.view.setBounds(r);
    p.view.setVisible(true);
    visible.add(id);
    if (slotWidth.get(id) !== r.width) {
      slotWidth.set(id, r.width);
      applyZoom(p);
    }
  }
  // Só esconde o que a interface não mandou (ex.: painel ainda sem lugar).
  for (const p of panels.values()) {
    if (!visible.has(p.id) && p.view) p.view.setVisible(false);
  }
  // A conta ativa fica por cima das que estão atrás dela.
  if (front) raise(panels.get(Number(front.id)));
}

function raise(p) {
  if (!p || !p.view || !win || win.isDestroyed()) return;
  const kids = win.contentView.children;
  if (kids[kids.length - 1] !== p.view) win.contentView.addChildView(p.view); // re-adicionar = ir para o topo
}

function autoZoom(id) {
  const w = slotWidth.get(id);
  if (!w) return null;
  return Math.max(ZOOM_MIN, Math.min(1, w / WIDE_LAYOUT_PX));
}

function applyZoom(p) {
  const wc = p.wc();
  if (!wc) return;
  const acc = config.account(p.id);
  const z = acc && acc.zoom !== null ? acc.zoom : autoZoom(p.id);
  if (z && Math.abs(wc.getZoomFactor() - z) > 0.005) wc.setZoomFactor(z);
  broadcast();
}

// ------------------------------------------------------------------ comandos

const commands = {
  setLayout(layout) {
    if (!config.LAYOUTS.includes(layout)) return;
    const c = cfg();
    c.layout = layout;
    if (layout === '1x2' || layout === '2x2') c.lastGrid = layout;
    config.save();
    broadcast();
  },

  // Ctrl+1..4 / clique no painel. Na grade 2×2 vira "foco"; nos outros
  // layouts só troca a conta ativa.
  focus(id, opts = {}) {
    id = Number(id);
    if (!enabledIds().includes(id)) return;
    const c = cfg();
    c.activeId = id;
    if (opts.fromShortcut && c.layout === '2x2') c.layout = 'focus';
    config.save();
    broadcast();
  },

  // Ctrl+Tab / Ctrl+Shift+Tab: próxima/anterior conta (útil no layout Abas).
  cycle(dir = 1) {
    const ids = enabledIds();
    if (!ids.length) return;
    const i = ids.indexOf(cfg().activeId);
    commands.focus(ids[(i + (dir < 0 ? -1 : 1) + ids.length) % ids.length]);
  },

  // F11: janela em tela cheia (liga/desliga).
  fullscreen() {
    if (!win || win.isDestroyed()) return;
    win.setFullScreen(!win.isFullScreen());
  },

  grid() {
    const c = cfg();
    c.layout = c.lastGrid;
    config.save();
    broadcast();
  },

  async addAccount() {
    const c = cfg();
    const enabled = enabledIds();
    if (enabled.length >= config.MAX_ACCOUNTS) {
      notify(`Limite de ${config.MAX_ACCOUNTS} contas atingido (regra do pokeidle.io).`, 'warn');
      return;
    }
    // Prefere um espaço NUNCA usado (sem login salvo); só depois reabre um espaço fechado.
    const free = [1, 2, 3, 4].slice(0, config.MAX_ACCOUNTS).filter((x) => !enabled.includes(x));
    const fresh = free.filter((x) => !partitionExists(x));
    const id = fresh.length ? fresh[0] : free[0];
    let reopened = !fresh.length;
    // Espaço já usado: o login salvo nele pode ser de uma conta que JÁ está aberta em outro
    // espaço — abrir assim tomaria a sessão dela ("conta aberta em outro lugar") e ela pararia
    // de farmar. Pergunta antes; "limpo" apaga só os dados deste espaço.
    if (reopened) {
      const old = config.account(id);
      const { dialog, session } = require('electron');
      const r = await dialog.showMessageBox(win, {
        type: 'warning', title: 'PokeIdle Deck', defaultId: 0, cancelId: 2, noLink: true,
        buttons: ['Abrir limpo (para logar outra conta)', 'Abrir com o login salvo', 'Cancelar'],
        message: `O espaço ${id} já foi usado${old && old.nick ? ` (última conta vista: ${old.nick})` : ''}.`,
        detail: 'Se o login salvo nele for de uma conta que já está aberta em outro espaço, abrir com ele derruba aquela conta (o jogo só deixa a conta aberta em um lugar).\n\n"Abrir limpo" apaga só os dados deste espaço (login e armazenamento do jogo) e abre a tela de login. Os outros espaços não mudam.',
      });
      if (r.response === 2) return;
      if (r.response === 0) {
        try {
          await session.fromPartition(`persist:conta${id}`).clearStorageData();
          logger.log(id, 'conta', 'espaço limpo antes de abrir (login salvo apagado)');
          reopened = false;
          const a0 = config.account(id);
          if (a0) a0.nick = '';
        } catch (e) {
          notify(`Não consegui limpar o espaço ${id}: ${e.message}. Nada foi aberto.`, 'error');
          return;
        }
      }
      if (enabledIds().length >= config.MAX_ACCOUNTS || enabledIds().includes(id)) return; // mudou enquanto perguntava
    }
    let acc = config.account(id);
    if (!acc) { acc = config.defaultAccount(id); c.accounts.push(acc); c.accounts.sort((a, b) => a.id - b.id); }
    acc.enabled = true;
    c.activeId = id;
    config.save();
    ensurePanel(id).load();
    logger.log(id, 'conta', 'adicionada ao deck');
    notify(reopened
      ? `Espaço ${id} reaberto com o login que estava salvo nele${acc.nick ? ` (${acc.nick})` : ''}. Para outra conta use ⇄ na barra dele.`
      : `Espaço ${id} aberto, sem login. Entre com uma conta DIFERENTE das outras (outro Google, Discord ou e-mail).`);
    broadcast();
  },

  // Tira do deck. Os dados de login continuam guardados na partição.
  removeAccount(id) {
    id = Number(id);
    const c = cfg();
    if (enabledIds().length <= 1) { notify('O deck precisa de pelo menos uma conta.', 'warn'); return; }
    const acc = config.account(id);
    if (!acc) return;
    acc.enabled = false;
    const p = panels.get(id);
    if (p) { p.unload(); panels.delete(id); }
    slotWidth.delete(id);
    if (c.activeId === id) c.activeId = enabledIds()[0];
    config.save();
    logger.log(id, 'conta', 'removida do deck');
    broadcast();
  },

  // ⇄ Trocar a conta logada NESTE espaço:
  // 1) "Sair da conta" pelo próprio jogo; 2) apaga só os cookies de Google/Discord
  // deste espaço (para o login pedir a conta de novo); 3) recarrega.
  // O armazenamento local do jogo (identificador do aparelho) NÃO é apagado.
  async switchLogin(id) {
    const p = panels.get(Number(id));
    const wc = p && p.wc();
    if (!wc) return;
    const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
    const ses = wc.session;
    // 1) Sair pelo PRÓPRIO jogo: o botão "Sair da conta" abre uma confirmação; ao
    //    confirmar, o jogo avisa o servidor (/auth/sair) e apaga a sessão dele.
    //    (O login do jogo fica no armazenamento local, não em cookie — por isso
    //    só apagar cookies não bastava.)
    let gameLogout;
    const before = await dom.exists(wc, selectors.confirmDialog.yes);
    const r = await dom.click(wc, selectors.logout);
    if (!r.ok) {
      gameLogout = 'botão Sair do jogo não encontrado (talvez já estivesse deslogada)';
    } else {
      let yes = null;
      for (let i = 0; i < 10 && !(yes && yes.ok && yes.found); i++) {
        await sleep(300);
        yes = await dom.exists(wc, selectors.confirmDialog.yes);
      }
      if (before.ok && before.found) {
        gameLogout = 'já havia outra confirmação aberta no jogo; não confirmei nada';
      } else if (yes && yes.found) {
        const y = await dom.click(wc, selectors.confirmDialog.yes);
        gameLogout = y.ok ? 'saiu pelo jogo (Sair → confirmar)' : 'não consegui clicar em confirmar';
      } else {
        gameLogout = 'a confirmação de saída do jogo não apareceu';
      }
    }
    // Espera o jogo terminar a saída (ele espera até 2,5 s pelo servidor e troca de página).
    await sleep(4000);

    // 2) Cookies de Google/Discord deste espaço: o login volta a perguntar qual conta.
    //    Nada do armazenamento do jogo é apagado pelo app.
    let removed = 0;
    try {
      for (const c of await ses.cookies.get({})) {
        const host = (c.domain || '').replace(/^\./, '');
        if (!/(^|\.)(google\.com|youtube\.com|discord\.com|discordapp\.com)$/.test(host)) continue;
        await ses.cookies.remove(`https://${host}${c.path || '/'}`, c.name);
        removed++;
      }
      await ses.cookies.flushStore();
    } catch (e) {
      notify('Falha ao limpar cookies de login: ' + e.message, 'warn', p.id);
    }
    const acc = config.account(p.id);
    if (acc) { acc.nick = ''; config.save(); }
    logger.log(p.id, 'trocar conta', `${gameLogout}; ${removed} cookies de Google/Discord removidos`);
    if (p.wc() && !p.wc().getURL().endsWith('/app')) p.wc().loadURL('https://pokeidle.io/app').catch(() => {});

    // Confere depois da recarga: se o jogo entrou sozinho, a sessão está em outro lugar.
    await sleep(12_000);
    const wc2 = p.wc();
    if (!wc2) return;
    const again = await dom.exists(wc2, selectors.loggedIn);
    if (again.ok && again.found) {
      // Diagnóstico: só os NOMES das chaves (nunca os valores).
      const keys = await wc2.executeJavaScriptInIsolatedWorld(dom.ISOLATED_WORLD, [{
        code: '({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) })',
      }]).catch(() => null);
      logger.log(p.id, 'trocar conta', 'o jogo entrou sozinho de novo. Chaves salvas (só nomes): '
        + JSON.stringify(keys));
      notify(`Espaço ${p.id}: o jogo entrou sozinho na mesma conta. Clique no botão "Sair da conta" do próprio jogo (canto inferior esquerdo) e depois em ⇄ de novo. Registrei os detalhes no log.`, 'warn', p.id);
    } else {
      notify(`Espaço ${p.id} deslogado. Entre com uma conta DIFERENTE das outras (outro Google, Discord ou e-mail).`, 'info', p.id);
    }
  },

  reload(id) {
    const p = panels.get(Number(id));
    if (p) p.reload('manual');
  },

  mute(id) {
    const acc = config.account(Number(id));
    const p = panels.get(Number(id));
    if (!acc) return;
    acc.muted = !acc.muted;
    if (p && p.wc()) p.wc().setAudioMuted(acc.muted);
    config.save();
    broadcast();
  },

  // delta: +0.05 / -0.05, ou 'auto'
  zoom(id, delta) {
    const acc = config.account(Number(id));
    const p = panels.get(Number(id));
    if (!acc || !p) return;
    if (delta === 'auto') {
      acc.zoom = null;
    } else {
      const d = Number(delta);
      if (!Number.isFinite(d) || Math.abs(d) > 0.5) return;
      const cur = p.wc() ? p.wc().getZoomFactor() : 1;
      acc.zoom = Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, cur + d)) * 100) / 100;
    }
    config.save();
    applyZoom(p);
  },

  async debugDump(id) {
    const p = panels.get(Number(id) || cfg().activeId);
    if (!p) return;
    try {
      const base = await debug.dump(p);
      notify(`Debug salvo: ${require('path').basename(base)}.html/.png`);
    } catch (e) {
      notify('Falha no debug: ' + e.message, 'warn', p.id);
    }
  },
};

// ------------------------------------------------------------------ nick

const sessionTakenWarned = new Set();

async function readNicks() {
  for (const p of allPanels()) {
    const wc = p.wc();
    if (!wc || p.status !== 'ok') continue;
    // "Conta aberta em outro lugar": só avisa (nunca clica em "Jogar").
    const taken = await dom.exists(wc, selectors.sessionTaken);
    if (taken.ok && taken.found) {
      if (!sessionTakenWarned.has(p.id)) {
        sessionTakenWarned.add(p.id);
        logger.log(p.id, 'sessão', 'jogo diz que a conta foi aberta em outro lugar');
        notify(`Conta ${p.id}: o jogo diz que esta conta foi aberta em outro lugar (navegador/outro PC). Feche lá ou clique em "Jogar" no painel se quiser trazer para cá.`, 'warn', p.id);
      }
    } else {
      sessionTakenWarned.delete(p.id);
    }
    const r = await dom.read(wc, selectors.nick);
    const acc = config.account(p.id);
    if (r && r.ok && typeof r.value === 'string') {
      const nick = r.value.trim().slice(0, 32);
      if (nick && acc && acc.nick !== nick) {
        acc.nick = nick;
        config.save();
        broadcast();
      }
    }
  }
  warnDuplicateNicks();
}

// Dois espaços abertos com a MESMA conta do jogo: o jogo só deixa uma sessão jogar.
const duplicateWarned = new Set();
function warnDuplicateNicks() {
  const open = cfg().accounts.filter((a) => a.enabled && a.nick && panels.get(a.id) && panels.get(a.id).wc());
  const byNick = new Map();
  for (const a of open) byNick.set(a.nick, [...(byNick.get(a.nick) || []), a.id]);
  for (const [nick, ids] of byNick) {
    const key = `${nick}:${ids.join(',')}`;
    if (ids.length < 2) continue;
    if (duplicateWarned.has(key)) continue;
    duplicateWarned.add(key);
    logger.log(null, 'conta repetida', `${nick} aberta nos espaços ${ids.join(' e ')}`);
    notify(`A conta ${nick} está aberta nos espaços ${ids.join(' e ')} ao mesmo tempo — o jogo só deixa uma jogar. Use ⇄ num deles e entre com OUTRA conta (outro Google, Discord ou e-mail).`, 'warn');
  }
}

// Esconder o chat do jogo (opção da bandeja): reaplica em todos os painéis.
function applyChatAll() {
  for (const p of allPanels()) p.applyChat();
}

function shutdown() {
  clearInterval(metricsTimer);
  clearInterval(nickTimer);
  for (const p of panels.values()) if (p.watchdog) p.watchdog.dispose();
}

module.exports = {
  init, commands, onSlots, publicState, broadcast, notify,
  panel, activePanel, allPanels, shutdown, applyChatAll,
};
