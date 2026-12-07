'use strict';
// =====================================================================
//  TODOS os seletores do jogo ficam aqui. Quando o pokeidle.io mudar,
//  é só este arquivo que precisa ser atualizado.
// =====================================================================
//
// Cada entrada é uma LISTA de estratégias, testadas em ordem.
// A primeira que encontrar um elemento visível vence.
// Formatos aceitos em cada estratégia:
//   { css: 'seletor CSS' }                       → primeiro elemento visível
//   { text: 'Texto visível' }                    → elemento cujo texto (aparado) é igual
//   { text: 'trecho', match: 'contains' }        → texto contém o trecho (sem diferenciar maiúsculas)
//   { css: 'button', text: 'Comprar' }           → combina os dois
//   { css: '...', attr: 'title' }                → (leitura) devolve o atributo em vez do texto
// Prefira texto visível e atributos estáveis (aria-label, title, data-*),
// e evite classes geradas automaticamente (ex.: "css-1x9ab").
//
// Se uma entrada estiver vazia ([]) ou nenhuma estratégia achar nada,
// a função que depende dela NÃO clica às cegas: devolve erro e avisa.
//
// O deck só LÊ a tela do jogo (nick, aviso de sessão) e só clica em um caso:
// o ⇄ Trocar conta, que usa o "Sair da conta" do próprio jogo.
// Para atualizar um seletor, gere um debug (Ctrl+Shift+D) e confira o HTML.
// Mapeado na versão 1.523.3 do jogo.

module.exports = {
  // Nick do jogador no painel do treinador (só leitura).
  nick: [{ css: '#tr-nick' }],

  // Conta logada = painel do treinador visível (só presença).
  // No MODO ULTRA ECONOMIA do jogo o resto da tela some; o Ultra só aparece com a conta logada.
  loggedIn: [{ css: '#p-treinador #tr-nick' }, { css: '#ultra[aria-hidden="false"] .ultra-caixa' }],

  // Botão "Sair da conta" do jogo (usado pelo ⇄ Trocar conta).
  logout: [{ css: '#btn-sair' }, { css: 'button[aria-label="Sair da conta"]' }],
  // Diálogo genérico de confirmação do jogo.
  confirmDialog: {
    title: [{ css: '#confirmar #confirmar-titulo' }],
    yes: [{ css: '#confirmar #confirmar-sim' }],
  },

  // "Conta aberta em outro lugar" (só presença). NUNCA clicamos em "Jogar" aqui:
  // isso tomaria a sessão de outro aparelho; o app só avisa.
  sessionTaken: [{ css: '#sessao-tomada .modal-caixa' }],

  // Tela/aviso de desconexão do jogo (só presença): o watchdog recarrega o painel.
  // Vazio = não detecta (a tela de desconexão ainda não foi mapeada).
  disconnected: [],
};

