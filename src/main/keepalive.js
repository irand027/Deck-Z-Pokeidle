'use strict';
// "Manter o deck aberto": se o deck fechar por qualquer motivo que NÃO seja você
// clicar em "Sair" (queda, processo encerrado à força, travamento do Windows etc.),
// uma tarefa do Agendador de Tarefas do Windows o reabre em até 2 minutos.
//
// Como funciona:
// - a tarefa "PokeIdle Deck (manter aberto)" roda a cada 2 min, só com você logado no
//   Windows, e abre o deck com --keepalive;
// - se o deck já estiver aberto, essa segunda cópia sai na hora (trava de instância única)
//   e o deck aberto ignora o aviso — nenhuma janela pisca;
// - se você clicou em "Sair", fica gravado em sair-pelo-usuario.flag e a tarefa não reabre
//   até você abrir o deck de novo (pelo atalho ou com o Windows);
// - rodando.flag existe enquanto o deck está aberto: se ele sobrar no início seguinte,
//   o deck anterior caiu sem encerrar direito, e isso vai para o log.
// Gasta zero RAM enquanto espera (é o próprio Windows que agenda).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { app } = require('electron');
const config = require('./config');
const logger = require('./logger');

const FLAG = '--keepalive';
const TASK = 'PokeIdle Deck (manter aberto)';
const EVERY_MIN = 2;

const file = (name) => path.join(app.getPath('userData'), name);
const QUIT_FLAG = () => file('sair-pelo-usuario.flag');
const RUN_FLAG = () => file('rodando.flag');

function launchedByKeepAlive(argv = process.argv) {
  return argv.includes(FLAG);
}

// Chamado bem no começo. Devolve false se esta cópia deve sair sem abrir nada.
// Também diz se o deck anterior caiu.
function onStart() {
  const byTask = launchedByKeepAlive();
  if (byTask && fs.existsSync(QUIT_FLAG())) return { run: false };
  if (!byTask) { try { fs.rmSync(QUIT_FLAG(), { force: true }); } catch (_) {} }
  let crashedAt = null;
  try {
    if (fs.existsSync(RUN_FLAG())) crashedAt = fs.readFileSync(RUN_FLAG(), 'utf8').trim() || '?';
  } catch (_) {}
  try { fs.writeFileSync(RUN_FLAG(), new Date().toISOString()); } catch (_) {}
  return { run: true, byTask, crashedAt };
}

// Atualiza o "último sinal de vida" (para saber mais ou menos quando caiu).
function heartbeat() {
  try { fs.writeFileSync(RUN_FLAG(), new Date().toISOString()); } catch (_) {}
}

// Encerramento limpo. userQuit = você clicou em "Sair" (não reabrir sozinho).
function onQuit(userQuit) {
  try { fs.rmSync(RUN_FLAG(), { force: true }); } catch (_) {}
  if (userQuit) { try { fs.writeFileSync(QUIT_FLAG(), new Date().toISOString()); } catch (_) {} }
}

function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function taskXml() {
  const args = [...(app.isPackaged ? [] : [`"${app.getAppPath()}"`]), FLAG].join(' ');
  const start = new Date(Date.now() + 60_000);
  const pad = (n) => String(n).padStart(2, '0');
  const local = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}T${pad(start.getHours())}:${pad(start.getMinutes())}:00`;
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Reabre o PokeIdle Deck se ele fechar sem você clicar em Sair. Criada pelo próprio deck; desligue pela bandeja do deck.</Description></RegistrationInfo>
  <Triggers>
    <TimeTrigger>
      <StartBoundary>${local}</StartBoundary>
      <Enabled>true</Enabled>
      <Repetition><Interval>PT${EVERY_MIN}M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>false</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec><Command>${xmlEscape(process.execPath)}</Command><Arguments>${xmlEscape(args)}</Arguments></Exec>
  </Actions>
</Task>
`;
}

function schtasks(args) {
  return new Promise((resolve) => {
    execFile('schtasks.exe', args, { windowsHide: true, timeout: 20_000 }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: String(stdout || stderr || (err && err.message) || '').trim() });
    });
  });
}

// Cria/atualiza ou remove a tarefa conforme a configuração.
async function apply() {
  if (process.platform !== 'win32') return;
  if (config.get().keepAlive) {
    const tmp = path.join(os.tmpdir(), `pokeidle-keepalive-${process.pid}.xml`);
    try {
      fs.writeFileSync(tmp, '﻿' + taskXml(), 'utf16le');
      const r = await schtasks(['/create', '/tn', TASK, '/xml', tmp, '/f']);
      logger.log(null, 'manter aberto', r.ok ? `tarefa do Windows ativa (verifica a cada ${EVERY_MIN} min)` : 'falhou ao criar a tarefa: ' + r.out);
    } finally {
      try { fs.rmSync(tmp, { force: true }); } catch (_) {}
    }
  } else {
    const r = await schtasks(['/delete', '/tn', TASK, '/f']);
    if (r.ok) logger.log(null, 'manter aberto', 'tarefa do Windows removida');
  }
}

function set(enabled) {
  config.get().keepAlive = !!enabled;
  config.saveNow();
  return apply();
}

module.exports = { FLAG, launchedByKeepAlive, onStart, onQuit, heartbeat, apply, set };
