#!/bin/bash
# Instala o Claude do gabinete (claude_gabinete.py) como serviço do macOS, no Mac servidor, ao lado do porteiro do Qwen.
#   sudo bash instalar_claude_gabinete.sh
# Antes, uma vez, sem sudo (ou depois, pela janela "Claude do gabinete" do Incognitus web, entrando com a conta do dono):
#   python3 servidor/claude_gabinete.py configurar     # o e-mail Google do promotor e as chaves (não aparecem na tela)
# O instalador também atualiza o porteiro, que passa a repassar /api/claude/*.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode com sudo: sudo bash $0"; exit 1; }
USUARIO="${SUDO_USER:?rode com sudo a partir do seu usuário}"
CASA=$(dscl . -read "/Users/$USUARIO" NFSHomeDirectory | awk '{print $2}')
AQUI="$(cd "$(dirname "$0")" && pwd)"
BASE="$CASA/.claude-gabinete"
ROTULO="local.claude-gabinete"
PLIST="/Library/LaunchDaemons/$ROTULO.plist"

sudo -u "$USUARIO" mkdir -p "$BASE/logs"
chmod 700 "$BASE"
sudo -u "$USUARIO" cp "$AQUI/claude_gabinete.py" "$BASE/gabinete.py"
[ -s "$BASE/config.json" ] || echo "Atenção: falta o e-mail do dono: rode «python3 $AQUI/claude_gabinete.py configurar» (sem sudo)."

cat > "$PLIST" <<EOP
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$ROTULO</string>
  <key>UserName</key><string>$USUARIO</string>
  <key>GroupName</key><string>staff</string>
  <key>ProgramArguments</key><array><string>/usr/bin/python3</string><string>-u</string><string>$BASE/gabinete.py</string></array>
  <key>WorkingDirectory</key><string>$BASE</string>
  <key>EnvironmentVariables</key><dict><key>HOME</key><string>$CASA</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$BASE/logs/gabinete.log</string>
  <key>StandardErrorPath</key><string>$BASE/logs/gabinete.log</string>
</dict>
</plist>
EOP
chmod 644 "$PLIST"; chown root:wheel "$PLIST"
launchctl bootout "system/$ROTULO" 2>/dev/null || true
sleep 1
launchctl bootstrap system "$PLIST"

if [ -f "$CASA/.qwen-servidor/porteiro.py" ]; then
  sudo -u "$USUARIO" cp "$AQUI/porteiro_qwen.py" "$CASA/.qwen-servidor/porteiro.py"
  launchctl kickstart -k system/local.qwen-servidor.porteiro 2>/dev/null || echo "Reinicie o porteiro: sudo bash $AQUI/instalar_porteiro.sh"
else
  echo "O porteiro não está instalado: sudo bash $AQUI/instalar_porteiro.sh"
fi

sleep 3
if curl -fsS -X POST -d '{}' http://127.0.0.1:11438/api/claude/estado >/dev/null; then
  echo "Claude do gabinete rodando ($ROTULO). Log: $BASE/logs/gabinete.log"
else
  echo "O serviço não respondeu: veja $BASE/logs/gabinete.log"; exit 1
fi
