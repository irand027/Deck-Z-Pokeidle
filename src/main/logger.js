'use strict';
// Log em arquivo: uma linha por evento, separada por TAB:
// data/hora (America/Sao_Paulo) | conta | ação | resultado
// Arquivos em <userData>/logs/AAAA-MM-DD.log

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const TZ = 'America/Sao_Paulo';
let dir;

function stamp(d = new Date()) {
  // "2026-12-05 14:03:22" no fuso de São Paulo
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(d);
  return parts.replace('T', ' ');
}

function logDir() {
  if (!dir) {
    dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function clean(s) {
  return String(s ?? '').replace(/[\t\r\n]+/g, ' ').slice(0, 500);
}

function log(account, action, result) {
  const ts = stamp();
  const line = `${ts}\t${account ? 'conta' + account : '-'}\t${clean(action)}\t${clean(result)}\n`;
  try {
    fs.appendFileSync(path.join(logDir(), ts.slice(0, 10) + '.log'), line, 'utf8');
  } catch (e) {
    console.error('Falha ao gravar log:', e);
  }
  if (!app.isPackaged) process.stdout.write(line);
}

module.exports = { log, stamp, logDir, TZ };
