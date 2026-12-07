# Deck-Z-Pokeidle

App de desktop para Windows que abre até **4 contas** do jogo de navegador
[pokeidle.io](https://pokeidle.io/app) numa janela só, com pouca RAM, e mantém tudo aberto
sozinho: se o app cair, ele volta. Depois de instalado, ele aparece no Windows como
**PokeIdle Deck**.

> **Projeto de fã, não oficial.** Não tem relação com os criadores do pokeidle.io nem com a
> Nintendo, a Game Freak, a Creatures ou a The Pokémon Company. Use por sua conta e respeite os
> [Termos de Uso do jogo](#regras-do-pokeidleio-que-o-app-respeita).

**O que ele é:** um "navegador" leve, feito para o pokeidle.io, que mostra várias contas lado a
lado, em abas ou em tela cheia.

**O que ele não é:** um bot. O app **não joga por você**: não caça, não compra, não vende nem
clica em nada no jogo. A caça é do próprio jogo (Modo Economia, Ultra Economia, "Voltar à hunt"
etc.), configurada por você dentro dele. O único clique que o app faz é o **"Sair da conta"** do
jogo, quando você pede para trocar a conta de um espaço.

---

## O que ele faz

- **Até 4 contas**, cada uma com login próprio e separado, como 4 navegadores diferentes.
  O limite é fixo: é a regra do jogo.
- **Layouts:** 1 conta, 1×2, 2×2, **Foco** (uma grande e as outras em miniatura) e **Abas**
  (uma conta em tela cheia e uma aba para cada conta). **F11** põe o app em tela cheia.
- **Nenhuma conta fica parada por causa do layout:** as que não aparecem na tela continuam
  rodando, do mesmo tamanho, atrás da conta que você está vendo. Nem com o app na bandeja ou
  minimizado o ritmo das páginas é reduzido.
- **Reabre sozinho** se fechar por qualquer motivo que não seja você clicar em **Sair**: queda,
  processo encerrado à força ou o PC reiniciando.
- **Abre com o Windows.**
- **Watchdog:** se uma conta travar, cair ou ficar sem rede, ela é recarregada sozinha.
- **Pouca RAM:** recursos do Chromium que não servem aqui ficam desligados, os painéis abrem
  um de cada vez e o chat do jogo pode ser escondido.
- **Zoom automático**, para o jogo ficar sempre no layout largo, mesmo em painéis pequenos.
- **Avisos** quando uma conta é aberta em outro lugar ou quando a mesma conta está em dois
  espaços.

---

## Comece aqui: escolha o seu caminho

| Você quer… | Caminho |
|---|---|
| **Só jogar**: abrir as contas e pronto | [Caminho A: instalador](#caminho-a-só-jogar-instalador) (5 minutos, sem programar) |
| **Mexer no código**: mudar o app, criar automações suas | [Caminho B: código](#caminho-b-mexer-no-código) e o guia [docs/COMO-ESTENDER.md](docs/COMO-ESTENDER.md) |

### Caminho A: só jogar (instalador)

1. Abra **[Releases](https://github.com/irand027/Deck-Z-Pokeidle/releases)** e baixe
   `PokeIdle Deck Setup <versão>.exe`. Baixe **só de lá**: o autor nunca manda instalador por DM.
2. *(Recomendado)* Confira se o arquivo é o original. No PowerShell, na pasta do download:
   ```powershell
   Get-FileHash ".\PokeIdle Deck Setup 1.0.0.exe" -Algorithm SHA256
   ```
   O código tem de ser igual ao da página da versão. Se for diferente, não instale.
3. Abra o instalador. O Windows mostra um aviso azul (SmartScreen) porque o app não tem
   assinatura digital paga: clique em **Mais informações → Executar assim mesmo**.
4. Abra o **PokeIdle Deck**, clique em **+ Conta** e faça o login. Veja
   [Primeiro uso](#primeiro-uso-login).

Pronto: o app abre com o Windows e se reabre sozinho se fechar. Mais detalhes em
[SECURITY.md](SECURITY.md).

### Caminho B: mexer no código

Requisitos: **Windows 10 ou 11**, **[Node.js](https://nodejs.org) 22.12 ou mais novo** (confira
com `node --version`) e **[Git](https://git-scm.com)**.

```powershell
git clone https://github.com/irand027/Deck-Z-Pokeidle.git
cd Deck-Z-Pokeidle
npm install
npm start
```

- **Atalho** na Área de Trabalho e no menu Iniciar: `npm run atalho`. Se você mudar a pasta de
  lugar, rode de novo.
- **Depois de mudar o código:** bandeja → **Reiniciar deck**. Mudanças só em `src/ui/` aplicam
  com **Recarregar só a interface**, sem parar as contas.
- **Criar automações ou mudar o comportamento:** o guia
  **[docs/COMO-ESTENDER.md](docs/COMO-ESTENDER.md)** mostra onde fica cada coisa, como ler e
  clicar na tela do jogo e as regras que o jogo exige.
- **Gerar o seu próprio instalador:** `npm run release`. Ele gera
  `dist\PokeIdle Deck Setup <versão>.exe` e `dist\SHA256SUMS.txt`, mostra o código para colar na
  página da versão e se recusa a rodar se houver mudanças sem commit.
- **Não rode a versão do código e o instalador no mesmo PC:** os dois usam a mesma pasta de dados.

---

## Primeiro uso: login

1. Clique em **+ Conta** (até 4).
2. Faça o login **dentro do painel**, como num navegador. Se aparecer a verificação da
   Cloudflare, é só resolver normalmente.
3. O login fica salvo. Cada espaço (`conta1` … `conta4`) tem cookies e armazenamento
   próprios. O app **nunca** vê nem guarda a sua senha.

**Cada conta precisa de um login diferente** (outro Google, Discord ou e-mail). O mesmo login
em dois espaços abre a mesma conta duas vezes, e o jogo derruba uma delas. O app avisa quando
isso acontece.

- **+ Conta** usa primeiro um espaço nunca usado. Se só sobrar um espaço já usado, ele
  **pergunta**:
  - **Abrir limpo** apaga só os dados daquele espaço e mostra a tela de login (para colocar uma
    conta nova);
  - **Abrir com o login salvo** reabre a conta que estava lá.
- **✕** fecha o espaço, mas o login continua salvo nele.
- **⇄ Trocar conta** sai da conta pelo próprio jogo e esquece só o Google/Discord daquele
  espaço, para você entrar com outra conta.
- **"Conta aberta em outro lugar"**: o app só avisa. Ele nunca clica em "Jogar" sozinho, porque
  isso derrubaria a conta no outro aparelho.
- **Login com Google:** funciona dentro do painel, inclusive pelo caminho "Tentar outro jeito"
  (chave de acesso ou código no celular). Se ao final aparecer a tela do jogo ainda sem login,
  clique em **⟳**: a sessão do Google já fica salva naquele espaço.
  Às vezes o Google bloqueia login em apps ("Este navegador ou app pode não ser seguro"). O app
  não tenta contornar isso; nesse caso, use Discord ou e-mail.
- Links que não são do jogo nem das telas de login abrem no seu navegador padrão.

---

## Layouts e atalhos

| Atalho | Ação |
|---|---|
| `Ctrl+1` … `Ctrl+4` | mostra a conta 1…4 (na grade 2×2, muda para **Foco**) |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | próxima / anterior conta |
| `Ctrl+0` | volta para a grade (a última usada: 1×2 ou 2×2) |
| `F11` | tela cheia |
| `Ctrl+Shift+R` | recarrega a conta ativa |
| `Ctrl+Shift+D` | debug: salva o HTML e uma captura da conta ativa |

- **Abas** e **1×2** (com 3 ou mais contas) mostram uma barra de abas, com o estado e a RAM de
  cada conta. Clicar numa aba troca a conta (ou o par) que aparece.
- **Barra de cada conta:** nick, estado, RAM (passe o mouse para ver a CPU), zoom (`−` `+`
  e `A` para automático), som, recarregar, debug `⧉`, trocar conta `⇄` e fechar `✕`.
- **Zoom automático (A):** abaixo de ~1281 px de largura o pokeidle.io muda para o layout
  estreito. No modo automático o app ajusta o zoom para manter o layout largo.

### Bandeja (ícone da bola com Z)

- **Mostrar / Esconder** o deck. Na bandeja as contas continuam rodando.
- **Esconder o chat do jogo**: só visual, economiza RAM e vale para todas as contas.
- **Reabrir sozinho se fechar**, **Iniciar com o Windows** e **Ao iniciar com o Windows, abrir
  na bandeja**.
- **Aceleração de hardware (GPU)**: desligar economiza RAM. O app reinicia ao mudar.
- **Recarregar só a interface**: atualiza as barras e abas sem mexer nas contas.
- **Reiniciar deck**: necessário para aplicar uma atualização do código.
- **Sair**: pede confirmação. Depois de sair, o app não reabre sozinho até você abri-lo de novo.

Fechar a janela no **X** só esconde o app na bandeja.

---

## Como ele se mantém aberto

- **Reabrir sozinho:** uma tarefa do Agendador de Tarefas do Windows,
  **"PokeIdle Deck (manter aberto)"**, criada pelo próprio app, confere a cada 2 minutos se ele
  está aberto e o abre se não estiver.
  - Não gasta RAM enquanto espera.
  - Roda só com você logado no Windows e também na bateria.
  - Quando reabre, o app aparece sem roubar o foco, para não atrapalhar um jogo em tela cheia.
  - Desliga pela bandeja; a tarefa é removida junto.
- **Iniciar com o Windows:** uma entrada em `HKCU\...\CurrentVersion\Run`, só para o seu usuário.
- **Watchdog por conta:** recarrega com espera crescente (5 s, 10 s, 20 s… até 5 min).
  Depois de 3 min estável, a espera volta ao início.
- **Erros:** um erro inesperado vai para o log e não fecha o app. Se a interface do deck cair, só
  ela recarrega.
- **Log:** registra o motivo de cada encerramento e avisa quando a sessão anterior fechou sem
  encerrar direito, com a hora do último sinal de vida.

---

## Arquivos

Tudo fica em `%APPDATA%\PokeIdle Deck\`:

- `config.json` com layout, contas, zoom, som e opções. Dá para editar com o app fechado.
- `logs\AAAA-MM-DD.log` com data, conta, ação e resultado, no fuso de São Paulo.
- `Partitions\contaN\` com os dados de login de cada espaço.

**Privacidade:** os logs, os arquivos de debug e a pasta `Partitions` têm dados das suas contas.
Não publique nem compartilhe esses arquivos. As pastas `debug/` e `dist/` já ficam fora do git.

---

## Quando o jogo mudar (para quem for mexer no código)

O app lê só algumas coisas da tela do jogo: o nick, se a conta está logada, o aviso de "conta
aberta em outro lugar" e o botão "Sair da conta". **Todos** os seletores ficam em
[`src/game/selectors.js`](src/game/selectors.js), mapeados na versão 1.523.3 do jogo.

Se algo parar de funcionar depois de uma atualização do pokeidle.io:

1. Abra a tela em questão e aperte `Ctrl+Shift+D` (ou `⧉` na barra da conta).
2. O app salva `debug\contaN-<data>.html` e um `.png` na pasta do projeto (no app instalado, em
   `%APPDATA%\PokeIdle Deck\debug\`).
3. Procure o elemento no HTML e atualize o seletor em `selectors.js`.

Estrutura:

```
src/main/      processo principal (janela, contas, layouts, watchdog, manter aberto, log)
src/preload/   pontes mínimas e seguras entre as páginas e o app
src/ui/        interface do deck (barras, abas, botões)
src/game/      seletores do jogo e leitura da tela
scripts/       criação do atalho
```

---

## Segurança

- **Só baixe de <https://github.com/irand027/Deck-Z-Pokeidle>.** O autor nunca manda instalador
  nem "versão nova" por DM. Se alguém mandar, é golpe.
- As páginas do jogo rodam isoladas (`contextIsolation`, `sandbox`, sem `nodeIntegration`), e a
  navegação fica presa ao pokeidle.io, à Cloudflare e às telas de login. Downloads e permissões
  (câmera, microfone etc.) são bloqueados.
- O instalador vem com as proteções ("fuses") do Electron ligadas: não roda outros scripts, não
  aceita depuração e criptografa os cookies com a sua conta do Windows.
- O código público não expõe nenhuma conta: os logins ficam só no seu PC.
- Achou uma falha? Avise em particular, pela aba **Security → Report a vulnerability**, e não
  numa issue pública. Veja [SECURITY.md](SECURITY.md).

---

## Contribuições e suporte

O projeto é publicado como está, **sem suporte**. Quer mudar alguma coisa? Faça um **fork** e
adapte para você; a licença permite. Issues com bugs claros, com passos para reproduzir e
trechos do log **sem dados pessoais**, são bem-vindas, mas sem garantia de resposta.

Se você adicionar automações no seu fork, comece pelo guia
[docs/COMO-ESTENDER.md](docs/COMO-ESTENDER.md) e siga as regras do jogo abaixo. A responsabilidade
pela sua conta é sua.

---

## Regras do pokeidle.io que o app respeita

1. **Máximo de 4 contas por pessoa**, somando aparelhos e redes (o jogo detecta por IP/rede e por
   um identificador no navegador). O app trava em 4. **Atenção:** uma conta aberta ao mesmo
   tempo no navegador ou no celular **também conta**. Não abra uma 5ª em outro lugar.
2. **Automação** só é permitida sem explorar bugs, sem burlar limites (contas, rede, travas e
   retenções do Mercado) e sem sobrecarregar o servidor. Este app **não tem automações**.
3. **Proibido VPN, VPS, proxy** ou qualquer coisa que mascare o IP. O app não tem proxy nem
   versão para servidor; roda só no seu PC.
4. **Negociar entre as suas contas só pelo Mercado da Comunidade.** O app nunca move itens ou
   ouro entre contas.
5. O app não vende, não sacrifica, não oferenda nem descarta pokémon, e não mexe em RMT, Gemas,
   saques, PvP, lives ou criação de conta.

## Agradecimentos

Feito por **Zerokrast**, jogador de pokeidle.io. Obrigado a todo mundo que testar, der ideias ou
fizer um fork para adaptar ao seu jeito.

Se o app te ajudou e você quiser apoiar, é só mandar **Coin** no jogo para a conta
**zerokrast**, pelos meios do próprio jogo e dentro das regras dele. Não é obrigatório, e o app
continua livre e gratuito.

## Licença

[MIT](LICENSE). Pokémon e os nomes relacionados pertencem aos seus donos. pokeidle.io pertence
aos criadores do jogo.
