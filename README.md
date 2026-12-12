# Incognitus

*Incognitus: em latim, "não reconhecido". A pessoa continua nos autos, só não é reconhecida — o nome sai, a forma fica.*

![A janela do Incognitus no macOS](docs/janela.png)

Aplicativo de computador (Mac e Windows) que **anonimiza autos em PDF, em lote**, com o **mesmo motor de anonimização
do Graphé** — o mesmo fluxo do lote automático (preparar → classificador → concluir), as mesmas regras, o
mesmo cabeçalho de autos anonimizados — e **reidentifica as minutas** que a IA devolve, com o mapa de cada processo,
como o 🔓 do Graphé. **Tudo roda no computador**: nenhum PDF ou mapa sai dele, e não há telemetria. As conexões de
sempre são, ao abrir, a procura por versão nova do app e das regras (só leitura do GitHub público), que os Ajustes
desligam. Texto só sai quando a pessoa clica no **🧠 Gerar minuta** (o Melhor Próximo Ato), com a chave da Anthropic
dela: vai o texto **anonimizado** do caso, o prompt que ela escolheu e, se ela os pôs, o Guia de Formatação, o RPP e os
modelos do Livro que a IA pedir — conferidos antes por um porteiro contra o mapa.


## Como usar

### Anonimizar

1. **Escolher arquivos…** (vários de uma vez), **Uma pasta…**, ou arrastar arquivos/pastas para a janela: **PDF** e,
   desde 14/11/2026, **Word (.docx)** e **texto (.txt)** — o relatório, o termo, a peça que vem junto com os autos.
2. **Saída**: por padrão, ao lado de cada original, na pasta **`Incognitus — anonimizados`**; ou outra pasta à escolha.
   A saída é sempre um PDF, com o **nome do original terminado em `_anon` e sem os nomes de pessoa** (14/11/2026):
   "relatorio - JOÃO DA SILVA.docx" sai "relatorio - «Thanasis»_anon.pdf", com o mesmo token do texto (o nome do
   arquivo também vai para a IA); o .txt, o mapa e a lista CONFIRA levam o mesmo nome.
   O original **nunca** é aberto para escrita: as ferramentas trabalham numa cópia temporária, e o Incognitus recusa
   gravar por cima dele.
3. Opcional: **Gravar também o .txt** (o mesmo texto do Graphé: cabeçalho + `===== PÁGINA n =====`), **compactado**
   desde 11/12/2026 (ver "A compactação", abaixo).
4. **Anonimizar**. Primeiro lê cada arquivo, um por vez (extraindo, OCR x/y); depois junta os do mesmo caso e anonimiza
   e grava caso a caso; a fila mostra cada etapa (lido, anonimizando, gravando, pronto, erro).
   No máximo 2 OCRs ao mesmo tempo, com prioridade baixa. A pasta temporária de cada PDF é apagada ao fim dele.

5. **Juntar os documentos do mesmo caso** (ligado por padrão; 14/11/2026). Os arquivos da mesma leva que são do mesmo
   caso são anonimizados **juntos, com um mapa só**: a mesma pessoa leva o mesmo token em todos, e a minuta do caso
   volta com um mapa. O que liga dois documentos: o **número do processo** (no nome do arquivo ou na capa), um
   **documento de pessoa** em comum (CPF, RG, CNH, CNS, telefone, placa, e-mail) ou a **mesma pessoa** (um nome com
   três palavras ou mais, ou dois nomes em comum; autoridades ficam em claro e não ligam nada). Um nome de pessoa no
   nome do arquivo entra como parte do caso, como a linha do pedido no Graphé. A fila mostra o caso e o motivo;
   **Separar** e **Juntar a…** corrigem à mão, e os casos mexidos são refeitos (sem ler os arquivos de novo). Cada
   documento sai com as suas páginas (numeradas a partir de 1); o cabeçalho é o do caso, com a lista dos documentos.
   O mapa e a lista CONFIRA do caso vão com cada um.
6. Opcional: **Anonimização rigorosa** (14/11/2026). Depois das regras, um modelo de inteligência artificial lê o
   texto e aponta nomes e endereços que as regras deixaram passar (prenome solto, apelido, nome em minúscula, endereço
   sem "Rua"). **Fica mais lenta** — de 1 a 4 segundos por página — e, na primeira vez, baixa o modelo (110 MB). O
   modelo só aponta; quem decide é o motor: autoridade, advogado, servidor e precedente citado continuam em claro, e
   palavra comum ou que não é nome no léxico do IBGE é recusada. O que ele achou e o que foi recusado (com o motivo)
   vão para a lista CONFIRA.

**A saída**: os **autos anonimizados** ao lado do original, e o que tem nomes reais numa subpasta à parte,
**`NÃO ENVIAR À IA (nomes reais)`** (14/11/2026), para não ir junto por engano:

- O PDF tem a primeira folha para o cabeçalho de autos anonimizados (com a versão do motor) e **uma folha para cada
  página dos autos**, em fonte monoespaçada (DejaVu Sans Mono) de **11 pt** — a fonte nunca encolhe: a folha cresce
  quando a página tem linhas longas. O texto é selecionável (dá para copiar e mandar a uma IA).
- O mapa, `… — MAPA (nomes reais).json`, na subpasta, sai **sempre** (pedido do Promotor, 05/11/2026): o dicionário de cada token
  («Thanasis», «REU_01», «CPF_01»…) com o nome ou o dado real, no mesmo formato do mapa do Graphé. É ele que devolve
  os nomes na reidentificação. Tem os **nomes reais**: fica no computador e nunca vai à IA — para a IA vai só o PDF.
  Desde 19/11/2026 o mapa vai **cifrado** para o disco (AES-256-GCM, `plugin/src/cofre.rs`): quem copiar a pasta não o
  abre. A chave fica no chaveiro do sistema, só naquele computador; a **chave de recuperação** (Opções, Mapa cifrado)
  abre os mapas em outro computador ou depois de uma formatação. O mapa em claro, de antes ou do Graphé, continua
  sendo lido. A cifra pode ser desligada nas Opções. Os outros arquivos da subpasta (a análise e a minuta com os nomes
  reais) continuam em claro: são o texto de trabalho de quem usa.
- A **lista CONFIRA**, `… — CONFIRA (nomes reais).txt`, também na subpasta (e no botão **Lista CONFIRA** da fila): o
  que olhar antes de mandar o PDF à IA — etapas do motor que falharam, páginas sem texto ou com pouco texto, páginas
  que passaram por OCR, candidatos a nome que ficaram em claro (com a página e o contexto), sobras da varredura e, no
  modo rigoroso, o que o modelo achou e o que o motor recusou.
- **Os carimbos do PJe** (pedido do Promotor, 09/11/2026) saem **sem quem assina e sem quem gerou o PDF**:
  "Assinado eletronicamente por: [omitido] - 05/11/2026 14:32:10", "Este documento foi gerado pelo usuário [omitido]
  em …"; o pedaço do carimbo que o pdftotext parte em linhas na diagonal some. Também os carimbos do SEI ("documento
  assinado eletronicamente por [omitido], Promotora de Justiça, …") e da assinatura ICP-Brasil (o CPF junto). Ficam a
  data, a hora, o número do documento e o "Num. … - Pág.", que a IA usa para citar o ID. No corpo dos autos vale a
  regra do Graphé: servidores, autoridades e advogados ficam em claro.
