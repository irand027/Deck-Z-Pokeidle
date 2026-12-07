'use strict';
// Iniciar o PokeIdle Deck junto com o Windows (entrada em
// HKCU\Software\Microsoft\Windows\CurrentVersion\Run, só para o seu usuário).
// - App instalado: registra o próprio .exe.
// - Rodando com npm start: registra o electron.exe apontando para a pasta do projeto.

const { app } = require('electron');
const config = require('./config');
const logger = require('./logger');

const NAME = 'PokeIdle Deck';
const AUTOSTART_FLAG = '--autostart';

function loginArgs() {
  const args = app.isPackaged ? [] : [app.getAppPath()];
  return [...args, AUTOSTART_FLAG];
}

function apply() {
  const enabled = !!config.get().startWithWindows;
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      name: NAME,
      path: process.execPath,
      args: loginArgs(),
    });
  } catch (e) {
    logger.log(null, 'início automático', 'falhou: ' + e.message);
  }
}

function isEnabled() {
  try {
    return app.getLoginItemSettings({ path: process.execPath, args: loginArgs() }).openAtLogin;
  } catch (_) {
    return !!config.get().startWithWindows;
  }
}

function set(enabled) {
  config.get().startWithWindows = !!enabled;
  config.save();
  apply();
  logger.log(null, 'início automático', enabled ? 'ligado' : 'desligado');
}

// Foi aberto pelo Windows no login?
function launchedAtLogin() {
  return process.argv.includes(AUTOSTART_FLAG);
}

module.exports = { apply, set, isEnabled, launchedAtLogin };
