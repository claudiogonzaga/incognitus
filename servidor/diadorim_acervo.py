#!/usr/bin/env python3
"""O acervo do Diadorim no servidor (Incognitus web, 11/12/2026, pedido do usuário: "ele não pode responder só sobre o que
é juntado, upado nele (embora possa ter isso); o principal deve ser pastas do drive ou onedrive compartilhadas com ele" e
"páginas em HTML também, como leis, constituição etc.").

O Diadorim tem uma conta Google própria (uma conta comum, escolhida pelo usuário). Quem quiser que ele saiba de uma pasta
compartilha a pasta com o e-mail dele, como faria com um colega. Este serviço, no Mac servidor:

  - de hora em hora, lista no Drive tudo o que foi compartilhado com essa conta (pastas, com as subpastas, e arquivos
    soltos; os drives compartilhados de que ela é membro também), baixa o que mudou, tira o texto, corta em trechos e
    calcula os vetores pelo Ollama deste Mac (bge-m3, multilíngue). O que deixou de ser compartilhado sai do acervo na
    rodada seguinte;
  - uma vez por dia, relê as páginas da internet cadastradas (Planalto, Constituição…). Nas páginas, o texto riscado
    (<strike>, <s>, <del>: o dispositivo revogado, no padrão do Planalto) fica de fora;
  - toda SEGUNDA-FEIRA DE MANHÃ (6h, hora deste Mac), baixa de novo TODAS as leis, sem exceção, e registra quais
    mudaram (12/12/2026, pedido do usuário: "o Diadorim deve ser capaz de buscar a lei atualizada… pelo menos uma vez
    por semana. Segunda-feira de manhã atualiza tudo"). Se o Mac estava desligado na hora, faz assim que voltar.
    Na primeira vez que sobe, cadastra as leis-base (LEIS_BASE: a Constituição e os códigos e leis que a Promotoria mais
    usa, na versão compilada do Planalto); dali em diante, quem manda na lista é a aba;
  - responde à busca: a pergunta (já anonimizada pelo navegador) → os trechos mais parecidos, com o documento e o link.

Fica atrás do porteiro (porteiro_qwen.py repassa /api/diadorim/* a 127.0.0.1:11437): só a função do portal, que confere
a sessão de convidado, chega aqui. O acervo é um só para todos os convidados do Incognitus web.

O OneDrive fica para depois (pede uma conta Microsoft do Diadorim e um app registrado no Azure).

Uso:
  python3 diadorim_acervo.py autorizar     # uma vez: o login da conta do Diadorim no Google (abre o navegador)
  python3 diadorim_acervo.py               # o serviço (o instalador o põe para subir com o Mac)
  python3 diadorim_acervo.py rodada        # uma rodada agora, sem o servidor HTTP (para testar)

Arquivos em ~/.diadorim: cliente.json (o cliente OAuth "App para computador" do Google Cloud), token.json (o acesso da
conta do Diadorim; nunca mostrado), acervo.sqlite, logs/.
Biblioteca padrão do Python 3.9; o numpy, se houver, deixa a busca mais rápida. PDF: pdftotext (poppler) ou pypdf.
"""
import base64
import datetime
import hashlib
import html
import html.parser
import http.client
import io
import ipaddress
import json
import os
import re
import secrets
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import zipfile
from array import array
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    import numpy as np
except ImportError:   # funciona sem, só mais devagar
    np = None

BASE = Path(os.environ.get("DIADORIM_BASE") or (Path.home() / ".diadorim"))
ENDERECO = os.environ.get("DIADORIM_ENDERECO", "127.0.0.1:11437")
OLLAMA = urllib.parse.urlsplit(os.environ.get("DIADORIM_OLLAMA") or "http://127.0.0.1:11434")
EMBED = os.environ.get("DIADORIM_EMBED", "bge-m3")
INTERVALO = int(os.environ.get("DIADORIM_INTERVALO", "3600"))            # s entre as rodadas do Drive
INTERVALO_PAGINAS = int(os.environ.get("DIADORIM_PAGINAS", "86400"))     # s entre as releituras das páginas
SEMANAL = os.environ.get("DIADORIM_SEMANAL", "0 06:00")                  # dia da semana (0 = segunda) e hora da releitura geral
PLANALTO = "https://www.planalto.gov.br/ccivil_03/"
LEIS_BASE = [   # (nome, endereço) — a versão compilada do Planalto, com o texto revogado riscado
    ("Constituição Federal", "constituicao/constituicao.htm"),
    ("Código Penal (Decreto-Lei 2.848/1940)", "decreto-lei/del2848compilado.htm"),
    ("Código de Processo Penal (Decreto-Lei 3.689/1941)", "decreto-lei/del3689compilado.htm"),
    ("Código Civil (Lei 10.406/2002)", "leis/2002/l10406compilada.htm"),
    ("Código de Processo Civil (Lei 13.105/2015)", "_ato2015-2018/2015/lei/l13105.htm"),
    ("LINDB (Decreto-Lei 4.657/1942)", "decreto-lei/del4657compilado.htm"),
    ("Estatuto da Criança e do Adolescente (Lei 8.069/1990)", "leis/l8069.htm"),
    ("Lei 13.431/2017 (escuta especializada e depoimento especial)", "_ato2015-2018/2017/lei/l13431.htm"),
    ("Lei Henry Borel (Lei 14.344/2022)", "_ato2019-2022/2022/lei/l14344.htm"),
    ("Lei Maria da Penha (Lei 11.340/2006)", "_ato2004-2006/2006/lei/l11340.htm"),
    ("Lei dos Juizados Especiais (Lei 9.099/1995)", "leis/l9099.htm"),
    ("Lei de Execução Penal (Lei 7.210/1984)", "leis/l7210.htm"),
    ("Lei de Drogas (Lei 11.343/2006)", "_ato2004-2006/2006/lei/l11343.htm"),
    ("Estatuto do Desarmamento (Lei 10.826/2003)", "leis/2003/l10.826.htm"),
    ("Lei das Organizações Criminosas (Lei 12.850/2013)", "_ato2011-2014/2013/lei/l12850.htm"),
    ("Lei dos Crimes Hediondos (Lei 8.072/1990)", "leis/l8072.htm"),
    ("Lei de Abuso de Autoridade (Lei 13.869/2019)", "_ato2019-2022/2019/lei/l13869.htm"),
    ("Código de Trânsito Brasileiro (Lei 9.503/1997)", "leis/l9503compilado.htm"),
    ("Lei dos Crimes Ambientais (Lei 9.605/1998)", "leis/l9605.htm"),
    ("Política Nacional do Meio Ambiente (Lei 6.938/1981)", "leis/l6938.htm"),
    ("Código Florestal (Lei 12.651/2012)", "_ato2011-2014/2012/lei/l12651.htm"),
    ("SNUC (Lei 9.985/2000)", "leis/l9985.htm"),
    ("Parcelamento do Solo Urbano (Lei 6.766/1979)", "leis/l6766.htm"),
    ("Lei de Improbidade Administrativa (Lei 8.429/1992)", "leis/l8429.htm"),
    ("Lei de Licitações e Contratos (Lei 14.133/2021)", "_ato2019-2022/2021/lei/l14133.htm"),
    ("Lei de Acesso à Informação (Lei 12.527/2011)", "_ato2011-2014/2011/lei/l12527.htm"),
    ("LGPD (Lei 13.709/2018)", "_ato2015-2018/2018/lei/l13709.htm"),
    ("Código de Defesa do Consumidor (Lei 8.078/1990)", "leis/l8078compilado.htm"),
    ("Estatuto da Pessoa Idosa (Lei 10.741/2003)", "leis/2003/l10.741.htm"),
    ("Estatuto da Pessoa com Deficiência (Lei 13.146/2015)", "_ato2015-2018/2015/lei/l13146.htm"),
    ("Lei Orgânica Nacional do Ministério Público (Lei 8.625/1993)", "leis/l8625.htm"),
]
TRECHO, SOBRA, MAX_TRECHOS_DOC, LOTE = 1100, 150, 3000, 16
MAX_ARQUIVO = 40 * 1024 * 1024
MAX_PAGINA = 15 * 1024 * 1024
MAX_ARQUIVOS = 8000
MAX_PROFUNDIDADE = 10
ESCOPOS = "openid email https://www.googleapis.com/auth/drive.readonly"
DRIVE = "https://www.googleapis.com/drive/v3/"
PASTA = "application/vnd.google-apps.folder"
EXPORTAR = {
    "application/vnd.google-apps.document": "text/plain",
    "application/vnd.google-apps.presentation": "text/plain",
    "application/vnd.google-apps.spreadsheet": "text/csv",
}
EXT_TEXTO = {"txt", "md", "csv"}
EXT_ACEITAS = {"pdf", "docx", "odt", "html", "htm", "rtf"} | EXT_TEXTO
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Diadorim/1.0 (acervo do Incognitus)"


