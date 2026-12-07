'use strict';
// Um "painel" por conta: uma WebContentsView com partição própria
// (persist:contaN → cookies, localStorage e IndexedDB isolados e persistentes).
// O login é feito uma vez, na própria página do jogo; o app nunca vê senha.

const path = require('path');
const { WebContentsView, session } = require('electron');
const config = require('./config');
const logger = require('./logger');
const { guardNavigation, SECURE_PREFS } = require('./navigation');
const { Watchdog } = require('./watchdog');

const GAME_URL = 'https://pokeidle.io/app';
const configuredPartitions = new Set();

function partitionFor(id) {
  if (!Number.isInteger(id) || id < 1 || id > config.MAX_ACCOUNTS) {
    throw new Error('conta inválida: ' + id);
  }
  return `persist:conta${id}`;
}

function setupSession(id) {
  const part = partitionFor(id);
  if (configuredPartitions.has(part)) return;
  configuredPartitions.add(part);
  const ses = session.fromPartition(part);
  // Permissões: o jogo não precisa de câmera, microfone, localização etc.
  // Notificações e tela cheia continuam permitidas.
  const allowed = new Set(['fullscreen', 'clipboard-sanitized-write']);
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.has(permission)));
  // Downloads não são esperados; ignora para não salvar nada às escondidas.
  ses.on('will-download', (e) => e.preventDefault());
}

class Panel {
  constructor(id, host) {
    this.id = id;
    this.host = host; // deck: { win, onPanelChange(panel), applyZoom(panel), onNet(panel, online) }
    this.view = null;
    this.status = 'descarregado';
    this.nextReloadAt = 0;
    this.watchdog = null;
    this.chatCssKey = null;
  }

  wc() {
    return this.view && !this.view.webContents.isDestroyed() ? this.view.webContents : null;
  }

  load() {
    if (this.view) return;
    setupSession(this.id);
    const acc = config.account(this.id);
    this.view = new WebContentsView({
      webPreferences: {
        ...SECURE_PREFS,
        partition: partitionFor(this.id),
        preload: path.join(__dirname, '..', 'preload', 'game-preload.js'),
        // Nunca reduzir o ritmo da página do jogo, nem com o deck na bandeja ou minimizado:
        // o jogo continua igual a quando está na tela (só para de desenhar).
        backgroundThrottling: false,
        spellcheck: false,
      },
    });
    this.view.setBackgroundColor('#101418');
    this.view.setVisible(false);
    const wc = this.view.webContents;
    wc.setAudioMuted(!!(acc && acc.muted));
    guardNavigation(wc);

    this.watchdog = new Watchdog(this, () => this.host.onPanelChange(this));
    this.watchdog.attach(wc);

    // Só a página principal conta (iframes como o Turnstile não mudam o estado).
    wc.on('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isSameDocument && this.status !== 'recarregando') this.setStatus('carregando');
    });
    wc.on('dom-ready', () => {
      this.chatCssKey = null;
      this.applyChat();
      this.setStatus('ok');
      this.host.applyZoom(this);
    });
    // Clicar dentro do painel torna esta conta a "focada" (atalhos e debug agem nela).
    wc.on('focus', () => this.host.onFocus(this));
    wc.on('did-navigate', () => this.host.applyZoom(this));
    wc.on('did-navigate-in-page', () => this.host.applyZoom(this));

    this.host.win.contentView.addChildView(this.view);
    this.setStatus('carregando');
    wc.loadURL(GAME_URL).catch(() => { /* tratado em did-fail-load */ });
    logger.log(this.id, 'painel', 'carregado');
  }

  // Descarrega (libera RAM e rede). Os dados de login continuam na partição.
  unload() {
    if (!this.view) return;
    this.watchdog.dispose();
    this.watchdog = null;
    const v = this.view;
    this.view = null;
    try { this.host.win.contentView.removeChildView(v); } catch (_) {}
    try { v.webContents.close(); } catch (_) {}
    this.setStatus('descarregado');
    logger.log(this.id, 'painel', 'descarregado');
  }

  reload(origin = 'manual') {
    const wc = this.wc();
    if (!wc) { this.load(); return; }
    if (origin === 'manual' && this.watchdog) this.watchdog.cancel();
    this.setStatus('recarregando');
    if (wc.getURL().startsWith('https://pokeidle.io')) wc.reloadIgnoringCache();
    else wc.loadURL(GAME_URL).catch(() => {});
    logger.log(this.id, 'painel', `recarregar (${origin})`);
  }

  // Esconde o chat do jogo (só visual e local: as mensagens continuam chegando, mas o
  // painel não as redesenha). Opção da bandeja, vale para todos os painéis.
  async applyChat() {
    const wc = this.wc();
    if (!wc) return;
    const want = !!config.get().hideChat;
    try {
      if (want && !this.chatCssKey) {
        this.chatCssKey = await wc.insertCSS('#p-chat{display:none!important}', { cssOrigin: 'user' });
      } else if (!want && this.chatCssKey) {
        await wc.removeInsertedCSS(this.chatCssKey);
        this.chatCssKey = null;
      }
    } catch (_) { /* painel recarregando */ }
  }

  setStatus(s) {
    this.status = s;
    this.host.onPanelChange(this);
  }
}

module.exports = { Panel, partitionFor, GAME_URL };
