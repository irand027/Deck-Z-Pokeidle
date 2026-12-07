'use strict';
// Ícone do Deck-Z desenhado em código: bola vermelha/branca com um "Z" dourado por cima.
// Sem dependências: devolve os pixels (BGRA) para o Electron (bandeja/janela) e para
// scripts/gerar-icone.js (ícone do instalador).

// Cor de um ponto em coordenadas normalizadas (centro 0,0; raio 1). null = transparente.
const DARK = [25, 25, 25];
const WHITE = [245, 245, 245];
const RED = [220, 40, 40];
const GOLD = [255, 204, 40];

const BUTTON = 0;      // raio do botão branco do meio (0: o Z cobre o centro)
const RING = 0.32;     // raio do aro escuro em volta do botão
const BAND = 0.11;     // meia-altura da faixa escura do meio
const Z = 0.50;        // meia-largura do Z (por cima da bola)
const T = 0.17;        // espessura dos traços do Z
const OUT = 0.075;      // contorno escuro do Z

// Z centrado, meia-largura h, traços de espessura t.
function inZ(x, y, h, t) {
  if (Math.abs(x) > h || Math.abs(y) > h) return false;
  if (y < -h + t || y > h - t) return true;               // traços de cima e de baixo
  // diagonal de (h, -h+t) até (-h, h-t)
  const k = (h - t) / h;                                  // inclinação (y = -k·x)
  const dist = Math.abs(y + k * x) / Math.hypot(1, k);
  return dist < t * 0.62;
}

function ballAt(x, y, d, edge) {
  if (d > 1 - edge) return DARK;                          // contorno
  if (d < BUTTON) return WHITE;                           // botão
  if (d < RING || Math.abs(y) < BAND) return DARK;        // aro + faixa
  return y < 0 ? RED : WHITE;
}

function colorAt(x, y, edge) {
  if (inZ(x, y, Z, T)) return GOLD;
  if (inZ(x, y, Z + OUT, T + 2 * OUT)) return DARK;       // contorno do Z (pode sair da bola)
  const d = Math.hypot(x, y);
  if (d > 1) return null;
  return ballAt(x, y, d, edge);
}

// Pixels BGRA de um ícone size×size, com suavização (4×4 amostras por pixel).
// premultiply: true para o Electron (nativeImage espera alfa pré-multiplicado).
function iconPixels(size, { premultiply = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const S = 4;
  const half = size / 2;
  const edge = Math.max(0.06, 1.8 / half);                // contorno visível até em 16 px
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const x = (px + (sx + 0.5) / S - half) / (half - 0.5);
          const y = (py + (sy + 0.5) / S - half) / (half - 0.5);
          const c = colorAt(x, y, edge);
          if (!c) continue;
          r += c[0]; g += c[1]; b += c[2]; a++;
        }
      }
      const i = (py * size + px) * 4;
      if (!a) continue;
      const alpha = a / (S * S);
      const m = premultiply ? alpha : 1;
      buf[i] = Math.round((b / a) * m); buf[i + 1] = Math.round((g / a) * m); buf[i + 2] = Math.round((r / a) * m);
      buf[i + 3] = Math.round(alpha * 255);
    }
  }
  return buf;
}

module.exports = { iconPixels };