def registrar(*partes):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *partes, flush=True)


def agora():
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


# ── o banco ─────────────────────────────────────────────────────────────────────────────────────────────────────────
_db_trava = threading.RLock()


def db():
    BASE.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(str(BASE / "acervo.sqlite"), check_same_thread=False, timeout=30)
    c.execute("PRAGMA journal_mode=WAL")
    c.executescript("""
    CREATE TABLE IF NOT EXISTS fontes (id TEXT PRIMARY KEY, tipo TEXT, nome TEXT, url TEXT, dono TEXT, estado TEXT,
        erro TEXT, docs INTEGER DEFAULT 0, trechos INTEGER DEFAULT 0, verificado TEXT);
    CREATE TABLE IF NOT EXISTS paginas (id TEXT PRIMARY KEY, url TEXT UNIQUE, nome TEXT, criado TEXT, lido REAL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, fonte TEXT, nome TEXT, caminho TEXT, link TEXT, modificado TEXT,
        hash TEXT, ntrechos INTEGER DEFAULT 0, erro TEXT, modelo TEXT);
    CREATE TABLE IF NOT EXISTS trechos (doc TEXT, i INTEGER, texto TEXT, vetor BLOB, PRIMARY KEY (doc, i));
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
    """)
    return c


CON = None


def sql(q, args=(), um=False):
    with _db_trava:
        cur = CON.execute(q, args)
        r = cur.fetchone() if um else cur.fetchall()
        CON.commit()
        return r


# ── o acesso ao Google (a conta do Diadorim) ────────────────────────────────────────────────────────────────────────
_acesso = {"token": "", "vale": 0.0}
_acesso_trava = threading.Lock()


def ler_json(nome):
    try:
        return json.loads((BASE / nome).read_text())
    except (FileNotFoundError, ValueError):
        return None


def gravar_json(nome, obj):
    BASE.mkdir(parents=True, exist_ok=True)
    p = BASE / nome
    tmp = p.with_suffix(".tmp")
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(obj, f)
    os.replace(str(tmp), str(p))


def cliente_oauth():
    c = ler_json("cliente.json") or {}
    c = c.get("installed") or c.get("web") or c   # aceita o JSON baixado do Google Cloud como veio
    if not c.get("client_id") or not c.get("client_secret"):
        raise RuntimeError("falta o cliente OAuth em " + str(BASE / "cliente.json"))
    return c["client_id"], c["client_secret"]


def pedir(url, dados=None, cab=None, metodo=None, limite=None, timeout=120):
    """GET/POST simples; devolve (código, bytes, cabeçalhos)."""
    if isinstance(dados, dict):
        dados = urllib.parse.urlencode(dados).encode()
    req = urllib.request.Request(url, data=dados, headers=cab or {}, method=metodo)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            corpo = r.read((limite + 1) if limite else -1)
            return r.status, corpo, r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(20000), e.headers


def token():
    with _acesso_trava:
        if _acesso["token"] and time.time() < _acesso["vale"]:
            return _acesso["token"]
        t = ler_json("token.json")
        if not t or not t.get("refresh_token"):
            raise RuntimeError("a conta do Diadorim ainda não foi autorizada: rode «python3 diadorim_acervo.py autorizar»")
        cid, seg = cliente_oauth()
        st, b, _ = pedir("https://oauth2.googleapis.com/token", {"client_id": cid, "client_secret": seg,
                                                                 "refresh_token": t["refresh_token"], "grant_type": "refresh_token"})
        j = json.loads(b or b"{}")
        if st != 200 or not j.get("access_token"):
            raise RuntimeError("o Google recusou o acesso da conta do Diadorim (" + str(j.get("error") or st) +
                               "): rode «python3 diadorim_acervo.py autorizar» de novo")
        _acesso["token"] = j["access_token"]
        _acesso["vale"] = time.time() + max(60, int(j.get("expires_in", 3600)) - 120)
        return _acesso["token"]


