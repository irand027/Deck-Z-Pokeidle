# Segurança

## Baixe só do repositório oficial

O único lugar oficial do Deck-Z-Pokeidle é **<https://github.com/irand027/Deck-Z-Pokeidle>**.
O instalador é publicado só em **Releases**, nesse repositório.

- Eu **nunca** mando instalador, "versão nova" ou "patch" por DM, Discord, WhatsApp ou e-mail.
  Se alguém mandar, é golpe.
- Antes de instalar, confira o código de verificação (abaixo).

## Como conferir o instalador (SHA-256)

Cada versão em Releases traz o código SHA-256 do instalador no texto da versão e no arquivo
`SHA256SUMS.txt`. No PowerShell, na pasta onde você baixou:

```powershell
Get-FileHash ".\PokeIdle.Deck.Setup.1.0.0.exe" -Algorithm SHA256
```

O código que aparecer precisa ser **igual** ao publicado na página da versão. Se for diferente,
o arquivo foi alterado: **não instale**.

O instalador não tem assinatura digital paga, então o Windows mostra o aviso do SmartScreen
("Mais informações → Executar assim mesmo"). É por isso que a conferência do SHA-256 importa.

## Como avisar sobre uma falha

Achou uma falha de segurança? **Não abra uma issue pública.** Use a aba **Security → Report a
vulnerability** do repositório, que manda a mensagem só para o autor. Conte o que acontece, como
reproduzir e qual versão você usa. **Não inclua** senhas, logs com nicks nem arquivos de debug.

## O que o app faz para se proteger

- As páginas do jogo rodam isoladas (`contextIsolation`, `sandbox`, sem `nodeIntegration`). O
  preload delas não expõe nada à página.
- A navegação fica presa ao pokeidle.io, à Cloudflare e às telas de login (Google/Discord).
  Outros links abrem no seu navegador. Downloads, câmera, microfone e localização são bloqueados.
- O app nunca vê nem guarda a sua senha. O login fica só no seu PC, em
  `%APPDATA%\PokeIdle Deck\Partitions`.
- O instalador vem com as proteções ("fuses") do Electron ligadas: o executável não pode ser
  usado para rodar outros scripts (`RunAsNode` e `NODE_OPTIONS` desligados), não aceita conexão
  de depuração (`--inspect` desligado), só carrega o código empacotado e criptografa os cookies
  salvos com a sua conta do Windows.

## O que fica com você

- Ligue a **verificação em duas etapas** no Google, no Discord e no e-mail das contas do jogo.
- Proteja o seu Windows: senha, antivírus e atualizações em dia. Quem tiver acesso ao seu PC
  consegue copiar a pasta de logins, como em qualquer navegador.
- Nunca compartilhe os logs, os arquivos de debug nem a pasta `%APPDATA%\PokeIdle Deck`.
- Não use ao mesmo tempo o instalador e a versão do código (`npm start`) no mesmo PC: os dois
  usam a mesma pasta de dados, e os cookies criptografados pelo instalador não abrem na versão do
  código (seria preciso logar de novo).
