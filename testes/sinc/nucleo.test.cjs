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
  // número de série fora do intervalo de datas (ex.: E565 = 6706198): não vira ano de 5 dígitos nem NaN
  assert.equal(N.serialParaIso(6706198), '');
  assert.equal(N.serialParaIso(1e9), '');
  assert.equal(N.serialParaIso(0), '');
  assert.equal(N.dataIso(6706198), '6706198');
  assert.equal(N.dataIso('#VALUE!'), '#VALUE!');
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
// 12/12/2026 — as guias da Mesa: as abas OFICIOS e ATAS_E_ATENDIMENTOS do Graphé (só leitura)
t('tipo da aba pelo nome', () => {
  assert.equal(N.tipoDaAba('JUDICIAL'), 'padrao'); assert.equal(N.tipoDaAba('EXTRA'), 'padrao'); assert.equal(N.tipoDaAba('CASOS'), 'padrao');
  assert.equal(N.tipoDaAba('OFICIOS'), 'oficios'); assert.equal(N.tipoDaAba('ATAS_E_ATENDIMENTOS'), 'atas'); assert.equal(N.tipoDaAba('ATENDIMENTOS'), 'atas');
});
t('contrato dos ofícios: NUMERO_OFICIO + STATUS + ID_ATO; o SIMP é só uma coluna', () => {
  const r = N.validarContrato(['NUMERO_OFICIO', 'ANO', 'STATUS', 'AUTOR_MINUTA', 'DESTINATARIO', 'SIMP', 'ASSUNTO', 'LINK_MINUTA', 'TEMPLATE', 'FEEDBACK', 'ID_ATO'], 'oficios');
  assert.ok(r.ok, r.msg); assert.equal(r.ident, 'NUMERO_OFICIO'); assert.equal(r.tipo, 'oficios'); assert.match(r.msg, /só lê/);
  const defs = N.camposDaAba(r);
  assert.deepEqual(defs.map((d) => d.campo), ['pje', 'ano', 'status', 'autor', 'destinatario', 'simp', 'assunto', 'linkMinuta', 'template']);
  assert.ok(defs.every((d) => d.sentido === '←'), 'nada sobe para a aba OFICIOS');
  assert.equal(defs.find((d) => d.campo === 'pje').coluna, 'NUMERO_OFICIO');
  assert.ok(!N.validarContrato(['SIMP', 'STATUS', 'ID_ATO'], 'oficios').ok, 'sem o NUMERO_OFICIO não é a aba dos ofícios');
});
t('contrato das atas e atendimentos: SIMP + ID_ATO, sem STATUS', () => {
  const r = N.validarContrato(['SIMP', 'DATA_ATENDIMENTO', 'HORA', 'ATENDIDO', 'AUTOR_MINUTA', 'ASSUNTO', 'LINK_MINUTA', 'TEMPLATE', 'OUTRAS_INFORMACOES', 'COMPLEXIDADE', 'ID_ATO'], 'atas');
  assert.ok(r.ok, r.msg); assert.equal(r.ident, 'SIMP'); assert.equal(r.tipo, 'atas');
  const defs = N.camposDaAba(r);
  assert.ok(defs.every((d) => d.sentido === '←'));
  const v = N.valoresDaLinha(defs, ['A CADASTRAR', 46368, 0.604166667, 'Pessoa Fictícia', 'ANA', 'pensão', '', '', '', '', 'id']);
  const j = N.juntarLinha(defs, {}, v, undefined);
  const m = Object.fromEntries(j.paraMesa.map((x) => [x.campo, x.valor]));
  assert.equal(m.dataAtendimento, '2026-12-12'); assert.equal(m.hora, '14:30'); assert.equal(m.atendido, 'Pessoa Fictícia'); assert.equal(m.pje, 'A CADASTRAR');
  assert.equal(j.paraPlanilha.length, 0);
  // o que a mesa tiver de diferente nunca sobe: a planilha desce de novo
  const j2 = N.juntarLinha(defs, { assunto: 'mexido aqui' }, v, j.espelho);
  assert.equal(j2.paraPlanilha.length, 0); assert.equal(j2.paraMesa.find((x) => x.campo === 'assunto').valor, 'pensão');
  assert.ok(N.validarContrato(['PJE', 'STATUS', 'ID_ATO']).ok && N.validarContrato(['PJE', 'STATUS', 'ID_ATO']).tipo === 'padrao', 'sem tipo, o contrato de sempre');
});
t('a hora da planilha', () => {
  assert.equal(N.horaTexto(0.5), '12:00'); assert.equal(N.horaTexto(46368.375), '09:00'); assert.equal(N.horaTexto('9:05'), '09:05');
  assert.equal(N.horaTexto('14h30'), '14:30'); assert.equal(N.horaTexto(''), ''); assert.equal(N.horaTexto('de tarde'), 'de tarde');
});
t('o que ainda é trabalho, por tipo de aba', () => {
  assert.ok(N.ativa('padrao', { status: 'A MINUTAR' })); assert.ok(!N.ativa('padrao', { status: 'LANÇADO SIMP' }));
  assert.ok(N.ativa('oficios', { status: 'PARA PROMOTOR CORRIGIR' })); assert.ok(N.ativa('oficios', { status: 'ENVIADO ASSESSORIA' }));
  assert.ok(!N.ativa('oficios', { status: 'ENVIADO' })); assert.ok(!N.ativa('oficios', { status: '✉️ ENVIADO (e-mail)' }));
  const hoje = '2026-12-12';
  assert.ok(N.ativa('atas', { atendido: 'Pessoa Fictícia', pje: '000123-005/2026', dataAtendimento: '2026-11-20' }, hoje), 'dos últimos 30 dias');
  assert.ok(!N.ativa('atas', { atendido: 'Pessoa Fictícia', pje: '000123-005/2026', dataAtendimento: '2026-10-01' }, hoje), 'antigo e já cadastrado');
  assert.ok(N.ativa('atas', { atendido: 'Pessoa Fictícia', pje: 'A CADASTRAR', dataAtendimento: '2026-10-01' }, hoje), 'antigo, mas deve o cadastro');
  assert.ok(!N.ativa('atas', { atendido: '', pje: 'A CADASTRAR' }, hoje), 'linha sem atendido não é atendimento');
});
t('o nome da aba: sem acento e sem caixa; a guia de cada aba', () => {
  assert.equal(N.tipoDaAba('OFICIOS'), 'oficios'); assert.equal(N.tipoDaAba('Ofícios'), 'oficios');
  assert.equal(N.tipoDaAba('ATAS_E_ATENDIMENTOS'), 'atas'); assert.equal(N.tipoDaAba('Atendimentos e atas'), 'atas'); assert.equal(N.tipoDaAba('ATENDIMENTOS'), 'atas');
  assert.equal(N.tipoDaAba('EXTRA'), 'padrao'); assert.equal(N.tipoDaAba('OFICIOS_arq'), 'padrao');
  assert.equal(N.guiaDaAba('JUDICIAL'), 'JUDICIAL'); assert.equal(N.guiaDaAba('EXTRA'), 'EXTRA'); assert.equal(N.guiaDaAba('OFICIOS'), 'OFICIOS');
  assert.equal(N.ABA_ANPP, 'MINUTAS_ANPP_ANPC');
  assert.equal(N.tipoDaAba('MINUTAS_ANPP_ANPC'), 'padrao');
  assert.equal(N.guiaDaAba('MINUTAS_ANPP_ANPC'), 'MINUTAS_ANPP_ANPC');
  assert.equal(N.guiaDaAba('minutas anpp anpc'), 'MINUTAS_ANPP_ANPC');
  assert.equal(N.guiaDaAba('ATAS_E_ATENDIMENTOS'), 'ATAS_E_ATENDIMENTOS'); assert.equal(N.guiaDaAba('CASOS'), 'JUDICIAL'); assert.equal(N.guiaDaAba('EXTRA_arq'), 'JUDICIAL');
});
t('a aba serve para sincronizar?', () => {
  assert.ok(N.abaServe(N.validarContrato(['PJE', 'STATUS', 'ID_ATO'], 'padrao'))); assert.ok(N.abaServe(N.validarContrato(['SIMP', 'STATUS'], 'padrao')), 'o ID_ATO pode ser criado');
  assert.ok(!N.abaServe(N.validarContrato(['PJE', 'ID_ATO'], 'padrao')), 'sem STATUS'); assert.ok(!N.abaServe(N.validarContrato(['Uma coisa', 'Outra'], 'padrao')));
  assert.ok(N.abaServe(N.validarContrato(['SIMP', 'ATENDIDO', 'ID_ATO'], 'atas')), 'atas e atendimentos não têm STATUS');
  assert.ok(N.abaServe(N.validarContrato(['NUMERO_OFICIO', 'STATUS', 'ID_ATO'], 'oficios'))); assert.ok(!N.abaServe(N.validarContrato(['SIMP', 'STATUS', 'ID_ATO'], 'oficios')));
});
console.log('núcleo: ' + ok + ' testes passaram' + (process.exitCode ? ' (com falhas)' : ''));
