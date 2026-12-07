'use strict';
// Preload mínimo das views do jogo (roda em sandbox, mundo isolado).
// NÃO expõe nada para a página do jogo. Só avisa o processo principal
// quando a rede cai ou volta, para o watchdog.

const { ipcRenderer } = require('electron');

window.addEventListener('offline', () => ipcRenderer.send('game:net', false));
window.addEventListener('online', () => ipcRenderer.send('game:net', true));
