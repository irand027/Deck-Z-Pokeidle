'use strict';
// PokeIdle Deck — processo principal.
// Projeto pessoal, NÃO oficial. Respeita os Termos de Uso do pokeidle.io:
// até 4 contas, sem proxy/VPN, sem automações que joguem por você.

const path = require('path');
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain } = require('electron');
const config = require('./config');
const logger = require('./logger');
const deck = require('./deck');
const autostart = require('./autostart');
const keepalive = require('./keepalive');

// Identificação do app no Windows (barra de tarefas, notificações). No modo código usa outra,
// para não herdar o ícone do electron.exe que o Windows guardou em cache para a antiga.
const AUMID = app.isPackaged ? 'local.pokeidle.deck' : 'deckz.pokeidle.codigo';
app.setAppUserModelId(AUMID);

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// Tarefa "manter aberto": se você clicou em Sair, esta cópia não reabre nada.
const startInfo = keepalive.onStart();
if (!startInfo.run) {
  app.quit();
  process.exit(0);
}

// Erro inesperado no processo principal: registra e SEGUE rodando (não derruba as contas).
process.on('uncaughtException', (e) => {
  try { logger.log(null, 'ERRO', 'inesperado (o deck continuou aberto): ' + (e && e.stack || e)); } catch (_) {}
});
process.on('unhandledRejection', (e) => {
  try { logger.log(null, 'ERRO', 'promessa sem tratamento (o deck continuou aberto): ' + (e && e.stack || e)); } catch (_) {}
});

// ------------------------------------------------------------------ economia de RAM (Chromium)
// Precisa acontecer ANTES do app ficar pronto.
config.load();
// - SpareRendererForSitePerProcess: mantém um processo reserva vazio (~30–60 MB) à toa;
// - BackForwardCache: guarda páginas antigas na memória para o "voltar" (não usamos);
// - MediaRouter: Chromecast, não usamos.
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,BackForwardCache,MediaRouter');
// Sem aceleração de hardware o processo de GPU fica bem menor. Com as contas no Modo
// Economia do jogo (sem cena animada) não faz falta. Opção na bandeja; vale ao reiniciar.
if (!config.get().hardwareAcceleration) app.disableHardwareAcceleration();

let win = null;
let tray = null;
let quitting = false;
let userQuit = false;   // true só quando você clica em "Sair" (a tarefa não reabre)
let quitReason = 'pedido do sistema';

// Reinicia o deck. A cópia nova nunca herda --keepalive/--autostart (senão se
// registraria como "reaberta sozinha" ou "aberta com o Windows").
function restartDeck(reason) {
  quitting = true;
  quitReason = reason;
  app.relaunch({ args: process.argv.slice(1).filter((a) => a !== keepalive.FLAG && a !== '--autostart') });
  app.quit();
}

// ------------------------------------------------------------------ ícone
// Ícone desenhado em código (bola com "Z" no meio, ver icon.js), para não depender de arquivo.
function makeIcon(size = 32) {
  const { iconPixels } = require('./icon');
  return nativeImage.createFromBitmap(iconPixels(size, { premultiply: true }), { width: size, height: size });
}

// ------------------------------------------------------------------ atalhos
// Ctrl+1..4 foca uma conta | Ctrl+0 volta à grade
// Ctrl+Shift+D debug do painel focado | Ctrl+Tab próxima conta | F11 tela cheia
// Ctrl+Shift+R recarrega o painel focado
function handleShortcut(input) {
  if (input.type === 'keyDown' && input.key === 'F11' && !input.control && !input.alt && !input.shift && !input.meta) {
    deck.commands.fullscreen(); return true;
  }
  if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) return false;
  if (input.code === 'Tab') { deck.commands.cycle(input.shift ? -1 : 1); return true; }
  const k = input.key;
  if (!input.shift) {
    if (k >= '1' && k <= '4') { deck.commands.focus(Number(k), { fromShortcut: true }); return true; }
    if (k === '0') { deck.commands.grid(); return true; }
    return false;
  }
  const code = input.code;
  if (code === 'KeyD') { deck.commands.debugDump(); return true; }
  if (code === 'KeyR') { deck.commands.reload(config.get().activeId); return true; }
  return false;
}

function attachShortcuts(wc) {
  wc.on('before-input-event', (event, input) => {
    if (handleShortcut(input)) event.preventDefault();
  });
}

// Toda webContents criada (UI, painéis do jogo) ganha os atalhos.
app.on('web-contents-created', (_e, wc) => {
  attachShortcuts(wc);
  // <webview> não é usado neste app: bloqueia qualquer tentativa.
  wc.on('will-attach-webview', (ev) => ev.preventDefault());
});

// ------------------------------------------------------------------ IPC

function fromUI(event) {
  return win && !win.isDestroyed() && event.sender === win.webContents;
}

const UI_COMMANDS = new Set([
  'setLayout', 'focus', 'grid', 'addAccount', 'removeAccount',
  'reload', 'switchLogin', 'mute', 'zoom', 'debugDump',
  'fullscreen', 'cycle',
]);

