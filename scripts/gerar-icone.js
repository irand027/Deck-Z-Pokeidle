'use strict';
// Gera, a partir de src/main/icon.js:
// - build/icon.png (512×512): o electron-builder usa para o .exe, o instalador e os atalhos;
// - build/icon.ico (16 a 256): barra de tarefas e atalho no modo código (npm start).
// Uso: node scripts/gerar-icone.js            (gera os dois)
//      node scripts/gerar-icone.js saida.png 64   (só um PNG, para conferir)

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { iconPixels } = require('../src/main/icon');

function png(size, bgra) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // sem filtro
    for (let x = 0; x < size; x++) {
      const s = (y * size + x) * 4;
      const d = y * (size * 4 + 1) + 1 + x * 4;
      raw[d] = bgra[s + 2]; raw[d + 1] = bgra[s + 1]; raw[d + 2] = bgra[s]; raw[d + 3] = bgra[s + 3];
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ICO com as imagens em PNG dentro (aceito pelo Windows Vista em diante).
function ico(sizes) {
  const imgs = sizes.map((n) => png(n, iconPixels(n)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  sizes.forEach((n, k) => {
    const e = 6 + 16 * k;
    head[e] = n >= 256 ? 0 : n; head[e + 1] = n >= 256 ? 0 : n;
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(imgs[k].length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += imgs[k].length;
  });
  return Buffer.concat([head, ...imgs]);
}

if (process.argv[2]) {
  const out = path.resolve(process.argv[2]);
  const size = Number(process.argv[3]) || 512;
  fs.writeFileSync(out, png(size, iconPixels(size)));
  console.log(`ícone salvo em ${out} (${size}×${size})`);
} else {
  const dir = path.join(__dirname, '..', 'build');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'icon.png'), png(512, iconPixels(512)));
  fs.writeFileSync(path.join(dir, 'icon.ico'), ico([16, 20, 24, 32, 40, 48, 64, 128, 256]));
  console.log(`ícones salvos em ${dir} (icon.png e icon.ico)`);
}
