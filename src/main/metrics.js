'use strict';
// RAM usada por painel: casa o PID do processo de cada webContents
// com app.getAppMetrics(). workingSetSize vem em KB.

const { app } = require('electron');

function collect(panels) {
  const metrics = app.getAppMetrics();
  const byPid = new Map(metrics.map((m) => [m.pid, m]));
  const out = { accounts: {}, totalMB: 0 };
  for (const m of metrics) out.totalMB += (m.memory?.workingSetSize || 0) / 1024;
  out.totalMB = Math.round(out.totalMB);
  for (const p of panels) {
    const wc = p.wc();
    if (!wc) { out.accounts[p.id] = null; continue; }
    const m = byPid.get(wc.getOSProcessId());
    out.accounts[p.id] = m
      ? { mb: Math.round((m.memory?.workingSetSize || 0) / 1024), cpu: Math.round(m.cpu?.percentCPUUsage || 0) }
      : null;
  }
  return out;
}

module.exports = { collect };