- **A compactação** (pedido do Promotor, 11/12/2026; `modulo/compactar.js`). O texto que o pdftotext devolve é
  diagramação: nos autos medidos, 60 a 68% dele eram espaços de recuo, e a página com marca-d'água na diagonal tinha
  62 mil espaços e 400 linhas só com 1 a 3 dígitos. A IA que lê o arquivo anexado gastava a leitura nisso e parava
  antes do fim, sem avisar. Agora, depois do motor, do contexto e do porteiro:
  - o **PDF** mantém a diagramação e perde só a **marca-d'água de dígitos** (a página com 12 ou mais linhas só de 1 a
    3 dígitos, espalhadas em 6 ou mais colunas; a coluna de tabela e a lista numerada ficam). O card avisa as páginas;
  - o **texto que o 🧠 manda à IA** e o **.txt** saem compactados: sem recuo, sem espaços nem linhas em branco
    repetidos, sem caracteres invisíveis, sem a marca-d'água e sem o rodapé repetido do PJe e do SIMP ("Este documento
    foi gerado pelo usuário…", "Número do documento…", a URL de consulta, "Este arquivo foi gerado através do
    SIMP…"); "Nome........:" vira "Nome:". Nos dois autos medidos, o texto caiu 69% e 73%;
  - **não saem**: o marcador `===== PÁGINA n =====`, o "Num. … - Pág.", os carimbos de assinatura com data e hora, os
    tokens, os números, as quebras de linha e qualquer palavra do texto (os testes conferem que o compactado é o
    original menos rodapé, marca, pontilhado e espaço);
  - o cabeçalho ganha a linha **`COMPACTAÇÃO: …`**, com o que saiu, e o texto termina em
    **`===== FIM DOS AUTOS — N páginas =====`**: quem lê (pessoa ou IA) confere que chegou ao fim do arquivo.
  As funções são as mesmas do `graphe.js` do Graphé (motor 1.13.0); a suíte compara as duas.

### A Mesa de trabalho (18/11/2026)

A tela inicial é um painel só, a **Mesa de trabalho**: **+ Arquivos**, **+ Pasta**, **⚙ Opções** (a saída, o .txt, juntar
documentos, a anonimização rigorosa e o seu nome), **◧ Painel** e **Anonimizar**. Cada caso é uma linha, com as colunas e os
status do Graphé: **PJE** (verde quando anonimizado) · **Status** · **Autor** · **Prazo** · **Minuta** · **Template** ·
**Autos** · **Pasta do caso** · **Retorno** (💬 feedback à equipe · 🤖 feedback para a IA · 🎓 aprendizado da anonimização).
Clicar na linha abre a faixa de detalhe, com os botões do caso. O **painel lateral** mostra os casos em sequência, com os
campos editáveis (requerido, próximo ato, autor, prazo, urgência, status), as badges e os feedbacks. A mesa fica gravada em
`mesa.json`, nos dados do app, num formato já pensado para sincronizar entre computadores (`docs/SINCRONIZACAO.md`; a
sincronização entre computadores ainda não existe no aplicativo). Nos Ajustes e nas Opções, as explicações ficam atrás de um **ⓘ**.

**Na web, a Mesa sincroniza com uma planilha do Google** (09/12/2026): botão **Planilha**, no alto da Mesa — cole o link
de uma planilha com a estrutura do Incognitus (a do Graphé serve), e o que muda aqui muda lá, e vice-versa; só a sua
conta do Google vê os dados. Detalhes em `docs/PLANILHA.md`.

### O card pronto

(16/11/2026, pedido do Promotor: "um painelzinho de botões e não três cards".) Os botões do card ficam numa fileira só:
**Anonimizado** (o olho com a tarja), **Original** (o olho aberto), **Mostrar na pasta** e **Lista CONFIRA**; no
primeiro card de cada caso, também **🧠 Gerar minuta** e **Reidentificar minuta…**. O que eles produzem aparece em
linhas curtas logo abaixo.

### Ver o PDF

Cada card pronto tem **Anonimizado** e **Original** (este, para PDF e .txt): o arquivo abre numa janela do
próprio Incognitus, com o leitor de PDF do sistema (o do WebKit no Mac, o do Edge no Windows), sem passar pelo Finder.
A janela só lê o arquivo; o original nunca é copiado nem alterado.

### 🧠 Melhor Próximo Ato

(15/11/2026, pedido do Promotor: o Incognitus vai crescendo até virar o próprio Graphé.) No card de cada caso pronto,
o botão **🧠 Gerar minuta** faz a **análise** e a **minuta** numa resposta só: a peça vem depois da linha da tesoura
(`✂️ ---- INÍCIO DA MINUTA ---- ✂️`), e o app a separa ali (17/11/2026: antes a minuta era pedida de novo, à parte; isso
só acontece agora se a resposta vier sem a tesoura). A minuta abre com a análise antes da tesoura; **✂️ Cortar a
análise**, no editor, deixa só a peça. Nada de peça quando a análise termina com `MINUTA: SUSPENSA — o que falta`. Até
128 mil tokens de resposta; se ainda assim a resposta for cortada no limite, o app pede a continuação na mesma conversa
e cola os pedaços.