ipcMain.handle('deck:getState', (event) => (fromUI(event) ? deck.publicState() : null));
ipcMain.handle('deck:cmd', async (event, name, ...args) => {
  if (!fromUI(event) || !UI_COMMANDS.has(name)) return;
  // A interface não pode se passar por atalho de teclado.
  if (name === 'focus') return deck.commands.focus(args[0]);
  return deck.commands[name](...args);
});
ipcMain.on('deck:slots', (event, slots) => {
  if (fromUI(event)) deck.onSlots(slots);
});
// Preload do jogo: rede caiu/voltou.
ipcMain.on('game:net', (event, online) => {
  const p = deck.allPanels().find((x) => x.wc() === event.sender);
  if (p && p.watchdog) p.watchdog.network(!!online);
});

// ------------------------------------------------------------------ janela

// No modo código (npm start) quem roda é o electron.exe, e a barra de tarefas mostraria o
// átomo do Electron. Aponta o botão da barra (e o "fixar") para build/icon.ico.
// No app instalado o próprio .exe já tem o ícone.
function setTaskbarIcon() {
  if (app.isPackaged || process.platform !== 'win32') return;
  const projeto = path.join(__dirname, '..', '..');
  const ico = path.join(projeto, 'build', 'icon.ico');
  if (!require('fs').existsSync(ico)) return;
  win.setAppDetails({
    appId: AUMID,
    appIconPath: ico,
    appIconIndex: 0,
    relaunchCommand: `"${process.execPath}" "${projeto}"`,
    relaunchDisplayName: 'PokeIdle Deck',
  });
}

// O Windows tira o ícone do botão da barra do atalho do menu Iniciar que tem o mesmo
// AppUserModelId do app. Sem ele, usa o ícone do electron.exe (o átomo). No modo código o
// app grava esse atalho, com o ícone da bola com Z. (O instalador já cria o dele.)
function ensureStartMenuShortcut() {
  if (app.isPackaged || process.platform !== 'win32') return;
  const { shell } = require('electron');
  const fs = require('fs');
  const projeto = path.join(__dirname, '..', '..');
  const ico = path.join(projeto, 'build', 'icon.ico');
  if (!fs.existsSync(ico)) return;
  const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'PokeIdle Deck.lnk');
  const want = {
    target: process.execPath,
    args: `"${projeto}"`,
    cwd: projeto,
    description: 'PokeIdle Deck - até 4 contas do pokeidle.io',
    icon: ico,
    iconIndex: 0,
    appUserModelId: AUMID,
  };
  try {
    if (fs.existsSync(lnk)) {
      const cur = shell.readShortcutLink(lnk);
      if (cur.appUserModelId === want.appUserModelId && cur.icon === want.icon && cur.target === want.target) return;
    }
    const ok = shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'replace' : 'create', want);
    logger.log(null, 'app', ok ? 'atalho do menu Iniciar atualizado (ícone da barra)' : 'não consegui gravar o atalho do menu Iniciar');
  } catch (e) {
    logger.log(null, 'app', 'atalho do menu Iniciar: ' + e.message);
  }
}

