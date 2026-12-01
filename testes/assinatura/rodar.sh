#!/bin/sh
# A bateria da assinatura, de ponta a ponta, sem o app: PKI de TESTE → PDFs de vários geradores → assinatura pelo motor
# do Incognitus (modulo/assinatura.js, com o node-forge no papel do assinador, como na web) com o .pfx moderno e o antigo,
# nos dois perfis e com o carimbo no cabeçalho → nova assinatura sobre os já assinados → validação pelo pyHanko.
# Uso: sh testes/assinatura/rodar.sh   (precisa: node com pdf-lib e node-forge no NODE_PATH; python com pyhanko, reportlab,
# Pillow, pikepdf, img2pdf)
set -e
A="$(cd "$(dirname "$0")" && pwd)"
T="${TMPDIR:-/tmp}/incognitus-assinatura"
rm -rf "$T" && mkdir -p "$T"
sh "$A/gerar_pki.sh" "$T/pki" >/dev/null
python3 "$A/gerar_pdfs.py" "$T/pdfs" "$T/pki" >/dev/null
node "$A/assinar_lote.cjs" "$T/pdfs" "$T/pki/teste_moderno.pfx" senha123 "$T/um" adobe rodape centro
node "$A/assinar_lote.cjs" "$T/pdfs" "$T/pki/teste_legado.pfx" senha123 "$T/pbad" pbad cabecalho direita >/dev/null
node "$A/assinar_lote.cjs" "$T/um" "$T/pki/teste_legado.pfx" senha123 "$T/dois" adobe rodape esquerda >/dev/null
# o PDF com senha tem de ser recusado: não pode sair assinado
test ! -e "$T/um/senha (assinado).pdf"
for d in um pbad dois; do
  python3 "$A/validar.py" "$T/$d" "$T/pki/raiz.crt" > "$T/$d.txt" 2>&1 || { cat "$T/$d.txt"; echo "assinatura: FALHOU em $d"; exit 1; }
  echo "$d: $(tail -1 "$T/$d.txt")"
done
echo "assinatura: tudo certo ($T)"
