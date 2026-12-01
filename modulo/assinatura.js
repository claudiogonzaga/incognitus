// Incognitus — ASSINAR (01/12/2026, pedido do usuário: "a feature mais simples possível"; arrastar os PDFs e eles saem
// assinados). O mesmo motor no aplicativo e na web: aqui se monta a assinatura PAdES (a assinatura vai dentro do PDF, que
// continua PDF) com a política ICP-Brasil AD-RB, e o carimbo visível. A chave privada nunca passa por aqui: quem assina os
// bytes é o "assinador" (no aplicativo, o Rust, com o .pfx e a senha do chaveiro do sistema; na web, a camada do navegador,
// com o .pfx só na memória da aba). Este arquivo só recebe a cadeia de certificados (pública) e a assinatura pronta.
//
// O que sai (DOC-ICP-15.03, PA_PAdES_AD_RB v1.3, OID 2.16.76.1.7.1.11.1.3):
//   - uma atualização INCREMENTAL do PDF: os bytes do original ficam intactos (as assinaturas anteriores continuam
//     válidas); entram o campo de assinatura, o carimbo de cada página, o dicionário /Sig e uma tabela de referências nova;
//   - /Contents: um CMS SignedData "detached" (o conteúdo é o próprio PDF, pelo /ByteRange), com SHA-256 e
//     sha256WithRSAEncryption; atributos assinados: content-type, message-digest, signing-certificate-v2 (só o certificado
//     do signatário) e signature-policy-identifier (OID, hash SHA-256 da política e a URI dela); sem signing-time (a
//     política proíbe; a hora vai no /M do dicionário) e sem atributos não assinados (AD-RB não tem carimbo do tempo);
//   - os certificados da cadeia que vieram no .pfx, no campo certificates do CMS;
//   - o carimbo: no rodapé (padrão) de TODAS as páginas, "Assinado digitalmente por <NOME> em <data e hora> — ICP-Brasil".
//     Na primeira página ele é o próprio widget do campo de assinatura (clicar nele mostra a assinatura); nas outras, uma
//     anotação travada com a mesma aparência. Uma assinatura criptográfica só.
// Precisa do pdf-lib (para LER o PDF: objetos, páginas, object streams) e do crypto.subtle (SHA-256).
(function (raiz) {
'use strict';

// ── a política ICP-Brasil (do repositório da AC Raiz, LPA_PAdES.der, conferida em 01/12/2026) ───────────────────────
const POLITICA = {
  oid: '2.16.76.1.7.1.11.1.3',
  uri: 'http://politicas.icpbrasil.gov.br/PA_PAdES_AD_RB_v1_3.der',
  hash: '23da544aef71f7a75dc85fa6e17a83875741e4baef41ec178258a5c86ace54dd',   // SHA-256 do .der da política
  nome: 'PA_PAdES_AD_RB v1.3',
};
// Dois perfis do dicionário da assinatura. A política v1.3 manda /Filter /PBAD_PAdES e /SubFilter /PBAD.PAdES; o Adobe
// Reader não conhece esse SubFilter e mostra a assinatura como "não pôde ser validada". O perfil "adobe" usa o padrão ETSI
// (/Adobe.PPKLite, /ETSI.CAdES.detached), que o Adobe e o validador do ITI leem; o CMS é o mesmo nos dois.
const PERFIS = {
  adobe: { filter: 'Adobe.PPKLite', subFilter: 'ETSI.CAdES.detached' },
  pbad: { filter: 'PBAD_PAdES', subFilter: 'PBAD.PAdES' },
};

// ── DER (o mínimo para o CMS e para ler os certificados) ────────────────────────────────────────────────────────────
const juntar = (partes) => {
  let n = 0;
  for (const p of partes) n += p.length;
  const out = new Uint8Array(n);
  let k = 0;
  for (const p of partes) { out.set(p, k); k += p.length; }
  return out;
};
const comprimento = (n) => {
  if (n < 0x80) return Uint8Array.of(n);
  const b = [];
  while (n > 0) { b.unshift(n & 0xff); n = Math.floor(n / 256); }
  return Uint8Array.from([0x80 | b.length].concat(b));
};
const tlv = (tag, ...conteudo) => { const c = juntar(conteudo); return juntar([Uint8Array.of(tag), comprimento(c.length), c]); };
const seq = (...x) => tlv(0x30, ...x);
const conjunto = (...x) => tlv(0x31, ...x);
// SET OF em DER: os elementos em ordem crescente dos bytes
const conjuntoOrdenado = (...x) => {
  const cmp = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };
  return tlv(0x31, ...x.slice().sort(cmp));
};
const octetos = (b) => tlv(0x04, b);
const nulo = () => Uint8Array.of(0x05, 0x00);
const ia5 = (s) => tlv(0x16, new TextEncoder().encode(s));
const inteiroPequeno = (n) => tlv(0x02, Uint8Array.of(n));
const explicito = (n, ...x) => tlv(0xa0 | n, ...x);
function oid(s) {
  const p = s.split('.').map(Number), b = [40 * p[0] + p[1]];
  for (const v of p.slice(2)) {
    const t = [v & 0x7f];
    let r = Math.floor(v / 128);
    while (r > 0) { t.unshift(0x80 | (r & 0x7f)); r = Math.floor(r / 128); }
    b.push(...t);
  }
  return tlv(0x06, Uint8Array.from(b));
}
const ALG = {
  sha256: '2.16.840.1.101.3.4.2.1', sha256Rsa: '1.2.840.113549.1.1.11', dados: '1.2.840.113549.1.7.1', assinados: '1.2.840.113549.1.7.2',
  tipoConteudo: '1.2.840.113549.1.9.3', resumo: '1.2.840.113549.1.9.4', certificadoV2: '1.2.840.113549.1.9.16.2.47',
  politica: '1.2.840.113549.1.9.16.2.15', uriPolitica: '1.2.840.113549.1.9.16.5.1',
};
// SHA-256 sem parâmetros (RFC 5754); a assinatura RSA leva o NULL (RFC 4055)
const algSha256 = () => seq(oid(ALG.sha256));

/** Lê um TLV em `b` a partir de `i`: { tag, ini (do conteúdo), fim, prox }. */
function lerTlv(b, i) {
  const tag = b[i];
  let n = b[i + 1], k = i + 2;
  if (n & 0x80) { const q = n & 0x7f; n = 0; for (let j = 0; j < q; j++) n = n * 256 + b[k++]; }
  return { tag, ini: k, fim: k + n, prox: k + n, inicio: i };
}
const filhos = (b, t) => { const out = []; for (let i = t.ini; i < t.fim;) { const f = lerTlv(b, i); out.push(f); i = f.prox; } return out; };
const bruto = (b, t) => b.slice(t.inicio, t.fim);

/** O que interessa de um certificado X.509 (DER): emissor e número de série (como estão), titular e validade. */
function lerCertificado(der) {
  const cert = lerTlv(der, 0), [tbs] = filhos(der, cert);
  const c = filhos(der, tbs);
  const k = c[0].tag === 0xa0 ? 1 : 0;   // a versão [0] é opcional
  const serie = c[k], emissor = c[k + 2], validade = c[k + 3], titular = c[k + 4];
  const textoDe = (t) => new TextDecoder(t.tag === 0x1e ? 'utf-16be' : 'utf-8').decode(der.slice(t.ini, t.fim));
  const nomes = {};
  for (const rdn of filhos(der, titular)) for (const atv of filhos(der, rdn)) {
    const [o, v] = filhos(der, atv);
    const cod = Array.from(der.slice(o.ini, o.fim)).join('.');
    const chave = { '85.4.3': 'CN', '85.4.10': 'O', '85.4.11': 'OU', '85.4.6': 'C' }[cod];
    if (chave && !nomes[chave]) nomes[chave] = textoDe(v);
  }
  const [antes, depois] = filhos(der, validade).map((t) => {
    const s = new TextDecoder().decode(der.slice(t.ini, t.fim));
    const ano = t.tag === 0x17 ? (Number(s.slice(0, 2)) < 50 ? 2000 : 1900) + Number(s.slice(0, 2)) : Number(s.slice(0, 4));
    const r = t.tag === 0x17 ? s.slice(2) : s.slice(4);
    return new Date(Date.UTC(ano, Number(r.slice(0, 2)) - 1, Number(r.slice(2, 4)), Number(r.slice(4, 6)), Number(r.slice(6, 8)), Number(r.slice(8, 10)) || 0));
  });
  return { emissor: bruto(der, emissor), serie: bruto(der, serie), titular: bruto(der, titular), nomes, validoDe: antes, validoAte: depois };
}

/** O nome a mostrar: o CN sem o CPF/CNPJ que a ICP-Brasil põe depois dos dois-pontos ("FULANO DE TAL:12345678900"). */
function nomeDoTitular(der) {
  const cn = (lerCertificado(der).nomes.CN || '').trim();
  return cn.replace(/:\s*\d{11,14}\s*$/, '').trim() || cn;
}

// ── o CMS (CAdES-BES com a política: AD-RB) ─────────────────────────────────────────────────────────────────────────
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const deHex = (s) => Uint8Array.from(s.match(/../g).map((x) => parseInt(x, 16)));
async function sha256(b) { return new Uint8Array(await raiz.crypto.subtle.digest('SHA-256', b)); }

/** Os atributos assinados (como SET, que é o que se assina). */
async function atributosAssinados(resumoDoc, certDer) {
  const c = lerCertificado(certDer);
  const essCertIdV2 = seq(   // hashAlgorithm é DEFAULT sha256: em DER, não vai
    octetos(await sha256(certDer)),
    seq(seq(tlv(0xa4, c.emissor)), c.serie)   // IssuerSerial: GeneralNames { directoryName }, serialNumber
  );
  const politica = seq(
    oid(POLITICA.oid),
    seq(algSha256(), octetos(deHex(POLITICA.hash))),
    seq(seq(oid(ALG.uriPolitica), ia5(POLITICA.uri)))
  );
  return conjuntoOrdenado(
    seq(oid(ALG.tipoConteudo), conjunto(oid(ALG.dados))),
    seq(oid(ALG.resumo), conjunto(octetos(resumoDoc))),
    seq(oid(ALG.certificadoV2), conjunto(seq(seq(essCertIdV2)))),
    seq(oid(ALG.politica), conjunto(politica))
  );
}

/** O SignedData inteiro. `cadeia`: os certificados em DER, o do signatário primeiro; `assinar(bytes)`: a assinatura RSA
 *  PKCS#1 v1.5 com SHA-256 dos bytes (feita fora daqui). */
async function montarCms(resumoDoc, cadeia, assinar) {
  const cert = cadeia[0], c = lerCertificado(cert);
  const attrs = await atributosAssinados(resumoDoc, cert);
  const assinatura = new Uint8Array(await assinar(attrs));
  const implicito = attrs.slice();
  implicito[0] = 0xa0;   // no SignerInfo, o mesmo SET vai como [0] IMPLICIT
  const signerInfo = seq(
    inteiroPequeno(1),
    seq(c.emissor, c.serie),
    algSha256(),
    implicito,
    seq(oid(ALG.sha256Rsa), nulo()),
    octetos(assinatura)
  );
  const signedData = seq(
    inteiroPequeno(1),
    conjunto(algSha256()),
    seq(oid(ALG.dados)),
    tlv(0xa0, ...cadeia),
    conjunto(signerInfo)
  );
  return seq(oid(ALG.assinados), explicito(0, signedData));
}

// ── o PDF: a atualização incremental ────────────────────────────────────────────────────────────────────────────────
const latin1 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return s; };
const lat1 = (s) => { const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff; return out; };
// WinAnsiEncoding: o Latin-1 vale como está, menos 0x80–0x9F, que têm os sinais tipográficos
const WINANSI = { 0x20ac: 0x80, 0x201a: 0x82, 0x192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x2c6: 0x88, 0x2030: 0x89,
  0x160: 0x8a, 0x2039: 0x8b, 0x152: 0x8c, 0x17d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96,
  0x2014: 0x97, 0x2dc: 0x98, 0x2122: 0x99, 0x161: 0x9a, 0x203a: 0x9b, 0x153: 0x9c, 0x17e: 0x9e, 0x178: 0x9f };
