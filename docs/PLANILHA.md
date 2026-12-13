# A Mesa de trabalho sincronizada com uma planilha do Google (Incognitus web, 0.11.0 — 09/12/2026)

Pedido do Promotor: "vc altera no incognitus, na sua conta do google, e ele altera na planilha -- e vice e versa";
"só a pessoa dona daquela conta do google vê os dados". Só na versão web; no aplicativo e no Graphé Desktop os ganchos
ficam inertes (sem `window.SkiaSinc`).

## Como usar

**Planilha** (no alto da Mesa) → cole o link da planilha → **Ligar** → aprove a janela do Google e confirme a planilha
no seletor do Google → **marque as abas** que quer sincronizar (ver "A escolha das abas") → **Sincronizar estas abas**.
Daí em diante a mesa e a planilha andam juntas. Sem planilha: **Criar uma planilha nova** (aba
CASOS com as colunas do contrato). O selo mostra o estado: em dia, enviando, reconectar (o acesso do Google dura cerca
de 1 hora; renovar pede um clique), sem acesso, conflitos.

## Arquivos

| Arquivo | O que é |
|---|---|
| `web/sinc_nucleo.js` | as regras, sem rede: o contrato, os formatos, a junção de três pontas, o ID_ATO no formato do Graphé |
| `web/sinc.js` | o transporte (API do Sheets e do Drive, direto do navegador), o ritmo, a gravação conferida e a janela "Planilha" |
| `web/tauri-web.js` | o acesso do Google (`drive.file` + `openid email`, com a conta conferida), a guarda por conta cifrada (`IncognitusGoogle`) |
| `modulo/app.js` | os ganchos: `porCampo` avisa a sincronização; `window.SkiaMesa`; as linhas "só na planilha"; o status pelo texto |
| `testes/sinc/*.cjs` | `node testes/sinc/nucleo.test.cjs` e `node testes/sinc/transporte.test.cjs` (API de mentira, dados fictícios) |
| portal: `functions/incognitus/webapp/_middleware.js` | CSP; `/google-cliente` devolve também o e-mail da sessão, a chave do seletor e a chave da guarda |

## O contrato da planilha

Cabeçalho na linha 1; colunas pelo NOME, sem os enfeites ("🤖 FEEDBACK_PARA_IA" vale FEEDBACK_PARA_IA). Aba compatível:
PJE (ou SIMP, ou NUMERO) + STATUS + ID_ATO. Coluna fora do mapa nunca é tocada; o Incognitus não apaga nem ordena linha e
não escreve na linha 1 (salvo criar a ID_ATO, a pedido). Abas ligadas: as que a pessoa marcou na escolha das abas
(OFICIOS e ATAS_E_ATENDIMENTOS, só para leitura: ver "As guias da Mesa").

| Campo da mesa | Coluna | Sentido |
|---|---|---|
| pje | PJE / SIMP / NUMERO | só da planilha (vai ao criar a linha) |
| status, requerido, autor, prazo, urgencia, proximoAto, feedback, feedbackIa, modeloIa | STATUS, REQUERIDO, AUTOR_MINUTA, ULTIMO_DIA_DO_PRAZO, URGENCIA_DO_ASSUNTO, PROXIMO_ATO, FEEDBACK, FEEDBACK_PARA_IA, MODELO_IA | os dois |
| linkMinuta, template | LINK_MINUTA, TEMPLATE | para a planilha só em célula vazia |
| dataMinuta, linkPdf, linkPasta, linkTranscricao, obs | DATA_DA_MINUTA, LINK_PDF, LINK_PASTA_DO_CASO, LINK_TRANSCRICAO, OBS | só da planilha |
| badges, lapide, arquivado, aprendizado, local | — | só locais |

Decisões do levantamento (09/12/2026, planilha real e cópia): os links são texto puro (URL), o prazo é número de série
com formato `dd/MM/yyyy`, a validação do STATUS é lista sem rejeição (aceita sufixos como " | PCA"), e o FEEDBACK do
Graphé é um texto composto (estrelas + badges do Graphé + recado). As badges do Incognitus (outras) ficam locais; o
FEEDBACK sincroniza como texto inteiro.

## A junção

O espelho guarda o valor de cada célula na última sincronização. Por célula: só a mesa mudou → planilha; só a planilha
→ mesa; as duas → vence a planilha e o valor da mesa vai para "Conflitos", com "Manter o meu". O espelho só anda para o
que foi gravado e conferido.

