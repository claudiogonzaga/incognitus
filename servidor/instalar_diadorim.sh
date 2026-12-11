#!/bin/bash
# Instala o acervo do Diadorim (diadorim_acervo.py) como serviço do macOS, no Mac servidor, ao lado do porteiro do Qwen.
#   sudo bash instalar_diadorim.sh [endereço do Ollama]      (padrão: http://127.0.0.1:11434)
# Antes, uma vez, sem sudo:
#   1. ponha em ~/.diadorim/cliente.json o cliente OAuth ("App para computador") do Google Cloud;
#   2. python3 servidor/diadorim_acervo.py autorizar      (entre com a CONTA DO DIADORIM, não com a sua)
# O instalador também atualiza o porteiro (que passa a repassar /api/diadorim/*), baixa o modelo de vetores no Ollama
# (bge-m3) e diz se falta o pdftotext (brew install poppler).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode com sudo: sudo bash $0 [endereço do Ollama]"; exit 1; }
USUARIO="${SUDO_USER:?rode com sudo a partir do seu usuário}"
CASA=$(dscl . -read "/Users/$USUARIO" NFSHomeDirectory | awk '{print $2}')
OLLAMA="${1:-http://127.0.0.1:11434}"
EMBED="${DIADORIM_EMBED:-bge-m3}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
BASE="$CASA/.diadorim"
ROTULO="local.diadorim.acervo"
PLIST="/Library/LaunchDaemons/$ROTULO.plist"

sudo -u "$USUARIO" mkdir -p "$BASE/logs"
chmod 700 "$BASE"
sudo -u "$USUARIO" cp "$AQUI/diadorim_acervo.py" "$BASE/acervo.py"
[ -s "$BASE/cliente.json" ] || echo "Atenção: falta $BASE/cliente.json (o cliente OAuth). Sem ele, só as páginas da internet entram no acervo."
[ -s "$BASE/token.json" ] || echo "Atenção: a conta do Diadorim ainda não foi autorizada (python3 $AQUI/diadorim_acervo.py autorizar)."

# o modelo de vetores
OLL=$(command -v ollama || ls /opt/homebrew/bin/ollama /usr/local/bin/ollama 2>/dev/null | head -1 || true)
if [ -n "$OLL" ]; then
  sudo -u "$USUARIO" env OLLAMA_HOST="$OLLAMA" "$OLL" pull "$EMBED" || echo "Não consegui baixar $EMBED: rode «ollama pull $EMBED»."
else
  echo "Não achei o comando ollama: rode «ollama pull $EMBED» no Mac do Ollama."
fi
# o PDF e a busca rápida
command -v pdftotext >/dev/null || [ -x /opt/homebrew/bin/pdftotext ] || [ -x /usr/local/bin/pdftotext ] || echo "Falta o pdftotext: rode «brew install poppler» (sem ele, os PDFs ficam de fora)."
sudo -u "$USUARIO" /usr/bin/python3 -c 'import numpy' 2>/dev/null || sudo -u "$USUARIO" /usr/bin/python3 -m pip install --user --quiet numpy || echo "Sem numpy: a busca funciona, só mais devagar."

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$ROTULO</string>
  <key>UserName</key><string>$USUARIO</string>
  <key>GroupName</key><string>staff</string>
  <key>ProgramArguments</key><array><string>/usr/bin/python3</string><string>-u</string><string>$BASE/acervo.py</string></array>
  <key>WorkingDirectory</key><string>$BASE</string>
  <key>EnvironmentVariables</key><dict>
    <key>HOME</key><string>$CASA</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>DIADORIM_OLLAMA</key><string>$OLLAMA</string>
    <key>DIADORIM_EMBED</key><string>$EMBED</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$BASE/logs/acervo.log</string>
  <key>StandardErrorPath</key><string>$BASE/logs/acervo.log</string>
</dict>
</plist>
EOF
chmod 644 "$PLIST"; chown root:wheel "$PLIST"
launchctl bootout "system/$ROTULO" 2>/dev/null || true
sleep 1
launchctl bootstrap system "$PLIST"

# o porteiro passa a repassar /api/diadorim/* (se já está instalado, troca o arquivo e reinicia)
if [ -f "$CASA/.qwen-servidor/porteiro.py" ]; then
  sudo -u "$USUARIO" cp "$AQUI/porteiro_qwen.py" "$CASA/.qwen-servidor/porteiro.py"
  launchctl kickstart -k system/local.qwen-servidor.porteiro 2>/dev/null || echo "Reinicie o porteiro: sudo bash $AQUI/instalar_porteiro.sh"
else
  echo "O porteiro não está instalado: sudo bash $AQUI/instalar_porteiro.sh"
fi

sleep 3
if curl -fsS http://127.0.0.1:11437/api/diadorim/estado >/dev/null; then
  echo "Acervo do Diadorim rodando ($ROTULO). Log: $BASE/logs/acervo.log"
  E=$(sudo -u "$USUARIO" /usr/bin/python3 -c "import json;print(json.load(open('$BASE/token.json')).get('email',''))" 2>/dev/null || true)
  [ -n "$E" ] && echo "Compartilhe as pastas do Drive com: $E (permissão de Leitor basta)."
else
  echo "O serviço não respondeu: veja $BASE/logs/acervo.log"; exit 1
fi
