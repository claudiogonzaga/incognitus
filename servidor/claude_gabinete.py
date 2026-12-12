#!/usr/bin/env python3
"""O Claude do gabinete (Incognitus web, 12/12/2026, pedido do usuário: "vamos tirar do Graphé o Claude e deixar o uso da
API do Claude, da Anthropic, no Incognitus, para estimular a equipe a usar o Incognitus"; "elas vão usar a mesma chave
da Anthropic que a minha… as contas que eu autorizar, além da minha, podem acessar… pela conta delas, à chave minha que
está no servidor"; "o saldo que eu tenho da Anthropic para usar").

A chave da Anthropic do promotor (o DONO) fica só neste Mac. O navegador nunca a vê:

    navegador → /incognitus/webapp/ia-local/api/claude/… (função do Pages, que confere a sessão de convidado)
      └─ túnel → porteiro (127.0.0.1:11436) → este serviço (127.0.0.1:11438) → api.anthropic.com

  - Quem usa: o dono e as contas Google que ele autorizar na tela do Incognitus (⚙ da IA → Claude do gabinete).
    A conta de quem pede é conferida pelo Google: o navegador manda o acesso do Google (o mesmo do login) e este
    serviço pergunta ao Google de quem é (tokeninfo). Quando a função do portal passar a pôr a conta conferida no
    cabeçalho X-Incognitus-Conta, liga-se "confiar_no_portal" em config.json e o clique no Google deixa de ser preciso.
  - Gasto: cada pedido é medido pelos tokens que a Anthropic devolve (usage) × o preço do modelo, em DÓLAR, e debitado
    da conta de quem pediu. Cada conta autorizada tem um teto mensal (cota_usd; o dono, nenhum).
  - Saldo (só o dono vê): a Anthropic não tem serviço que diga o saldo de crédito pré-pago. O dono informa o saldo que o
    Console mostra; daí em diante, o saldo ESTIMADO é esse valor menos o que a Anthropic registrou de gasto depois (o
    relatório de custo da API de administração, que pede a chave de administrador, sk-ant-admin…). Sem a chave de
    administrador, desconta-se só o que passou por aqui. O gasto do Graphé (ofícios, templates, ANPP), que usa a mesma
    chave, entra no relatório da Anthropic e, portanto, no saldo estimado.

Arquivos em ~/.claude-gabinete (pasta 700, arquivos 600): config.json {dono, google_cliente, cota_padrao_usd,
confiar_no_portal}, chave e admin (as chaves; nunca vão ao log nem à tela), contas.json, uso.json, saldo.json.

Uso:
  python3 claude_gabinete.py configurar      # o e-mail do dono e as chaves (digitadas sem aparecer na tela)
  python3 claude_gabinete.py                 # o serviço (instalar_claude_gabinete.sh o põe para subir com o Mac)
Só a biblioteca padrão do Python 3.9.
"""
import datetime
import getpass
import hashlib
import http.client
import json
import os
import queue
import re
import socket
import ssl
import sys
import threading
import time
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(os.environ.get("GABINETE_BASE") or (Path.home() / ".claude-gabinete"))
ENDERECO = os.environ.get("GABINETE_ENDERECO", "127.0.0.1:11438")
ANTHROPIC = urllib.parse.urlsplit(os.environ.get("GABINETE_ANTHROPIC") or "https://api.anthropic.com")   # outro só nos testes
VERSAO = "2023-06-01"
MAX_CORPO = 8 * 1024 * 1024
MAX_SAIDA = 128000
BATIDA = 10
COTA_PADRAO = 60.0
MODELO_RE = re.compile(r"^claude-[a-z0-9.-]{3,60}$")
BETA_RE = re.compile(r"^[a-z0-9-]{3,80}$")
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}$")
# US$ por milhão de tokens [entrada, saída] — a mesma tabela do Graphé (06/10/2026). Modelo fora da tabela: o do Opus mais caro.
PRECOS = {
    "claude-fable-5-2": [10, 50], "claude-fable-5-1": [10, 50], "claude-fable-5": [10, 50],
    "claude-opus-5-5": [4, 20], "claude-opus-5": [5, 25], "claude-opus-4-8": [5, 25], "claude-opus-4-7": [5, 25],
    "claude-sonnet-5-5": [2, 10], "claude-sonnet-5": [2, 10], "claude-sonnet-4-6": [3, 15],
    "claude-haiku-5-5": [0.10, 0.50], "claude-haiku-4-5": [1, 5],
}
PRECO_DESCONHECIDO = [10, 50]
MODELOS = [["claude-opus-5-5", "Claude Opus 5.5"], ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
           ["claude-fable-5-2", "Claude Fable 5.2"], ["claude-haiku-5-5", "Claude Haiku 5.5"]]

