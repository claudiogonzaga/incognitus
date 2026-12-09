// node testes/sinc/nucleo.test.cjs — o núcleo da sincronização com a planilha (dados fictícios).
const assert = require('node:assert/strict');
const N = require('../../web/sinc_nucleo.js');
let ok = 0;
const t = (nome, fn) => { try { fn(); ok++; } catch (e) { console.error('✗ ' + nome + '\n  ' + e.message); process.exitCode = 1; } };

const CAB = ['PJE', 'STATUS', 'REQUERIDO', '🤖 FEEDBACK_PARA_IA', 'ULTIMO_DIA_DO_PRAZO', 'TEMPLATE', 'LINK_MINUTA', 'COLUNA_ESTRANHA', 'ID_ATO'];

t('cabeçalho sem enfeite', () => {
  assert.equal(N.nomeDoCabecalho('🤖 FEEDBACK_PARA_IA'), 'FEEDBACK_PARA_IA');
  assert.equal(N.nomeDoCabecalho('CHAVE_ORDENACAO (uso interno — não editar)'), 'CHAVE_ORDENACAO');
  assert.equal(N.nomeDoCabecalho(''), '');
});
t('contrato: aba boa', () => {
  const r = N.validarContrato(CAB);
  assert.ok(r.ok, r.msg); assert.equal(r.ident, 'PJE'); assert.equal(r.colunas.FEEDBACK_PARA_IA, 3);
});
t('contrato: sem ID_ATO', () => { const r = N.validarContrato(CAB.slice(0, -1)); assert.ok(!r.ok); assert.ok(r.semId); });
t('contrato: sem identificador', () => { const r = N.validarContrato(['STATUS', 'ID_ATO']); assert.ok(!r.ok); assert.match(r.msg, /PJE/); });
t('contrato: SIMP serve', () => assert.ok(N.validarContrato(['SIMP', 'STATUS', 'ID_ATO']).ok));
t('contrato: cabeçalho repetido recusa', () => { const r = N.validarContrato(['PJE', 'STATUS', 'STATUS', 'ID_ATO']); assert.ok(!r.ok); assert.match(r.msg, /mesmo nome/); });
t('contrato: repetida fora do contrato não importa', () => assert.ok(N.validarContrato(['PJE', 'STATUS', 'ID_ATO', 'X', 'X']).ok));
t('coluna mudou de lugar', () => {
  const a = N.camposDaAba(N.validarContrato(['ID_ATO', 'STATUS', 'PJE'])), b = N.camposDaAba(N.validarContrato(['PJE', 'ID_ATO', 'STATUS']));
  assert.equal(a.find((d) => d.campo === 'status').indice, 1); assert.equal(b.find((d) => d.campo === 'status').indice, 2);
});

t('datas', () => {
  assert.equal(N.dataIso(46365), '2026-12-09');
  assert.equal(N.isoParaSerial('2026-12-09'), 46365);
  assert.equal(N.dataIso('26/1/2026'), '2026-01-26');
  assert.equal(N.dataIso('2026-01-26T10:00'), '2026-01-26');
  assert.equal(N.dataIso('SEM PRAZO'), 'SEM PRAZO');
  assert.deepEqual(N.paraCelula({ tipo: 'data' }, '2026-12-09'), { valor: { numberValue: 46365 }, texto: '09/12/2026' });
});
t('texto com = vira texto', () => assert.equal(N.paraCelula({ tipo: 'texto' }, '=IMPORTRANGE()').valor.stringValue, "'=IMPORTRANGE()"));

