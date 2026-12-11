# O Qwen do servidor

A IA "Qwen do servidor" da Minuta pelo modelo (desde a 0.9.7) é o Ollama de um Mac do gabinete, sem chave. Ela é a
mesma IA nas duas etapas, escolher e preencher.

```
navegador (versão web, convidado com login do Google)
  └─ /incognitus/webapp/ia-local/api/chat   função do Pages: confere a sessão, põe o segredo (variável QWEN_SEGREDO)
       └─ túnel da Cloudflare (qwen.<domínio>)
            └─ porteiro (127.0.0.1:11436): confere o segredo, só /api/chat, /api/tags e /api/version
                 └─ Ollama (qwen3.5:9b)

aplicativo (Tauri)
  └─ o endereço configurado na Minuta pelo modelo (o Ollama direto, ou o porteiro com senha na rede local)
```

Só o texto anonimizado vai ao Qwen. O mapa nunca sai do computador de quem usa (nem do navegador, na web).

## O porteiro

`porteiro_qwen.py` usa só a biblioteca padrão do Python 3.9.

- **Túnel** (sempre ligado): escuta em `127.0.0.1:11436` e exige o cabeçalho `X-Qwen-Segredo`. O segredo fica em
  `~/.qwen-servidor/segredo` e é o mesmo da variável `QWEN_SEGREDO` do projeto do Pages.
- **Rede local** (opcional, desligada por padrão): com `QWEN_REDE=0.0.0.0:11435`, ele também escuta na rede e exige
  `Authorization: Bearer <senha>`, com a senha em `~/.qwen-servidor/senha`. No aplicativo, a senha vai em "Senha do
  servidor", na Minuta pelo modelo. Atenção: na rede local o tráfego é HTTP, sem cifra.
- O pedido é refeito só com os campos conhecidos. O modelo tem de estar instalado. O contexto vai até 65.536 tokens e a
  saída até 16.384.
- A resposta sai aos pedaços (NDJSON), com uma linha em branco a cada 10 s enquanto o Qwen lê os autos, para que o
  túnel e a função não derrubem a conexão.
- O log tem só a hora, o caminho, o código, os tamanhos e a duração. Nada do conteúdo vai para ele.

Para instalar como serviço do macOS (sobe com o Mac):

```bash
sudo bash servidor/instalar_porteiro.sh http://<ip-do-ollama>:11434
```

## O aplicativo na rede local (o MacBook Air M2)

No Mac servidor, com o repositório baixado, ligue a rede local no endereço em que o M2 o alcança. O do Tailscale
(`tailscale ip -4`) é o melhor: o tráfego vai cifrado e funciona fora do gabinete. O IP da rede do gabinete também
serve, mas sem cifra.

```bash
sudo QWEN_REDE=<ip>:11435 bash servidor/instalar_porteiro.sh
pbcopy < ~/.qwen-servidor/senha        # copia a senha sem mostrá-la
```

Se o endereço ainda não existe quando o Mac liga (o Tailscale sobe depois), o porteiro tenta de novo a cada 30 s, sem
derrubar o túnel.

No Incognitus do M2, na Minuta pelo modelo, com a IA "Qwen do servidor":

- Endereço: `http://<ip>:11435`
- Senha do servidor: cole a senha copiada (fica no chaveiro do M2)
- Modelo: `qwen3.5:9b`; contexto: 32.768

## O túnel

Uma regra no `config.yml` do cloudflared, antes da regra final `http_status:404`:

```yaml
  - hostname: qwen.<domínio>
    service: http://127.0.0.1:11436
```

E o DNS: `cloudflared tunnel route dns <túnel> qwen.<domínio>`.

## Desempenho medido (Mac M1 16 GB, qwen3.5:9b nvfp4 no motor MLX do Ollama)