const paraWinAnsi = (s) => Array.from(s.normalize('NFC'), (ch) => {
  const c = ch.codePointAt(0);
  if (WINANSI[c]) return String.fromCharCode(WINANSI[c]);
  return (c >= 0x20 && c < 0x7f) || (c >= 0xa0 && c <= 0xff) ? ch : '?';
}).join('');
/** Uma string literal de PDF (bytes de 0 a 255): escapa \ ( ) e o que não é ASCII visível. */
const literal = (s) => '(' + Array.from(s, (ch) => {
  const c = ch.charCodeAt(0);
  if (ch === '\\' || ch === '(' || ch === ')') return '\\' + ch;
  return c < 0x20 || c > 0x7e ? '\\' + c.toString(8).padStart(3, '0') : ch;
}).join('') + ')';
/** Texto em string de PDF (texto de documento): UTF-16BE com BOM se tiver algo fora do ASCII. */
const textoPdf = (s) => (/^[\x20-\x7e]*$/.test(s) ? literal(s) : '<feff' + Array.from(s, (ch) => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>');
const num = (x) => (Math.round(x * 1000) / 1000).toString();
const dataPdf = (d) => {
  const p = (n) => String(n).padStart(2, '0'), off = -d.getTimezoneOffset(), s = off >= 0 ? '+' : '-';
  return 'D:' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) +
    s + p(Math.floor(Math.abs(off) / 60)) + "'" + p(Math.abs(off) % 60) + "'";
};
const dataCarimbo = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
};