const defs = N.camposDaAba(N.validarContrato(CAB));
const st = defs.filter((d) => d.campo === 'status');
t('só a mesa mudou → planilha', () => {
  const j = N.juntarLinha(st, { status: 'B' }, { status: 'A' }, { status: 'A' });
  assert.deepEqual(j.paraPlanilha, [{ campo: 'status', de: 'A', para: 'B' }]); assert.equal(j.paraMesa.length, 0); assert.equal(j.espelho.status, 'B');
});
t('só a planilha mudou → mesa', () => {
  const j = N.juntarLinha(st, { status: 'A' }, { status: 'C' }, { status: 'A' });
  assert.deepEqual(j.paraMesa, [{ campo: 'status', valor: 'C' }]); assert.equal(j.paraPlanilha.length, 0); assert.equal(j.espelho.status, 'C');
});
t('as duas mudaram → vence a planilha, conflito', () => {
  const j = N.juntarLinha(st, { status: 'B' }, { status: 'C' }, { status: 'A' });
  assert.deepEqual(j.conflitos, [{ campo: 'status', meu: 'B', planilha: 'C' }]); assert.deepEqual(j.paraMesa, [{ campo: 'status', valor: 'C' }]);
});
t('as duas mudaram para o mesmo → nada', () => {
  const j = N.juntarLinha(st, { status: 'B' }, { status: 'B' }, { status: 'A' });
  assert.equal(j.paraMesa.length + j.paraPlanilha.length + j.conflitos.length, 0); assert.equal(j.espelho.status, 'B');
});
t('primeira vez: planilha preenchida vence', () => {
  const j = N.juntarLinha(st, { status: 'A MINUTAR' }, { status: 'PARA PROMOTOR CORRIGIR | PCA' }, undefined);
  assert.deepEqual(j.paraMesa, [{ campo: 'status', valor: 'PARA PROMOTOR CORRIGIR | PCA' }]); assert.equal(j.conflitos.length, 0);
});
t('primeira vez: planilha vazia recebe', () => {
  const j = N.juntarLinha(st, { status: 'A MINUTAR' }, { status: '' }, undefined);
  assert.equal(j.paraPlanilha.length, 1);
});
t('status desconhecido (sufixo) passa intacto', () => {
  const j = N.juntarLinha(st, { status: 'A' }, { status: '🔧CORRIGIR/REFAZER | PC1 | PCA' }, { status: 'A' });
  assert.equal(j.paraMesa[0].valor, '🔧CORRIGIR/REFAZER | PC1 | PCA');
});
t('template: só em célula vazia', () => {
  const tp = defs.filter((d) => d.campo === 'template');
  let j = N.juntarLinha(tp, { template: { nome: 'M1', alvo: 'x' } }, { template: '' }, { template: '' });
  assert.equal(j.paraPlanilha.length, 1);
  j = N.juntarLinha(tp, { template: { nome: 'M1', alvo: 'x' } }, { template: 'M2' }, { template: 'M1' });
  assert.equal(j.paraPlanilha.length, 0); assert.deepEqual(j.paraMesa, [{ campo: 'template', valor: { nome: 'M2' } }]);
  j = N.juntarLinha(tp, { template: { nome: 'M1', alvo: 'x' } }, { template: 'M1' }, undefined);
  assert.equal(j.paraPlanilha.length + j.paraMesa.length, 0);
});
t('pje: só da planilha', () => {
  const pj = defs.filter((d) => d.campo === 'pje');
  const j = N.juntarLinha(pj, { pje: '1' }, { pje: '2' }, { pje: '1' });
  assert.equal(j.paraPlanilha.length, 0); assert.equal(j.paraMesa[0].valor, '2');
});
t('prazo: série da planilha = iso da mesa', () => {
  const pz = defs.filter((d) => d.campo === 'prazo');
  const j = N.juntarLinha(pz, { prazo: '2026-12-09' }, { prazo: 46365 }, { prazo: '2026-12-09' });
  assert.equal(j.paraMesa.length + j.paraPlanilha.length, 0);
});

t('indexar: ID repetido fica de fora', () => {
  const rel = N.validarContrato(['PJE', 'STATUS', 'ID_ATO']);
  const ix = N.indexarLinhas(rel, [['1', 'A', 'x'], ['2', 'B', 'y'], ['3', 'C', 'x'], ['4', 'D', '']]);
  assert.deepEqual(Object.keys(ix.porId), ['y']); assert.deepEqual(ix.repetidos, ['x']); assert.equal(ix.porId.y.linha, 2);
});
t('ID_ATO no formato do Graphé', () => {
  const ms = Date.UTC(2026, 11, 9, 14, 3, 5);   // 10:03:05 em Cuiabá (UTC-4)
  const u = {};
  assert.equal(N.idAtoNovo('0001234-56.2026.8.11.0027', u, ms), '0001234-56.2026.8.11.0027-2026_12_09_10_03_05');
  assert.equal(N.idAtoNovo('0001234-56.2026.8.11.0027', u, ms), '0001234-56.2026.8.11.0027-2026_12_09_10_03_06');
  assert.equal(N.idAtoNovo('000600-061/2023', {}, ms), '000600-061_2023-2026_12_09_10_03_05');
  assert.equal(N.idAtoNovo('A CADASTRAR', {}, ms), 'SEM_NUMERO-2026_12_09_10_03_05');
  assert.match(N.idAtoNovo('0001234-56.2026.8.11.0027', {}, ms), /^[0-9A-Za-z.\-_]+-\d{4}_\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/);   // _idAtoValido_
});
t('letra e link', () => {
  assert.equal(N.letra(0), 'A'); assert.equal(N.letra(25), 'Z'); assert.equal(N.letra(26), 'AA'); assert.equal(N.letra(51), 'AZ');
  assert.equal(N.idDaPlanilha('https://docs.google.com/spreadsheets/d/1Abc_defGHIjklMNOpqrSTUvwxYZ0123456789/edit#gid=0'), '1Abc_defGHIjklMNOpqrSTUvwxYZ0123456789');
  assert.equal(N.idDaPlanilha('https://docs.google.com/document/d/1abc/edit'), null);
});
console.log('núcleo: ' + ok + ' testes passaram' + (process.exitCode ? ' (com falhas)' : ''));
