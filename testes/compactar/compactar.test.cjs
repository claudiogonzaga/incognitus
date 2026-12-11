// node testes/compactar/compactar.test.cjs — a compactação da saída (modulo/compactar.js) e o uso dela no app
// (compactarCaso e autosParaIa, do modulo/app.js). Dados 100% fictícios.
// Com a pasta do Graphé ao lado (GRAPHE_DIR, padrão ../Graphe) e o graphe.js já com o bloco da compactação (motor
// 1.13.0), confere também a PARIDADE: as funções de lá e as daqui dão o mesmo resultado.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const RAIZ = path.resolve(__dirname, '../..');
const C = require(path.join(RAIZ, 'modulo/compactar.js'));
let ok = 0;
const t = (nome, fn) => { try { fn(); ok++; } catch (e) { console.error('✗ ' + nome + '\n  ' + String(e.message).slice(0, 600)); process.exitCode = 1; } };
const esp = (n) => ' '.repeat(Math.max(0, n));
const FIM_CAB = '═══ FIM DO CABEÇALHO — INÍCIO DOS AUTOS ═══', PARTE2 = '═══ PARTE 2 — TRANSCRIÇÕES (MESMOS TOKENS DA PARTE 1) ═══';

// ── as páginas de exemplo ──────────────────────────────────────────────────────────────────────────────────────
const FORMULARIO = esp(40) + 'BOLETIM DE OCORRÊNCIA\n\n\n\n' +
  esp(8) + 'Nome........: «Aquiles»' + esp(30) + 'Idade.......: 34\n' +
  esp(8) + 'Local Trab..: AUTONOMO\n' +
  esp(8) + 'Relato: o conduzido­ disse​ que não viu.\tNada mais.\n\n\n' +
  esp(8) + '__________________________          ======== fim ========\n' +
  esp(12) + 'Quantidade     Unidade        Objeto\n' +
  esp(12) + '47             gramas         substância análoga à maconha\n';
const RODAPE = 'DECISÃO\nDefiro o pedido.\n\n' +
  'Assinado eletronicamente por: «JUIZ_01» - 05/11/2026 14:32:10' + esp(20) + 'Num. 135791357 - Pág. 1\n' +
  'https://pje.tjmt.jus.br:443/pje/Processo/ConsultaDocumento/listView.seam?x=26110514321012300000123456789\n' +
  'Número do documento: 26110514321012300000123456789\n' +
  '26110514321012300000123456789\n' +
  'Este documento foi gerado pelo usuário [omitido] em 06/11/2026 09:12:33' + esp(30) + 'SIGILOSO' + esp(5) + 'Num. 135791357 - Pág. 2\n' +
  'https://pje .tjmt.jus.br:443/pje/P rocesso/C onsultaDocumento/listView.seam? x=26110514321012300000123456789\n' +
  'Este arquivo foi gerado através no SIMP - MPMT utilizando a integração MNI\n' +
  'Número único PJe: «PROCESSO_01» ID: 135791357 | 3\n' +
  'Link do vídeo:\nhttps://exemplo.invalid/video/depoimento-1\n';
const MARCA = (() => {
  // a marca na diagonal: os mesmos pedaços de 1–3 dígitos repetidos em 6 colunas, com muito espaço em branco entre eles
  let s = esp(90) + 'ESTADO DE MATO GROSSO\n' + esp(95) + 'POLÍCIA MILITAR\n';
  ['2', '88', '86', '47', '80', '96', '8', '68'].forEach((d, k) => {
    [5, 47, 92, 134, 250, 438].forEach((col) => { s += '\n\n' + esp(col - k) + d + '\n'; });
    if (k === 3) s += esp(11) + 'Natureza....: PORTE ILEGAL DE ARMA DE FOGO\n';
  });
  return s + esp(11) + 'Quantidade: 2\n';
})();
const SOBREPOSTO = 'Texto.\nEste documento foi gerado pelo usuário «CPFMASC_01»\n' + esp(40) + '«CPFMASC_05» em 10/12/2026\n' + esp(60) + '14/09/2026 13:03:10\nFim.\n';
const LISTA = 'QUESITOS\n' + Array.from({ length: 15 }, (_, i) => esp(4) + (i + 1) + '\n' + esp(8) + 'Quesito de número ' + (i + 1) + '.').join('\n');
const TABELA = 'Item' + esp(20) + 'Qtd\n' + Array.from({ length: 14 }, (_, i) => 'Objeto ' + i + '\n' + esp(24) + (i % 3 + 1)).join('\n');

