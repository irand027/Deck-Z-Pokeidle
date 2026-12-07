'use strict';
// Ponte estreita entre a interface do deck (barras) e o processo principal.
// Só comandos fixos; nada de acesso genérico a IPC ou Node.

const { contextBridge, ipcRenderer } = require('electron');

const COMMANDS = [
  'setLayout', 'focus', 'grid', 'addAccount', 'removeAccount',
  'reload', 'switchLogin', 'mute', 'zoom', 'debugDump', 'fullscreen', 'cycle',
];

const api = {
  getState: () => ipcRenderer.invoke('deck:getState'),
  onState: (cb) => ipcRenderer.on('deck:state', (_e, s) => cb(s)),
  onMetrics: (cb) => ipcRenderer.on('deck:metrics', (_e, m) => cb(m)),
  onToast: (cb) => ipcRenderer.on('deck:toast', (_e, t) => cb(t)),
  reportSlots: (slots) => ipcRenderer.send('deck:slots', slots),
};
for (const c of COMMANDS) {
  api[c] = (...args) => ipcRenderer.invoke('deck:cmd', c, ...args);
}

contextBridge.exposeInMainWorld('deck', api);
