// O que a página da web muda no index.html do módulo (01/12/2026): o seletor de três níveis da anonimização (Leve,
// Rigorosa, Profunda; niveis.js) no lugar da chave simples/profunda, os textos de ajuda e o niveis.js. Cada par é
// [trecho do módulo, trecho da web]; o montar.mjs para se algum trecho não for achado (o index.html do módulo mudou).
export default [
 [
  "        <span class=\"anon-modo\">\n          <label class=\"chave\" title=\"Ligada: anonimização profunda (o padrão). Desligada: anonimização simples.\">\n            <input type=\"checkbox\" id=\"op_profundo\" role=\"switch\" checked><span class=\"trilho\" aria-hidden=\"true\"></span>\n            <span id=\"modo_rotulo\">Anonimização profunda</span>\n          </label>\n          <button type=\"button\" id=\"bt_modo_info\" class=\"info\" aria-label=\"O que muda entre a anonimização simples e a profunda\" aria-expanded=\"false\" aria-controls=\"modo_info\">i</button>\n",
  "        <span class=\"anon-modo\">\n          <span hidden><input type=\"checkbox\" id=\"op_profundo\" checked><span id=\"modo_rotulo\"></span></span>\n          <span id=\"nivel_anon\" class=\"niveis\" role=\"radiogroup\" aria-label=\"Nível da anonimização\">\n            <button type=\"button\" role=\"radio\" data-nivel=\"leve\" title=\"Leve: só as regras (nomes, documentos, endereços, telefones, e-mails, placas)\">Leve</button>\n            <button type=\"button\" role=\"radio\" data-nivel=\"rigorosa\" title=\"Rigorosa (o padrão): as regras, o contexto e o modelo de linguagem deste navegador\">Rigorosa</button>\n            <button type=\"button\" role=\"radio\" data-nivel=\"profunda\" title=\"Profunda: tudo da rigorosa e, depois, a revisão do Qwen do servidor (bem mais demorada)\">Profunda</button>\n          </span>\n          <button type=\"button\" id=\"bt_modo_info\" class=\"info\" aria-label=\"O que muda entre a anonimização leve, a rigorosa e a profunda\" aria-expanded=\"false\" aria-controls=\"modo_info\">i</button>\n          <span id=\"nivel_msg\" class=\"suave\" aria-live=\"polite\"></span>\n"
 ],
 [
  "        </span>\n        <span id=\"modo_info\" class=\"modo-info\" role=\"dialog\" aria-label=\"Anonimização simples e profunda\" hidden>\n          <b>Anonimização simples</b>: troca nomes, CPF, RG e outros documentos, endereços, telefones, e-mails e placas.\n          <br><b>Anonimização profunda</b> (o padrão): troca também o município e a comarca, o cargo (prefeito, vereador…), o nome de empresa e de fazenda, o apelido, o número do processo e o nome do juiz, do promotor, do delegado e do advogado. As datas ficam.\n",
  "        </span>\n        <span id=\"modo_info\" class=\"modo-info\" role=\"dialog\" aria-label=\"Anonimização leve, rigorosa e profunda\" hidden>\n          <b>Leve</b>: troca nomes, CPF, RG e outros documentos, endereços, telefones, e-mails e placas.\n          <br><b>Rigorosa</b> (o padrão): troca também o município e a comarca, o cargo (prefeito, vereador…), o nome de empresa e de fazenda, o apelido, o número do processo e o nome do juiz, do promotor, do delegado e do advogado. Depois, um modelo de linguagem lê o texto neste navegador e tarja o que ainda parecer nome ou endereço (na primeira vez, baixa 110 MB). As datas ficam.\n          <br><b>Profunda</b>: tudo da rigorosa e, no fim, o Qwen do servidor lê o texto já anonimizado (sem o mapa) e responde a três perguntas: o que ainda identifica alguém (vira token); o que virou token sem ser pessoa, como o nome de uma lei ou de uma rua (só volta ao texto com dupla confirmação); e o papel de cada pessoa (o cabeçalho ganha atributos genéricos, como “agente político municipal” ou “filho de «X»”). Leva alguns minutos por caso; as decisões ficam na lista CONFIRA.\n"
 ],
 [
  "  <label class=\"opcao\"><input id=\"op_txt\" type=\"checkbox\"> <span>Gravar também o .txt</span></label>\n  <label class=\"opcao\"><input id=\"op_rigoroso\" type=\"checkbox\"> <span>Anonimização rigorosa <small>(mais lenta)</small></span></label>\n  <p class=\"dica\">Depois das regras, um modelo de inteligência artificial lê o texto e tarja o que ainda parecer nome de pessoa ou endereço. Fica bem mais lento (de 1 a 4 segundos por página) e, na primeira vez, baixa o modelo (110 MB). Tudo continua neste computador.</p>\n  <div id=\"msg_rigoroso\" class=\"suave\"></div>\n",
  "  <label class=\"opcao\"><input id=\"op_txt\" type=\"checkbox\"> <span>Gravar também o .txt</span></label>\n  <div hidden><input id=\"op_rigoroso\" type=\"checkbox\"><div id=\"msg_rigoroso\"></div></div>\n"
 ],
 [
  "  <h2>Contexto</h2>\n  <p class=\"dica\">A chave da anonimização fica logo abaixo do botão Anonimizar. Na <b>simples</b>, saem os nomes, os documentos, os endereços, os telefones, os e-mails e as placas. Na <b>profunda</b>, que é o padrão, além disso saem do texto o <b>município e a comarca</b>, o <b>cargo</b> (prefeito, vereador, tabelião, secretário…), o nome de <b>empresa</b> e de estabelecimento, de <b>fazenda</b>, sítio ou gleba, o <b>apelido</b> e o <b>número do processo</b> (os quatro últimos dígitos dele dizem a comarca). Sai também o nome do <b>juiz, do promotor, do delegado, do advogado</b> e dos servidores, cada um com o marcador do papel («JUIZ_01», «PROMOTOR_01»…); só o julgador de precedente citado continua em claro. Cada um vira um marcador («MUNICIPIO_01», «CARGO_01»…) e volta na reidentificação. As datas ficam.</p>\n",
  "  <h2>Contexto</h2>\n  <p class=\"dica\">O nível da anonimização se escolhe logo abaixo do botão Anonimizar. Na <b>leve</b>, saem os nomes, os documentos, os endereços, os telefones, os e-mails e as placas. Na <b>rigorosa</b>, que é o padrão, e na <b>profunda</b>, além disso saem do texto o <b>município e a comarca</b>, o <b>cargo</b> (prefeito, vereador, tabelião, secretário…), o nome de <b>empresa</b> e de estabelecimento, de <b>fazenda</b>, sítio ou gleba, o <b>apelido</b> e o <b>número do processo</b> (os quatro últimos dígitos dele dizem a comarca). Sai também o nome do <b>juiz, do promotor, do delegado, do advogado</b> e dos servidores, cada um com o marcador do papel («JUIZ_01», «PROMOTOR_01»…); só o julgador de precedente citado continua em claro. Cada um vira um marcador («MUNICIPIO_01», «CARGO_01»…) e volta na reidentificação. As datas ficam. A rigorosa também passa o texto por um modelo de linguagem neste navegador (de 1 a 4 segundos por página; na primeira vez, baixa 110 MB). A <b>profunda</b> soma a revisão do Qwen do servidor, que recebe só o texto já anonimizado, nunca o mapa.</p>\n"
 ],
 [
  "      <li>Troca nomes, CPF, RG, endereços, telefones, e-mails, placas e outros identificadores por marcadores (por exemplo, «REU_01» e «VITIMA_01»). A mesma pessoa leva o mesmo marcador no caso inteiro.</li>\n      <li>Na anonimização profunda, que é o padrão, troca também o município e a comarca, o cargo, o nome de empresa, de fazenda, o apelido, o número do processo e o nome do juiz, do promotor, do delegado, do advogado e dos servidores («JUIZ_01», «PROMOTOR_01»…). As datas ficam.</li>\n",
  "      <li>Troca nomes, CPF, RG, endereços, telefones, e-mails, placas e outros identificadores por marcadores (por exemplo, «REU_01» e «VITIMA_01»). A mesma pessoa leva o mesmo marcador no caso inteiro.</li>\n      <li>Na anonimização rigorosa, que é o padrão, e na profunda, troca também o município e a comarca, o cargo, o nome de empresa, de fazenda, o apelido, o número do processo e o nome do juiz, do promotor, do delegado, do advogado e dos servidores («JUIZ_01», «PROMOTOR_01»…). As datas ficam.</li>\n"
 ],
 [
  "      <li><b>O contexto identifica.</b> “O único tabelião do município”, “filho do prefeito”, o bairro, um fato que saiu no jornal: nada disso é nome, e tudo isso aponta para alguém. O alerta de contexto mostra os trechos que as regras reconhecem, não todos.</li>\n      <li><b>A troca é automática e pode falhar.</b> As regras (e, na leitura rigorosa, o modelo de linguagem) erram, sobretudo em texto de digitalização ruim (OCR), em nome incomum ou grafado de modos diferentes. Confira antes de enviar.</li>\n      <li><b>Julgador de precedente fica em claro.</b> O ministro, o desembargador e o relator de julgado citado não são trocados. Na anonimização simples, juiz, promotor, delegado, servidor e advogado também ficam em claro, e o nome deles pode revelar a comarca.</li>\n",
  "      <li><b>O contexto identifica.</b> “O único tabelião do município”, “filho do prefeito”, o bairro, um fato que saiu no jornal: nada disso é nome, e tudo isso aponta para alguém. O alerta de contexto mostra os trechos que as regras reconhecem, não todos.</li>\n      <li><b>A troca é automática e pode falhar.</b> As regras (e, na rigorosa e na profunda, os modelos de linguagem) erram, sobretudo em texto de digitalização ruim (OCR), em nome incomum ou grafado de modos diferentes. Confira antes de enviar.</li>\n      <li><b>Julgador de precedente fica em claro.</b> O ministro, o desembargador e o relator de julgado citado não são trocados. Na anonimização leve, juiz, promotor, delegado, servidor e advogado também ficam em claro, e o nome deles pode revelar a comarca.</li>\n"
 ],
 [
  "<script src=\"minuta_modelo.js\"></script>\n",
  "<script src=\"minuta_modelo.js\"></script>\n<script src=\"niveis.js\"></script>\n"
 ],
 // Diadorim (02/12/2026, diadorim.js): o botão no alto, a aba e o script
 [
  "    <button id=\"bt_assinar\" ",
  "    <button id=\"bt_diadorim\" class=\"ghost pequeno com-icone\" title=\"Diadorim: pergunte ao acervo do gabinete (modelos, peças, normas) e veja de onde veio cada resposta\"><svg class=\"ic\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v10h2v1.9L8.4 16H20V6zm3 3h10v2H7zm0 3h7v2H7z\"/></svg>Diadorim</button>\n    <button id=\"bt_assinar\" "
 ],
 [
  "<main id=\"aba_assinar\" hidden>\n",
  "<main id=\"aba_diadorim\" hidden>\n" +
  "  <section id=\"dd_secao\">\n" +
  "    <div class=\"linha topo\">\n" +
  "      <h2>Diadorim</h2>\n" +
  "      <span class=\"suave\">pergunte ao acervo do gabinete</span>\n" +
  "      <div class=\"topo-direita\"><button type=\"button\" id=\"dd_bt_limpar\" class=\"ghost pequeno\">Nova conversa</button><button type=\"button\" id=\"dd_bt_voltar\" class=\"ghost pequeno\">← Mesa de trabalho</button></div>\n" +
  "    </div>\n" +
  "    <div class=\"dd-grade\">\n" +
  "      <aside class=\"dd-acervo\">\n" +
  "        <div class=\"linha\"><h3>Acervo</h3><span id=\"dd_total\" class=\"suave\"></span></div>\n" +
  "        <div id=\"dd_srv\" class=\"dd-srv\"></div>\n" +
  "        <form id=\"dd_form_pagina\" class=\"dd-pagina\"><input type=\"url\" id=\"dd_url\" placeholder=\"https://www.planalto.gov.br/…\" aria-label=\"Endereço da página\"><button type=\"submit\" class=\"ghost pequeno\">+ Página</button></form>\n" +
  "        <div class=\"linha dd-sub\"><h4>Só neste navegador</h4><span id=\"dd_resumo\" class=\"suave\"></span></div>\n" +
  "        <ul id=\"dd_docs\" class=\"dd-docs\"></ul>\n" +
  "        <div class=\"linha\"><button type=\"button\" id=\"dd_bt_docs\" class=\"ghost pequeno\">+ Documentos</button><button type=\"button\" id=\"dd_bt_apagar\" class=\"ghost pequeno\" hidden>Apagar o acervo</button></div>\n" +
  "        <input type=\"file\" id=\"dd_arquivos\" multiple accept=\".docx,.pdf,.txt,.md\" hidden>\n" +
  "        <p class=\"dica\"><b>Pastas do Drive:</b> compartilhe a pasta com o e-mail do Diadorim (acima), como faria com um colega; ele lê as subpastas e relê tudo de hora em hora. O que deixar de ser compartilhado sai do acervo. <b>Leis e páginas</b>: a Constituição e as leis mais usadas já vêm cadastradas (versão compilada do Planalto); cole o endereço para pôr outra. Toda segunda, às 6h, o servidor baixa de novo todas elas (e confere uma vez por dia); o texto riscado (revogado) fica de fora.</p>\n" +
  "        <p class=\"dica\"><b>Só neste navegador:</b> arquivos (.docx, .pdf com texto, .txt) que você põe aqui ou arrasta; são anonimizados antes de entrar e não saem deste navegador.</p>\n" +
  "        <p class=\"dica\">À IA vão a sua pergunta, anonimizada, e os trechos mais parecidos com ela. Para as IAs da nuvem, os trechos das pastas também são anonimizados antes; para o Qwen do servidor, vão como estão, porque ele roda no mesmo Mac do acervo.</p>\n" +
  "      </aside>\n" +
  "      <div class=\"dd-conversa-col\">\n" +
  "        <div id=\"dd_conversa\" class=\"dd-conversa\" aria-live=\"polite\"></div>\n" +
  "        <form id=\"dd_form\" class=\"dd-form\">\n" +
  "          <textarea id=\"dd_pergunta\" rows=\"3\" placeholder=\"Pergunte ao Diadorim (Enter envia; Shift+Enter quebra a linha)\"></textarea>\n" +
  "          <div class=\"linha\"><label class=\"dd-ia-l\">IA <select id=\"dd_ia\"></select></label><span id=\"dd_gira\" class=\"mpa-gira\" hidden></span><span id=\"dd_msg\" class=\"suave\" aria-live=\"polite\"></span><span class=\"cresce\"></span><button type=\"submit\" id=\"dd_bt_perguntar\">Perguntar</button></div>\n" +
  "        </form>\n" +
  "      </div>\n" +
  "    </div>\n" +
  "  </section>\n" +
  "</main>\n\n<main id=\"aba_assinar\" hidden>\n"
 ],
 [
  "<script src=\"niveis.js\"></script>\n",
  "<script src=\"niveis.js\"></script>\n<script src=\"diadorim.js\"></script>\n"
 ],
 // Claude do gabinete (12/12/2026, gabinete.js): o botão no alto (só para quem está autorizado), a IA no ⚙, a janela e o script
 [
  "    <button id=\"bt_assinar\" ",
  "    <button id=\"bt_gabinete\" class=\"ghost pequeno com-icone\" hidden title=\"Claude do gabinete: gasto, contas e saldo\"><svg class=\"ic\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M12 2l2.4 6.9H21l-5.3 4.1 2 6.9L12 15.8 6.3 19.9l2-6.9L3 8.9h6.6z\"/></svg>Claude</button>\n    <button id=\"bt_assinar\" "
 ],
 [
  "    <option value=\"anthropic\">Anthropic (Claude)</option>\n",
  "    <option value=\"gabinete\">Claude do gabinete (chave do servidor)</option>\n    <option value=\"anthropic\">Anthropic (Claude), com a sua chave</option>\n"
 ],
 [
  "  <p id=\"ia_onde\" class=\"dica ia-da-chave\"></p>\n",
  "  <p id=\"ia_onde\" class=\"dica ia-da-chave\"></p>\n  <div id=\"ia_gabinete\" class=\"gb-curto\" hidden></div>\n"
 ],
 [
  "<dialog id=\"dlg_porteiro\">\n",
  "<dialog id=\"dlg_gabinete\" class=\"gb-dlg\">\n  <div class=\"linha topo\"><h2>Claude do gabinete</h2><button type=\"button\" id=\"bt_gb_fechar\" class=\"ghost pequeno\">Fechar</button></div>\n  <div id=\"gb_corpo\"></div>\n</dialog>\n\n<dialog id=\"dlg_porteiro\">\n"
 ],
 [
  "<script src=\"diadorim.js\"></script>\n",
  "<script src=\"diadorim.js\"></script>\n<script src=\"gabinete.js\"></script>\n"
 ]
];