function createWindow() {
  const c = config.get();
  const w = c.window;
  win = new BrowserWindow({
    width: w.width, height: w.height, x: w.x, y: w.y,
    minWidth: 900, minHeight: 600,
    title: 'PokeIdle Deck',
    icon: makeIcon(64),
    backgroundColor: '#0d1014',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'ui-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.setMenu(null);
  setTaskbarIcon();
  if (w.maximized) win.maximize();
  win.once('ready-to-show', () => {
    if (autostart.launchedAtLogin() && c.startHiddenAtLogin) return; // fica na bandeja
    if (startInfo.byTask) return win.showInactive(); // reaberto sozinho: aparece sem roubar o foco
    win.show();
  });
  // A interface do deck caiu: recarrega só ela (os painéis do jogo seguem rodando).
  win.webContents.on('render-process-gone', (_e, d) => {
    logger.log(null, 'interface', `caiu (${d.reason}); recarregando`);
    setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.reload(); }, 1000);
  });
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));

  // A interface do deck nunca navega para fora.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const saveBounds = () => {
    if (win.isMinimized() || win.isFullScreen()) return;
    const maximized = win.isMaximized();
    c.window = maximized ? { ...c.window, maximized } : { ...win.getBounds(), maximized };
    config.save();
  };
  win.on('resized', saveBounds);
  win.on('moved', saveBounds);
  win.on('maximize', saveBounds);
  win.on('unmaximize', saveBounds);

  win.on('close', (e) => {
    if (!quitting && config.get().closeToTray && tray) {
      e.preventDefault();
      win.hide(); // escondida = páginas "hidden" = throttling do Chromium
      logger.log(null, 'janela', 'escondida na bandeja');
    } else if (!quitting) {
      userQuit = true; quitReason = 'janela fechada (você)'; // não reabrir sozinho
    }
  });
  win.on('enter-full-screen', () => deck.broadcast());
  win.on('leave-full-screen', () => deck.broadcast());
  win.on('session-end', () => { quitReason = 'Windows desligando ou saindo da conta'; });

  deck.init(win);
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray() {
  tray = new Tray(makeIcon(32));
  tray.setToolTip('PokeIdle Deck');
  const rebuild = () => {
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Mostrar deck', click: showWindow },
      { label: 'Esconder deck na bandeja (as contas continuam rodando)', click: () => win && win.hide() },
      { type: 'separator' },
      {
        label: 'Esconder o chat do jogo (economiza RAM)', type: 'checkbox', checked: !!config.get().hideChat,
        click: (item) => { config.get().hideChat = item.checked; config.save(); deck.applyChatAll(); },
      },
      { type: 'separator' },
      {
        label: 'Reabrir sozinho se fechar (sem você clicar em Sair)', type: 'checkbox', checked: !!config.get().keepAlive,
        click: (item) => { keepalive.set(item.checked); rebuild(); },
      },
      {
        label: 'Iniciar com o Windows', type: 'checkbox', checked: !!config.get().startWithWindows,
        click: (item) => { autostart.set(item.checked); rebuild(); },
      },
      {
        label: 'Aceleração de hardware (GPU) — desligar economiza RAM; reinicia o deck',
        type: 'checkbox', checked: !!config.get().hardwareAcceleration,
        click: (item) => {
          config.get().hardwareAcceleration = item.checked;
          config.saveNow();
          logger.log(null, 'app', `aceleração de hardware ${item.checked ? 'ligada' : 'desligada'}; reiniciando`);
          restartDeck('reinício (aceleração de hardware)');
        },
      },
      {
        label: 'Ao iniciar com o Windows, abrir na bandeja', type: 'checkbox', checked: !!config.get().startHiddenAtLogin,
        click: (item) => { config.get().startHiddenAtLogin = item.checked; config.save(); },
      },
      { type: 'separator' },
      {
        label: 'Recarregar só a interface (as contas continuam rodando)',
        click: () => { if (win && !win.isDestroyed()) { logger.log(null, 'interface', 'recarregada pela bandeja'); win.webContents.reloadIgnoringCache(); } },
      },
      { label: 'Reiniciar deck (carrega atualizações)', click: () => restartDeck('reinício pela bandeja') },
      {
        label: 'Sair (as contas param de farmar)',
        click: () => {
          const { dialog } = require('electron');
          const n = config.get().accounts.filter((a) => a.enabled).length;
          const r = dialog.showMessageBoxSync({
            type: 'warning', buttons: ['Sair', 'Cancelar'], defaultId: 1, cancelId: 1,
            title: 'PokeIdle Deck', message: `Fechar o deck?`,
            detail: `As ${n} conta(s) abertas aqui deixam de farmar até você abrir o deck de novo. Ele não vai reabrir sozinho.`,
          });
          if (r !== 0) return;
          quitting = true; userQuit = true; quitReason = 'Sair (você)'; app.quit();
        },
      },
    ]));
  };
  rebuild();
  tray.on('click', () => (win && win.isVisible() ? win.hide() : showWindow()));
}

// ------------------------------------------------------------------ ciclo de vida

// Outra cópia foi aberta: a da tarefa "manter aberto" só confere se o deck está vivo (não mostra nada).
app.on('second-instance', (_e, argv) => {
  if (keepalive.launchedByKeepAlive(argv)) return;
  showWindow();
});
// Processo auxiliar do Chromium caiu (GPU, rede, áudio): fica registrado.
app.on('child-process-gone', (_e, d) => {
  logger.log(null, 'processo auxiliar', `${d.type} caiu (${d.reason}, código ${d.exitCode})`);
});

app.whenReady().then(() => {
  logger.log(null, 'app', `iniciado (Electron ${process.versions.electron}, GPU ${config.get().hardwareAcceleration ? 'ligada' : 'desligada'})`);
  ensureStartMenuShortcut();
  createWindow();
  createTray();
  autostart.apply(); // mantém a entrada de inicialização em dia (ex.: se a pasta mudou)
  if (autostart.launchedAtLogin()) logger.log(null, 'app', 'aberto pelo início automático do Windows');
  if (startInfo.crashedAt) {
    const when = new Date(startInfo.crashedAt);
    const txt = isNaN(when) ? '' : ' (último sinal de vida: ' + logger.stamp(when) + ')';
    logger.log(null, 'app', 'o deck anterior FECHOU SEM ENCERRAR (queda ou foi fechado à força)' + txt);
  }
  if (startInfo.byTask) {
    logger.log(null, 'app', 'reaberto sozinho pela tarefa "manter aberto"');
    setTimeout(() => deck.notify('O deck tinha fechado sozinho e foi reaberto. As contas estão voltando.', 'warn'), 15_000);
  }
  keepalive.apply();
  setInterval(keepalive.heartbeat, 60_000).unref();
});

app.on('before-quit', () => {
  quitting = true;
  deck.shutdown();
  try { config.saveNow(); } catch (_) {}
  keepalive.onQuit(userQuit);
  logger.log(null, 'app', 'encerrado: ' + quitReason);
});

app.on('window-all-closed', () => app.quit());
