'use strict';
// Leitura e cliques pela interface do jogo (DOM).
// O código de página roda num "mundo isolado" (executeJavaScriptInIsolatedWorld):
// enxerga o mesmo DOM, mas o JavaScript do jogo não enxerga nada nosso.
// Cliques são enviados como eventos reais de mouse (sendInputEvent) no centro
// do elemento encontrado — exatamente como um clique do usuário.
// Nunca chamamos a API do jogo diretamente.

const ISOLATED_WORLD = 1077;

// ---------------------------------------------------------------
// Esta função é serializada e executada DENTRO da página.
// Precisa ser autocontida (não pode usar nada de fora).
// ---------------------------------------------------------------
function pageRun(op, strategies, opts) {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  };
  const textMatch = (el, st) => {
    const t = norm(el.innerText || el.textContent);
    const want = norm(st.text);
    if (st.match === 'contains') return t.toLowerCase().includes(want.toLowerCase());
    return t === want;
  };
  const find = (list) => {
    for (const st of list || []) {
      if (!st || (!st.css && !st.text)) continue;
      let cands;
      try {
        cands = Array.from(document.querySelectorAll(st.css || 'body *'));
      } catch (_) { continue; }
      if (st.text) {
        cands = cands.filter((el) => textMatch(el, st));
        // Prefere o elemento mais interno que bate com o texto.
        cands = cands.filter((el) => !cands.some((o) => o !== el && el.contains(o)));
      }
      const el = cands.find(visible);
      if (el) return { el, st };
    }
    return null;
  };

  if (op === 'outerHTML') return document.documentElement.outerHTML;
  if (op === 'probe') {
    return { visibility: document.visibilityState, url: location.href, title: document.title };
  }
  const hit = find(strategies);
  if (op === 'exists') return { ok: true, found: !!hit };
  if (!hit) return { ok: false, error: 'seletor não encontrado' };
  if (op === 'read') {
    const v = hit.st.attr ? hit.el.getAttribute(hit.st.attr) : norm(hit.el.innerText || hit.el.textContent);
    return { ok: true, value: v };
  }
  if (op === 'rect') {
    hit.el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = hit.el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return { ok: false, error: 'elemento sem tamanho' };
    return { ok: true, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }
  return { ok: false, error: 'operação desconhecida' };
}

function script(op, strategies, opts) {
  return `(${pageRun.toString()})(${JSON.stringify(op)}, ${JSON.stringify(strategies || [])}, ${JSON.stringify(opts || {})})`;
}

async function run(wc, op, strategies, opts) {
  if (!wc || wc.isDestroyed()) return { ok: false, error: 'painel fechado' };
  if (op !== 'outerHTML' && op !== 'probe' && (!Array.isArray(strategies) || strategies.length === 0)) {
    return { ok: false, error: 'seletor não configurado' };
  }
  try {
    return await wc.executeJavaScriptInIsolatedWorld(ISOLATED_WORLD, [{ code: script(op, strategies, opts) }]);
  } catch (e) {
    return { ok: false, error: 'falha ao executar: ' + (e && e.message) };
  }
}

const read = (wc, s) => run(wc, 'read', s);
const exists = (wc, s) => run(wc, 'exists', s);

// Clique "de verdade": acha o elemento, calcula o centro e envia
// mouseDown/mouseUp na posição (já multiplicada pelo zoom do painel).
async function click(wc, strategies) {
  const r = await run(wc, 'rect', strategies);
  if (!r || !r.ok) return r || { ok: false, error: 'sem resposta' };
  const z = wc.getZoomFactor();
  const x = Math.round(r.x * z);
  const y = Math.round(r.y * z);
  wc.sendInputEvent({ type: 'mouseMove', x, y });
  wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  return { ok: true };
}

module.exports = { run, read, exists, click, ISOLATED_WORLD };