let pdfLibP = null;
function pdfLib() {
  if (raiz.PDFLib) return Promise.resolve(raiz.PDFLib);
  if (!pdfLibP) pdfLibP = new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'vendor/pdf-lib/pdf-lib.min.js';
    s.onload = () => ok(raiz.PDFLib);
    s.onerror = () => falha(new Error('não consegui carregar o leitor de PDF (pdf-lib)'));
    document.head.appendChild(s);
  });
  return pdfLibP;
}

class ErroAssinatura extends Error {
  constructor(msg, codigo) { super(msg); this.codigo = codigo; }
}

/** Onde começa a última tabela de referências (o número depois do último "startxref"). */
function ultimoStartxref(b) {
  const fim = Math.max(0, b.length - 2048), cauda = String.fromCharCode.apply(null, b.subarray(fim));
  const m = cauda.match(/startxref\s+(\d+)\s*%%EOF\s*$/) || cauda.match(/startxref\s+(\d+)(?![\s\S]*startxref)/);
  return m ? Number(m[1]) : -1;
}
/** A tabela em `pos` é clássica ("xref") ou um objeto (xref stream)? null se não há nada que se pareça com uma. */
function tipoDaTabela(b, pos) {
  if (pos < 0 || pos >= b.length) return null;
  const s = String.fromCharCode.apply(null, b.subarray(pos, Math.min(b.length, pos + 64)));
  if (/^\s*xref/.test(s)) return 'tabela';
  if (/^\s*\d+\s+\d+\s+obj/.test(s)) return 'stream';
  return null;
}