- Leitura: cerca de 87 tokens/s. Escrita: cerca de 10 tokens/s. Cerca de 3,3 caracteres por token nos autos.
- O motor MLX não aceita `format: "json"` (saída estruturada). O app pede o JSON no prompt e o extrai da resposta.
- Por isso, no Qwen do servidor a Minuta pelo modelo manda até 60 mil caracteres dos autos (o começo e os atos mais
  recentes), no tamanho que cabe no contexto configurado (padrão: 32.768 tokens). Desliga o raciocínio (`think: false`)
  e põe temperatura 0,2.

## O acervo do Diadorim (11/12/2026)

`diadorim_acervo.py` mantém o acervo que o Diadorim consulta: as pastas do Google Drive compartilhadas com a conta
Google do Diadorim e as páginas da internet cadastradas na aba Diadorim. Roda neste Mac, ao lado do Ollama.

```
navegador → /incognitus/webapp/ia-local/api/diadorim/…   (função do Pages, a mesma do Qwen)
  └─ túnel → porteiro (127.0.0.1:11436): GET estado; POST busca, paginas, paginas/remover, atualizar
       └─ acervo (127.0.0.1:11437) → Ollama /api/embed (bge-m3) e Google Drive (conta do Diadorim, só leitura)
```

- De hora em hora: lista o que foi compartilhado com a conta (pastas com subpastas, arquivos soltos e os drives
  compartilhados de que ela é membro), baixa só o que mudou, tira o texto, corta em trechos de ~1.100 caracteres e
  guarda os vetores em `~/.diadorim/acervo.sqlite`. O que deixou de ser compartilhado sai na rodada seguinte.
- Uma vez por dia: relê as páginas. Só endereço público da internet (nada da rede interna). O riscado (`<strike>`,
  `<s>`, `<del>`) fica de fora. Se o título da página é um código ("L8069"), o nome vira a epígrafe ("LEI Nº 8.069…").
- Formatos: Google Docs, Planilhas e Apresentações (exportados como texto), .docx, .odt, .pdf com texto (pdftotext; PDF
  digitalizado aparece na lista de erros), .txt, .md, .csv, .html, .rtf. Até 40 MB por arquivo.
- O log tem a hora, o caminho, o código e o tempo; de arquivo com erro, só o ID.

### Instalar (uma vez)

1. **A conta do Diadorim**: crie a conta Google dele (ex.: uma conta Gmail nova) e guarde a senha.
2. **O cliente OAuth**: no Google Cloud (o mesmo projeto do Incognitus web serve), ative a **Google Drive API**; em
   "Credenciais", crie um **ID do cliente OAuth** do tipo **App para computador** e baixe o JSON para
   `~/.diadorim/cliente.json`. Na "Tela de permissão OAuth", deixe o app **Em produção** (em "Teste", o Google derruba
   o acesso a cada 7 dias). Como o app não é verificado, o login mostra o aviso "O Google não verificou este app":
   clique em "Avançado" e continue — só a conta do Diadorim passa por ele.
3. **Autorize** (sem sudo), entrando com a conta do Diadorim:
   `python3 servidor/diadorim_acervo.py autorizar`
4. **Instale o serviço** (também atualiza o porteiro e baixa o bge-m3):
   `sudo bash servidor/instalar_diadorim.sh`
5. Se faltar: `brew install poppler` (os PDFs).

Depois, é só compartilhar as pastas com o e-mail do Diadorim (Leitor basta). A aba mostra o e-mail, as pastas, as
páginas, quantos trechos cada uma deu e os arquivos que não entraram.

**Atenção (portal)**: a função do Pages (`functions/incognitus/webapp/`, repositório do portal) tem de repassar ao túnel
também os caminhos `ia-local/api/diadorim/…` (GET e POST), como já faz com `ia-local/api/chat`. Se ela só deixa passar
`chat` e `tags`, a aba mostra "o acervo do servidor não respondeu" até que se acrescente essa linha.

Para testar sem o serviço: `python3 servidor/diadorim_acervo.py rodada` (uma rodada e o resumo do acervo).