_trava = threading.RLock()


def registrar(*partes):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *partes, flush=True)


def agora():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


def mes(d=None):
    return (d or agora()).strftime("%Y-%m")


# ── os arquivos ─────────────────────────────────────────────────────────────────────────────────────────────────────
def ler(nome, padrao=None):
    try:
        t = (BASE / nome).read_text()
        return json.loads(t) if nome.endswith(".json") else t.strip()
    except (FileNotFoundError, ValueError):
        return padrao


def gravar(nome, obj):
    BASE.mkdir(parents=True, exist_ok=True)
    os.chmod(str(BASE), 0o700)
    p, tmp = BASE / nome, BASE / (nome + ".tmp")
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(json.dumps(obj, ensure_ascii=False, indent=1) if nome.endswith(".json") else str(obj))
    os.replace(str(tmp), str(p))


def cfg():
    c = ler("config.json", {}) or {}
    c.setdefault("dono", "")
    c.setdefault("cota_padrao_usd", COTA_PADRAO)
    c.setdefault("confiar_no_portal", False)
    c.setdefault("google_cliente", "")
    return c


# ── quem pede ───────────────────────────────────────────────────────────────────────────────────────────────────────
_tokens = {}   # sha256(token) → (email, vale até)


def email_do_google(token):
    """A conta dona do acesso do Google, perguntada ao próprio Google (com cache até o acesso vencer)."""
    if not token or len(token) > 4096:
        return ""
    h = hashlib.sha256(token.encode()).hexdigest()
    with _trava:
        e = _tokens.get(h)
        if e and e[1] > time.time():
            return e[0]
    try:
        with urllib.request.urlopen("https://oauth2.googleapis.com/tokeninfo?access_token=" + urllib.parse.quote(token), timeout=20) as r:
            j = json.loads(r.read())
    except (urllib.error.URLError, ValueError, socket.timeout):
        return ""
    email = str(j.get("email") or "").lower()
    if not email or str(j.get("email_verified", "true")).lower() not in ("true", "1"):
        return ""
    cli = cfg().get("google_cliente")
    if cli and cli not in (j.get("aud"), j.get("azp")):
        return ""
    vale = time.time() + max(30, min(3600, int(j.get("expires_in") or 300)) - 30)
    with _trava:
        if len(_tokens) > 500:
            _tokens.clear()
        _tokens[h] = (email, vale)
    return email


def quem(cabecalhos, corpo):
    """(email, como) de quem pede: o cabeçalho que a função do portal põe (se o dono ligou a confiança) ou o acesso do
    Google conferido aqui. ("", motivo) se não deu para saber."""
    if cfg().get("confiar_no_portal"):
        e = str(cabecalhos.get("X-Incognitus-Conta") or "").strip().lower()
        if EMAIL_RE.match(e):
            return e, "portal"
    e = email_do_google(str((corpo or {}).get("google") or ""))
    if e:
        return e, "google"
    return "", "confirme a sua conta do Google no Incognitus (⚙ da IA → Claude do gabinete → Confirmar a conta)"


def contas():
    return ler("contas.json", {}) or {}