**A gravação conferida**: depois de gravar, relê a coluna ID_ATO. Se a planilha foi reordenada entre a leitura e a
gravação (o Graphé ordena a cada 10 min), a célula que foi para a linha errada volta ao valor que tinha e a gravação vai
para a linha certa (teste "reordenada no meio").

**Linhas**: linha ativa da planilha que nenhum caso tem entra na mesa como "só na planilha" (sem autos aqui; "＋ autos"
anonimiza e o caso é achado pelo número). Caso com autos e sem linha: liga pelo número, se houver linha nova com ele; se
não, "Pôr na planilha" cria a linha em cima (linha 2), A MINUTAR, com ID_ATO novo. Linha apagada: o caso só da planilha
sai da mesa; o que tem autos fica, marcado.

## Devolver para a IA refazer (12/12/2026)

Pedido do Promotor: devolver a minuta "não para refazer, corrigir a equipe, mas para a IA refazer, corrigir". O status é
`🤖 PARA IA REFAZER`, o mesmo nas duas pontas (no Graphé, `_STATUS_IA_REFAZER_`), e atravessa a planilha como texto, nos
dois sentidos.

- **Painel lateral**: "Avaliar e devolver para a IA refazer" pede o **Feedback para a IA** (o recado é obrigatório), põe o
  status e, se os autos estão aqui, a IA refaz na hora: com a conversa do 🧠 aberta, a mesma conversa reescreve a peça
  (como o "➕ Complementar"); sem ela, uma conversa nova leva o recado e a minuta anterior, se o app a guardou.
- **🤖 Refazer os devolvidos** (barra de ações): todos os casos com esse status e recado escrito, marcados ou não — os que
  o Promotor devolveu no painel do Graphé chegam por aqui. Um caso abre a janela do 🧠; vários, a janela do lote.
- Refeita, a minuta volta a `PARA PROMOTOR CORRIGIR | MPA` (por `IA`, que o diário marca como `origemIa`).
- **Exceção à regra de baixo**: o FEEDBACK_PARA_IA, e só ele, vai à IA neste caso — é o recado que o Promotor escreveu para
  ela. Antes de sair, passa pelo mapa do caso (os nomes viram tokens) e pelo porteiro, como o que se digita na janela do 🧠.

## Corrigida pelo Promotor: o marca-texto amarelo sai (12/12/2026)

Pedido do Promotor: "Quando eu coloco corrigido pelo promotor no status, automaticamente ele tira o marca-texto amarelo
de toda a minuta", "sempre nos dois". Quando o status vira `CORRIGIDO PELO PROMOTOR (ENVIAR)` (no painel, na mesa ou
vindo da planilha), o Incognitus tira o realce da minuta que ele guarda: o editor, o destaque `==assim==` do texto da IA,
o .docx que ele gravou e o arquivo com os nomes reais. O Google Doc do LINK_MINUTA é do Graphé: o status chega à
planilha, o diário chama o onEdit e a rodada de 5 min do Graphé tira o amarelo do Doc. Só o amarelo sai.

## As guias da Mesa (12/12/2026)

Pedido do Promotor: "abas, só que essas abas ficam em cima": "do judicial, do extrajudicial e dos ofícios, e dos atendimentos
e atas, igual está no Graphé. Mas deve ser possível transitar entre essas abas".

No alto da Mesa há quatro guias, uma para cada aba de trabalho da planilha do Graphé, com o número de casos vivos de
cada uma: **Judicial** (JUDICIAL), **Extrajudicial** (EXTRA), **Ofícios** (OFICIOS) e **Atendimentos e atas**
(ATAS_E_ATENDIMENTOS). O clique troca de guia; com o foco nelas, ← → Home End andam entre elas. A guia aberta fica
guardada nos ajustes. "abrir na planilha" leva à aba correspondente.

- **A mesa, os filtros, o painel lateral e a barra de ações mostram só a guia aberta.** O que está marcado em outra guia
  espera lá; "Anonimizar" sem nada marcado vale para as linhas que faltam na guia aberta; o 🧹 Limpar também.
- **Judicial e Extrajudicial recebem autos.** Os arquivos entram na guia aberta (`i.guia`) e o caso nasce nela (campo
  local `guia`). Na Extrajudicial, o número é o do SIMP, tirado do nome do arquivo (`000123-005_2026`) ou do rótulo; o
  número de processo citado no texto não muda a guia. O caso ligado à planilha fica na guia da aba dele. O caso que
  ainda não está na planilha pode trocar de guia e ter o número escrito no painel lateral (campos "Número" e "Guia").
