'use strict';
// Configurações salvas em JSON no userData (config.json).
// Escrita atômica (arquivo temporário + rename) e com debounce.

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

// Limite dos Termos de Uso do pokeidle.io: no máximo 4 contas por pessoa.
// Não existe opção para aumentar isso.
const MAX_ACCOUNTS = 4;

const LAYOUTS = ['1', '1x2', '2x2', 'focus', 'tabs'];

function defaultAccount(id) {
  return {
    id,                 // 1..4 → partição persist:contaN
    enabled: true,
    label: `Conta ${id}`,
    nick: '',           // lido da tela do jogo depois do login (só para mostrar)
    zoom: null,         // null = automático (cabe no layout largo); número = fixo
    muted: true,
  };
}

const clampNum = (v, min, max, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

function defaults() {
  return {
    version: 3,
    layout: '2x2',
    lastGrid: '2x2',
    activeId: 1,
    closeToTray: true,
    startWithWindows: true,       // abre o deck quando você entra no Windows
    startHiddenAtLogin: false,    // true = ao iniciar com o Windows, vai direto para a bandeja
    keepAlive: true,              // reabre o deck sozinho se ele fechar sem você clicar em Sair
    hideChat: true,               // esconde o chat do jogo em todos os painéis (só visual)
    hardwareAcceleration: true,   // false = sem GPU (economiza RAM; vale ao reiniciar)
    staggerSeconds: 8,            // abre os painéis um de cada vez, com este intervalo
    window: { width: 1600, height: 950, x: undefined, y: undefined, maximized: false },
    accounts: [defaultAccount(1)],
  };
}

// Chaves de versões antigas (automações removidas na 1.0).
const OLD_KEYS = ['automationLimits', 'automationsPaused', 'throttleHidden'];
const OLD_ACCOUNT_KEYS = ['automations', 'lastHunt', 'restockDay'];

let file;
let data;
let saveTimer = null;

function sanitize(raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const d = Object.assign(defaults(), raw);
  // "Esconder o chat" era uma opção por conta (automations.lite.hideChat) até a v2.
  if (raw.hideChat === undefined && Array.isArray(raw.accounts)) {
    const old = raw.accounts.map((a) => a && a.automations && a.automations.lite).filter(Boolean);
    if (old.length) d.hideChat = old.some((l) => l.enabled !== false && l.hideChat !== false);
  }
  for (const k of OLD_KEYS) delete d[k];
  if (!LAYOUTS.includes(d.layout)) d.layout = '2x2';
  if (!['1x2', '2x2'].includes(d.lastGrid)) d.lastGrid = '2x2';
  d.window = Object.assign(defaults().window, d.window || {});
  d.hardwareAcceleration = d.hardwareAcceleration !== false;
  d.keepAlive = d.keepAlive !== false;
  d.hideChat = d.hideChat !== false;
  d.staggerSeconds = Math.round(clampNum(d.staggerSeconds, 0, 60, 8));

  // Contas: ids únicos entre 1 e 4, no máximo 4. Qualquer excesso é descartado.
  const seen = new Set();
  const accounts = [];
  for (const a of Array.isArray(d.accounts) ? d.accounts : []) {
    const id = Number(a && a.id);
    if (!Number.isInteger(id) || id < 1 || id > MAX_ACCOUNTS || seen.has(id)) continue;
    seen.add(id);
    const acc = Object.assign(defaultAccount(id), a, { id });
    for (const k of OLD_ACCOUNT_KEYS) delete acc[k];
    acc.enabled = acc.enabled !== false;
    acc.muted = acc.muted !== false;
    acc.nick = typeof acc.nick === 'string' ? acc.nick.slice(0, 32) : '';
    if (acc.zoom !== null && !(typeof acc.zoom === 'number' && acc.zoom >= 0.25 && acc.zoom <= 3)) acc.zoom = null;
    accounts.push(acc);
    if (accounts.length >= MAX_ACCOUNTS) break;
  }
  if (accounts.length === 0) accounts.push(defaultAccount(1));
  d.version = 3;
  accounts.sort((a, b) => a.id - b.id);
  d.accounts = accounts;
  if (!accounts.some((a) => a.id === d.activeId && a.enabled)) {
    const first = accounts.find((a) => a.enabled);
    d.activeId = first ? first.id : accounts[0].id;
  }
  return d;
}

function load() {
  file = path.join(app.getPath('userData'), 'config.json');
  try {
    data = sanitize(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    if (e.code !== 'ENOENT') {
      // Arquivo corrompido: guarda uma cópia e recomeça do padrão.
      try { fs.copyFileSync(file, file + '.corrompido-' + Date.now()); } catch (_) {}
    }
    data = sanitize(null);
  }
  return data;
}

function get() {
  return data;
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { saveNow(); } catch (e) { console.error('Falha ao salvar config:', e); }
  }, 400);
}

function account(id) {
  return data.accounts.find((a) => a.id === id);
}

module.exports = {
  MAX_ACCOUNTS, LAYOUTS, load, get, save, saveNow, account, defaultAccount, sanitize,
};
