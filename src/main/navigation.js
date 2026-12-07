'use strict';
// Restringe a navegação das views do jogo:
// - pokeidle.io (e subdomínios) e Cloudflare (Turnstile) ficam no painel;
// - páginas de login (Discord/Google) podem abrir como popup na MESMA partição da conta;
// - qualquer outro link vai para o navegador padrão (shell.openExternal).
// Nada do pokeidle.io nem da Cloudflare é bloqueado.

const { shell } = require('electron');
const logger = require('./logger');

const GAME_HOSTS = ['pokeidle.io'];
const CLOUDFLARE_HOSTS = ['challenges.cloudflare.com', 'cloudflare.com'];
// Domínios que o login com Discord/Google atravessa (telas de senha, verificação,
// consentimento "Continuar", captcha). Ficam DENTRO do painel para o login
// terminar na mesma partição da conta; o retorno final é em pokeidle.io/auth/.../retorno.
const AUTH_HOSTS = [
  'discord.com', 'discordapp.com', 'hcaptcha.com',
  'google.com', 'gstatic.com', 'googleusercontent.com', 'accounts.youtube.com',
];

function hostMatches(host, list) {
  return list.some((h) => host === h || host.endsWith('.' + h));
}

// No fim do login, o Google passa pelo domínio do país para gravar a sessão
// (ex.: accounts.google.com.br/accounts/SetSID). Se isso fosse para o navegador
// padrão, dava "Bad Request" lá e o login ficava pela metade no painel.
// Aceita google.<país>, google.com.<país> e google.co.<país> (só domínios do Google).
const GOOGLE_REGIONAL = /^(?:[a-z0-9-]+\.)*google\.(?:[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/;

function isAuthHost(host) {
  return hostMatches(host, AUTH_HOSTS) || GOOGLE_REGIONAL.test(host);
}

function parse(url) {
  try { return new URL(url); } catch (_) { return null; }
}

function isGame(url) {
  const u = parse(url);
  return !!u && u.protocol === 'https:' && hostMatches(u.hostname, GAME_HOSTS);
}

function isAllowedInPanel(url) {
  const u = parse(url);
  if (!u) return false;
  if (u.protocol !== 'https:') return false;
  return hostMatches(u.hostname, GAME_HOSTS)
    || hostMatches(u.hostname, CLOUDFLARE_HOSTS)
    || isAuthHost(u.hostname);
}

function isAllowedPopup(url) {
  if (url === 'about:blank' || url === '') return true;
  return isAllowedInPanel(url);
}

function openOutside(url) {
  const u = parse(url);
  // Só http/https vão para o navegador; outros esquemas são ignorados.
  // O log guarda só domínio + caminho (sem parâmetros, que podem ter códigos de login).
  if (u && (u.protocol === 'https:' || u.protocol === 'http:')) {
    logger.log(null, 'link externo', `${u.origin}${u.pathname}`);
    shell.openExternal(u.toString());
  } else if (u) {
    logger.log(null, 'link ignorado', u.protocol);
  }
}

const SECURE_PREFS = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
};

function guardNavigation(wc) {
  const block = (event, url) => {
    if (!isAllowedInPanel(url)) {
      event.preventDefault();
      openOutside(url);
    }
  };
  wc.on('will-navigate', (event) => block(event, event.url));
  wc.on('will-redirect', (event) => {
    if (event.isMainFrame) block(event, event.url);
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (isAllowedPopup(url)) {
      return {
        action: 'allow',
        // O popup herda a sessão (partição) da conta que o abriu.
        overrideBrowserWindowOptions: {
          width: 520,
          height: 720,
          autoHideMenuBar: true,
          webPreferences: { ...SECURE_PREFS },
        },
      };
    }
    openOutside(url);
    return { action: 'deny' };
  });

  // Popups de login também ficam presos às mesmas regras.
  wc.on('did-create-window', (child) => {
    guardNavigation(child.webContents);
  });
}

module.exports = { guardNavigation, isGame, isAllowedInPanel, SECURE_PREFS, GAME_HOSTS };