- **"＋ autos"** num caso que só existe na planilha: os arquivos escolhidos entram naquele caso (`paraRec`), mesmo sem
  o número no texto.
- **"Pôr na planilha"** cria a linha na aba da guia do caso (`abaDoRec`); sem guia, na aba do número, como antes.
- **Ofícios e Atendimentos e atas vêm da planilha e são só de leitura** (só na web). O contrato é por tipo de aba
  (`TIPOS`, em `sinc_nucleo.js`): OFICIOS = NUMERO_OFICIO + STATUS + ID_ATO; ATAS_E_ATENDIMENTOS = SIMP + ID_ATO, sem
  STATUS. Todos os campos são "←". Motivo: o diário do Graphé (`SINC_ABAS_DADOS`) só aplica os efeitos da edição na
  JUDICIAL e na EXTRA; escrever nas outras duas deixaria a célula mudada sem o onEdit. Para abrir a escrita, primeiro o
  Graphé precisa aceitar essas abas no diário.
- **O que entra na mesa**: ofício que não foi enviado (STATUS sem ENVIADO, fora "ENVIADO ASSESSORIA") nem tem status
  final; atendimento ou ata com o ATENDIDO preenchido e que deve o cadastro no SIMP ("A CADASTRAR"), ou dos últimos 30
  dias. O que deixa de ser trabalho sai da mesa na leitura seguinte.
- **A ligação feita antes das guias** (só JUDICIAL e EXTRA) ganha sozinha as abas OFICIOS e ATAS_E_ATENDIMENTOS, se a
  planilha as tiver. No aplicativo de mesa, que não sincroniza, só aparecem as guias Judicial e Extrajudicial.

## A Mesa igual à planilha (13/12/2026)

Pedido do Promotor: a Mesa "deveria estar sincronizada com a tabela, a refletir tudo que está na tabela Graphé, na mesma
ordem, com o mesmo status"; um procedimento aparecia "devolvido para o promotor" quando "já foi até lançado no SIMP".

**O que causava o status velho** (três coisas, todas corrigidas):

1. **Uma linha por ato, um registro por número.** Na planilha, o mesmo número tem uma linha para cada ato. Na Mesa, os
   autos de um número ficam num registro só (o caminho do mapa sai do nome do arquivo). Quem punha de novo os autos de
   um procedimento, para minutar o ato novo, caía no registro preso à linha do ato ANTIGO e via o status dele. Agora os
   autos passam para a linha do ato novo: em `garantirRec` (`modulo/app.js`), quando o registro está preso a uma linha
   finda (LANÇADO SIMP, PETICIONADO PJE, FEITO, MAS NÃO UTILIZADO) ou que saiu da planilha e há linha viva do mesmo número
   na mesma aba, ou quando a pessoa clica "＋ autos" em outra linha; e em `passarAosAtosNovos` (`web/sinc.js`), a cada
   leitura. `passarAutos` leva o mapa e os documentos; a conversa do 🧠 e a PCA do ato antigo não vão junto. Nada do ato
   antigo é escrito na linha nova.
2. **A linha que saiu da aba** (apagada, arquivada na `_arq`): o caso com autos ficava com o último status lido, sem
   aviso. Agora a linha aparece esmaecida, com a etiqueta "fora da planilha"; se houver ato vivo do mesmo número, os
   autos vão para ele (item 1).
3. **A Mesa parada sem avisar.** O acesso do Google dura cerca de 1 hora; vencido, a Mesa mostrava a última leitura como
   se fosse a planilha de agora, e só o selo dizia "reconectar". Agora: (a) **sem acesso à planilha, a Mesa não mostra
   nada** (pedido do Promotor: "ele só mostra quando tem acesso à tabela, que é o banco de dados dele"): com a planilha
   ligada, as linhas, o painel, os filtros e a barra de ações só aparecem depois de uma leitura boa nesta visita e
   enquanto o acesso vale (`SkiaSinc.temAcesso`, `mesaFechada` em `modulo/app.js`); acesso vencido, sem permissão, erro
   ou sem conexão fecham a Mesa, e os casos, que continuam guardados, voltam com a leitura seguinte; (b) uma **faixa**
   diz o motivo e traz o botão (Reconectar, Tentar de novo, Escolher no Drive); (c) o **primeiro clique na página** renova
   o acesso sozinho (a janela do Google abre e fecha; ajuste "Reconectar ao Google sozinho", ligado por padrão; uma
   tentativa a cada 10 minutos). Sem planilha ligada, e no aplicativo de mesa, a Mesa é a de sempre.