// ── 1. a página ────────────────────────────────────────────────────────────────────────────────────────────────
t('página: recuo, linhas em branco, pontilhado, sinais repetidos, invisíveis', () => {
  const est = C.estado(), c = C.pagina(FORMULARIO, est, 1);
  assert.equal(c, 'BOLETIM DE OCORRÊNCIA\n\nNome: «Aquiles»  Idade: 34\nLocal Trab..: AUTONOMO\nRelato: o conduzido disse que não viu. Nada mais.\n\n' +
    '___  === fim ===\nQuantidade  Unidade  Objeto\n47  gramas  substância análoga à maconha');
  assert.equal(est.rodapes, 0); assert.equal(est.marca.length, 0);
  assert.equal(C.pagina(c, C.estado(), 1), c, 'compactar de novo não muda nada');
});
t('rodapé repetido do PJe e do SIMP sai; o que identifica o documento e o conteúdo ficam', () => {
  const est = C.estado(), c = C.pagina(RODAPE, est, 1);
  assert.equal(c, 'DECISÃO\nDefiro o pedido.\n\nAssinado eletronicamente por: «JUIZ_01» - 05/11/2026 14:32:10  Num. 135791357 - Pág. 1\nNum. 135791357 - Pág. 2\n' +
    'Número único PJe: «PROCESSO_01» ID: 135791357 | 3\nLink do vídeo:\nhttps://exemplo.invalid/video/depoimento-1');
  assert.deepEqual([est.rodapes, est.geradoEm, est.sigiloso], [6, '06/11/2026', true]);
});
t('carimbo sobreposto: sai a sobra "«…» em data"; a data solta fica', () => {
  const est = C.estado();
  assert.equal(C.pagina(SOBREPOSTO, est, 7), 'Texto.\n14/09/2026 13:03:10\nFim.');
  assert.equal(est.geradoEm, '10/12/2026');
});
t('marca-d\'água de dígitos: sai do PDF (o resto da diagramação fica) e do texto', () => {
  const r = C.semMarcaDagua(MARCA);
  assert.equal(r.n, 48);
  assert.ok(!/^\s*\d{1,3}\s*$/m.test(r.texto) && !/\n\n\n/.test(r.texto));
  assert.ok(/^ {90}ESTADO DE MATO GROSSO$/m.test(r.texto) && /^ {11}Natureza\.{4}: PORTE/m.test(r.texto), 'a diagramação do que não é marca fica');
  const est = C.estado();
  assert.equal(C.pagina(MARCA, est, 44), 'ESTADO DE MATO GROSSO\nPOLÍCIA MILITAR\n\nNatureza: PORTE ILEGAL DE ARMA DE FOGO\n\nQuantidade: 2');
  assert.deepEqual([est.marca, est.marcaLinhas], [[44], 48]);
});
t('o que não é marca-d\'água fica: lista numerada, coluna de tabela, poucas linhas', () => {
  assert.equal(C.semMarcaDagua(LISTA).n, 0);
  assert.ok(/^4$/m.test(C.pagina(LISTA, null, 1)));
  assert.equal(C.semMarcaDagua(TABELA).n, 0);
  assert.equal(C.semMarcaDagua('a\n 1\n  2\n   3\n    4\n     5\n      6\n       7\nb').n, 0);
  assert.equal(C.semMarcaDagua(TABELA).texto, TABELA, 'a página sem marca volta como veio');
});

