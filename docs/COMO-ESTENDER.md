# Como estender o Deck-Z-Pokeidle

Guia para quem fez um fork e quer mudar o app, por exemplo para criar automações suas.
O app original **não tem automações**: o que você criar no seu fork é responsabilidade sua,
e precisa seguir as [regras do jogo](#regras-que-qualquer-automação-precisa-seguir).

## 1. Rodar e testar

```powershell
npm install
npm start
```

- Mudou algo em `src/main/` ou `src/game/`? Bandeja → **Reiniciar deck**.
- Mudou só `src/ui/`? Bandeja → **Recarregar só a interface**: as contas não param.
- Tudo o que o app faz vai para o log, em `%APPDATA%\PokeIdle Deck\logs\AAAA-MM-DD.log`.

## 2. Onde fica cada coisa

| Arquivo | O que faz |
|---|---|
| `src/main/main.js` | Começo do app: janela, bandeja, atalhos de teclado, comunicação com a interface. |
| `src/main/deck.js` | O "cérebro": contas abertas, layouts, comandos (+ Conta, ⇄, zoom…), leitura do nick. **É aqui que você liga uma automação nova.** |
| `src/main/accounts.js` | Um painel por conta (`Panel`): carrega o jogo, recarrega, esconde o chat. |
| `src/main/watchdog.js` | Recarrega um painel que travou, caiu ou ficou sem rede. |
| `src/main/keepalive.js` | Tarefa do Windows que reabre o app se ele fechar. |
| `src/main/config.js` | `config.json`: opções e contas. |
| `src/main/logger.js` | `logger.log(conta, ação, resultado)`: grava no log. |
| `src/game/selectors.js` | **Todos** os seletores CSS do jogo. |
| `src/game/dom-actions.js` | Ler e clicar na tela do jogo: `exists`, `read`, `click`. |
| `src/ui/` | Interface do deck (HTML, CSS e JS). |

## 3. Ler e clicar na tela do jogo

Tudo passa por `src/game/dom-actions.js`, que roda num "mundo isolado" da página: o seu código
vê a tela do jogo, mas o jogo não vê o seu código.

```js
const dom = require('../game/dom-actions');

const wc = panel.wc();                              // a página do jogo daquela conta (ou null)
await dom.exists(wc, [{ css: '#desistir-combate' }]); // → { ok: true, found: true/false }
await dom.read(wc, [{ css: '#tr-nick' }]);            // → { ok: true, value: 'texto' }
await dom.read(wc, [{ css: '.x', attr: 'title' }]);   // lê um atributo em vez do texto
await dom.click(wc, [{ css: '#btn-sair' }]);          // clique "de mouse" no centro do elemento
```

Cada seletor é uma **lista de tentativas**, testadas em ordem. A primeira que achar um elemento
**visível** vence. Veja os formatos aceitos no topo de `src/game/selectors.js`. Ponha os seus
seletores lá, e não espalhados pelo código: quando o jogo mudar, é só esse arquivo que você
atualiza.

**Como achar um seletor:** abra a tela no app e aperte `Ctrl+Shift+D` (ou `⧉` na barra da conta).
O app salva o HTML e uma captura em `debug\`. Procure o elemento no HTML e prefira `id`, `title`,
`aria-label` e `data-*` a classes que parecem geradas automaticamente.

> Os arquivos de `debug\` têm o seu nick e dados da conta. Não publique; a pasta já fica fora do git.

## 4. Exemplo: uma automação que só lê e avisa

Crie `src/main/minhas/aviso-hunt.js`:

```js
'use strict';
// Exemplo: avisa quando uma conta fica fora da hunt por 3 verificações seguidas.
// Só LÊ a tela. Não clica em nada.

const dom = require('../../game/dom-actions');
const logger = require('../logger');

const CACANDO = [
  { css: '#desistir-combate' },                     // cena normal
  { css: '#eco-desistir' },                         // Modo Economia
  { css: '#ultra[aria-hidden="false"]:has(.ultra-luz[data-estado="cacando"]) .ultra-caixa' }, // Ultra
];
const foraDaHunt = new Map(); // id da conta → verificações seguidas fora da hunt

function start({ allPanels, notify }) {
  const verificar = async () => {
    for (const p of allPanels()) {
      const wc = p.wc();
      if (!wc || p.status !== 'ok') continue;
      const r = await dom.exists(wc, CACANDO);
      if (!r.ok) continue;
      const n = r.found ? 0 : (foraDaHunt.get(p.id) || 0) + 1;
      foraDaHunt.set(p.id, n);
      if (n === 3) {
        logger.log(p.id, 'aviso hunt', 'fora da hunt há ~3 min');
        notify(`Conta ${p.id} está fora da hunt.`, 'warn', p.id);
      }
    }
  };
  // ~1 min + até 20 s aleatórios entre as verificações.
  const loop = () => setTimeout(() => verificar().finally(loop), 60_000 + Math.random() * 20_000);
  loop();
}

module.exports = { start };
```

E ligue no fim de `init()` em `src/main/deck.js`:

```js
require('./minhas/aviso-hunt').start({ allPanels, notify });
```

## 5. Se a sua automação for clicar

Clicar é uma ação no jogo. Siga as regras abaixo e ponha **travas** no código. Um modelo:

```js
// Trava por conta: intervalo mínimo + variação aleatória + teto por hora.
const MIN_INTERVALO_MS = 20_000;
const VARIACAO_MS = 20_000;
const TETO_POR_HORA = 30;
const historico = new Map(); // id da conta → horários dos cliques

function podeClicar(id) {
  const agora = Date.now();
  const h = (historico.get(id) || []).filter((t) => agora - t < 3_600_000);
  historico.set(id, h);
  if (h.length >= TETO_POR_HORA) return false;
  const ultimo = h[h.length - 1] || 0;
  return agora - ultimo >= MIN_INTERVALO_MS + Math.random() * VARIACAO_MS;
}

async function clicarComTrava(panel, seletor, rotulo) {
  if (!podeClicar(panel.id)) return { ok: false, motivo: 'trava' };
  const wc = panel.wc();
  if (!wc || wc.isFocused()) return { ok: false, motivo: 'você está usando este painel' };
  historico.get(panel.id).push(Date.now());
  const r = await dom.click(wc, seletor);
  logger.log(panel.id, rotulo, r.ok ? 'ok' : 'falhou: ' + r.error);
  return r;
}
```

Boas práticas:

- **Se algo não fizer sentido, pare.** Seletor não encontrado ou valor estranho? Desligue a
  automação e avise; não tente de novo às cegas.
- **Confira antes e depois** de qualquer ação importante (por exemplo, o saldo antes de comprar).
- **Não aja no painel que você está usando** (`wc.isFocused()`).
- **Registre tudo** com `logger.log`.
- **Tenha um jeito fácil de desligar**, como um atalho ou um item na bandeja.

## 6. Regras que qualquer automação precisa seguir

Resumo dos Termos de Uso do pokeidle.io. Quebrar essas regras pode banir as suas contas.

1. **No máximo 4 contas por pessoa**, somando aparelhos e redes. O app trava em 4; não mude isso.
2. **Automação só sem explorar bugs, sem burlar limites** (contas, rede, travas e retenções do
   Mercado) **e sem sobrecarregar o servidor.** Use a interface (ler e clicar), nunca chame a API
   do jogo direto, e respeite intervalo, variação e teto por hora.
3. **Proibido VPN, VPS, proxy** ou qualquer coisa que mascare o IP. Nada de proxy por conta nem de
   rodar o app num servidor.
4. **Negociar entre as suas contas só pelo Mercado da Comunidade.** Nenhuma automação deve mover
   itens ou ouro entre contas.
5. **Não automatize** venda, sacrifício, oferenda ou descarte de pokémon, nem RMT, Gemas, saques,
   PvP, lives ou criação de conta.

## 7. Gerar e distribuir o seu instalador

```powershell
npm run release
```

Gera `dist\PokeIdle Deck Setup <versão>.exe` e `dist\SHA256SUMS.txt` e mostra o código SHA-256.
Se for distribuir, publique os dois no **Releases** do **seu** fork e deixe claro que é uma versão
modificada. Mude também o `productName` e o `appId` no `package.json`, para não se misturar com o
app original no PC de quem instalar.