- **A IA, o modelo e o esforço** (17/11/2026): o **⚙** ao lado do 🧠 Gerar minuta escolhe a IA — Anthropic (Claude;
  padrão: Opus 5.5, esforço alto), OpenAI, Google Gemini ou DeepInfra —, o modelo (a lista sugerida ou "Buscar os da
  minha conta") e o nível de esforço. A chave de cada IA fica no chaveiro do sistema. A conversa é montada no formato
  da Anthropic, passa pelo porteiro e só depois é traduzida para o formato da IA escolhida (`modulo/ias.js`); o custo
  só é calculado para o Claude.
- **Os prompts são de quem usa**: o prompt para **gerar** a análise e a minuta, o **Guia de Formatação** e o prompt
  para **corrigir** a minuta (a pré-correção, botão **🔎 Pré-correção** na janela do 🧠). O app traz uma versão
  **light**, genérica, de cada um (`modulo/padroes/`), para começar; cada pessoa põe os seus. O RPP não tem padrão.
- **A pré-correção é outra conversa** (12/12/2026): a PCA é uma segunda visão. A minuta — a do 🧠, a da equipe ou a de
  outra IA — vai a uma conversa nova, que só vê os autos anonimizados, a minuta e a PCA; não vê a análise nem o raciocínio
  de quem redigiu. Entra pelo **🔎 Pré-correção** da janela do 🧠, pelo **🔎 Pré-corrigir** do card e do painel (a janela já
  traz a minuta do 🧠; troca-se pelo arquivo `.docx`/`.txt`/`.md`, pelo texto colado ou, no aplicativo, pelo link do Google Doc
  ou do OneDrive), pela ação **🔎 Corrigir minuta** da mesa e pelo lote. Os nomes da minuta viram os tokens do mesmo mapa
  antes de sair; a resposta volta com os nomes reais e fica gravada em `… — PCA 14h05 (nomes reais).md`. A conversa da PCA
  abre na mesma janela, ao lado da do 🧠 (**🔎 Ver a PCA** / **🧠 Ver o 🧠**): pergunta-se ao revisor, **🔁 Refazer a PCA**
  confere de novo, do zero, e **➕ Corrigir a minuta do 🧠 com esta PCA** leva os apontamentos à conversa do 🧠, que reescreve
  a peça. Sem prompt de PCA nos Ajustes, vale a versão light. No fim, o status do caso ganha `| PCA`. Com o **Claude do
  gabinete**, usa a chave do servidor e a cota de quem pede, como o 🧠.
- **A pasta de modelos** (sem Livro de Modelos): uma pasta do computador (inclusive a do Google Drive para computador,
  com os `.gdoc`, e a do OneDrive/SharePoint sincronizada), o link de uma pasta do **Google Drive** (com o login do
  Google e a permissão de ler as pastas do Drive, pedida à parte) ou o link de uma pasta do **OneDrive/SharePoint**
  compartilhada com "qualquer pessoa com o link". Um BERT de frases (multilingual-e5-small, baixado na primeira vez)
  lê os modelos no computador; a IA recebe os 30 mais parecidos com o caso e as ferramentas `buscar_modelos` e
  `ler_modelo`.
- **Corrigir com um clique**: na tabela 🎓 da janela do 🧠, "Não é dado pessoal" ensina o app (o nome de uma
  autoridade, por exemplo, passa a ficar em claro) e o porteiro deixa de trocá-lo.
- **Onde ficam os prompts**: nos Ajustes, escolhe-se um arquivo (**.txt, .md ou .docx**),
  escreve-se o texto ali mesmo (**Escrever…**, guardado nos ajustes do computador) ou cola-se o link de um **Google
  Docs** (o caminho principal) ou de um arquivo do **OneDrive/SharePoint**. O prompt é lido de novo a cada 🧠, para
  valer a versão atual. O Google é lido com o **login do Google** de quem usa (OAuth para computador, com PKCE; só
  `openid email`, `documents.readonly` e `spreadsheets.readonly`; `drive.readonly` só para quem usa a pasta de modelos
  do Drive por link): abre o que a conta já pode abrir. O link da Microsoft
  precisa estar compartilhado com "qualquer pessoa com o link" (o login da Microsoft ainda não está no app).
- **O Guia de Formatação, o RPP e o Livro de Modelos** (16/11/2026, como no 🧠 do Graphé), opcionais, do mesmo jeito
  que o prompt (arquivo, texto escrito ali ou link). O Guia e o RPP vão inteiros, junto do prompt, como anexos. Do
  Livro vai só o **catálogo** (ID, nome e etiquetas de cada modelo): a IA escolhe e lê o modelo com a ferramenta
  `ler_modelo` (até 3 por etapa), e o app abre o link do modelo e devolve o texto. O Livro pode ser a **planilha do
  Google** do Graphé (NOME_MINUTA · link · ETIQUETAS; vale a aba do link, ou a que tem "modelo" no nome), um documento
  com uma linha por modelo (nome e link), ou um documento com os próprios modelos, cada um debaixo de um título. Os
  nomes do caso que aparecerem no prompt, no Guia, no RPP ou num modelo vão como os tokens. O que não abrir vai à IA
  como "não veio" e aparece no card.
- **A chave da Anthropic** fica no chaveiro do sistema (Keychain no Mac, Gerenciador de Credenciais no Windows), e só
  o Rust a lê, na hora de chamar a API.
- **O que sai**: o prompt e o texto anonimizado do caso inteiro (o cabeçalho e cada documento com as páginas
  numeradas). Antes de cada envio, o **porteiro** (o mesmo do Graphé Desktop, `modulo/porteiro.js`) confere o pedido
  contra o mapa do caso; se achar em claro um nome, CPF, telefone, e-mail ou outro dado que a anonimização trocou por
  token, **troca-o ali mesmo pelo token** (o repasse; o card diz quantos trechos foram). Só o que ele não pode alterar
  (o raciocínio assinado de uma resposta anterior da IA) ele **mostra** (o dado, o token e o trecho em volta) e
  **pergunta** se envia assim mesmo (16/11/2026, pedidos do Promotor: o porteiro pede confirmação, não impede o envio; e
  "identificou dados em claro? reaplica a função para esses dados"). O mapa nunca sai.
- **Aprendizado** (botão no alto e **Ensinar…** no card): uma tabela, só neste computador, do que **é** dado pessoal
  (sempre tarjado, mesmo que as regras não peguem: ganha um token «DADO_nn» no mapa do caso) e do que **não é** (fica
  em claro, mesmo que as regras tarjem: o token sai do mapa). Dá para buscar, acrescentar, trocar o sim/não e apagar; do
  card, a janela lista o que foi tarjado naquele caso, com o botão "Não é dado pessoal". O porteiro também ensina: o
  que ele acha em claro e tarja entra na tabela (origem: porteiro). Vale a partir da próxima anonimização.
- **Fale com o desenvolvedor**: abre no navegador um formulário do Google (endereço fixo no app); o app não manda nada
  sozinho.
- **O repasse também roda na anonimização**: depois do motor e antes de gravar, cada página é conferida contra o mapa
  do próprio caso, e o dado que ainda estiver em claro (nome por cima de quebra de linha, documento com outra
  pontuação, trecho que uma regra deixou passar) vira o token no PDF, no .txt e no texto que o 🧠 manda. O card avisa:
  "repasse do porteiro: N trechos que tinham ficado em claro foram tarjados".
- **O que volta**: a análise e a minuta, que voltam aos nomes reais com o mapa do caso. Ficam dois arquivos: o
  anonimizado (`… — MPA 22h41_anon.md`), ao lado do PDF, e o com os nomes reais (`… — MPA 22h41 (nomes reais).md`), na
  subpasta "NÃO ENVIAR À IA (nomes reais)". O card mostra o próximo ato, o custo estimado e **Ver** (a análise e a
  minuta numa janela, com **Copiar**).
- **O contexto** (19/11/2026, `modulo/contexto.js`): nome trocado não basta quando o texto diz "o único tabelião do
  município X, de 8 mil habitantes". Depois do motor, o Incognitus troca também o **município e a comarca**, o
  **cargo** (prefeito, vereador, tabelião, secretário municipal…), o nome de **empresa** e de estabelecimento, de
  **fazenda**, sítio ou gleba, o **apelido** e o **número do processo** (os quatro últimos dígitos dizem a comarca) por
  marcadores («MUNICIPIO_01», «CARGO_01», «EMPRESA_01», «FAZENDA_01», «APELIDO_01», «PROCESSO_01»), que entram no mapa
  do caso e voltam na reidentificação. As **datas ficam**. É por regra (expressões regulares), no computador, e pode
  ser desligado nas Opções; o que for ensinado como "não é dado pessoal" fica em claro. Limites conhecidos: o nome do
  arquivo de saída ainda leva o número do processo; a
  profissão comum ("lavrador", "médico") não é cargo.
- **As autoridades** (0.9.2, 19/11/2026): com o contexto ligado, o nome que o motor deixa em claro (`mapa.emClaro`:
  juiz, promotor, delegado, advogado, defensor, policial, perito, servidor) vira marcador do papel («JUIZ_01»,
  «PROMOTOR_01», «DELEGADO_01», «ADVOGADO_01», «DEFENSOR_01», «POLICIAL_01», «PERITO_01», «SERVIDOR_01»). O papel sai
  do cargo escrito junto do nome. Continua em claro o ministro, o desembargador e o relator (julgado citado) e o que
  for ensinado como "não é dado pessoal". Limite: o sobrenome sozinho ("Dr. Fulano") não é trocado.
- **Anonimização simples e profunda** (0.9.3, 24/11/2026; nomes e chave desde a 0.9.5): a chave pequena logo abaixo do
  botão Anonimizar, com o (i) ao lado que explica as duas. A simples troca os
  identificadores diretos (nome, documento, endereço, telefone, e-mail, placa); a profunda troca também o contexto e o
  nome das autoridades (os dois itens acima). O modo vale para a próxima anonimização; a profunda é o padrão, e a linha do
  caso avisa o que ficou em claro.
- **Nome da versão** (0.9.3, 24/11/2026): o nome público é curto, como o dos modelos do Claude ("Incognitus 0.9"); o
  número de três partes continua por dentro (instalador, aviso de atualização, etiqueta do GitHub) e aparece entre
  parênteses no Sobre e nas Configurações. O nome público só muda quando há novidade que vale anunciar.
- **Minuta pelo modelo** (0.9.6, 26/11/2026, `modulo/minuta_modelo.js`): um caso marcado, o botão da barra. (1) A IA
  (por padrão o Qwen 3.8 Flash, na DeepInfra, com a chave de quem usa) lê os autos anonimizados e o catálogo dos modelos
  (o Livro de Modelos ou os 40 mais parecidos da pasta, pelo BERT) e diz o próximo ato e o modelo; quem usa confirma ou
  troca. (2) Outra chamada (por padrão o Qwen 3.5 397B) devolve só as trocas `{de, para}` (o trecho exato do modelo e o
  que entra, com os marcadores); o app as aplica no próprio modelo — no .docx, dentro de cada parágrafo, sem mexer na
  formatação (`gravar_partes`) — e grava a minuta com os marcadores na subpasta dos nomes reais. (3) "Desanonimizar"
  devolve os nomes com o mapa do caso (a reidentificação de sempre). O que a IA não achou nos autos volta como pendência.
- **Incognitus web** (0.9.6, 26/11/2026, `web/`): o mesmo módulo, no navegador. `web/tauri-web.js` faz o papel do Rust
  com o mesmo contrato (`__TAURI__.core.invoke`, os diálogos, o arrastar e soltar): pdf.js no lugar do pdftotext (com o
  leiaute das linhas), tesseract.js no lugar do OCR, pdf-lib com a DejaVu Sans Mono no lugar do PDF de saída, JSZip no
  .docx, IndexedDB no lugar das pastas (caminhos de mentira: `/Arquivos/<carimbo>/…`), WebCrypto no cofre (o mesmo
  envelope; a chave de recuperação do aplicativo abre os mapas dele aqui), as IAs por fetch direto (a Anthropic por
  streaming) e os modelos de linguagem do Hugging Face no Cache Storage. O que vai para `/Downloads/…` e o "revelar" viram
  download. Não tem: login do Google (Drive, Google Docs), troca do motor, pasta de saída escolhida. `node web/montar.mjs
  <pasta>` monta a página com as bibliotecas (`web/package.json`); no portal, fica em `consciencia/incognitus/webapp/`,
  atrás do login do Google só para convidados (`functions/incognitus/webapp/_middleware.js`; o ID do cliente web, os
  convidados e a chave do cookie são variáveis do projeto no Cloudflare, fora do git) e com uma política de conteúdo que só
  deixa a página falar com o próprio site, as IAs e o Hugging Face. Não é divulgado no portal.
- **Diadorim** (02/12/2026, só na web, `web/diadorim.js`): o agente que responde pelo acervo do gabinete. Quem usa põe
  os documentos (modelos, peças, normas, orientações: .docx, .pdf com texto, .txt, .md); cada um é anonimizado no
  navegador como na Mesa, no nível rigoroso (o motor e o modelo de linguagem do navegador; o nome do arquivo também),
  cortado em trechos de cerca de 1.100 caracteres e transformado em vetores pelo BERT de frases da busca de modelos.
  O acervo guarda só o texto anonimizado, num banco à parte do navegador (`incognitus-diadorim`); o original e o mapa
  não ficam. A pergunta também é anonimizada; os trechos mais parecidos (8 no Qwen do servidor, 14 nas IAs da nuvem) vão
  à IA escolhida com as últimas falas, pelo porteiro; a resposta cita os trechos com [n], e cada [n] abre o trecho.
  "Apagar tudo deste navegador" apaga também o acervo. Junto veio uma correção da web: os modelos do Hugging Face são
  lidos inteiros antes de ir ao Cache Storage (gravar a resposta em fluxo falhava com "Cache.put() encountered a network
  error", e o BERT da busca e o modelo da leitura rigorosa não baixavam).
- **Diadorim: o acervo do servidor** (11/12/2026, `servidor/diadorim_acervo.py`): o acervo principal passa a ser as
  **pastas do Google Drive compartilhadas com a conta Google do Diadorim** (uma conta comum, só dele) e as **páginas da
  internet** cadastradas na aba (leis, Constituição). Um serviço no Mac do Qwen relê o Drive de hora em hora (subpastas,
  arquivos soltos, drives compartilhados; Docs, Planilhas, Apresentações, .docx, .odt, .pdf com texto, .txt, .md, .html)
  e as páginas uma vez por dia (o texto riscado, revogado no padrão do Planalto, fica de fora); o que deixa de ser
  compartilhado sai do acervo. Os vetores são do Ollama do servidor (bge-m3). A busca vai ao servidor pela rota
  `ia-local/api/diadorim/*` do portal e pelo porteiro, com a pergunta já anonimizada; os documentos postos no navegador
  continuam valendo, como complemento (os dois entram alternados). Para uma IA da nuvem, cada trecho das pastas e o nome
  do documento passam antes pelo motor; os das páginas, não. O acervo do servidor é um só para todos os convidados.
  Instalação: `servidor/LEIA-ME.md`. O OneDrive fica para depois.
  Toda segunda às 6h o servidor baixa de novo todas as leis (12/12/2026); as 31 leis-base (Constituição, códigos e as
  leis mais usadas, na versão compilada do Planalto) entram sozinhas na primeira vez.
- **Claude do gabinete** (12/12/2026, só na web, `web/gabinete.js` e `servidor/claude_gabinete.py`): a chave da
  Anthropic do promotor fica no servidor e é usada, pela conta Google de cada um, pelas contas que ele autorizar (o 🧠
  Melhor Próximo Ato saiu da planilha do Graphé e passou a ser feito aqui). A IA "Claude do gabinete" aparece no ⚙ do 🧠
  e no Diadorim; a janela "Claude" (no alto) mostra o gasto do mês e o teto de quem usa e, para o promotor, o saldo
  estimado da Anthropic, as contas autorizadas e as chaves. Valores em dólar. Instalação: `servidor/LEIA-ME.md`.
- **Sobre** (19/11/2026): o botão ao lado das Configurações explica, pelos conceitos da LGPD (arts. 5º, III e XI, 12 e
  13, § 4º), o que é anonimização e pseudonimização, o que o Incognitus faz (pseudonimização, com o mapa guardado à
  parte) e os limites dele.
- **O alerta de contexto**: o que sobra e regra nenhuma troca com segurança ("o único…", "filho do prefeito", "dono
  do posto", o tamanho da cidade, o bairro, a rodovia) é apontado na linha do caso, com o trecho, e a janela pergunta
  antes do primeiro envio do caso à IA. **Tarjar** ensina o trecho como dado pessoal.
- **Abrir no Google Docs** (18/11/2026): no editor da minuta, ao lado de "Abrir no Word / LibreOffice". O .docx sobe
  para o Google Drive de quem usa, vira um documento do Google Docs e abre no navegador. É o único caminho pelo qual os
  **nomes reais** saem do computador: só no clique, depois de uma confirmação, para a conta do Google da própria pessoa.
  A permissão pedida é a `drive.file` (o app só alcança os arquivos que ele mesmo criou). No segundo clique, o documento
  de lá é aberto como está; se o texto daqui mudou, a janela pergunta antes de substituir.
- **O login do Google precisa do cliente OAuth do app** ("App para computador", no Google Cloud): o arquivo
  `google_cliente.json` na pasta de dados do app, ou `INCOGNITUS_GOOGLE_CLIENT_ID`/`_SECRET` no ambiente do build.
  Sem ele, o Google Docs não abre (o arquivo .txt/.md continua valendo).

### Assinar (01/12/2026)

**✒ Assinar**, no alto da janela: arraste os PDFs para a área do Assinar e eles saem assinados, na mesma pasta, como
`<nome> (assinado).pdf` (o original não muda; se o nome já existe, `(assinado 2)`…). No Finder, selecione os PDFs e use
**Ações Rápidas → Assinar com o Incognitus** (no Windows, o item **Assinar com o Incognitus** do menu do botão direito):
os arquivos vão para o Incognitus, que assina sem perguntar nada. Na web, os PDFs assinados vêm por download (vários num
.zip).

- **Uma vez só**: escolha o certificado **A1** (.pfx ou .p12) e digite a senha. No aplicativo, a senha vai para o
  chaveiro do sistema (Keychain no Mac, Gerenciador de Credenciais no Windows) e uma cópia do .pfx (que continua cifrado
  pela senha) fica na pasta de dados do app; a Ação Rápida / o item do menu se instalam sozinhos. Depois, nada se digita.
  Nas **Configurações → Assinatura digital**: pedir Touch ID (ou Windows Hello) antes de cada lote, **esquecer** o
  certificado (apaga a cópia e a senha), a posição do carimbo. Na web, o .pfx e a senha ficam só na memória da aba: nada
  vai ao servidor, ao localStorage ou ao IndexedDB; ao fechar a aba, somem.
- **O carimbo**: no rodapé de todas as páginas, pequeno, "Assinado digitalmente por NOME em dd/mm/aaaa hh:mm —
  ICP-Brasil" (o nome do titular sem o CPF). É a aparência da própria assinatura: um campo de assinatura com um widget
  por página (clicar nele mostra a assinatura). Outra assinatura no mesmo PDF empilha o seu carimbo uma linha acima. Nas
  Configurações: rodapé ou cabeçalho, esquerda, centro ou direita, ou sem carimbo visível.
- **A assinatura** (`modulo/assinatura.js`, a mesma no aplicativo e na web): **PAdES**, embutida no PDF, que continua PDF
  (o SISDIA só aceita PDF), uma assinatura criptográfica por documento, em **atualização incremental** (as assinaturas
  anteriores continuam válidas); CMS SignedData com SHA-256 e sha256WithRSAEncryption; atributos assinados content-type,
  message-digest, signing-certificate-v2 (só o do signatário) e signature-policy-identifier da política
  **PA_PAdES_AD_RB v1.3** da ICP-Brasil (OID 2.16.76.1.7.1.11.1.3, hash SHA-256 da política e a URI dela, conferidos na
  LPA_PAdES.der do repositório da AC Raiz); sem signing-time e sem atributo não assinado (a política proíbe; a hora vai no
  `/M`); a cadeia que veio no .pfx no CMS. PDF protegido por senha e PDF certificado sem permitir alterações (DocMDP 1) são
  recusados, com uma frase curta.
- **O dicionário da assinatura**: `/Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached` (o padrão ETSI, que o Adobe
  Reader e o pyHanko validam). A política v1.3 pede `/PBAD_PAdES` e `/PBAD.PAdES`, que o Adobe e o pyHanko não conhecem; o
  motor também gera esse perfil (`assinaturaPerfil: "pbad"` nos ajustes), e a escolha final depende do teste com o
  certificado real no validar.iti.gov.br (ver Pendências).
- **Quem segura a chave**: no aplicativo, o Rust (`plugin/src/assinatura.rs`, com `p12-keystore`, que lê também os .pfx
  antigos com RC2/3DES, e `ring` para a RSA): a janela manda os atributos assinados e recebe só a assinatura; a chave
  decifrada fica na memória 2 minutos sem uso e some; senha e chave são zeradas (`zeroize`). Na web, o `node-forge` na
  própria aba. A leitura do PDF é do `pdf-lib` (só leitura: objetos, páginas, object streams); a atualização incremental,
  com tabela clássica ou xref stream conforme o original, é escrita pelo `assinatura.js`.
- **Testes**: `sh testes/assinatura/rodar.sh` (no CI, o job `assinatura`): PKI de teste (raiz → intermediária → titular
  fictício, .pfx moderno e antigo), PDFs de vários geradores (Google Docs, Word com object streams e xref stream,
  escaneado, PJe já assinado, páginas giradas com CropBox, formulário, linearizado, com senha), assinatura nos dois perfis
  e nas posições do carimbo, nova assinatura sobre os assinados, e a validação pelo pyHanko (íntegra, válida, confiável
  pela raiz de teste, cobertura, política e hash, e as anteriores intactas, com a mudança classificada como
  preenchimento de formulário).

### Reidentificar

**No card do caso** (14/11/2026, pedido do Promotor): a minuta que a IA escreveu sobre os autos anonimizados volta aos
nomes ali mesmo, sem trocar de aba. O botão **Reidentificar minuta…** do card abre uma janelinha: escolher o arquivo
(.docx, .txt ou .md; a cópia sai ao lado, com "(reidentificado)" no nome) ou colar o texto (o resultado fica para
copiar). Também dá para arrastar a minuta para o card. Vale o mapa daquele caso. Num caso com vários documentos, o
botão fica no primeiro card (o mapa é um só). Arrastada para fora dos cards, a minuta .docx/.txt entra na fila para ser anonimizada, como antes.

![A aba Reidentificar, com dados fictícios](docs/reidentificar.png)

A aba **Reidentificar** serve para o mapa de outro dia (a fila não guarda as levas antigas) e faz o que o 🔓 do Graphé
faz na minuta, com as mesmas funções do motor:

1. **Escolher o mapa…**. O mapa do Graphé também serve. O dicionário
   (token → nome) fica à vista em **Ver o dicionário**.
2. A minuta que a IA devolveu: **arquivos .docx, .txt ou .md** (ou arrastados para a janela, junto com o mapa), ou o
   texto **colado** na caixa.
3. Cada token do mapa volta a ser o nome — aceitando os delimitadores que a IA tenha trocado (`«»`, `<<>>`, `[[]]`,
   `{{}}`); o nome grego só é trocado com delimitador (um "Sócrates" solto pode ser o filósofo). O nome do arquivo
   também é reidentificado.
4. O **aviso** aponta o que sobrou: token fora do mapa, malformado ou que ficou. Confira esses pontos antes de usar.

O arquivo reidentificado sai **ao lado da minuta**, com `(reidentificado)` no nome; a minuta não muda. No .docx, a
troca é feita dentro de cada parágrafo (mesmo com o token partido em trechos de formatação diferentes, como o Word às
vezes grava), no corpo, nos cabeçalhos, nos rodapés, nas notas e nos comentários; o resto do arquivo sai igual. O texto
colado volta na tela, com **Copiar** e **Salvar como .txt…**.

**Ajustes**: os **contatos institucionais** que ficam em claro (um por linha; o padrão é o `ANON_INST_PADRAO` do
Graphé), o **🧠 Melhor Próximo Ato** (a chave da Anthropic, o prompt, o login do Google e o modelo), a checagem das regras ao abrir, a versão do motor em uso, **Atualizar regras** e **Voltar à versão anterior**.

## Baixar

Página do app: **https://consciencia.eco.br/incognitus/**. Os instaladores têm endereço fixo, que baixa sempre a versão
mais recente:

- Mac (universal, macOS 13+): `https://consciencia.eco.br/incognitus/mac`
- Windows (64 bits): `https://consciencia.eco.br/incognitus/windows`

Esses endereços são funções da Cloudflare no portal (repositório `claudiogonzaga/consciencia`, `functions/incognitus/`)
que entregam o arquivo da release mais nova do GitHub: a **rede do MPMT bloqueia o github.com** ("Violação de Filtro
Web"), e o consciencia.eco.br abre. A seção Downloads de graphe.consciencia.eco.br aponta para os mesmos endereços. Fora
da rede do MPMT, os do GitHub também servem:

- `https://github.com/claudiogonzaga/incognitus/releases/latest/download/Incognitus-macOS.dmg`
- `https://github.com/claudiogonzaga/incognitus/releases/latest/download/Incognitus-Windows.msi`

Cada versão (tag `v*`) publica no GitHub uma release, a mais nova, com os instaladores nesse nome fixo; o portal passa a
entregá-la sozinho (guarda 10 minutos). O repositório é **público** desde 09/11/2026 (decisão do Promotor).

**Atualizar**: ao abrir (se ligado nos Ajustes) ou em **Ajustes → Procurar versão nova**, o app pergunta pela versão mais
nova, como o Comentora — primeiro ao portal (`consciencia.eco.br/incognitus/versao`, que lê o GitHub do lado da
Cloudflare), depois direto ao GitHub. Se houver, uma faixa no alto oferece **Atualizar agora**: baixa o instalador para a
pasta Downloads (se a conexão cair, tenta de novo e retoma de onde parou) e o abre — no Mac, arrasta-se o Incognitus para Aplicativos (Substituir); no Windows, o `.msi` troca a
versão instalada. As regras continuam com a atualização própria, assinada (ver "O motor").

## Como abrir (o app ainda não tem assinatura digital)

- **Mac**: abra o `.dmg`, arraste o Incognitus para Aplicativos. Na primeira vez, o macOS avisa que não pode verificar o
  desenvolvedor: clique em **OK**, abra **Ajustes do Sistema → Privacidade e Segurança**, role até "O Incognitus foi
  bloqueado…" e clique em **Abrir Mesmo Assim** (pede a senha). Se aparecer "está danificado", rode uma vez no Terminal:
  `xattr -dr com.apple.quarantine /Applications/Incognitus.app`.
- **Windows**: rode o `.msi`. Se o SmartScreen avisar "O Windows protegeu o computador", clique em **Mais informações →
  Executar assim mesmo**. (Se o navegador bloquear o download, escolha "Manter".)

## O motor (as regras)

`motor/motor.js` é gerado por **`scripts/extrair_motor.mjs`** a partir do `graphe.js` (pasta irmã `../Graphe`):

- tira **só** o que o app usa — as funções que o `testes/anon/pipeline.js` do Graphé chama, mais o cabeçalho do
  `anonConcluir`, a escolha das páginas para o OCR, a reidentificação do 🔓 (`_anonReidentificarTexto_`,
  `_anonReidTitulo_`, `_anonSobrasReid_`) e os carimbos do PJe na saída (`_anonSemCarimbosSaida_`) — e, **pelo nome**
  (nunca por número de linha), tudo de que elas dependem. O `pipeline.js` vai junto, sem alteração;
- **um motor só** (pedido do Promotor, 09/11/2026): toda regra mora no `graphe.js`, inclusive a dos carimbos (que lá
  não está ligada na saída do Graphé); o número do motor (`ANON_VERSAO`) é o mesmo nos dois, e no Graphé ele não manda
  refazer nada (o gatilho de refazer é a `ANON_VERSAO_REFAZER`);
- o que no Graphé vem da planilha e do Apps Script (VARIAVEIS_GLOBAIS, equipe, propriedades, Logger) é o
  `motor/fonte/ambiente.js`: equipe vazia, contatos institucionais pelos Ajustes. A API do app é `motor/fonte/api.js`
  (versão 2, a da reidentificação: o app só aceita motor da sua versão de API);
- os comentários saem (o motor vai para um repositório público e eles citam casos);
- **trava** (`scripts/trava.mjs`): o build **para** se o motor tiver ID de arquivo do Drive, URL de WebApp, ID de
  planilha, token ou chave, e-mail, prompt de IA, código do Apps Script ou nome de pessoa — e lista o que achou. Nomes
  só podem estar nas listas de palavras do motor (léxicos do IBGE, municípios, prenomes gregos), na lista de
  autoridades públicas que o motor deixa em claro (`ANON_LISTA_BRANCA_FIXA`) e nos contatos institucionais;
- **suíte** (`scripts/regressao_motor.cjs`): o `testes/anon/regressao.js` do Graphé (63 casos fictícios), **sem
  alteração**, rodando sobre o `motor.js` num contexto limpo, sem nada do Apps Script; depois os mesmos casos pela
  API do Incognitus — cada um com a **volta**: os autos anonimizados, reidentificados com o próprio mapa, não podem guardar
  token nem sobra —, a paridade caso a caso com o `pipeline.js`, os testes dos carimbos na saída e os da compactação
  (`modulo/compactar.js`; com o motor 1.13.0 em diante, a paridade dela com as funções do Graphé). Só aceita o motor
  com **"0 falhas"** em tudo (94 casos em 09/11/2026).

```bash
node scripts/extrair_motor.mjs            # monta motor/ e o motor embutido no app (modulo/motor/)
node scripts/regressao_motor.cjs          # só a suíte
```

### Atualização das regras pelo GitHub

O app baixa as regras de um repositório **público** só com o motor (`claudiogonzaga/incognitus-motor`, ainda **não
criado** — ver Pendências): `motor.js`, `manifesto.json` (versão = `ANON_VERSAO`, data, sha256) e
`manifesto.json.sig` (Ed25519). Ao abrir (se ligado nos Ajustes) e no botão **Atualizar regras**: baixa o manifesto,
**confere a assinatura** com a chave pública embutida no app (`motor/chave_publica.txt`), compara a versão, baixa o
`motor.js`, **confere o sha256**, **roda os 63 casos embutidos** num worker à parte e só então troca. A versão
anterior fica guardada (**Voltar à versão anterior**). Assinatura adulterada, sha256 errado ou caso falhando: nada muda.

```bash
scripts/publicar_motor.sh                 # extrai → suíte → casos do app → assina → commit + tag + release
scripts/publicar_motor.sh --sem-publicar  # tudo menos a publicação
```

A chave privada fica em `_segredo/motor_ed25519.pem` (fora do git, permissão 600, nunca impressa). **Faça uma cópia de
segurança dela**: sem ela, só um app novo (com outra chave pública) aceitaria regras novas.

## As ferramentas embutidas (sidecars)

`pdftotext` e `pdftoppm` (poppler) e `tesseract` com o modelo `por`, chamados **como o serviço do Graphé**
(`cloudrun-pdftotext/main.py`): `pdftotext -layout arquivo -` (um `\f` por página); páginas fracas pelo critério do
Graphé (`_pdfPaginasFracas_`); cada uma, `pdftoppm -r 200 -gray` + `tesseract -l por`; o texto do OCR só entra se tiver
mais texto útil (critério do serviço, com a semântica do Python: quebras de linha, `\d`/`\s` Unicode, `rstrip`).

Versões, para bater com o serviço (que roda em `python:3.11-slim`, Debian 13): **poppler 25.02.0** (o mais próximo do
25.03 do Debian publicado no conda-forge), **tesseract 5.5.0** e o `por.traineddata` do **tessdata_fast 4.1.0** — o
mesmo arquivo do pacote `tesseract-ocr-por` do Debian (sha256 `c4932b93…`, conferido).

```bash
python3 scripts/sidecars.py mac        # Mac: arm64 + x86_64 → universais (conda-forge via micromamba)
python scripts/sidecars.py windows     # Windows x64 (pip install pefile)
```

Licenças: o poppler é **GPL**; o tesseract, Apache-2.0. Os textos das licenças de todos os pacotes embutidos, as
versões e onde está o código-fonte vão dentro do app (`LICENCAS-terceiros/LEIA-ME.txt`). O workflow anexa o código-fonte
do poppler aos instaladores. A fonte do PDF é a DejaVu Sans Mono (licença livre, `plugin/recursos/fontes/LICENSE_DEJAVU`).

**A anonimização rigorosa** usa o modelo **inples-tech/anonimato-ner-ptbr** (Apache-2.0; BERT em português, int8,
rótulos PESSOA, ORG, LOCAL e ENDERECO), numa revisão fixa do Hugging Face e conferido por sha256
(`plugin/src/ner.rs`). Não vai no instalador: o app baixa na primeira vez que a opção é ligada, para a pasta de dados
dele. Roda na própria janela, com o **onnxruntime-web** 1.31.1 (MIT, `modulo/vendor/onnxruntime-web/`), em alguns
Web Workers em paralelo (`modulo/ner_worker.mjs`); o tokenizador WordPiece é nosso (`modulo/ner.js`) e bate com o
original. Nada sai do computador, além do download do modelo. Nos testes, `SKIA_NER_DIR` aponta uma pasta com o
`model.onnx` e o `tokenizer.json`; sem ela, a seção do modo rigoroso do `testes/e2e.py` é pulada. O CI baixa o modelo
(com cache) e roda essa seção no Mac e no Windows.

**A logo** (14/11/2026): uma placa de travertino gravada INCO · GNI · TUS, com uma faixa de sombra sobre o GNI
(`scripts/icone/logo-pedra-original.jpeg` → `icone.png` → `npx tauri icon`); a janela seguiu a placa: tons de pedra,
tinta escura, títulos gravados e a régua como a faixa de sombra. **O tema** (09/11/2026, romano): travertino, tinta sépia e vermelho pompeiano; os títulos na **Cinzel**, as capitais das
inscrições romanas (SIL Open Font License, `modulo/fontes/OFL-Cinzel.txt`; a Trajan, que inspirou o pedido, é paga e não
pode ir dentro do app); ao fundo, as colunas do Fórum em aquarela com a inscrição NOMEN · ABIT · FORMA · MANET ("o nome
sai, a forma fica") e o NOMEN raspado a cinzel, como na *damnatio memoriae*, com uma sombra caindo sobre ele
(`scripts/fundo/gerar_fundo.py` → `modulo/fundo.webp`).

## Desenvolvimento

```bash
npm ci
python3 scripts/sidecars.py mac                              # uma vez (fica em .ferramentas/, fora do git)
npx tauri dev                                                # o app
npx tauri build --target universal-apple-darwin --bundles dmg
cargo test --manifest-path src-tauri/Cargo.toml -p incognitus -p tauri-plugin-anonimizacao   # PDF, assinatura, versões, .docx, e a janela falando com o plugin
node testes/compactar/compactar.test.cjs                     # a compactação da saída (e a paridade com o graphe.js, se a pasta do Graphé estiver ao lado)
python3 testes/e2e.py                                        # ponta a ponta (depois de: npx tauri build --debug --no-bundle)
SKIA_E2E_SO=casos python3 testes/e2e.py                      # só a seção 7 (vários documentos do mesmo caso); =rigoroso, só a 6
python3 scripts/icone/gerar_icone.py && npx tauri icon scripts/icone/icone.png   # o ícone (depois: rm -r src-tauri/icons/{android,ios})
```

O **teste de ponta a ponta** gera 3 PDFs **fictícios** (texto, escaneado, misto), roda o app de verdade (modo de teste,
`SKIA_E2E`, com dados e cache à parte) e confere: nomes de saída = os de entrada com `_anon`, nenhum dado de pessoa fictícia
em claro, originais intactos, uma folha por página + cabeçalho, 11 pt, o mapa ao lado; a **reidentificação** com o mapa
que o app gravou (texto colado, minuta .txt e .docx com um token partido em dois trechos de formatação, no corpo, no
cabeçalho e no nome do arquivo); a atualização assinada das regras (e a recusa da adulterada); e a **extração idêntica,
byte a byte, à do `main.py` do serviço** rodando localmente com as mesmas ferramentas. Com `SKIA_NER_DIR`, a
**anonimização rigorosa** (seção 6); e sempre um **caso com vários documentos** (seção 7: PDF, .docx com o nome da
pessoa no título e .txt do mesmo caso, mais um PDF de outro caso — um mapa só, nome do arquivo sem nomes, Separar).

O app de teste divide a identidade com o Incognitus instalado: com ele aberto, o teste para. Para não fechar o
instalado, monte o de teste com outra identidade e avise o teste:
`npx tauri build --debug --no-bundle --config '{"identifier":"br.eco.consciencia.incognitus.teste"}'` e
`SKIA_E2E_OUTRA_IDENTIDADE=1 python3 testes/e2e.py`.

**Build e entrega**: `.github/workflows/build.yml` (Actions → build → Run workflow, ou tag `v*`): macOS universal (`.dmg`)
e Windows x64 (`.msi`), como artefatos; com tag, também numa Release em rascunho.

Nunca use dados reais de processos em testes, exemplos, commits ou logs.

## Módulo do Graphé Desktop

O Incognitus segue o contrato de módulo do Graphé Desktop (`MODULOS.md`, no repositório dele): o mesmo código serve ao
app avulso e ao Graphé Desktop, que o hospeda como mini-app.

**A página não pode dormir** (14/11/2026). No Mac, com a janela fora da tela (outra mesa, app em tela cheia,
minimizada), o WebKit freia os timers e, depois de uns 5 minutos, suspende a página inteira: o motor e a leitura
rigorosa congelavam no meio, sem CPU, até a janela voltar. O plugin resolve isso para toda janela do app, também a do
hospedeiro (`on_webview_ready` → `plugin/src/acordado.rs`): desliga no WKWebView a supressão de processo pela
visibilidade e o freio dos timers de página escondida, põe a política de página inativa em "nenhuma" e desliga a
detecção de oclusão (as três primeiras são preferências do WebKit; só são chamadas se existirem). Enquanto a fila roda, o
app também declara ao macOS uma atividade iniciada pelo usuário (`plugin:anonimizacao|acordado`), que impede o repouso
automático do Mac no meio de um lote; no Windows, uma Web Lock segura a página. A janela do app avulso tem ainda
`"backgroundThrottling": "disabled"`.

- **`plugin/`**: o crate `tauri-plugin-anonimizacao`. `init()` é o app avulso (dados na raiz da pasta de dados do app,
  como sempre); `init_como_modulo()` é o hospedado (dados em `<dados do hospedeiro>/modulos/incognitus/`, cache em
  `<cache>/modulos/incognitus/`). O comando `info` diz qual dos dois. As permissões: `anonimizacao:default` (a janela
  do Incognitus) e `anonimizacao:api` (o que o hospedeiro chama da janela principal dele para ler os autos:
  `info`, `preparar_arquivo`, `extrair_texto`, `ocr_pagina`, `limpar_arquivo` e `motor_ativo`).
- **`modulo/`**: a janela, copiada como está, e o `modulo.json` (id `incognitus`, sidecars, recursos nos mesmos
  caminhos do app avulso, e os arquivos do motor embutido que o hospedeiro pode carregar). Hospedada, a janela esconde
  a atualização do app; a atualização assinada das regras vale nos dois modos.
- **`src-tauri/`**: o app avulso, que é o plugin mais a janela, com a atualização do próprio app.

A versão do `modulo.json`, a do `plugin/Cargo.toml` e a do app (`src-tauri/Cargo.toml`) andam juntas, com a do
`tauri.conf.json` e a do `package.json`, como antes; um teste do plugin e um do app param se as três primeiras divergirem.

## Pendências (09/11/2026)

- **Assinar, com o certificado real** (01/12/2026): o validar.iti.gov.br só analisa assinatura de certificado ICP-Brasil
  (com a cadeia de teste, responde "apenas assinaturas desconhecidas"). Falta: assinar um PDF com o A1 real nos dois
  perfis do dicionário (o ETSI, padrão, e o PBAD da política v1.3) e passar os dois no validador do ITI e no Adobe
  Reader; ficar com o que o ITI aprovar (se for só o PBAD, o Adobe mostra a assinatura como não verificável). Também:
  conferir a Ação Rápida no Finder e o menu do Windows num computador de verdade. **Fase 2**: token A3 (PKCS#11) — o
  motor já só pede a cadeia e a assinatura dos atributos; basta outra origem para a chave no `assinatura.rs`
  (`cryptoki`); e AD-RT (carimbo do tempo de uma ACT ICP-Brasil), que a política v1.3 de AD-RB não permite.

- **Regras que atualizam sem reinstalar**: o repositório público só das regras (`claudiogonzaga/incognitus-motor`) não
  foi criado. As regras já estão públicas, no repositório do app, e hoje chegam com a versão nova dele (botão Atualizar).
  Para as regras atualizarem sozinhas, entre uma versão e outra do app: `gh repo create claudiogonzaga/incognitus-motor
  --public` e `scripts/publicar_motor.sh` (pede a confirmação do Promotor).
- **Assinatura digital**: sem Developer ID da Apple nem certificado de código para Windows, ficam os avisos do Gatekeeper
  e do SmartScreen (ver "Como abrir"). Ao assinar e notarizar no Mac, religar o *hardened runtime* exige também assinar
  as dylibs dos sidecars com a mesma equipe (ou o direito `com.apple.security.cs.disable-library-validation`).
- **Licença** do próprio Incognitus e do motor publicado: não definida.
- **Bateria com autos reais** (09/11/2026, pedido do Promotor; tudo no computador, na pasta temporária da sessão, apagado
  no fim; nada real em teste, commit ou log). Rodadas: 5 autos de Downloads, 10 casos da φ.26 (os de mais erros na coluna
  ERROS_ANONIMIZACAO) e 2 lotes de 5 autos inéditos; cada padrão de vazamento foi para o `graphe.js`, com exemplo
  fictício, e voltou por extração (d749ec4 → 10b1120: a suíte foi de 69 a 104 casos). Os maiores: o **prenome sozinho**
  de quem tem token na prosa (um réu ficava 31 vezes em claro); a parte com patente ou função antes do nome; o
  formulário pontilhado; o cabeçalho de termo e o andamento do PJe com o prenome; a filiação partida em colunas; a
  página escaneada do e-SAJ que não ia ao OCR (47 páginas sumiam sem aviso). Na camada do Incognitus: os carimbos
  ICP-Brasil em várias linhas, na diagonal e estropiados pelo OCR (hoje no `graphe.js`, `_anonSemCarimbosSaida_`).
  **Prova final**: um lote de 5 autos inéditos (339 páginas), guardado sem olhar até o motor final, saiu **sem nome de
  parte, vítima ou testemunha em claro** — o que sobra em claro é autoridade (regra 4), lugar e precedente citado (que
  não se mascara, decisão do Promotor). Ficaram para a versão seguinte: o endereço partido pela quebra de linha depois
  do "n.°" e o carimbo com o "eletronicamente" cortado; e o motor não tem como pegar o prenome de quem nunca aparece
  com o nome inteiro (ex.: "as amigas FULANA e BELTRANA").
- **Nome**: o app se chamava Skiá até a 0.2.0; o repositório virou `claudiogonzaga/incognitus` em 09/11/2026 (o nome
  antigo redireciona). A pasta (`CODIGO/Skia`), as variáveis de teste (`SKIA_E2E`, `SKIA_DADOS`…) e a API do motor
  (`SkiaMotor`) ficaram com o nome antigo, de propósito (são internas).
- **Ícone** (06/11/2026, a pedido do Promotor): uma mão grega faz sombra sobre a inscrição de uma coluna jônica, e a
  sombra esconde o meio das linhas; moldura de meandro do Phylax. Gerado por `scripts/icone/gerar_icone.py` (SVG → PNG
  pelo `rsvg-convert`).
- No Windows, o teste de ponta a ponta roda no CI (instalando o `.msi`); a instalação de um motor assinado só é testada
  onde está a chave privada (aqui), lá só a recusa de assinatura inválida.

## Estrutura

```
motor/            motor.js (gerado), manifesto + assinatura, casos.json, chave_publica.txt; fonte/: ambiente.js e api.js
modulo/           a janela (HTML/JS/CSS simples), assinatura.js e assinar_janela.js (o Assinar), worker.js (o motor no Web Worker), casos.js,
                  compactar.js (a compactação da saída, depois do motor), motor/ (o embutido) e o
                  modulo.json (o contrato de módulo do Graphé Desktop)
plugin/           o crate tauri-plugin-anonimizacao (comandos `plugin:anonimizacao|…`): sidecars (ferramentas.rs), PDF de
                  saída (pdf.rs), motor e atualização dele (motor.rs), minutas da reidentificação: .txt e .docx
                  (reid.rs), o Assinar (assinatura.rs: o certificado, a chave e a Ação Rápida; biometria.rs: Touch ID e
                  Windows Hello), comandos (lib.rs), permissões (permissions/default.toml: os conjuntos default e api)
src-tauri/        o app avulso: o plugin com init(), a janela main em ../modulo, ícones, instalador e a atualização do
                  app (atualizar.rs)
scripts/          extrair_motor.mjs, trava.mjs, regressao_motor.cjs, assinar_motor.mjs, publicar_motor.sh, sidecars.py,
                  montar.mjs (o `montar` do modulo.json), icone/gerar_icone.py
testes/           gerar_pdfs.py (PDFs fictícios) e e2e.py; assinatura/ (a bateria do Assinar: rodar.sh); compactar/ (a compactação)
_segredo/         a chave privada do motor (fora do git)
```