def gapi(caminho, params=None, bruto=False, limite=None):
    url = (caminho if caminho.startswith("http") else DRIVE + caminho) + ("?" + urllib.parse.urlencode(params) if params else "")
    for tentativa in range(4):
        st, b, _ = pedir(url, cab={"Authorization": "Bearer " + token()}, limite=limite, timeout=300)
        if st == 401 and tentativa == 0:
            _acesso["token"] = ""
            continue
        if st in (429, 500, 502, 503) and tentativa < 3:
            time.sleep(5 * (tentativa + 1))
            continue
        break
    if st != 200:
        try:
            m = json.loads(b).get("error", {}).get("message", "")
        except (ValueError, AttributeError):
            m = ""
        raise RuntimeError("o Google Drive respondeu %d%s" % (st, (": " + m[:200]) if m else ""))
    if limite and len(b) > limite:
        raise RuntimeError("arquivo grande demais (mais de %d MB)" % (limite // 1048576))
    return b if bruto else json.loads(b)


def listar(params):
    out, pagina = [], None
    campos = "nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,size,owners(emailAddress,displayName),shortcutDetails)"
    while True:
        p = dict(params, fields=campos, pageSize=1000, supportsAllDrives="true", includeItemsFromAllDrives="true")
        if pagina:
            p["pageToken"] = pagina
        j = gapi("files", p)
        out += j.get("files", [])
        pagina = j.get("nextPageToken")
        if not pagina or len(out) > MAX_ARQUIVOS:
            return out


def conta_email():
    t = ler_json("token.json") or {}
    return t.get("email", "")


def autorizar():
    """O login da conta do Diadorim, uma vez: abre o Google no navegador, recebe o código em 127.0.0.1 e guarda o
    acesso de longa duração (refresh token) em token.json, sem mostrá-lo."""
    cid, seg = cliente_oauth()
    verificador = secrets.token_urlsafe(48)
    desafio = base64.urlsafe_b64encode(hashlib.sha256(verificador.encode()).digest()).decode().rstrip("=")
    estado = secrets.token_urlsafe(16)
    recebido = {}

    class Volta(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            if q.get("state", [""])[0] == estado:
                recebido.update({k: v[0] for k, v in q.items()})
            msg = "Pronto: pode fechar esta aba e voltar ao Terminal." if "code" in recebido else "Não deu: volte ao Terminal."
            corpo = ("<meta charset=utf-8><p style='font:16px sans-serif;margin:40px'>" + msg).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(corpo)))
            self.end_headers()
            self.wfile.write(corpo)

    srv = ThreadingHTTPServer(("127.0.0.1", 0), Volta)
    volta = "http://127.0.0.1:%d/" % srv.server_address[1]
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
        "client_id": cid, "redirect_uri": volta, "response_type": "code", "scope": ESCOPOS, "state": estado,
        "code_challenge": desafio, "code_challenge_method": "S256", "access_type": "offline", "prompt": "consent"})
    print("\nEntre no Google COM A CONTA DO DIADORIM (não com a sua) e aceite o acesso de leitura ao Drive.\n")
    print(url + "\n")
    try:
        subprocess.run(["open", url], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        pass
    while "code" not in recebido and "error" not in recebido:
        srv.handle_request()
    srv.server_close()
    if "error" in recebido:
        sys.exit("O Google não deu o acesso: " + recebido["error"])
    st, b, _ = pedir("https://oauth2.googleapis.com/token", {"client_id": cid, "client_secret": seg, "code": recebido["code"],
                                                             "code_verifier": verificador, "redirect_uri": volta,
                                                             "grant_type": "authorization_code"})
    j = json.loads(b or b"{}")
    if st != 200 or not j.get("refresh_token"):
        sys.exit("O Google não devolveu o acesso de longa duração (" + str(j.get("error_description") or j.get("error") or st) + ").")
    email = ""
    try:
        st2, b2, _ = pedir("https://openidconnect.googleapis.com/v1/userinfo", cab={"Authorization": "Bearer " + j["access_token"]})
        email = json.loads(b2).get("email", "") if st2 == 200 else ""
    except (OSError, ValueError):
        pass
    if "drive.readonly" not in j.get("scope", ""):
        sys.exit("O acesso de leitura ao Drive não foi marcado. Rode de novo e marque a caixa do Drive.")
    gravar_json("token.json", {"refresh_token": j["refresh_token"], "email": email, "quando": agora()})
    print("Autorizado: " + (email or "(e-mail não lido)") + ". O acesso ficou em " + str(BASE / "token.json") + ".")


# ── o texto de cada formato ─────────────────────────────────────────────────────────────────────────────────────────
class Html2Texto(html.parser.HTMLParser):
    """O texto visível da página, um parágrafo por linha. O riscado (revogado) e o que não se lê (script, estilo,
    menus de navegação) ficam de fora."""
    BLOCO = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "table", "section", "article",
             "blockquote", "pre", "dd", "dt", "ul", "ol", "center", "hr", "title"}
    FORA = {"script", "style", "noscript", "template", "svg", "head", "nav", "footer", "form", "button", "select"}
    RISCO = {"strike", "s", "del"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.partes, self.fora, self.risco, self.titulo, self.no_titulo = [], 0, 0, "", False

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self.no_titulo = True
        if tag in self.FORA:
            self.fora += 1
        elif tag in self.RISCO:
            self.risco += 1
        elif tag in self.BLOCO:
            self.partes.append("\n")

    def handle_startendtag(self, tag, attrs):
        if tag in ("br", "hr"):
            self.partes.append("\n")

    def handle_endtag(self, tag):
        if tag == "title":
            self.no_titulo = False
        if tag in self.FORA:
            self.fora = max(0, self.fora - 1)
        elif tag in self.RISCO:
            self.risco = max(0, self.risco - 1)
        elif tag in self.BLOCO:
            self.partes.append("\n")

    def handle_data(self, d):
        if self.no_titulo:
            self.titulo += d
            return
        if not self.fora and not self.risco:
            self.partes.append(re.sub(r"\s+", " ", d))   # a quebra de linha do código-fonte não é parágrafo

    def texto(self):
        t = "".join(self.partes).replace("\xa0", " ")
        linhas = [re.sub(r"[ \t\r\f\v]+", " ", l).strip() for l in t.split("\n")]
        return "\n".join(l for l in linhas if l)


def decodificar(b, tipo=""):
    m = re.search(r"charset=([\w-]+)", tipo or "", re.I) or re.search(rb"<meta[^>]+charset=[\"']?([\w-]+)", b[:4000], re.I)
    cs = m.group(1) if m else None
    if isinstance(cs, bytes):
        cs = cs.decode("ascii", "ignore")
    for c in ([cs] if cs else []) + ["utf-8", "cp1252"]:
        try:
            return b.decode(c)
        except (LookupError, UnicodeDecodeError):
            continue
    return b.decode("utf-8", "replace")


def texto_html(b, tipo=""):
    p = Html2Texto()
    p.feed(decodificar(b, tipo))
    p.close()
    return p.texto(), re.sub(r"\s+", " ", p.titulo).strip()


def texto_docx(b, nome_xml="word/document.xml"):
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        xml = z.read(nome_xml).decode("utf-8", "replace")
    if nome_xml.startswith("word/"):
        pars = re.findall(r"<w:p[ >].*?</w:p>", xml, re.S)
        conv = lambda p: re.sub(r"<w:tab/>", "\t", re.sub(r"<w:br/>", "\n", p))
    else:   # odt
        pars = re.findall(r"<text:(?:p|h)[ >].*?</text:(?:p|h)>", xml, re.S)
        conv = lambda p: p.replace("<text:tab/>", "\t").replace("<text:line-break/>", "\n")
    return "\n".join(html.unescape(re.sub(r"<[^>]+>", "", conv(p))) for p in pars)


def pdftotext():
    return shutil.which("pdftotext") or next((p for p in ("/opt/homebrew/bin/pdftotext", "/usr/local/bin/pdftotext") if os.path.exists(p)), None)


def texto_pdf(b):
    exe = pdftotext()
    if exe:
        with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
            f.write(b)
            f.flush()
            r = subprocess.run([exe, "-enc", "UTF-8", f.name, "-"], capture_output=True, timeout=300)
            return r.stdout.decode("utf-8", "replace")
    try:
        import pypdf
    except ImportError:
        raise RuntimeError("não sei ler PDF neste servidor: instale o poppler (brew install poppler)")
    return "\n\n".join((p.extract_text() or "") for p in pypdf.PdfReader(io.BytesIO(b)).pages)


def extrair(nome, b, tipo=""):
    e = nome.rsplit(".", 1)[-1].lower() if "." in nome else ""
    if e == "pdf" or tipo == "application/pdf":
        return texto_pdf(b)
    if e == "docx":
        return texto_docx(b)
    if e == "odt":
        return texto_docx(b, "content.xml")
    if e in ("html", "htm") or "html" in tipo:
        return texto_html(b, tipo)[0]
    if e == "rtf":
        t = decodificar(b)
        t = re.sub(r"\\par[d]?", "\n", t)
        return re.sub(r"\{\\\*[^{}]*\}|\\[a-z]+-?\d* ?|[{}]", "", t)
    return decodificar(b, tipo)


# ── os trechos e os vetores ─────────────────────────────────────────────────────────────────────────────────────────
def cortar(texto):
    """O mesmo corte do navegador (diadorim.js): até TRECHO caracteres, pelos parágrafos, com SOBRA de um para o outro."""
    pars = [re.sub(r"[ \t]+", " ", p).strip() for p in re.split(r"\n+", str(texto).replace("\r", ""))]
    pars = [p for p in pars if p]
    out, atual = [], ""

    def fechar(a):
        if len(a.strip()) >= 40:
            out.append(a.strip())
        return re.sub(r"^\S*\s", "", a[-SOBRA:]) if len(a) > SOBRA else ""

    for p in pars:
        while len(p) > TRECHO:
            corte = max(p.rfind(". ", 0, TRECHO), p.rfind("; ", 0, TRECHO), int(TRECHO * 0.8))
            if atual:
                atual = fechar(atual)
            atual += p[:corte + 1]
            atual = fechar(atual)
            p = p[corte + 1:].strip()
        if atual and len(atual) + len(p) + 1 > TRECHO:
            atual = fechar(atual)
        atual += ("\n" if atual else "") + p
    if len(atual.strip()) >= 40 or not out:
        out.append(atual.strip())
    return [t for t in out if t][:MAX_TRECHOS_DOC]


def ollama(caminho, corpo, timeout=600):
    c = http.client.HTTPConnection(OLLAMA.hostname, OLLAMA.port or 80, timeout=timeout)
    try:
        c.request("POST", caminho, body=json.dumps(corpo).encode(), headers={"Content-Type": "application/json"})
        r = c.getresponse()
        b = r.read()
        if r.status != 200:
            try:
                m = json.loads(b).get("error", "")
            except ValueError:
                m = b[:200].decode("utf-8", "replace")
            if "not found" in str(m):
                raise RuntimeError("o modelo de vetores %s não está no Ollama deste Mac: rode «ollama pull %s»" % (EMBED, EMBED))
            raise RuntimeError("o Ollama respondeu %d: %s" % (r.status, str(m)[:200]))
        return json.loads(b)
    finally:
        c.close()


def normalizar(v):
    n = sum(x * x for x in v) ** 0.5 or 1.0
    return array("f", (x / n for x in v))


def vetores(textos):
    out = []
    for i in range(0, len(textos), LOTE):
        j = ollama("/api/embed", {"model": EMBED, "input": textos[i:i + LOTE], "truncate": True})
        out += [normalizar(v) for v in j.get("embeddings", [])]
    if len(out) != len(textos):
        raise RuntimeError("o Ollama devolveu vetores a menos")
    return out


# ── o índice em memória (refeito quando o acervo muda) ──────────────────────────────────────────────────────────────
_indice = {"versao": -1, "chaves": [], "matriz": None, "lista": []}
_indice_trava = threading.Lock()
_versao = {"n": 0}


def indice():
    with _indice_trava:
        if _indice["versao"] == _versao["n"]:
            return _indice
        linhas = sql("SELECT t.doc, t.i, t.vetor FROM trechos t JOIN docs d ON d.id = t.doc WHERE d.modelo = ?", (EMBED,))
        chaves, lista = [], []
        for doc, i, v in linhas:
            a = array("f")
            a.frombytes(v)
            chaves.append((doc, i))
            lista.append(a)
        _indice.update(chaves=chaves, lista=lista, versao=_versao["n"],
                       matriz=(np.array([np.frombuffer(a.tobytes(), dtype=np.float32) for a in lista]) if np is not None and lista else None))
        return _indice


def buscar(pergunta, n):
    ix = indice()
    if not ix["chaves"]:
        return []
    q = vetores([pergunta])[0]
    if ix["matriz"] is not None:
        s = ix["matriz"] @ np.frombuffer(q.tobytes(), dtype=np.float32)
        ordem = [int(k) for k in np.argsort(-s)[:n]]
        notas = [float(s[k]) for k in ordem]
    else:
        todas = sorted(((sum(a * b for a, b in zip(q, v)), k) for k, v in enumerate(ix["lista"])), reverse=True)[:n]
        ordem, notas = [k for _, k in todas], [s for s, _ in todas]
    out = []
    for k, s in zip(ordem, notas):
        doc, i = ix["chaves"][k]
        r = sql("SELECT t.texto, d.nome, d.caminho, d.link, f.tipo, f.nome FROM trechos t JOIN docs d ON d.id = t.doc "
                "LEFT JOIN fontes f ON f.id = d.fonte WHERE t.doc = ? AND t.i = ?", (doc, i), um=True)
        if r:
            out.append({"t": r[0], "doc": r[1], "caminho": r[2] or "", "link": r[3] or "", "tipo": r[4] or "", "fonte": r[5] or "",
                        "i": i, "s": round(s, 4)})
    return out


# ── a rodada: o Drive e as páginas ──────────────────────────────────────────────────────────────────────────────────
situacao = {"rodando": False, "ultima": "", "msg": "", "erro": "", "proxima": 0.0}
_mudaram = []   # as páginas (leis) cujo texto mudou nesta rodada
_rodada_trava = threading.Lock()
_acordar = threading.Event()


def indexar(doc_id, fonte, nome, caminho, link, modificado, texto):
    """Grava o documento e os trechos (se o texto mudou). Devolve o número de trechos."""
    h = hashlib.sha256(texto.encode("utf-8", "replace")).hexdigest()
    ant = sql("SELECT hash, ntrechos, modelo FROM docs WHERE id = ?", (doc_id,), um=True)
    if ant and ant[0] == h and ant[2] == EMBED:
        if doc_id.startswith("P:"):   # página igual: "modificado" guarda quando o texto mudou pela última vez
            sql("UPDATE docs SET fonte=?, nome=?, caminho=?, link=?, erro=NULL WHERE id=?", (fonte, nome, caminho, link, doc_id))
        else:
            sql("UPDATE docs SET fonte=?, nome=?, caminho=?, link=?, modificado=?, erro=NULL WHERE id=?", (fonte, nome, caminho, link, modificado, doc_id))
        return ant[1]
    if ant and ant[0] and doc_id.startswith("P:"):
        _mudaram.append(nome)
    trechos = cortar(texto)
    rotulo = re.sub(r"\.[A-Za-z0-9]{1,5}$", "", nome)
    vs = vetores([rotulo + ". " + t for t in trechos])
    with _db_trava:
        CON.execute("DELETE FROM trechos WHERE doc = ?", (doc_id,))
        CON.executemany("INSERT INTO trechos (doc, i, texto, vetor) VALUES (?, ?, ?, ?)",
                        [(doc_id, i, t, v.tobytes()) for i, (t, v) in enumerate(zip(trechos, vs))])
        CON.execute("INSERT OR REPLACE INTO docs (id, fonte, nome, caminho, link, modificado, hash, ntrechos, erro, modelo) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)", (doc_id, fonte, nome, caminho, link, modificado, h, len(trechos), EMBED))
        CON.commit()
    _versao["n"] += 1
    return len(trechos)


def marcar_erro(doc_id, fonte, nome, caminho, link, modificado, erro):
    sql("INSERT OR REPLACE INTO docs (id, fonte, nome, caminho, link, modificado, hash, ntrechos, erro, modelo) "
        "VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)", (doc_id, fonte, nome, caminho, link, modificado, erro[:300], EMBED))
    with _db_trava:
        CON.execute("DELETE FROM trechos WHERE doc = ?", (doc_id,))
        CON.commit()
    _versao["n"] += 1


def apagar_docs(ids):
    if not ids:
        return
    with _db_trava:
        for i in ids:
            CON.execute("DELETE FROM trechos WHERE doc = ?", (i,))
            CON.execute("DELETE FROM docs WHERE id = ?", (i,))
        CON.commit()
    _versao["n"] += 1


def aceito(f):
    if f["mimeType"] in EXPORTAR:
        return True
    nome = f.get("name", "")
    return "." in nome and nome.rsplit(".", 1)[-1].lower() in EXT_ACEITAS


def varrer_drive():
    """As fontes (pastas, drives e arquivos soltos compartilhados com o Diadorim) e os arquivos de cada uma:
    { fonte_id: (fonte, [(arquivo, caminho)]) }."""
    raizes = listar({"q": "sharedWithMe = true and trashed = false", "corpora": "user"})
    try:
        drives = gapi("drives", {"pageSize": 100}).get("drives", [])
    except RuntimeError:
        drives = []
    fontes = {}
    for d in drives:
        raizes.append({"id": d["id"], "name": d["name"], "mimeType": PASTA, "webViewLink": "https://drive.google.com/drive/folders/" + d["id"], "_drive": True})
    vistos = set()
    for r in raizes:
        if r["mimeType"] == "application/vnd.google-apps.shortcut":
            det = r.get("shortcutDetails") or {}
            r = dict(r, id=det.get("targetId", r["id"]), mimeType=det.get("targetMimeType", r["mimeType"]))
        if r["id"] in vistos:
            continue
        vistos.add(r["id"])
        dono = ", ".join(o.get("displayName") or o.get("emailAddress", "") for o in r.get("owners", []))
        if r["mimeType"] != PASTA:
            if aceito(r):
                fontes[r["id"]] = ({"id": r["id"], "tipo": "arquivo", "nome": r["name"], "url": r.get("webViewLink", ""), "dono": dono}, [(r, "")])
            continue
        arquivos, fila = [], [(r["id"], "", 0)]
        while fila and len(arquivos) < MAX_ARQUIVOS:
            pid, cam, prof = fila.pop(0)
            for f in listar({"q": "'%s' in parents and trashed = false" % pid}):
                if f["mimeType"] == "application/vnd.google-apps.shortcut":
                    det = f.get("shortcutDetails") or {}
                    f = dict(f, id=det.get("targetId", f["id"]), mimeType=det.get("targetMimeType", f["mimeType"]))
                if f["id"] in vistos:
                    continue
                vistos.add(f["id"])
                if f["mimeType"] == PASTA:
                    if prof < MAX_PROFUNDIDADE:
                        fila.append((f["id"], cam + f["name"] + "/", prof + 1))
                elif aceito(f):
                    arquivos.append((f, cam))
        fontes[r["id"]] = ({"id": r["id"], "tipo": "drive" if r.get("_drive") else "pasta", "nome": r["name"],
                            "url": r.get("webViewLink", ""), "dono": dono}, arquivos)
    return fontes


def rodada_drive():
    fontes = varrer_drive()
    vivos = set()
    for fid, (fonte, arquivos) in fontes.items():
        ndocs = ntr = 0
        situacao["msg"] = "lendo «%s» (%d arquivos)" % (fonte["nome"], len(arquivos))
        for f, cam in arquivos:
            vivos.add(f["id"])
            mod = f.get("modifiedTime", "")
            ant = sql("SELECT modificado, ntrechos, erro, modelo, fonte, caminho FROM docs WHERE id = ?", (f["id"],), um=True)
            if ant and ant[0] == mod and ant[3] == EMBED:
                if ant[4] != fid or ant[5] != cam:
                    sql("UPDATE docs SET fonte=?, caminho=? WHERE id=?", (fid, cam, f["id"]))
                ndocs += 0 if ant[2] else 1
                ntr += ant[1] or 0
                continue
            link = f.get("webViewLink", "")
            try:
                if f["mimeType"] in EXPORTAR:
                    b = gapi("files/%s/export" % f["id"], {"mimeType": EXPORTAR[f["mimeType"]]}, bruto=True, limite=MAX_ARQUIVO)
                    texto = decodificar(b, "charset=utf-8")
                else:
                    if int(f.get("size") or 0) > MAX_ARQUIVO:
                        raise RuntimeError("arquivo grande demais (mais de %d MB)" % (MAX_ARQUIVO // 1048576))
                    b = gapi("files/%s" % f["id"], {"alt": "media", "supportsAllDrives": "true"}, bruto=True, limite=MAX_ARQUIVO)
                    texto = extrair(f["name"], b, f["mimeType"])
                texto = texto.replace("\x00", "")
                if len(re.sub(r"\s", "", texto)) < 80:
                    raise RuntimeError("quase sem texto (se for PDF digitalizado, precisa antes de OCR)")
                ntr += indexar(f["id"], fid, f["name"], cam, link, mod, texto)
                ndocs += 1
            except Exception as e:   # um arquivo ruim não para a rodada
                marcar_erro(f["id"], fid, f["name"], cam, link, mod, str(e))
                registrar("arquivo com erro:", f["id"], e.__class__.__name__)
        sql("INSERT OR REPLACE INTO fontes (id, tipo, nome, url, dono, estado, erro, docs, trechos, verificado) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (fid, fonte["tipo"], fonte["nome"], fonte["url"], fonte["dono"], "ok", None, ndocs, ntr, agora()))
    # o que deixou de ser compartilhado sai do acervo
    velhos = [r[0] for r in sql("SELECT id FROM docs WHERE id NOT LIKE 'P:%'") if r[0] not in vivos]
    apagar_docs(velhos)
    for (fid,) in sql("SELECT id FROM fontes WHERE tipo != 'pagina'"):
        if fid not in fontes:
            sql("DELETE FROM fontes WHERE id = ?", (fid,))


# as páginas da internet: só http(s) e só endereço público (o servidor não busca nada da rede interna)
def endereco_publico(host):
    try:
        ips = {a[4][0] for a in socket.getaddrinfo(host, None)}
    except socket.gaierror:
        raise RuntimeError("endereço não encontrado: " + host)
    for ip in ips:
        a = ipaddress.ip_address(ip.split("%")[0])
        if not a.is_global:
            raise RuntimeError("só páginas da internet pública")
    return True


class SemRedirecionar(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def baixar_pagina(url):
    abridor = urllib.request.build_opener(SemRedirecionar, urllib.request.HTTPSHandler(context=ssl.create_default_context()))
    for _ in range(6):
        u = urllib.parse.urlsplit(url)
        if u.scheme not in ("http", "https") or not u.hostname:
            raise RuntimeError("endereço inválido")
        endereco_publico(u.hostname)
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.8"})
        try:
            with abridor.open(req, timeout=90) as r:
                b = r.read(MAX_PAGINA + 1)
                if len(b) > MAX_PAGINA:
                    raise RuntimeError("página grande demais")
                return b, r.headers.get("Content-Type", ""), url
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308) and e.headers.get("Location"):
                url = urllib.parse.urljoin(url, e.headers["Location"])
                continue
            raise RuntimeError("a página respondeu %d" % e.code)
        except (urllib.error.URLError, socket.timeout) as e:
            raise RuntimeError("a página não respondeu (%s)" % getattr(e, "reason", e))
    raise RuntimeError("redirecionamentos demais")


def ler_pagina(pid, url, nome):
    b, tipo, final = baixar_pagina(url)
    if "pdf" in tipo or final.lower().endswith(".pdf"):
        texto, titulo = texto_pdf(b), ""
    elif "html" in tipo or b.lstrip()[:1] == b"<":
        texto, titulo = texto_html(b, tipo)
    else:
        texto, titulo = decodificar(b, tipo), ""
    if len(re.sub(r"\s", "", texto)) < 80:
        raise RuntimeError("a página veio quase sem texto")
    if not titulo or " " not in titulo.strip():   # o Planalto põe no título só "L8069": vale a epígrafe da norma
        epigrafe = next((l for l in texto.split("\n")[:40] if re.match(r"(LEI|DECRETO|CONSTITUI|MEDIDA PROVIS|EMENDA CONSTITUCIONAL|RESOLU|PORTARIA|INSTRU)", l.strip(), re.I) and len(l) < 160), "")
        titulo = epigrafe.strip() or titulo
    nome = nome or titulo or urllib.parse.urlsplit(url).hostname
    n = indexar("P:" + pid, "P:" + pid, nome, "", url, agora(), texto)
    return nome, n


def rodada_paginas(forcar=False):
    for pid, url, nome, lido in sql("SELECT id, url, nome, lido FROM paginas"):
        if not forcar and time.time() - (lido or 0) < INTERVALO_PAGINAS:
            continue
        situacao["msg"] = "lendo a página " + url
        try:
            nome2, n = ler_pagina(pid, url, nome)
            sql("UPDATE paginas SET lido = ?, nome = COALESCE(NULLIF(nome, ''), ?) WHERE id = ?", (time.time(), nome2, pid))
            sql("INSERT OR REPLACE INTO fontes (id, tipo, nome, url, dono, estado, erro, docs, trechos, verificado) VALUES (?,?,?,?,?,?,?,?,?,?)",
                ("P:" + pid, "pagina", nome or nome2, url, "", "ok", None, 1, n, agora()))
        except Exception as e:
            sql("UPDATE paginas SET lido = ? WHERE id = ?", (time.time() - INTERVALO_PAGINAS + 3600, pid))   # tenta de novo em 1 h
            ant = sql("SELECT trechos FROM fontes WHERE id = ?", ("P:" + pid,), um=True)
            sql("INSERT OR REPLACE INTO fontes (id, tipo, nome, url, dono, estado, erro, docs, trechos, verificado) VALUES (?,?,?,?,?,?,?,?,?,?)",
                ("P:" + pid, "pagina", nome or url, url, "", "erro", str(e)[:300], 1 if ant and ant[0] else 0, ant[0] if ant else 0, agora()))
            registrar("página com erro:", pid, str(e)[:120])


def rodada(forcar_paginas=False, semanal=False):
    if not _rodada_trava.acquire(blocking=False):
        return False
    situacao.update(rodando=True, erro="", msg="releitura semanal de todas as leis" if semanal else "começando")
    del _mudaram[:]
    try:
        try:
            rodada_paginas(forcar_paginas or semanal)
        except Exception as e:
            situacao["erro"] = "páginas: " + str(e)
        if semanal:
            erros = [r[0] for r in sql("SELECT nome FROM fontes WHERE tipo = 'pagina' AND estado = 'erro'")]
            meta_gravar("semanal", json.dumps({"quando": agora(), "marca": marca_semanal().isoformat(), "mudaram": list(_mudaram),
                                               "erros": erros, "leis": sql("SELECT COUNT(*) FROM paginas", um=True)[0]}, ensure_ascii=False))
            registrar("releitura semanal:", len(_mudaram), "lei(s) mudaram;", len(erros), "com erro")
        if ler_json("token.json"):
            try:
                rodada_drive()
            except Exception as e:
                situacao["erro"] = (situacao["erro"] + " · " if situacao["erro"] else "") + "Drive: " + str(e)
                registrar("rodada do Drive falhou:", str(e)[:200])
        situacao["ultima"] = agora()
        registrar("rodada feita:", sql("SELECT COUNT(*), COALESCE(SUM(ntrechos), 0) FROM docs WHERE erro IS NULL", um=True))
    finally:
        situacao.update(rodando=False, msg="", proxima=time.time() + INTERVALO)
        _rodada_trava.release()
    return True


# ── a segunda-feira de manhã ────────────────────────────────────────────────────────────────────────────────────────
def meta_ler(k):
    r = sql("SELECT v FROM meta WHERE k = ?", (k,), um=True)
    return r[0] if r else None


def meta_gravar(k, v):
    sql("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", (k, v))


def _semanal_cfg():
    m = re.match(r"\s*([0-6])\s+(\d{1,2}):(\d{2})\s*$", SEMANAL)
    return (int(m.group(1)), int(m.group(2)), int(m.group(3))) if m else (0, 6, 0)


def marca_semanal(ref=None):
    """A última "segunda às 6h" (ou o que DIADORIM_SEMANAL disser) que já passou, na hora local deste Mac."""
    dia, h, mi = _semanal_cfg()
    ref = ref or datetime.datetime.now()
    m = (ref - datetime.timedelta(days=(ref.weekday() - dia) % 7)).replace(hour=h, minute=mi, second=0, microsecond=0)
    return m if m <= ref else m - datetime.timedelta(days=7)


def semanal_devida():
    ult = meta_ler("semanal")
    try:
        feita = json.loads(ult)["marca"] if ult else ""
    except (ValueError, KeyError):
        feita = ""
    return feita < marca_semanal().isoformat()


def segundos_ate_a_proxima():
    prox = marca_semanal() + datetime.timedelta(days=7)
    return max(30, (prox - datetime.datetime.now()).total_seconds())


def semear_leis_base():
    """Na primeira vez, as leis-base entram na lista. Depois, a lista é de quem usa a aba (o que tirar não volta)."""
    if meta_ler("leis_base"):
        return
    for nome, cam in LEIS_BASE:
        url = PLANALTO + cam
        sql("INSERT OR IGNORE INTO paginas (id, url, nome, criado, lido) VALUES (?, ?, ?, ?, 0)", (id_pagina(url), url, nome, agora()))
    meta_gravar("leis_base", agora())
    registrar("leis-base cadastradas:", len(LEIS_BASE))


def laco():
    semear_leis_base()
    while True:
        forcar = _acordar.is_set()
        _acordar.clear()
        if semanal_devida():
            if not rodada(semanal=True):
                time.sleep(60)
                continue
        else:
            rodada(forcar_paginas=forcar)
        _acordar.wait(min(INTERVALO, segundos_ate_a_proxima()))


# ── o servidor (só o porteiro fala com ele) ─────────────────────────────────────────────────────────────────────────
def estado_publico():
    fontes = [{"id": r[0], "tipo": r[1], "nome": r[2], "url": r[3], "dono": r[4], "estado": r[5], "erro": r[6], "docs": r[7],
               "trechos": r[8], "verificado": r[9], "mudou": r[10] or ""}
              for r in sql("SELECT f.id, f.tipo, f.nome, f.url, f.dono, f.estado, f.erro, f.docs, f.trechos, f.verificado, "
                           "CASE WHEN f.tipo = 'pagina' THEN d.modificado END FROM fontes f LEFT JOIN docs d ON d.id = f.id ORDER BY f.tipo, f.nome")]
    # páginas cadastradas que ainda não foram lidas
    lidas = {f["id"] for f in fontes}
    for pid, url, nome in sql("SELECT id, url, nome FROM paginas"):
        if "P:" + pid not in lidas:
            fontes.append({"id": "P:" + pid, "tipo": "pagina", "nome": nome or url, "url": url, "estado": "na fila", "docs": 0, "trechos": 0})
    erros = [{"nome": r[0], "caminho": r[1], "erro": r[2], "link": r[3]} for r in sql("SELECT nome, caminho, erro, link FROM docs WHERE erro IS NOT NULL ORDER BY nome LIMIT 200")]
    tot = sql("SELECT COUNT(*), COALESCE(SUM(ntrechos), 0) FROM docs WHERE erro IS NULL", um=True)
    return {"email": conta_email(), "autorizado": bool(ler_json("token.json")), "modelo": EMBED, "fontes": fontes,
            "docs": tot[0], "trechos": tot[1], "erros": erros, "rodando": situacao["rodando"], "msg": situacao["msg"],
            "erro": situacao["erro"], "ultima": situacao["ultima"], "intervaloMin": INTERVALO // 60,
            "semanal": semanal_publico()}


def semanal_publico():
    dia, h, mi = _semanal_cfg()
    try:
        ult = json.loads(meta_ler("semanal") or "{}")
    except ValueError:
        ult = {}
    prox = marca_semanal() + datetime.timedelta(days=7)
    return {"dia": ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"][dia], "hora": "%02d:%02d" % (h, mi),
            "ultima": ult.get("quando", ""), "mudaram": ult.get("mudaram", []), "erros": ult.get("erros", []), "leis": ult.get("leis", 0),
            "proxima": prox.strftime("%Y-%m-%dT%H:%M:%S")}


def id_pagina(url):
    return hashlib.sha256(url.encode()).hexdigest()[:16]


class Acervo(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "diadorim-acervo"
    sys_version = ""
    timeout = 120

    def log_message(self, *a):
        pass

    def responder(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(b)
        return code

    def corpo(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n < 0 or n > 65536:
            raise ValueError("pedido grande demais")
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        t0, cam = time.time(), urllib.parse.urlsplit(self.path).path
        code = self.responder(200, estado_publico()) if cam == "/api/diadorim/estado" else self.responder(404, {"error": "caminho desconhecido"})
        registrar("GET", cam, code, "%.1fs" % (time.time() - t0))

    def do_POST(self):
        t0, cam, code = time.time(), urllib.parse.urlsplit(self.path).path, 500
        try:
            p = self.corpo()
            if cam == "/api/diadorim/busca":
                q = str(p.get("pergunta") or "").strip()[:4000]
                if not q:
                    code = self.responder(400, {"error": "a pergunta veio vazia"})
                else:
                    n = max(1, min(30, int(p.get("n") or 10)))
                    code = self.responder(200, {"modelo": EMBED, "trechos": buscar(q, n)})
            elif cam == "/api/diadorim/paginas":
                url = str(p.get("url") or "").strip()
                u = urllib.parse.urlsplit(url)
                if u.scheme not in ("http", "https") or not u.hostname or len(url) > 2000:
                    code = self.responder(400, {"error": "endereço inválido: use o endereço completo, com https://"})
                else:
                    endereco_publico(u.hostname)
                    pid = id_pagina(url)
                    sql("INSERT OR IGNORE INTO paginas (id, url, nome, criado, lido) VALUES (?, ?, ?, ?, 0)", (pid, url, str(p.get("nome") or "")[:200], agora()))
                    threading.Thread(target=lambda: rodada(forcar_paginas=False), daemon=True).start()
                    code = self.responder(200, {"ok": True, "id": "P:" + pid})
            elif cam == "/api/diadorim/paginas/remover":
                fid = str(p.get("id") or "")
                if not fid.startswith("P:"):
                    code = self.responder(400, {"error": "só se tira daqui página da internet; pasta do Drive sai quando deixa de ser compartilhada"})
                else:
                    sql("DELETE FROM paginas WHERE id = ?", (fid[2:],))
                    sql("DELETE FROM fontes WHERE id = ?", (fid,))
                    apagar_docs([fid])
                    code = self.responder(200, {"ok": True})
            elif cam == "/api/diadorim/atualizar":
                _acordar.set()
                code = self.responder(200, {"ok": True})
            else:
                code = self.responder(404, {"error": "caminho desconhecido"})
        except (ValueError, RuntimeError) as e:
            code = self.responder(400 if isinstance(e, ValueError) else 502, {"error": str(e)[:300]})
        except Exception as e:
            code = self.responder(500, {"error": "erro interno (" + e.__class__.__name__ + ")"})
        finally:
            registrar("POST", cam, code, "%.1fs" % (time.time() - t0))


def main():
    global CON
    cmd = sys.argv[1] if len(sys.argv) > 1 else "servir"
    if cmd == "autorizar":
        autorizar()
        return
    CON = db()
    if cmd == "rodada":
        semear_leis_base()
        rodada(forcar_paginas=True)
        print(json.dumps(estado_publico(), ensure_ascii=False, indent=1))
        return
    host, porta = ENDERECO.rsplit(":", 1)
    s = ThreadingHTTPServer((host, int(porta)), Acervo)
    s.daemon_threads = True
    threading.Thread(target=laco, daemon=True).start()
    registrar("acervo do Diadorim em", ENDERECO, "· vetores:", EMBED, "· numpy:", "sim" if np is not None else "não")
    s.serve_forever()


if __name__ == "__main__":
    main()
