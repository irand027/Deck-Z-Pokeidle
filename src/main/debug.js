'use strict';
// Modo debug: salva o outerHTML (documento principal + iframes do mesmo painel)
// e um screenshot do painel focado em ./debug/contaN-<data>.html/.png
// Esses arquivos servem para escrever os seletores em src/game/selectors.js.
// ATENÇÃO: podem conter seu nick e dados da conta. Não publique.

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const dom = require('../game/dom-actions');
const logger = require('./logger');

function debugDir() {
  // Em desenvolvimento: ./debug na pasta do projeto. Instalado: <userData>/debug.
  const base = app.isPackaged ? app.getPath('userData') : app.getAppPath();
  const dir = path.join(base, 'debug');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function fileStamp() {
  return logger.stamp().replace(' ', '_').replace(/:/g, '-');
}

async function dump(panel) {
  const wc = panel.wc();
  if (!wc) throw new Error('o painel está descarregado');
  const dir = debugDir();
  const base = path.join(dir, `conta${panel.id}-${fileStamp()}`);

  const html = await dom.run(wc, 'outerHTML');
  if (typeof html !== 'string') throw new Error((html && html.error) || 'não consegui ler o HTML');

  // Iframes (ex.: Turnstile, modais em frame): salva cada um separado no mesmo arquivo.
  let frames = '';
  try {
    for (const f of wc.mainFrame.framesInSubtree) {
      if (f === wc.mainFrame) continue;
      let inner = '';
      try { inner = await f.executeJavaScript('document.documentElement.outerHTML'); } catch (e) { inner = `<!-- não acessível: ${e.message} -->`; }
      frames += `\n<!-- ===== IFRAME ${f.url} ===== -->\n${inner}\n`;
    }
  } catch (_) { /* sem iframes */ }

  const header = `<!-- PokeIdle Deck debug | conta ${panel.id} | ${logger.stamp()} | ${wc.getURL()} | zoom ${wc.getZoomFactor().toFixed(2)} -->\n`;
  fs.writeFileSync(base + '.html', header + html + frames, 'utf8');

  const img = await wc.capturePage();
  fs.writeFileSync(base + '.png', img.toPNG());

  logger.log(panel.id, 'debug', `salvo ${path.basename(base)}.html/.png`);
  return base;
}

module.exports = { dump, debugDir };