/** A caixa visível da página (CropBox, ou MediaBox) e a rotação. */
function geometria(PDFLib, pagina) {
  const mb = pagina.getMediaBox();
  let cb = mb;
  try { cb = pagina.getCropBox(); } catch (e) { /* sem CropBox */ }
  // a CropBox não sai da MediaBox
  const x0 = Math.max(cb.x, mb.x), y0 = Math.max(cb.y, mb.y);
  const x1 = Math.min(cb.x + cb.width, mb.x + mb.width), y1 = Math.min(cb.y + cb.height, mb.y + mb.height);
  const rot = ((pagina.getRotation().angle % 360) + 360) % 360;
  return { x0, y0, w: x1 - x0, h: y1 - y0, rot: [0, 90, 180, 270].includes(rot) ? rot : 0 };
}

/** O retângulo do carimbo em coordenadas da página, para ele aparecer em pé no rodapé (ou cabeçalho) da página como ela
 *  é vista, já girada. `cw`, `ch`: tamanho do carimbo; devolve o Rect e a Matrix da aparência. */
function lugarDoCarimbo(g, cw, ch, posicao, lado, pilha) {
  const rot = g.rot, vw = rot % 180 ? g.h : g.w, vh = rot % 180 ? g.w : g.h, margem = 14, base = 9;
  const u = lado === 'esquerda' ? margem : lado === 'direita' ? vw - margem - cw : (vw - cw) / 2;
  const v = posicao === 'cabecalho' ? vh - base - ch * (1 + (pilha || 0)) : base + ch * (pilha || 0);
  // do espaço visto (u, v) para o da página (x, y), relativo à origem da caixa visível
  const para = (a, b) => rot === 0 ? [a, b] : rot === 90 ? [g.w - b, a] : rot === 180 ? [g.w - a, g.h - b] : [b, g.h - a];
  const cantos = [para(u, v), para(u + cw, v), para(u, v + ch), para(u + cw, v + ch)];
  const xs = cantos.map((p) => p[0] + g.x0), ys = cantos.map((p) => p[1] + g.y0);
  const matriz = { 0: [1, 0, 0, 1, 0, 0], 90: [0, 1, -1, 0, 0, 0], 180: [-1, 0, 0, -1, 0, 0], 270: [0, -1, 1, 0, 0, 0] }[rot];
  return { rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], matriz };
}