// ── 2. as páginas, o corpo e o .txt ────────────────────────────────────────────────────────────────────────────
const PAGINAS = ['===== PÁGINA 1 =====\n' + FORMULARIO, '===== PÁGINA 2 =====\n' + MARCA, '===== PÁGINA 3 =====\n' + RODAPE, '===== PÁGINA 4 =====\n'];
t('páginas do motor ("===== PÁGINA n =====" na 1ª linha): o marcador fica', () => {
  const est = C.estado(), ps = C.paginas(PAGINAS, est);
  assert.equal(ps.length, 4);
  assert.ok(ps.every((p, i) => p.startsWith('===== PÁGINA ' + (i + 1) + ' =====')));
  assert.equal(ps[3], '===== PÁGINA 4 =====');
  assert.deepEqual([est.paginas, est.marca, est.rodapes], [4, [2], 6]);
  assert.deepEqual(C.paginas(ps, C.estado()), ps, 'compactar de novo não muda nada');
});
t('corpo: a linha de fim, a PARTE 2 intacta, sem dobrar', () => {
  const corpo = PAGINAS.join('\n\n') + '\n\n\n' + PARTE2 + '\nJUÍZA:     a senhora   confirma?';
  const r = C.corpo(corpo);
  assert.ok(/\n===== PÁGINA 4 =====\n\n===== FIM DOS AUTOS — 4 páginas =====\n\n\n═══ PARTE 2/.test(r.texto));
  assert.ok(r.texto.endsWith('JUÍZA:     a senhora   confirma?'));
  assert.equal(C.corpo(r.texto).texto, r.texto);
  assert.equal(C.corpo('texto sem marcador de página').info.paginas, 0);
  assert.equal(C.fimDosAutos(1), '===== FIM DOS AUTOS — 1 página =====');
});
t('.txt: a linha "COMPACTAÇÃO:" antes do fim do cabeçalho; idempotente; a conferência', () => {
  const txt = '═══ AUTOS ANONIMIZADOS — GRAPHE v1.11.2 ═══\nIdentificador: x\nRISCOS: sem_texto=0; cortado=não\n' + FIM_CAB + '\n\n' + PAGINAS.join('\n\n') + '\n';
  const x = C.txt(txt);
  assert.ok(x.mudou);
  assert.match(x.texto, /\nRISCOS: sem_texto=0; cortado=não\nCOMPACTAÇÃO: [^\n]+\n═══ FIM DO CABEÇALHO/);
  assert.match(x.texto, /saíram 6 linhas de rodapé repetido do PJe\/SIMP \(PDF gerado em 06\/11\/2026; marcado SIGILOSO\) e a marca-d'água de dígitos da pág\. 2 \(48 linhas\)/);
  assert.ok(x.texto.endsWith('===== FIM DOS AUTOS — 4 páginas =====\n'));
  const y = C.txt(x.texto);
  assert.ok(!y.mudou && y.texto === x.texto);
  assert.equal(C.confere(txt, x.texto), '');
  assert.notEqual(C.confere(txt, x.texto.replace('===== PÁGINA 2 =====', '')), '');
  assert.notEqual(C.confere(txt + ' «REU_01»', x.texto), '');
  assert.equal(C.txt('um texto qualquer').mudou, false);
});
t('nenhuma palavra do conteúdo some: o compactado é o original menos rodapé, marca, pontilhado e espaço', () => {
  const normal = (s) => s.replace(/[­​]/g, '').replace(/\.{4,} *:/g, ':').split(/\s+/).filter(Boolean).map((w) => w.replace(/([._\-=~*])\1{3,}/g, '$1$1$1'));
  for (const pag of [FORMULARIO, LISTA, TABELA]) assert.deepEqual(normal(C.pagina(pag, null, 1)), normal(pag));
  // na página da marca e na do rodapé, o que fica é subsequência do original
  for (const pag of [MARCA, RODAPE, SOBREPOSTO]) {
    const a = normal(pag), b = normal(C.pagina(pag, null, 1));
    let j = 0;
    for (const w of a) if (j < b.length && w === b[j]) j++;
    assert.equal(j, b.length);
  }
});

// ── 3. o app: compactarCaso e autosParaIa (as funções do modulo/app.js, pelo nome) ─────────────────────────────
const funcaoDoApp = (nome) => {
  const src = fs.readFileSync(path.join(RAIZ, 'modulo/app.js'), 'utf8'), i = src.indexOf('\nfunction ' + nome + '(');
  assert.ok(i >= 0, 'o app.js tem ' + nome);
  let n = 0, k = src.indexOf('{', i);
  for (let p = k; p < src.length; p++) { if (src[p] === '{') n++; else if (src[p] === '}' && --n === 0) return src.slice(i + 1, p + 1); }
  throw new Error('não achei o fim de ' + nome);
};
t('app: o PDF perde só a marca; a IA e o .txt recebem o compactado; o cabeçalho e a linha de fim', () => {
  const ctx = vm.createContext({ Compactar: C });
  vm.runInContext(funcaoDoApp('compactarCaso') + '\n' + funcaoDoApp('autosParaIa'), ctx);
  const cab = '═══ AUTOS ANONIMIZADOS — GRAPHE v1.11.2 ═══\nDOCUMENTOS DESTE CASO (2, anonimizados juntos, com um mapa só): …\n' + FIM_CAB;
  const d1 = [PAGINAS[0], PAGINAS[2]], d2 = ['===== PÁGINA 1 =====\n' + MARCA];
  const r = { cabecalho: cab, documentos: [
    { nomeSaida: 'autos', paginas: d1.slice(), texto: cab + '\n\n' + d1.join('\n\n'), de: 1, ate: 2 },
    { nomeSaida: 'bo', nomeIa: 'bo «MUNICIPIO_01»', paginas: d2.slice(), de: 3, ate: 3 }] };
  const x = vm.runInContext('compactarCaso', ctx)(r);
  assert.deepEqual(r.documentos[0].paginas, d1, 'o PDF do documento sem marca fica como veio (com a diagramação e o rodapé)');
  assert.ok(!/^\s*\d{1,3}\s*$/m.test(r.documentos[1].paginas[0]) && /^ {90}ESTADO DE MATO GROSSO$/m.test(r.documentos[1].paginas[0]), 'o PDF perde só a marca-d\'água');
  assert.match(r.documentos[0].texto, /\nCOMPACTAÇÃO: [^\n]+\n═══ FIM DO CABEÇALHO[^\n]*\n\n===== PÁGINA 1 =====\nBOLETIM DE OCORRÊNCIA\n/);
  assert.ok(r.documentos[0].texto.endsWith('===== FIM DOS AUTOS — 2 páginas =====\n'));
  assert.equal(r.documentos[1].texto, undefined, 'sem "Gravar também o .txt", o documento continua sem texto');
  assert.deepEqual([x.porDoc[0].marca, x.porDoc[1].marca, x.info.marca, x.info.rodapes, x.info.paginas], [[], [1], [3], 6, 3]);
  const ia = vm.runInContext('autosParaIa', ctx)(r);
  assert.ok(ia.startsWith('═══ AUTOS ANONIMIZADOS'));
  assert.match(ia, /\nCOMPACTAÇÃO: [^\n]*marca-d'água de dígitos da pág\. 3 \(48 linhas\)[^\n]*\n═══ FIM DO CABEÇALHO/);
  assert.match(ia, /\n\n===== DOCUMENTO 1 de 2: autos =====\n\n— página 1 —\n===== PÁGINA 1 =====\nBOLETIM DE OCORRÊNCIA\n/);
  assert.match(ia, /\n\n===== DOCUMENTO 2 de 2: bo «MUNICIPIO_01» =====\n\n— página 1 —\n===== PÁGINA 1 =====\nESTADO DE MATO GROSSO\nPOLÍCIA MILITAR\n/);
  assert.ok(ia.endsWith('\n\n===== FIM DOS AUTOS — 3 páginas ====='));
  assert.ok(!/gerado pelo usuário|listView|^ +\S|\S {3,}\S|\n\n\n/m.test(ia.slice(ia.indexOf(FIM_CAB))), 'o texto da IA não tem rodapé repetido, recuo, 3+ espaços nem 2+ linhas em branco');
  assert.ok(ia.length < 0.35 * (cab.length + d1.join('').length + d2.join('').length), 'e é bem menor que o original');
  // sem a compactação (resultado antigo, sem r.compactacao): como era
  const velho = vm.runInContext('autosParaIa', ctx)({ cabecalho: cab, documentos: [{ nomeSaida: 'autos', paginas: d1 }] });
  assert.ok(!/COMPACTAÇÃO|FIM DOS AUTOS/.test(velho) && velho.includes(d1[0]));
});

// ── 4. paridade com o graphe.js do Graphé (se estiver ao lado e já tiver o bloco) ──────────────────────────────
const GRAPHE = path.resolve(process.env.GRAPHE_DIR || path.join(RAIZ, '../Graphe'));
const carregar = path.join(GRAPHE, 'testes/anon/carregar.js'), fonte = path.join(GRAPHE, 'graphe.js');
if (fs.existsSync(carregar) && fs.existsSync(fonte) && /function _anonCompactarPaginas_\(/.test(fs.readFileSync(fonte, 'utf8'))) {
  const G = require(carregar)(fonte);
  t('paridade: as funções do graphe.js e as do modulo/compactar.js dão o mesmo resultado', () => {
    const igual = (a, b, o) => assert.equal(JSON.stringify(a), JSON.stringify(b), o);
    const txt = '═══ AUTOS ANONIMIZADOS — GRAPHE v1.13.0 ═══\nRISCOS: cortado=não\n' + FIM_CAB + '\n\n' + PAGINAS.join('\n\n') + '\n\n\n' + PARTE2 + '\nfala   com   espaços\n';
    for (const p of [FORMULARIO, RODAPE, MARCA, SOBREPOSTO, LISTA, TABELA, '']) {
      const e1 = G._anonCompactoEstado_(), e2 = C.estado();
      igual(G._anonCompactarPagina_(p, e1, 3), C.pagina(p, e2, 3), 'página'); igual(e1, e2, 'o que saiu');
      igual(G._anonSemMarcaDagua_(p), C.semMarcaDagua(p), 'marca-d\'água');
    }
    igual(G._anonCompactarPaginas_(PAGINAS, G._anonCompactoEstado_()), C.paginas(PAGINAS, C.estado()), 'páginas');
    igual(G._anonCompactarCorpo_(PAGINAS.join('\n\n')), C.corpo(PAGINAS.join('\n\n')), 'corpo');
    igual(G._anonCompactarTxt_(txt), C.txt(txt), '.txt');
    igual(G._anonCompactacaoConfere_(txt, C.txt(txt).texto), C.confere(txt, C.txt(txt).texto), 'conferência');
    igual([G.ANON_FIM_CABECALHO, G.ANON_INICIO_PARTE2, G._anonFaixas_([3, 4, 5, 9])], [FIM_CAB, PARTE2, C.faixas([3, 4, 5, 9])], 'as três dependências');
  });
} else console.log('(sem o graphe.js com a compactação em ' + GRAPHE + ': paridade não conferida)');

console.log(process.exitCode ? 'FALHOU' : 'compactar: ' + ok + ' ok, 0 falhas');