**A mesma ordem.** Cada leitura guarda a posição de cada linha (`est.ordem`, `SkiaSinc.ordem(rec)`). A Mesa e o painel
lateral mostram os casos nessa ordem, os que têm autos aqui e os que só existem na planilha, misturados; o que ainda
não tem linha na planilha (autos que acabaram de entrar) fica em cima. Os documentos de um mesmo caso ficam juntos.

**O que continua de fora**: as linhas findas da JUDICIAL e da EXTRA (LANÇADO SIMP, PETICIONADO PJE, FEITO, MAS NÃO
UTILIZADO) que não têm autos neste navegador — são milhares e não são trabalho. As que têm autos aqui aparecem, esmaecidas,
com o status da planilha, até saírem no 🧹 Limpar.

**O REQUERIDO** ganhou coluna na Mesa (JUDICIAL e EXTRA), logo depois do número.

**As guias** ficam na barra da Mesa, coladas ao título "Mesa de trabalho", e levam o nome que a aba tem na planilha:
JUDICIAL, EXTRA, OFICIOS, ATAS_E_ATENDIMENTOS.

### A escolha das abas

Pedido do Promotor: "deve ser possível escolher quais planilhas ... do arquivo você quer sincronizar"; "isso evita esse
tipo de erro" (a Mesa dizia que a planilha não tinha a aba OFICIOS: a ligação era de antes das guias, só com JUDICIAL e
EXTRA, e as outras duas só entravam na primeira leitura depois de reconectar).

Ao ligar uma planilha, a janela lista as abas do arquivo (sem as ocultas e sem o diário) com o que o Incognitus achou em
cada uma. Vêm marcadas as quatro do Graphé que existirem; se a planilha não é a do Graphé, todas as que servem. Aba que
serve = tem a coluna do número e, onde o tipo pede, o STATUS (`abaServe`). As demais aparecem numa lista à parte e não
entram. Com a planilha já ligada, **Escolher as abas** reabre a lista. Aba desmarcada: os casos que só existiam nela saem
da Mesa; os que têm autos aqui ficam, sem a ligação. Depois da escolha (`lig.escolhida`), nenhuma aba entra sozinha.

O nome da aba é comparado sem acento e sem caixa para saber o tipo e a guia (`tipoDaAba`, `guiaDaAba`): "Ofícios" é
OFICIOS; "Atendimentos e atas" é ATAS_E_ATENDIMENTOS. Aba de outro nome que segue o contrato padrão entra na guia JUDICIAL.

## O diário (SINC_INCOGNITUS) e o Graphé

Gravação pela API não dispara o onEdit. Cada célula gravada vira uma linha no diário (aba oculta SINC_INCOGNITUS, que o
Graphé cria em ⚙️ Configurações → 🔗 Incognitus: preparar a planilha). A rodada de 10 min do Graphé
(`_sincIncognitusProcessar_`, no começo do `manterAbasOrdenadas`) acha a linha pelo ID_ATO e chama o onEdit com o evento
montado (`sincExterno`; `origemIa` quando foi a IA): carimbos, ciclos, retrabalho, caso que volta, ordenação. Sem a aba,
o Incognitus grava as células e não anota nada.

## Só o dono da conta vê

O navegador fala direto com o Google, com o acesso da própria pessoa (nada de token compartilhado; nada passa pelo
portal). O acesso do Google é conferido contra o e-mail da sessão do portal. A Mesa e o espelho ficam no IndexedDB
separados por conta e cifrados (AES-256-GCM) com uma chave que o portal deriva do e-mail (HMAC do segredo do portal).
Nada que veio da planilha (requerido, feedback, obs) entra em pedido à IA — salvo o FEEDBACK_PARA_IA da minuta devolvida
para a IA refazer, com tokens e porteiro (acima).

## Configuração (já feita em 09/12/2026)

- Google Cloud, projeto do cliente web do Incognitus: Sheets API, Drive API e Picker API ativadas; chave de API
  "Incognitus web - seletor do Google (Picker)", restrita à Picker API e a `https://consciencia.eco.br/incognitus/webapp/*`.
- Cloudflare Pages (projeto consciencia): `INCOGNITUS_WEB_PICKER_CHAVE`.
- Publicar só o código da web, sem baixar o node_modules: `MONTAR_SEM_VENDOR=1 node web/montar.mjs <pasta>`.