/** Assina um PDF. `bytes`: o PDF; `assinador`: { cadeia: [DER…], assinar(bytes) → assinatura }; `op`: { carimbo:
 *  { posicao: 'rodape'|'cabecalho'|'nenhum', lado: 'esquerda'|'centro'|'direita' }, quando: Date, perfil: 'adobe'|'pbad' }.
 *  Devolve os bytes do PDF assinado. */
async function assinarPdf(bytes, assinador, op) {
  op = op || {};
  const PDFLib = await pdfLib();
  let orig = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (String.fromCharCode.apply(null, orig.subarray(0, 1024)).indexOf('%PDF-') < 0) throw new ErroAssinatura('Não é um PDF.', 'nao_pdf');
  let doc;
  try {
    doc = await PDFLib.PDFDocument.load(orig, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
  } catch (e) {
    throw new ErroAssinatura('Não consegui ler este PDF (' + ((e && e.message) || e) + ').', 'pdf_ilegivel');
  }
  if (doc.isEncrypted || doc.context.trailerInfo.Encrypt) throw new ErroAssinatura('PDF protegido por senha: tire a proteção antes de assinar.', 'senha');
  const N = PDFLib.PDFName, Ref = PDFLib.PDFRef;
  const ctx = doc.context, catalogo = ctx.lookup(ctx.trailerInfo.Root, PDFLib.PDFDict);
  // documento certificado que não permite mais nada (DocMDP P=1): assinar o invalidaria
  const perms = catalogo.lookupMaybe(N.of('Perms'), PDFLib.PDFDict);
  const mdp = perms && perms.lookupMaybe(N.of('DocMDP'), PDFLib.PDFDict);
  if (mdp) {
    const ref = mdp.lookupMaybe(N.of('Reference'), PDFLib.PDFArray);
    const tp = ref && ref.size() ? ref.lookup(0, PDFLib.PDFDict).lookupMaybe(N.of('TransformParams'), PDFLib.PDFDict) : null;
    const p = tp && tp.lookupMaybe(N.of('P'), PDFLib.PDFNumber);
    if (p && p.asNumber() === 1) throw new ErroAssinatura('O PDF foi certificado sem permitir novas assinaturas.', 'certificado');
  }
  const jaAssinado = /\/ByteRange\s*\[/.test(String.fromCharCode.apply(null, orig.subarray(0, Math.min(orig.length, 4e6)))) ||
    String.fromCharCode.apply(null, orig.subarray(Math.max(0, orig.length - 4e6))).indexOf('/ByteRange') >= 0;
  // a tabela de referências tem de estar onde o startxref diz; se não estiver (PDF remendado), um PDF ainda sem assinatura
  // é regravado inteiro antes (o conteúdo não muda); um já assinado não pode ser regravado sem invalidar as assinaturas
  let prev = ultimoStartxref(orig), tipo = tipoDaTabela(orig, prev);
  if (!tipo) {
    if (jaAssinado) throw new ErroAssinatura('A estrutura deste PDF está danificada e ele já tem assinatura: não dá para acrescentar outra sem invalidar a anterior.', 'estrutura');
    orig = await doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
    return assinarPdf(orig, assinador, op);
  }

  const cadeia = assinador.cadeia.map((c) => (c instanceof Uint8Array ? c : new Uint8Array(c)));
  const titular = nomeDoTitular(cadeia[0]), quando = op.quando || new Date();
  const perfil = PERFIS[op.perfil] || PERFIS.adobe;
  const carimbo = Object.assign({ posicao: 'rodape', lado: 'centro' }, op.carimbo || {});
  const visivel = carimbo.posicao !== 'nenhum';

  // ── os objetos novos e os alterados ──
  const novos = [];   // { num, gen, corpo: Uint8Array }
  // o próximo número livre: o maior entre o que o pdf-lib viu e o /Size das tabelas (o pdf-lib não conta o objeto da xref
  // stream, e reusar o número dela seria alterar o documento já assinado)
  let proximo = ctx.largestObjectNumber + 1;
  for (const m of String.fromCharCode.apply(null, orig.subarray(Math.max(0, prev - 64))).matchAll(/\/Size\s+(\d+)/g)) proximo = Math.max(proximo, Number(m[1]));
  for (const m of latin1(orig).matchAll(/(?:^|[\r\n\s])(\d+)\s+\d+\s+obj\b/g)) proximo = Math.max(proximo, Number(m[1]) + 1);
  const reservar = () => proximo++;
  const objeto = (num, gen, texto, stream) => {
    const cab = lat1(num + ' ' + gen + ' obj\n' + texto);
    novos.push({ num, gen, corpo: stream ? juntar([cab, lat1('\nstream\n'), stream, lat1('\nendstream\nendobj\n')]) : juntar([cab, lat1('\nendobj\n')]) });
  };
  const reescrever = (ref, obj) => objeto(ref.objectNumber, ref.generationNumber, obj.toString());

  // o texto e a aparência do carimbo
  const texto = paraWinAnsi('Assinado digitalmente por ' + titular + ' em ' + dataCarimbo(quando) + ' — ICP-Brasil');
  const tam = 6.5;
  const medidor = await (await PDFLib.PDFDocument.create()).embedFont(PDFLib.StandardFonts.Helvetica);
  let largura;
  try { largura = medidor.widthOfTextAtSize(texto.replace(/[^\x20-\x7e\xa0-\xff]/g, 'M'), tam); } catch (e) { largura = texto.length * tam * 0.55; }
  const cw = Math.ceil(largura + 6), ch = Math.ceil(tam * 1.7);
  const fonte = reservar();
  objeto(fonte, 0, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const aparencias = {};
  const aparencia = (matriz) => {
    const k = matriz.join(' ');
    if (aparencias[k]) return aparencias[k];
    const conteudo = lat1('q 0.38 0.33 0.29 rg BT /Helv ' + num(tam) + ' Tf 3 ' + num((ch - tam) / 2 + 1.2) + ' Td ' + literal(texto) + ' Tj ET Q');
    const n = reservar();
    objeto(n, 0, '<< /Type /XObject /Subtype /Form /BBox [0 0 ' + cw + ' ' + ch + '] /Matrix [' + matriz.join(' ') + '] /Resources << /Font << /Helv ' +
      fonte + ' 0 R >> >> /Length ' + conteudo.length + ' >>', conteudo);
    return (aparencias[k] = n);
  };

  const paginas = doc.getPages();
  if (!paginas.length) throw new ErroAssinatura('O PDF não tem páginas.', 'sem_paginas');
  const sig = reservar(), campo = reservar();
  const anotar = (pagina, refAnot) => {
    const no = pagina.node, annots = no.get(N.of('Annots'));
    if (annots instanceof Ref) {
      const arr = ctx.lookup(annots, PDFLib.PDFArray);
      arr.push(Ref.of(refAnot));
      reescrever(annots, arr);
    } else {
      if (annots instanceof PDFLib.PDFArray) annots.push(Ref.of(refAnot));
      else no.set(N.of('Annots'), ctx.obj([Ref.of(refAnot)]));
      reescrever(pagina.ref, no);
    }
  };
  // o nome do campo: "Assinatura N", sem repetir um que já existe
  const acro = catalogo.get(N.of('AcroForm'));
  const acroDict = acro instanceof Ref ? ctx.lookup(acro, PDFLib.PDFDict) : acro instanceof PDFLib.PDFDict ? acro : null;
  const camposVal = acroDict ? acroDict.get(N.of('Fields')) : null;
  const camposArr = camposVal instanceof Ref ? ctx.lookup(camposVal, PDFLib.PDFArray) : camposVal instanceof PDFLib.PDFArray ? camposVal : null;
  const nomes = new Set();
  let assinaturasAntes = 0;   // cada assinatura nova empilha o carimbo uma linha acima (ou abaixo, no cabeçalho)
  if (camposArr) for (let i = 0; i < camposArr.size(); i++) {
    const f = camposArr.lookup(i);
    const t = f && f.get && f.get(N.of('T'));
    if (t && t.decodeText) nomes.add(t.decodeText());
    const ft = f && f.get && f.get(N.of('FT'));
    if (ft && ft.toString() === '/Sig' && f.get(N.of('V'))) assinaturasAntes++;
  }
  let nomeCampo = 'Assinatura 1';
  for (let i = 2; nomes.has(nomeCampo); i++) nomeCampo = 'Assinatura ' + i;

  // o campo de assinatura, com um widget por página: o carimbo de cada página é a aparência da mesma assinatura (os
  // validadores reconhecem widget de campo de assinatura como mudança permitida depois de outras assinaturas; uma anotação
  // de outro tipo contaria como alteração do documento já assinado). Sem carimbo, um widget invisível na página 1.
  const widgets = [];
  const alvos = visivel ? paginas : paginas.slice(0, 1);
  for (const pg of alvos) {
    const g = geometria(PDFLib, pg), l = lugarDoCarimbo(g, cw, ch, carimbo.posicao, carimbo.lado, assinaturasAntes), n = reservar();
    objeto(n, 0, '<< /Type /Annot /Subtype /Widget /Parent ' + campo + ' 0 R /F 132 /P ' + pg.ref.objectNumber + ' ' + pg.ref.generationNumber +
      ' R /Rect [' + (visivel ? l.rect.map(num).join(' ') : '0 0 0 0') + ']' + (visivel ? ' /AP << /N ' + aparencia(l.matriz) + ' 0 R >>' : '') + ' >>');
    anotar(pg, n);
    widgets.push(n);
  }
  objeto(campo, 0, '<< /FT /Sig /T ' + textoPdf(nomeCampo) + ' /V ' + sig + ' 0 R /Kids [' + widgets.map((w) => w + ' 0 R').join(' ') + '] /TU ' +
    textoPdf('Assinatura digital de ' + titular) + ' >>');
  // o formulário: o campo novo na lista e SigFlags 3 (há assinaturas; só acrescentar)
  if (acroDict) {
    acroDict.set(N.of('SigFlags'), ctx.obj(3));
    if (camposVal instanceof Ref) { camposArr.push(Ref.of(campo)); reescrever(camposVal, camposArr); }
    else if (camposArr) camposArr.push(Ref.of(campo));
    else acroDict.set(N.of('Fields'), ctx.obj([Ref.of(campo)]));
    if (acro instanceof Ref) reescrever(acro, acroDict);
    else reescrever(ctx.trailerInfo.Root, catalogo);
  } else {
    const nf = reservar();
    objeto(nf, 0, '<< /Fields [' + campo + ' 0 R] /SigFlags 3 >>');
    catalogo.set(N.of('AcroForm'), Ref.of(nf));
    reescrever(ctx.trailerInfo.Root, catalogo);
  }
  // o dicionário da assinatura, com o espaço reservado para o CMS e o /ByteRange
  const reserva = 8192 + cadeia.reduce((s, c) => s + c.length, 0) * 2;
  const BR = '/ByteRange [0 0000000000 0000000000 0000000000]';
  objeto(sig, 0, '<< /Type /Sig /Filter /' + perfil.filter + ' /SubFilter /' + perfil.subFilter + ' ' + BR + ' /M ' + literal(dataPdf(quando)) +
    ' /Name ' + textoPdf(titular) + ' /Prop_Build << /App << /Name /Incognitus >> >> /Contents <' + '0'.repeat(reserva * 2) + '> >>');

  // ── a gravação: original + objetos + tabela de referências + trailer ──
  const partes = [orig], offsets = new Map();
  let pos = orig.length;
  if (orig[orig.length - 1] !== 0x0a && orig[orig.length - 1] !== 0x0d) { partes.push(lat1('\n')); pos += 1; }
  // um objeto alterado mais de uma vez (ex.: a página 1 e o catálogo) vale pela última versão
  const finais = new Map();
  for (const o of novos) finais.set(o.num, o);
  for (const o of [...finais.values()].sort((a, b) => a.num - b.num)) { offsets.set(o.num, { pos, gen: o.gen }); partes.push(o.corpo); pos += o.corpo.length; }
  const t = ctx.trailerInfo;
  const refStr = (r) => r.objectNumber + ' ' + r.generationNumber + ' R';
  let idStr = '';
  if (t.ID instanceof PDFLib.PDFArray && t.ID.size() >= 1) idStr = ' /ID [' + t.ID.get(0).toString() + ' ' + t.ID.get(t.ID.size() - 1).toString() + ']';
  else { const r = hex(raiz.crypto.getRandomValues(new Uint8Array(16))); idStr = ' /ID [<' + r + '> <' + r + '>]'; }
  const extras = (t.Info ? ' /Info ' + refStr(t.Info) : '') + idStr;
  const nums = [...offsets.keys()].sort((a, b) => a - b);
  const grupos = [];
  for (const n of nums) { const gr = grupos[grupos.length - 1]; if (gr && gr[gr.length - 1] === n - 1) gr.push(n); else grupos.push([n]); }
  if (tipo === 'tabela') {
    let x = 'xref\n';
    for (const gr of grupos) {
      x += gr[0] + ' ' + gr.length + '\n';
      for (const n of gr) { const o = offsets.get(n); x += String(o.pos).padStart(10, '0') + ' ' + String(o.gen).padStart(5, '0') + ' n\r\n'; }
    }
    x += 'trailer\n<< /Size ' + proximo + ' /Root ' + refStr(t.Root) + extras + ' /Prev ' + prev + ' >>\nstartxref\n' + pos + '\n%%EOF\n';
    partes.push(lat1(x));
  } else {
    // a tabela como objeto (xref stream), como o original: W [1 4 2], sem compressão
    const nx = proximo++;
    offsets.set(nx, { pos, gen: 0 });
    const todos = nums.concat(nx), gs = [];
    for (const n of todos) { const gr = gs[gs.length - 1]; if (gr && gr[gr.length - 1] === n - 1) gr.push(n); else gs.push([n]); }
    const dados = new Uint8Array(todos.length * 7);
    todos.forEach((n, i) => {
      const o = offsets.get(n), k = i * 7;
      dados[k] = 1;
      dados[k + 1] = (o.pos >>> 24) & 0xff; dados[k + 2] = (o.pos >>> 16) & 0xff; dados[k + 3] = (o.pos >>> 8) & 0xff; dados[k + 4] = o.pos & 0xff;
      dados[k + 5] = (o.gen >> 8) & 0xff; dados[k + 6] = o.gen & 0xff;
    });
    const cab = lat1(nx + ' 0 obj\n<< /Type /XRef /Size ' + proximo + ' /Index [' + gs.map((gr) => gr[0] + ' ' + gr.length).join(' ') + '] /W [1 4 2] /Root ' +
      refStr(t.Root) + extras + ' /Prev ' + prev + ' /Length ' + dados.length + ' >>\nstream\n');
    partes.push(cab, dados, lat1('\nendstream\nendobj\nstartxref\n' + pos + '\n%%EOF\n'));
  }
  const saida = juntar(partes);

  // ── o /ByteRange e o CMS ──
  const marca = lat1(BR), ini = buscar(saida, marca, orig.length);
  const contIni = buscar(saida, lat1('/Contents <'), ini) + '/Contents '.length;   // o "<"
  const contFim = contIni + 2 + reserva * 2;                                       // depois do ">"
  const br = [0, contIni, contFim, saida.length - contFim];
  const brTxt = ('/ByteRange [' + br.join(' ') + ']').padEnd(BR.length, ' ');
  if (brTxt.length !== BR.length) throw new ErroAssinatura('PDF grande demais para o espaço do /ByteRange.', 'tamanho');
  saida.set(lat1(brTxt), ini);
  const resumo = await sha256(juntar([saida.subarray(0, contIni), saida.subarray(contFim)]));
  const cms = await montarCms(resumo, cadeia, assinador.assinar);
  if (cms.length > reserva) throw new ErroAssinatura('A assinatura não coube no espaço reservado.', 'tamanho');
  saida.set(lat1(hex(cms)), contIni + 1);
  return saida;
}

function buscar(b, agulha, desde) {
  outer: for (let i = desde || 0; i <= b.length - agulha.length; i++) {
    for (let j = 0; j < agulha.length; j++) if (b[i + j] !== agulha[j]) continue outer;
    return i;
  }
  throw new ErroAssinatura('erro interno: marca não encontrada no PDF', 'interno');
}

/** "relatorio.pdf" → "relatorio (assinado).pdf" */
const nomeAssinado = (nome) => String(nome).replace(/(\.pdf)?$/i, '') + ' (assinado).pdf';

const api = { assinarPdf, montarCms, atributosAssinados, lerCertificado, nomeDoTitular, nomeAssinado, POLITICA, PERFIS, ErroAssinatura,
  _interno: { lugarDoCarimbo, paraWinAnsi, ultimoStartxref, tipoDaTabela, oid, hex } };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else raiz.Assinatura = api;
})(typeof window !== 'undefined' ? window : globalThis);
