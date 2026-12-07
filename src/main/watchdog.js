'use strict';
// Watchdog por painel: se o processo do painel morrer, travar, a página
// falhar ao carregar, a rede cair ou o jogo mostrar a tela de desconexão,
// recarrega sozinho com backoff (espera crescente entre tentativas).

const logger = require('./logger');
const selectors = require('../game/selectors');
const dom = require('../game/dom-actions');

const BASE_DELAY = 5_000;          // 1ª tentativa: 5 s
const MAX_DELAY = 5 * 60_000;      // teto: 5 min
const STABLE_AFTER = 3 * 60_000;   // 3 min estável zera o contador
const UNRESPONSIVE_GRACE = 30_000; // espera 30 s antes de derrubar um painel travado
const DISCONNECT_POLL = 20_000;

class Watchdog {
  constructor(panel, onChange) {
    this.panel = panel;
    this.onChange = onChange;
    this.attempts = 0;
    this.timer = null;
    this.stableTimer = null;
    this.unresponsiveTimer = null;
    this.pollTimer = null;
    this.disconnectHits = 0;
    this.lastReason = '';
  }

  attach(wc) {
    wc.on('render-process-gone', (_e, details) => {
      this.schedule(`processo do painel encerrou (${details.reason})`);
    });
    wc.on('unresponsive', () => {
      this.set('travado');
      clearTimeout(this.unresponsiveTimer);
      this.unresponsiveTimer = setTimeout(() => {
        if (wc.isDestroyed()) return;
        logger.log(this.panel.id, 'watchdog', 'painel travado por 30 s; reiniciando processo');
        try { wc.forcefullyCrashRenderer(); } catch (_) {}
        this.schedule('painel travado');
      }, UNRESPONSIVE_GRACE);
    });
    wc.on('responsive', () => {
      clearTimeout(this.unresponsiveTimer);
      if (this.panel.status === 'travado') this.set('ok');
    });
    wc.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => {
      // -3 = navegação abortada (normal em redirecionamentos)
      if (isMainFrame && code !== -3) this.schedule(`falha ao carregar (${code} ${desc})`);
    });
    wc.on('did-finish-load', () => {
      clearTimeout(this.stableTimer);
      this.stableTimer = setTimeout(() => {
        if (this.attempts) logger.log(this.panel.id, 'watchdog', 'painel estável; contador zerado');
        this.attempts = 0;
      }, STABLE_AFTER);
    });
    this.startPolling();
  }

  set(status) {
    this.panel.status = status;
    this.onChange();
  }

  // Rede do sistema caiu/voltou (avisado pelo preload do jogo).
  network(online) {
    if (!online) {
      logger.log(this.panel.id, 'watchdog', 'rede caiu');
      this.set('sem rede');
    } else if (this.panel.status === 'sem rede') {
      this.schedule('rede voltou');
    }
  }

  schedule(reason) {
    if (this.timer || !this.panel.view) return;
    clearTimeout(this.stableTimer);
    const delay = Math.min(BASE_DELAY * 2 ** this.attempts, MAX_DELAY);
    this.attempts += 1;
    this.lastReason = reason;
    logger.log(this.panel.id, 'watchdog', `${reason}; recarregando em ${Math.round(delay / 1000)} s (tentativa ${this.attempts})`);
    this.set('recarregando');
    this.panel.nextReloadAt = Date.now() + delay;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.panel.nextReloadAt = 0;
      this.panel.reload('watchdog');
    }, delay);
  }

  // Tela de desconexão do jogo (se o seletor estiver configurado).
  startPolling() {
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(async () => {
      const wc = this.panel.wc();
      if (!wc || this.timer || !selectors.disconnected.length) return;
      const r = await dom.exists(wc, selectors.disconnected);
      if (r && r.ok && r.found) {
        this.disconnectHits += 1;
        if (this.disconnectHits >= 2) {
          this.disconnectHits = 0;
          this.schedule('jogo mostrou tela de desconexão');
        }
      } else {
        this.disconnectHits = 0;
      }
    }, DISCONNECT_POLL);
  }

  // Recarga manual cancela a fila do watchdog.
  cancel() {
    clearTimeout(this.timer);
    this.timer = null;
    this.panel.nextReloadAt = 0;
  }

  dispose() {
    this.cancel();
    clearTimeout(this.stableTimer);
    clearTimeout(this.unresponsiveTimer);
    clearInterval(this.pollTimer);
  }
}

module.exports = { Watchdog };