def eh_dono(email):
    d = str(cfg().get("dono") or "").lower()
    return bool(d) and email == d


def autorizado(email):
    return eh_dono(email) or email in contas()


# ── o gasto ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def preco(modelo):
    return PRECOS.get(modelo) or next((v for k, v in PRECOS.items() if modelo.startswith(k)), PRECO_DESCONHECIDO)


def custo_usd(modelo, u):
    pe, ps = preco(modelo)
    tin = (u.get("input_tokens") or 0) + 1.25 * (u.get("cache_creation_input_tokens") or 0) + 0.1 * (u.get("cache_read_input_tokens") or 0)
    return (tin * pe + (u.get("output_tokens") or 0) * ps) / 1e6


def uso_do_mes(email=None):
    u = (ler("uso.json", {}) or {}).get(mes(), {})
    return u if email is None else u.get(email, {"usd": 0.0, "n": 0})


def debitar(email, modelo, u):
    usd = custo_usd(modelo, u)
    with _trava:
        tudo = ler("uso.json", {}) or {}
        m = tudo.setdefault(mes(), {})
        x = m.setdefault(email, {"usd": 0.0, "n": 0, "tin": 0, "tout": 0})
        x["usd"] = round(x["usd"] + usd, 6)
        x["n"] += 1
        x["tin"] += (u.get("input_tokens") or 0) + (u.get("cache_creation_input_tokens") or 0) + (u.get("cache_read_input_tokens") or 0)
        x["tout"] += u.get("output_tokens") or 0
        x["ult"] = iso(agora())
        gravar("uso.json", tudo)
        s = ler("saldo.json")
        if s:   # o que passou por aqui depois do saldo informado (para quem não tem a chave de administrador)
            s["aqui_desde_usd"] = round(s.get("aqui_desde_usd", 0) + usd, 6)
            gravar("saldo.json", s)
    return usd


def cota(email):
    if eh_dono(email):
        return None
    c = contas().get(email) or {}
    v = c.get("cota_usd")
    return float(cfg()["cota_padrao_usd"] if v is None else v)


# ── o saldo (a API de administração da Anthropic) ───────────────────────────────────────────────────────────────────
_relatorio = {"chave": "", "quando": 0.0, "dados": None}


