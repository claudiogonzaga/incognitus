// Assina cada PDF de uma pasta com o motor do Incognitus (modulo/assinatura.js), com um .pfx de TESTE e o node-forge no
// papel do assinador (o mesmo da versão web). Uso: node assinar_lote.cjs <pasta dos PDFs> <pfx> <senha> <saída> [perfil] [posição] [lado]
// Precisa do pdf-lib e do node-forge (npm i pdf-lib node-forge, em qualquer pasta do NODE_PATH).
const fs = require('fs'), path = require('path');
globalThis.PDFLib = require('pdf-lib');
const forge = require('node-forge');
const A = require(path.join(__dirname, '../../modulo/assinatura.js'));
const [pasta, pfx, senha, saida, perfil = 'adobe', posicao = 'rodape', lado = 'centro'] = process.argv.slice(2);

function assinadorDe(pfxBytes, senha) {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.binary.raw.encode(pfxBytes)), senha);
  const chave = (p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || [])[0].key;
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || []).map((b) => b.cert);
  const doSignatario = certs.find((c) => c.publicKey.n.equals(chave.n));
  const ordem = [doSignatario].concat(certs.filter((c) => c !== doSignatario));
  const der = (c) => Uint8Array.from(forge.util.binary.raw.decode(forge.asn1.toDer(forge.pki.certificateToAsn1(c)).getBytes()));
  return {
    cadeia: ordem.map(der),
    assinar: async (bytes) => {
      const md = forge.md.sha256.create(); md.update(forge.util.binary.raw.encode(bytes));
      return Uint8Array.from(forge.util.binary.raw.decode(chave.sign(md)));
    },
  };
}

(async () => {
  fs.mkdirSync(saida, { recursive: true });
  const ass = assinadorDe(fs.readFileSync(pfx), senha);
  const quando = new Date('2026-12-01T15:32:00-03:00');
  for (const n of fs.readdirSync(pasta).filter((x) => /\.pdf$/i.test(x)).sort()) {
    try {
      const out = await A.assinarPdf(fs.readFileSync(path.join(pasta, n)), ass, { perfil, carimbo: { posicao, lado }, quando });
      fs.writeFileSync(path.join(saida, A.nomeAssinado(n)), out);
      console.log('OK    ' + n);
    } catch (e) { console.log('RECUSA ' + n + ': ' + (e.codigo || '') + ' ' + e.message); }
  }
})();
