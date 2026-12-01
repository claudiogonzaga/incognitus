#!/bin/sh
# A PKI de TESTE da assinatura (nada real): raiz → intermediária → "FULANO DE TESTE DA SILVA:11122233396" (CPF de teste),
# e o .pfx em dois formatos: o moderno (AES, PBKDF2) e o antigo (RC2/3DES, como o de muitas ACs). Senha: senha123.
# Uso: sh testes/assinatura/gerar_pki.sh [pasta]   (padrão: testes/assinatura/pki, fora do git)
set -e
P="${1:-$(dirname "$0")/pki}"
mkdir -p "$P" && cd "$P"
cat > ext.cnf <<'X'
[inter]
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,keyCertSign,cRLSign
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid
[fim]
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,nonRepudiation,keyEncipherment
extendedKeyUsage=clientAuth,emailProtection
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid
X
openssl req -x509 -newkey rsa:2048 -nodes -keyout raiz.key -out raiz.crt -days 3650 -subj "/C=BR/O=Teste Incognitus/CN=AC Raiz de Teste do Incognitus" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout ac.key -out ac.csr -subj "/C=BR/O=Teste Incognitus/CN=AC Intermediaria de Teste" 2>/dev/null
openssl x509 -req -in ac.csr -CA raiz.crt -CAkey raiz.key -CAcreateserial -out ac.crt -days 3000 -extfile ext.cnf -extensions inter 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout fim.key -out fim.csr -subj "/C=BR/O=ICP-Brasil/OU=Teste/CN=FULANO DE TESTE DA SILVA:11122233396" 2>/dev/null
openssl x509 -req -in fim.csr -CA ac.crt -CAkey ac.key -CAcreateserial -out fim.crt -days 700 -extfile ext.cnf -extensions fim 2>/dev/null
cat ac.crt raiz.crt > cadeia.pem
openssl pkcs12 -export -inkey fim.key -in fim.crt -certfile cadeia.pem -out teste_moderno.pfx -passout pass:senha123 -name teste
openssl pkcs12 -export -legacy -inkey fim.key -in fim.crt -certfile cadeia.pem -out teste_legado.pfx -passout pass:senha123 -name teste 2>/dev/null \
  || openssl pkcs12 -export -inkey fim.key -in fim.crt -certfile cadeia.pem -out teste_legado.pfx -passout pass:senha123 -name teste -descert
printf senha123 > senha.txt
echo "PKI de teste em $P"