def custos_por_dia(inicio):
    """{ 'AAAA-MM-DD': US$ } desde o dia de `inicio` (UTC) até hoje, pelo relatório de custo da Anthropic (cache de 10 min)."""
    admin = ler("admin")
    if not admin:
        return None
    chave = inicio.strftime("%Y-%m-%d")
    with _trava:
        if _relatorio["chave"] == chave and time.time() - _relatorio["quando"] < 600:
            return _relatorio["dados"]
    dias, pagina = {}, None
    ini = inicio.replace(hour=0, minute=0, second=0)
    for _ in range(12):
        q = {"starting_at": iso(ini), "ending_at": iso(agora() + datetime.timedelta(days=1)), "bucket_width": "1d", "limit": 31}
        if pagina:
            q["page"] = pagina
        req = urllib.request.Request(ANTHROPIC.scheme + "://" + ANTHROPIC.netloc + "/v1/organizations/cost_report?" + urllib.parse.urlencode(q),
                                     headers={"x-api-key": admin, "anthropic-version": VERSAO, "User-Agent": "Incognitus/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                j = json.loads(r.read())
        except urllib.error.HTTPError as e:
            raise RuntimeError("a Anthropic recusou a chave de administrador (%d)" % e.code if e.code in (401, 403) else "o relatório de custo respondeu %d" % e.code)
        except (urllib.error.URLError, socket.timeout, ValueError):
            raise RuntimeError("o relatório de custo da Anthropic não respondeu")
        for b in j.get("data", []):
            dia = str(b.get("starting_at", ""))[:10]
            # "amount" vem na menor unidade da moeda (centavos de dólar), como texto decimal
            dias[dia] = dias.get(dia, 0.0) + sum(float(x.get("amount") or 0) for x in b.get("results", [])) / 100.0
        pagina = j.get("next_page") if j.get("has_more") else None
        if not pagina:
            break
    with _trava:
        _relatorio.update(chave=chave, quando=time.time(), dados=dias)
    return dias


def saldo_publico():
    s = ler("saldo.json")
    out = {"temAdmin": bool(ler("admin")), "informado": None, "estimado": None, "gastoMesAnthropic": None, "erro": "",
           "gastoMesAqui": round(sum(x.get("usd", 0) for x in uso_do_mes().values()), 4)}
    hoje = agora()
    try:
        ini_mes = hoje.replace(day=1, hour=0, minute=0, second=0)
        ini = ini_mes
        if s:
            ini = min(ini, datetime.datetime.strptime(s["em"][:10], "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc))
        dias = custos_por_dia(ini)
        if dias is not None:
            out["gastoMesAnthropic"] = round(sum(v for d, v in dias.items() if d >= ini_mes.strftime("%Y-%m-%d")), 4)
    except RuntimeError as e:
        dias, out["erro"] = None, str(e)
    if s:
        out["informado"] = {"usd": s["usd"], "em": s["em"]}
        if dias is not None and "base_dia_usd" in s:
            desde = sum(v for d, v in dias.items() if d >= s["em"][:10]) - s["base_dia_usd"]
            out["estimado"] = round(s["usd"] - max(0.0, desde), 2)
            out["como"] = "o saldo informado menos o gasto que a Anthropic registrou depois (o relatório dela chega com algum atraso)"
        else:
            out["estimado"] = round(s["usd"] - s.get("aqui_desde_usd", 0), 2)
            out["como"] = "o saldo informado menos o que passou pelo Incognitus depois (sem a chave de administrador, o gasto do Graphé e de outros programas não entra)"
    return out


def informar_saldo(usd):
    base = 0.0
    try:
        hoje = agora().replace(hour=0, minute=0, second=0)
        dias = custos_por_dia(hoje)
        with _trava:
            _relatorio["quando"] = 0   # na próxima leitura, relatório novo
        if dias is not None:
            base = dias.get(hoje.strftime("%Y-%m-%d"), 0.0)
    except RuntimeError:
        pass
    gravar("saldo.json", {"usd": round(float(usd), 2), "em": iso(agora()), "base_dia_usd": base, "aqui_desde_usd": 0.0})


# ── o pedido ao Claude ──────────────────────────────────────────────────────────────────────────────────────────────
def limpar(p):
    if not isinstance(p, dict):
        raise ValueError("o pedido não é um objeto")
    modelo = str(p.get("model") or "")
    if not MODELO_RE.match(modelo):
        raise ValueError("modelo inválido")
    if not isinstance(p.get("messages"), list) or not p["messages"]:
        raise ValueError("o pedido não tem mensagens")
    ok = {"model", "messages", "system", "max_tokens", "temperature", "top_p", "top_k", "stop_sequences", "tools",
          "tool_choice", "thinking", "output_config", "metadata"}
    q = {k: v for k, v in p.items() if k in ok}
    q["max_tokens"] = max(1, min(MAX_SAIDA, int(p.get("max_tokens") or 4096)))
    q["stream"] = True
    q.pop("metadata", None)
    return q


class Gabinete(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "claude-gabinete"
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

    def do_POST(self):
        t0, cam, code, conta = time.time(), urllib.parse.urlsplit(self.path).path, 500, "-"
        try:
            n = int(self.headers.get("Content-Length") or "-1")
            if n < 0 or n > MAX_CORPO:
                self.close_connection = True
                code = self.responder(413, {"error": "pedido grande demais ou sem tamanho"})
                return
            try:
                corpo = json.loads(self.rfile.read(n) or b"{}")
            except ValueError:
                code = self.responder(400, {"error": "o pedido não é JSON"})
                return
            email, como = quem(self.headers, corpo)
            conta = hashlib.sha256(email.encode()).hexdigest()[:8] if email else "-"
            if cam == "/api/claude/estado":
                code = self.responder(200, self.estado(email, como))
                return
            if not email:
                code = self.responder(401, {"error": como, "confirmar": True})
                return
            if not autorizado(email):
                code = self.responder(403, {"error": "a conta " + email + " não está autorizada a usar o Claude do gabinete: peça ao promotor que a inclua"})
                return
            if cam == "/api/claude/mensagens":
                code = self.mensagens(email, corpo.get("pedido"), corpo.get("beta"))
            elif cam in ("/api/claude/contas", "/api/claude/saldo", "/api/claude/chaves"):
                if not eh_dono(email):
                    code = self.responder(403, {"error": "só o promotor muda isso"})
                else:
                    code = self.responder(200, self.administrar(cam, corpo, email))
            else:
                code = self.responder(404, {"error": "caminho desconhecido"})
        except (ValueError, RuntimeError) as e:
            code = self.responder(400 if isinstance(e, ValueError) else 502, {"error": str(e)[:300]})
        except (BrokenPipeError, ConnectionResetError):
            code = 499
        except Exception as e:
            code = self.responder(500, {"error": "erro interno (" + e.__class__.__name__ + ")"})
        finally:
            registrar("POST", cam, code, "conta=" + conta, "%.1fs" % (time.time() - t0))

    # ── o estado (o que a tela mostra) ──
    def estado(self, email, como):
        c = cfg()
        out = {"conta": email, "como": como if email else "", "dono": eh_dono(email), "autorizado": bool(email) and autorizado(email),
               "temChave": bool(ler("chave")), "modelos": MODELOS, "confirmar": not email, "motivo": "" if email else como}
        if email and out["autorizado"]:
            u = uso_do_mes(email)
            out.update(gastoMesUsd=round(u.get("usd", 0), 4), pedidosMes=u.get("n", 0), cotaUsd=cota(email))
        if out["dono"]:
            usos = uso_do_mes()
            out["contas"] = [{"email": e, "cotaUsd": cota(e), "gastoMesUsd": round(usos.get(e, {}).get("usd", 0), 4),
                              "pedidosMes": usos.get(e, {}).get("n", 0), "incluida": x.get("incluida", "")}
                             for e, x in sorted(contas().items())]
            out["cotaPadraoUsd"] = c["cota_padrao_usd"]
            out["saldo"] = saldo_publico()
            out["confiarNoPortal"] = bool(c["confiar_no_portal"])
        return out

    # ── o que só o dono faz ──
    def administrar(self, cam, corpo, email):
        if cam == "/api/claude/contas":
            alvo = str(corpo.get("email") or "").strip().lower()
            acao = corpo.get("acao")
            with _trava:
                cs = contas()
                if acao == "incluir":
                    if not EMAIL_RE.match(alvo):
                        raise ValueError("e-mail inválido")
                    if eh_dono(alvo):
                        raise ValueError("essa é a conta do promotor, que já usa o Claude do gabinete")
                    cs.setdefault(alvo, {"incluida": iso(agora()), "cota_usd": None})
                elif acao == "tirar":
                    cs.pop(alvo, None)
                elif acao == "cota":
                    v = corpo.get("cotaUsd")
                    v = None if v in (None, "") else max(0.0, float(v))
                    if alvo == "*":
                        c = cfg()
                        c["cota_padrao_usd"] = COTA_PADRAO if v is None else v
                        gravar("config.json", c)
                    elif alvo in cs:
                        cs[alvo]["cota_usd"] = v
                    else:
                        raise ValueError("conta não autorizada")
                else:
                    raise ValueError("ação desconhecida")
                gravar("contas.json", cs)
            registrar("contas:", acao, hashlib.sha256(alvo.encode()).hexdigest()[:8])
        elif cam == "/api/claude/saldo":
            v = float(str(corpo.get("usd")).replace(",", "."))
            if not 0 <= v < 1e6:
                raise ValueError("saldo inválido")
            informar_saldo(v)
        elif cam == "/api/claude/chaves":
            for campo, arq, forma in (("chave", "chave", "sk-ant-api"), ("admin", "admin", "sk-ant-admin")):
                v = str(corpo.get(campo) or "").strip()
                if not v:
                    continue
                if not v.startswith(forma) or len(v) > 300 or re.search(r"\s", v):
                    raise ValueError("essa não parece uma " + ("chave da API" if campo == "chave" else "chave de administrador") + " da Anthropic (" + forma + "…)")
                gravar(arq, v)
                registrar("chave gravada:", arq, "…" + v[-4:])
            for campo, arq in (("apagarAdmin", "admin"),):
                if corpo.get(campo):
                    try:
                        (BASE / arq).unlink()
                    except FileNotFoundError:
                        pass
        return self.estado(email, "")

    # ── o pedido ao Claude, aos pedaços ──
    def mensagens(self, email, pedido, beta):
        chave = ler("chave")
        if not chave:
            return self.responder(503, {"error": "a chave da Anthropic ainda não foi posta no servidor: o promotor a põe em ⚙ da IA → Claude do gabinete"})
        q = limpar(pedido)
        teto = cota(email)
        gasto = uso_do_mes(email).get("usd", 0)
        if teto is not None and gasto >= teto:
            return self.responder(402, {"error": "a cota deste mês da conta %s acabou (US$ %.2f de US$ %.2f): fale com o promotor" % (email, gasto, teto)})
        cab = {"x-api-key": chave, "anthropic-version": VERSAO, "content-type": "application/json", "User-Agent": "Incognitus/1.0"}
        betas = [b for b in (beta or []) if isinstance(b, str) and BETA_RE.match(b)][:8]
        if betas:
            cab["anthropic-beta"] = ",".join(betas)
        corpo = json.dumps(q).encode()
        fila = queue.Queue()
        con = (http.client.HTTPSConnection(ANTHROPIC.hostname, ANTHROPIC.port or 443, timeout=1800, context=ssl.create_default_context())
               if ANTHROPIC.scheme == "https" else http.client.HTTPConnection(ANTHROPIC.hostname, ANTHROPIC.port or 80, timeout=1800))
        sock = {"s": None}
        uso, modelo = {}, q["model"]

        def trabalhar():
            try:
                con.connect()
                sock["s"] = con.sock
                con.request("POST", "/v1/messages", body=corpo, headers=cab)
                r = con.getresponse()
                if r.status != 200:
                    txt = r.read(8000).decode("utf-8", "replace")
                    try:
                        j = json.loads(txt)
                        msg = (j.get("error") or {}).get("message") or txt
                    except ValueError:
                        msg = txt
                    fila.put(("erro", (r.status, str(msg)[:400])))
                    return
                dados = []
                while True:
                    linha = r.readline()
                    if not linha:
                        break
                    linha = linha.decode("utf-8", "replace").rstrip("\r\n")
                    if linha.startswith("data:"):
                        dados.append(linha[5:].strip())
                    elif not linha and dados:
                        fila.put(("ev", "".join(dados)))
                        dados = []
                if dados:
                    fila.put(("ev", "".join(dados)))
                fila.put(("fim", None))
            except (OSError, http.client.HTTPException) as e:
                fila.put(("erro", (502, "a Anthropic não respondeu (" + e.__class__.__name__ + ")")))

        threading.Thread(target=trabalhar, daemon=True).start()
        # a primeira notícia decide o código: erro antes de começar volta como erro de verdade
        try:
            tipo, dado = fila.get(timeout=1800)
        except queue.Empty:
            tipo, dado = "erro", (504, "a Anthropic não respondeu a tempo")
        if tipo == "erro":
            st, msg = dado
            if st == 400 and "credit balance" in msg.lower():
                msg = "o crédito da Anthropic acabou: o promotor precisa recarregar a conta (" + msg + ")"
            return self.responder(st if st in (400, 401, 403, 404, 413, 429, 500, 502, 503, 504, 529) else 502, {"error": "A Anthropic respondeu %d: %s" % (st, msg)})
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-store, no-transform")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Transfer-Encoding", "chunked")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True

        def pedaco(b):
            self.wfile.write(b"%x\r\n" % len(b) + b + b"\r\n")
            self.wfile.flush()

        def anotar(txt):
            try:
                ev = json.loads(txt)
            except ValueError:
                return
            if ev.get("type") == "message_start":
                m = ev.get("message") or {}
                uso.update(m.get("usage") or {})
                nonlocal_modelo[0] = m.get("model") or modelo
            elif ev.get("type") == "message_delta":
                for k, v in (ev.get("usage") or {}).items():
                    if v is not None:
                        uso[k] = v

        nonlocal_modelo = [modelo]
        code = 200
        try:
            while True:
                if tipo == "ev":
                    anotar(dado)
                    pedaco(dado.encode() + b"\n")
                elif tipo == "erro":
                    code = 502
                    pedaco((json.dumps({"type": "error", "error": {"message": dado[1]}}, ensure_ascii=False) + "\n").encode())
                    break
                elif tipo == "fim":
                    break
                while True:
                    try:
                        tipo, dado = fila.get(timeout=BATIDA)
                        break
                    except queue.Empty:
                        pedaco(b"\n")   # o sinal de vida, para o túnel e a função não derrubarem a conexão
            self.wfile.write(b"0\r\n\r\n")
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            code = 499
        finally:
            try:
                if sock["s"] is not None:
                    sock["s"].shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            con.close()
            if uso:
                usd = debitar(email, nonlocal_modelo[0], uso)
                registrar("gasto:", hashlib.sha256(email.encode()).hexdigest()[:8], nonlocal_modelo[0], "US$ %.4f" % usd)
        return code


def configurar():
    c = cfg()
    print("O Claude do gabinete — configuração (Enter mantém o valor atual).")
    d = input("E-mail Google do promotor (o dono) [" + (c["dono"] or "nenhum") + "]: ").strip().lower()
    if d:
        if not EMAIL_RE.match(d):
            sys.exit("e-mail inválido")
        c["dono"] = d
    g = input("ID do cliente OAuth do Incognitus web (opcional) [" + (c["google_cliente"] or "nenhum") + "]: ").strip()
    if g:
        c["google_cliente"] = g
    gravar("config.json", c)
    k = getpass.getpass("Chave da API da Anthropic (sk-ant-api…; não aparece na tela; Enter mantém): ").strip()
    if k:
        if not k.startswith("sk-ant-api"):
            sys.exit("essa não parece uma chave da API da Anthropic")
        gravar("chave", k)
    a = getpass.getpass("Chave de administrador (sk-ant-admin…, só para o saldo; opcional): ").strip()
    if a:
        if not a.startswith("sk-ant-admin"):
            sys.exit("essa não parece uma chave de administrador da Anthropic")
        gravar("admin", a)
    print("Pronto. Dono: " + (c["dono"] or "(nenhum)") + " · chave: " + ("posta" if ler("chave") else "falta") +
          " · administrador: " + ("posta" if ler("admin") else "não"))


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "configurar":
        configurar()
        return
    BASE.mkdir(parents=True, exist_ok=True)
    os.chmod(str(BASE), 0o700)
    host, porta = ENDERECO.rsplit(":", 1)
    s = ThreadingHTTPServer((host, int(porta)), Gabinete)
    s.daemon_threads = True
    registrar("Claude do gabinete em", ENDERECO, "· dono:", "sim" if cfg()["dono"] else "falta", "· chave:", "sim" if ler("chave") else "falta")
    s.serve_forever()


if __name__ == "__main__":
    main()
