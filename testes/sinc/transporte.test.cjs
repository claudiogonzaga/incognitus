// node testes/sinc/transporte.test.cjs — o sinc.js contra uma planilha de mentira (a API do Sheets imitada na memória),
// com dados fictícios: a ida, a volta, o conflito, a linha nova e a planilha reordenada no meio da gravação.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const WEB = path.join(__dirname, '../../web');

// ── a planilha de mentira ───────────────────────────────────────────────────────────────────────────────────────
const CAB = ['PJE', 'STATUS', 'REQUERIDO', 'ULTIMO_DIA_DO_PRAZO', 'AUTOR_MINUTA', '🤖 FEEDBACK_PARA_IA', 'LINK_MINUTA', 'TEMPLATE', 'OBS', 'ID_ATO'];
const C = (n) => CAB.findIndex((h) => h.endsWith(n));
function planilhaNova() {
  return {
    versao: 1, antesDeGravar: null,
    abas: {
      JUDICIAL: { sheetId: 11, grid: [CAB.slice(),
        ['1000001-11.2026.8.11.0027', 'A MINUTAR', 'Fulano Fictício', 46365, '', '', '', '', '', 'id-a-2026_12_01_10_00_00'],
        ['1000002-22.2026.8.11.0027', 'PARA PROMOTOR CORRIGIR | MPA', 'Beltrano Fictício', '', 'ANA', '', 'https://docs.google.com/document/d/x/edit', 'Modelo X', 'obs', 'id-b-2026_12_01_10_00_00'],
        ['1000003-33.2026.8.11.0027', 'LANÇADO SIMP', 'Ciclano Fictício', '', '', '', '', '', '', 'id-c-2026_12_01_10_00_00'],
      ] },
      EXTRA: { sheetId: 22, grid: [['SIMP', 'STATUS', 'ID_ATO']] },
      SINC_INCOGNITUS: { sheetId: 33, grid: [['QUANDO', 'QUEM', 'ORIGEM', 'ABA', 'ID_ATO', 'COLUNA', 'DE', 'PARA', 'ESTADO', 'NOTA']] },
    },
  };
}
let P = planilhaNova();
const colDe = (l) => { let n = 0; for (const ch of l) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const valorDe = (uv) => (!uv ? '' : 'numberValue' in uv ? uv.numberValue : 'stringValue' in uv ? uv.stringValue : '');
function setCel(aba, r, c, v) { const g = P.abas[aba].grid; while (g.length <= r) g.push([]); g[r][c] = v; }
const abaPorId = (sid) => Object.keys(P.abas).find((k) => P.abas[k].sheetId === sid);
const chamadas = [];
let falhaProx = [];
async function fetchFalso(url, op) {
  op = op || {};
  chamadas.push((op.method || 'GET') + ' ' + url.replace(/\?.*/, ''));
  if (falhaProx.length) {
    const f = falhaProx.shift();
    if (f instanceof Error) throw f;
    return { ok: false, status: f.status, json: async () => ({ error: { code: f.status, message: f.message || '' } }) };
  }
  const resp = (j) => ({ ok: true, status: 200, json: async () => j });
  const u = new URL(url);
  if (u.host === 'www.googleapis.com') return resp({ version: String(P.versao) });
  if (/:batchUpdate$/.test(u.pathname)) {
    if (P.antesDeGravar) { const f = P.antesDeGravar; P.antesDeGravar = null; f(); }
    for (const rq of JSON.parse(op.body).requests) {
      if (rq.updateCells) {
        const x = rq.updateCells, aba = abaPorId((x.range || x.start).sheetId);
        const r0 = x.range ? x.range.startRowIndex : x.start.rowIndex, c0 = x.range ? x.range.startColumnIndex : x.start.columnIndex;
        x.rows.forEach((row, i) => row.values.forEach((cel, j) => setCel(aba, r0 + i, c0 + j, valorDe(cel.userEnteredValue))));
      } else if (rq.appendCells) {
        const aba = abaPorId(rq.appendCells.sheetId);
        for (const row of rq.appendCells.rows) P.abas[aba].grid.push(row.values.map((c) => valorDe(c.userEnteredValue)));
      } else if (rq.insertDimension) {
        const x = rq.insertDimension.range, aba = abaPorId(x.sheetId);
        P.abas[aba].grid.splice(x.startIndex, 0, ...Array.from({ length: x.endIndex - x.startIndex }, () => []));
      } else throw new Error('pedido não imitado: ' + Object.keys(rq));
    }
    P.versao++;
    return resp({});
  }
  if (/\/values:batchGet$/.test(u.pathname)) {
    const cols = u.searchParams.get('majorDimension') === 'COLUMNS';
    return resp({ valueRanges: u.searchParams.getAll('ranges').map((rg) => {
      const m = rg.match(/^'(.+)'!(.+)$/), aba = m[1].replace(/''/g, "'"), g = P.abas[aba].grid;
      if (m[2] === '1:1') return { values: [g[0].slice()] };
      const c = colDe(m[2].match(/^([A-Z]+)2:/)[1]);
      const col = g.slice(1).map((l) => (l[c] == null ? '' : l[c]));
      while (col.length && col[col.length - 1] === '') col.pop();
      return cols ? { values: col.length ? [col] : [] } : {};
    }) });
  }
  if (/\/spreadsheets\/[^/:]+$/.test(u.pathname)) {
    return resp({ properties: { title: 'Graphé de mentira' }, sheets: Object.entries(P.abas).map(([t, a]) => ({ properties: Object.assign({ title: t, sheetId: a.sheetId }, a.oculta ? { hidden: true } : {}) })) });
  }
  throw new Error('url não imitada: ' + url);
}

// ── a mesa de mentira e o navegador ───────────────────────────────────────────────────────────────────────────────
const casos = {};
let seq = 0;
const campo = (rec, k) => (rec && rec.campos[k] ? rec.campos[k].v : '');
const mesa = {
  casos: () => casos, campo, quemSou: () => 'Teste', STATUS: ['A MINUTAR'], gravar() {}, desenhar() {},
  porCampo(rec, k, v, quem) { if (JSON.stringify(campo(rec, k)) === JSON.stringify(v)) return false; rec.campos[k] = { v, t: new Date().toISOString(), por: quem || 'Teste' }; return true; },
  criar(cs, planilha) { const rec = { id: 'r' + (++seq), campos: {}, local: { mapa: null, docs: [] }, planilha }; for (const [k, v] of Object.entries(cs)) rec.campos[k] = { v, por: 'planilha' }; casos[rec.id] = rec; return rec; },
  remover(id) { delete casos[id]; },
  passarAutos(de, para) { if (!de.local.mapa || para.local.mapa) return false; para.local = { mapa: de.local.mapa, docs: de.local.docs }; de.local = { mapa: null, docs: [] }; return true; },
};
const guarda = {};
const sb = {
  console, URL, Intl, Date, Math, JSON, Promise, encodeURIComponent, setTimeout: () => 0, clearTimeout: () => {},
  fetch: fetchFalso, location: { origin: 'https://exemplo.test' },
  document: { hidden: true, querySelector: () => null, addEventListener() {}, createElement: () => ({}), body: { appendChild() {} } },
  SkiaMesa: mesa,
  IncognitusGoogle: { valido: () => true, token: () => 'tk', invalidar() {}, entrar: async () => ({}), info: async () => ({ sessao: 'teste@exemplo.test' }),
    ler: async (k) => guarda[k] || null, gravar: async (k, v) => { guarda[k] = v; } },
};
sb.window = sb;
vm.createContext(sb);
for (const f of ['sinc_nucleo.js', 'sinc.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), sb, { filename: f });
const S = sb.SkiaSinc, est = S._est;
const linhaDoId = (aba, id) => P.abas[aba].grid.findIndex((l) => l[C('ID_ATO')] === id);
const cel = (aba, id, col) => P.abas[aba].grid[linhaDoId(aba, id)][C(col)];
const recDoId = (id) => Object.values(casos).find((r) => r.planilha && r.planilha.idAto === id);
const diario = () => P.abas.SINC_INCOGNITUS.grid.slice(1);

let ok = 0;
async function t(nome, fn) { try { await fn(); ok++; } catch (e) { console.error('✗ ' + nome + '\n  ' + (e.stack || e.message)); process.exitCode = 1; } }

(async () => {
  est.lig = { arquivo: 'planilha-de-mentira', nome: '', abas: ['JUDICIAL', 'EXTRA'] };
  est.sessao = 'teste@exemplo.test';

  await t('1ª leitura: as linhas ativas entram na mesa, a lançada não', async () => {
    await S._ciclo(true);
    assert.equal(est.situacao, 'em dia', est.msg);
    const a = recDoId('id-a-2026_12_01_10_00_00'), b = recDoId('id-b-2026_12_01_10_00_00');
    assert.ok(a && b); assert.ok(!recDoId('id-c-2026_12_01_10_00_00'));
    assert.equal(campo(a, 'prazo'), '2026-12-09'); assert.equal(campo(a, 'requerido'), 'Fulano Fictício');
    assert.equal(JSON.stringify(campo(b, 'template')), JSON.stringify({ nome: 'Modelo X' })); assert.equal(campo(b, 'obs'), 'obs');
    assert.equal(diario().length, 0, 'a primeira leitura não grava nada');
  });

  await t('mesa → planilha, com o diário', async () => {
    const a = recDoId('id-a-2026_12_01_10_00_00');
    mesa.porCampo(a, 'status', 'PARA PROMOTOR CORRIGIR');
    mesa.porCampo(a, 'prazo', '2026-12-15');
    mesa.porCampo(a, 'feedbackIa', 'citar a Súmula X', 'IA');
    S.mudou(); await S._ciclo(false);
    assert.equal(cel('JUDICIAL', 'id-a-2026_12_01_10_00_00', 'STATUS'), 'PARA PROMOTOR CORRIGIR');
    assert.equal(cel('JUDICIAL', 'id-a-2026_12_01_10_00_00', 'ULTIMO_DIA_DO_PRAZO'), 46371);
    assert.equal(cel('JUDICIAL', 'id-a-2026_12_01_10_00_00', 'FEEDBACK_PARA_IA'), 'citar a Súmula X');
    const d = diario();
    assert.equal(d.length, 3);
    const st = d.find((x) => x[5] === 'STATUS'), pz = d.find((x) => x[5] === 'ULTIMO_DIA_DO_PRAZO'), fi = d.find((x) => x[5] === 'FEEDBACK_PARA_IA');
    assert.deepEqual([st[3], st[4], st[6], st[7]], ['JUDICIAL', 'id-a-2026_12_01_10_00_00', 'A MINUTAR', 'PARA PROMOTOR CORRIGIR']);
    assert.deepEqual([pz[6], pz[7]], ['09/12/2026', '15/12/2026']);
    assert.equal(fi[2], 'IA'); assert.equal(st[2], 'pessoa'); assert.equal(st[1], 'teste@exemplo.test');
  });

  await t('nada mudou: nada gravado', async () => {
    const n = diario().length; await S._ciclo(true); assert.equal(diario().length, n);
  });

  await t('planilha → mesa', async () => {
    const r = linhaDoId('JUDICIAL', 'id-b-2026_12_01_10_00_00');
    P.abas.JUDICIAL.grid[r][C('AUTOR_MINUTA')] = 'BIA'; P.versao++;
    await S._ciclo(false);
    assert.equal(campo(recDoId('id-b-2026_12_01_10_00_00'), 'autor'), 'BIA');
  });

  await t('conflito: vence a planilha, o meu fica na lista', async () => {
    const b = recDoId('id-b-2026_12_01_10_00_00');
    mesa.porCampo(b, 'requerido', 'Nome da mesa');
    P.abas.JUDICIAL.grid[linhaDoId('JUDICIAL', 'id-b-2026_12_01_10_00_00')][C('REQUERIDO')] = 'Nome da planilha'; P.versao++;
    await S._ciclo(true);
    assert.equal(campo(b, 'requerido'), 'Nome da planilha');
    assert.equal(cel('JUDICIAL', 'id-b-2026_12_01_10_00_00', 'REQUERIDO'), 'Nome da planilha');
    assert.ok(est.conflitos.some((c) => c.campo === 'requerido' && c.meu === 'Nome da mesa'));
  });

  await t('a planilha reordenada no meio da gravação: nada fica na linha errada', async () => {
    const a = recDoId('id-a-2026_12_01_10_00_00');
    const antesB = cel('JUDICIAL', 'id-b-2026_12_01_10_00_00', 'OBS');
    mesa.porCampo(a, 'autor', 'CARLA');
    // entre a leitura e a gravação, o Graphé troca a ordem das linhas 2 e 3
    P.antesDeGravar = () => { const g = P.abas.JUDICIAL.grid, x = g[1]; g[1] = g[2]; g[2] = x; };
    S.mudou(); await S._ciclo(false);
    assert.equal(cel('JUDICIAL', 'id-a-2026_12_01_10_00_00', 'AUTOR_MINUTA'), 'CARLA', 'a linha certa recebeu');
    assert.equal(cel('JUDICIAL', 'id-b-2026_12_01_10_00_00', 'AUTOR_MINUTA'), 'BIA', 'a linha errada voltou ao que era');
    assert.equal(cel('JUDICIAL', 'id-b-2026_12_01_10_00_00', 'OBS'), antesB);
    const n = diario().length; await S._ciclo(true); assert.equal(diario().length, n, 'nada mais a gravar');
  });

  await t('linha apagada da planilha: o caso só dela sai da mesa', async () => {
    const g = P.abas.JUDICIAL.grid; g.splice(linhaDoId('JUDICIAL', 'id-b-2026_12_01_10_00_00'), 1); P.versao++;
    await S._ciclo(true);
    assert.ok(!recDoId('id-b-2026_12_01_10_00_00'));
  });

  await t('caso com autos aqui e sem linha: liga pelo número; e "Pôr na planilha" cria a linha em cima', async () => {
    // um caso local com o número de uma linha que voltou a A MINUTAR (a lançada id-c)
    const c = { id: 'local1', campos: { pje: { v: '1000003-33.2026.8.11.0027' }, status: { v: 'A MINUTAR' } }, local: { mapa: '/m1', docs: [{}] } };
    casos.local1 = c;
    P.abas.JUDICIAL.grid[linhaDoId('JUDICIAL', 'id-c-2026_12_01_10_00_00')][C('STATUS')] = 'A MINUTAR'; P.versao++;
    await S._ciclo(true);
    assert.equal(c.planilha && c.planilha.idAto, 'id-c-2026_12_01_10_00_00');
    // outro caso local, de número novo
    const d = { id: 'local2', campos: { pje: { v: '1000009-99.2026.8.11.0027' }, status: { v: 'A MINUTAR' }, requerido: { v: 'Novo Fictício' }, obs: { v: 'só leitura' } }, local: { mapa: '/m2', docs: [{}] } };
    casos.local2 = d;
    await S._ciclo(true);
    assert.ok(est.semLinha.includes(d));
    const n = await S._porNaPlanilha([d]);
    assert.equal(n, 1);
    const l = P.abas.JUDICIAL.grid[1];
    assert.equal(l[C('PJE')], '1000009-99.2026.8.11.0027'); assert.equal(l[C('STATUS')], 'A MINUTAR'); assert.equal(l[C('REQUERIDO')], 'Novo Fictício');
    assert.ok(!l[C('OBS')], 'OBS é só da planilha: não vai');
    assert.match(l[C('ID_ATO')], /^1000009-99\.2026\.8\.11\.0027-\d{4}_\d{2}_\d{2}_\d{2}_\d{2}_\d{2}$/);
    assert.equal(d.planilha.idAto, l[C('ID_ATO')]);
    assert.ok(diario().some((x) => x[5] === '*' && x[4] === l[C('ID_ATO')]));
    const k = diario().length; await S._ciclo(true); assert.equal(diario().length, k, 'a linha nova já está no espelho');
  });

  await t('aba sem ID_ATO não sincroniza e diz por quê', async () => {
    P.abas.EXTRA.grid[0] = ['SIMP', 'STATUS']; P.versao++;
    await S._ciclo(true);
    assert.ok(est.relatorio.EXTRA.semId); assert.match(est.relatorio.EXTRA.msg, /ID_ATO/);
  });

  // 12/12/2026 — as guias da Mesa: OFICIOS e ATAS_E_ATENDIMENTOS entram na ligação que já existia, e só descem
  await t('guias: a ligação antiga ganha as abas dos ofícios e dos atendimentos; elas só descem', async () => {
    const serial = (dias) => Math.floor(Date.now() / 86400000) + 25569 - dias;   // a data de hoje menos `dias`, em número de série
    P.abas.OFICIOS = { sheetId: 44, grid: [['NUMERO_OFICIO', 'ANO', 'STATUS', 'AUTOR_MINUTA', 'DESTINATARIO', 'SIMP', 'ASSUNTO', 'LINK_MINUTA', 'ID_ATO'],
      [101, 2026, 'PARA PROMOTOR CORRIGIR', 'ANA', 'Secretaria Fictícia', '000111-005/2026', 'requisição de documentos', 'https://docs.google.com/document/d/of101/edit', '101-2026_12_10_09_00_00'],
      [100, 2026, 'ENVIADO', 'BIA', 'Delegacia Fictícia', '', 'cópia de inquérito', '', '100-2026_12_09_09_00_00']] };
    P.abas.ATAS_E_ATENDIMENTOS = { sheetId: 55, grid: [['SIMP', 'DATA_ATENDIMENTO', 'HORA', 'ATENDIDO', 'AUTOR_MINUTA', 'ASSUNTO', 'LINK_MINUTA', 'ID_ATO'],
      ['A CADASTRAR', serial(2), 0.375, 'Pessoa Fictícia Um', 'ANA', 'pensão', '', 'at-1-2026_12_10_09_00_00'],
      ['000222-005/2026', serial(90), 0.5, 'Pessoa Fictícia Dois', 'BIA', 'vaga em creche', '', 'at-2-2026_09_10_09_00_00'],
      ['A CADASTRAR', serial(1), 0.6, '', '', '', '', 'at-3-2026_12_11_09_00_00']] };
    P.versao++;
    const antes = diario().length;
    await S._ciclo(true);
    assert.deepEqual(Array.from(est.lig.abas), ['JUDICIAL', 'EXTRA', 'OFICIOS', 'ATAS_E_ATENDIMENTOS']);
    assert.ok(est.relatorio.OFICIOS.ok && est.relatorio.ATAS_E_ATENDIMENTOS.ok, est.relatorio.OFICIOS.msg + ' / ' + est.relatorio.ATAS_E_ATENDIMENTOS.msg);
    const of = recDoId('101-2026_12_10_09_00_00'), at = recDoId('at-1-2026_12_10_09_00_00');
    assert.ok(of && of.planilha.aba === 'OFICIOS'); assert.equal(campo(of, 'pje'), '101'); assert.equal(campo(of, 'ano'), '2026');
    assert.equal(campo(of, 'destinatario'), 'Secretaria Fictícia'); assert.equal(campo(of, 'simp'), '000111-005/2026');
    assert.ok(!recDoId('100-2026_12_09_09_00_00'), 'o ofício já enviado fica de fora');
    assert.ok(at && at.planilha.aba === 'ATAS_E_ATENDIMENTOS'); assert.equal(campo(at, 'hora'), '09:00'); assert.equal(campo(at, 'atendido'), 'Pessoa Fictícia Um');
    assert.ok(!recDoId('at-2-2026_09_10_09_00_00'), 'o atendimento antigo e já cadastrado fica de fora');
    assert.ok(!recDoId('at-3-2026_12_11_09_00_00'), 'a linha sem atendido fica de fora');
    assert.match(S.linkDaAba('OFICIOS'), /#gid=44$/); assert.equal(S.linkDaAba('NAO_EXISTE'), '');
    // mexer na mesa não escreve nessas abas: a planilha desce de novo, e o diário não cresce
    mesa.porCampo(of, 'status', 'CORRIGIDO PELO PROMOTOR (ENVIAR)'); mesa.porCampo(at, 'assunto', 'mexido na mesa');
    await S._ciclo(true);
    assert.equal(P.abas.OFICIOS.grid[1][2], 'PARA PROMOTOR CORRIGIR'); assert.equal(P.abas.ATAS_E_ATENDIMENTOS.grid[1][5], 'pensão');
    assert.equal(campo(of, 'status'), 'PARA PROMOTOR CORRIGIR'); assert.equal(campo(at, 'assunto'), 'pensão');
    assert.equal(diario().length, antes, 'nenhuma linha nova no diário');
    // o ofício enviado sai da mesa
    P.abas.OFICIOS.grid[1][2] = 'ENVIADO'; P.versao++;
    await S._ciclo(true);
    assert.ok(!recDoId('101-2026_12_10_09_00_00'), 'enviado na planilha → sai da mesa');
    // um caso local com número do SIMP vai para a EXTRA, nunca para a aba dos ofícios
    P.abas.EXTRA.grid[0] = ['SIMP', 'STATUS', 'ID_ATO']; P.versao++;
    const e = { id: 'local3', campos: { pje: { v: '000333-005/2026' }, status: { v: 'A MINUTAR' } }, local: { mapa: '/m3', docs: [{}] } };
    casos.local3 = e;
    await S._ciclo(true);
    assert.equal(await S._porNaPlanilha([e]), 1);
    assert.equal(e.planilha.aba, 'EXTRA'); assert.equal(P.abas.EXTRA.grid[1][0], '000333-005/2026');
  });

  // 13/12/2026 — a Mesa na ordem da planilha
  await t('a ordem: cada caso sabe a linha dele na planilha, e ela acompanha a reordenação', async () => {
    const g = P.abas.JUDICIAL.grid;
    g.splice(1, g.length - 1,
      ['3000001-11.2026.8.11.0027', 'A MINUTAR', 'Um Fictício', '', '', '', '', '', '', 'ord-1'],
      ['3000002-22.2026.8.11.0027', 'PARA PROMOTOR CORRIGIR', 'Dois Fictício', '', '', '', '', '', '', 'ord-2'],
      ['3000003-33.2026.8.11.0027', 'A MINUTAR', 'Três Fictício', '', '', '', '', '', '', 'ord-3']);
    P.versao++;
    await S._ciclo(true);
    const o = (id) => S.ordem(recDoId(id));
    assert.ok(o('ord-1') < o('ord-2') && o('ord-2') < o('ord-3'), 'a ordem da aba');
    g.splice(1, 3, g[3], g[1], g[2]); P.versao++;   // o Graphé reordenou: a 3 subiu
    await S._ciclo(true);
    assert.ok(o('ord-3') < o('ord-1') && o('ord-1') < o('ord-2'), 'a ordem nova da aba');
    assert.equal(S.ordem({ planilha: null }), null); assert.equal(S.ordem(casos.local3 && !casos.local3.planilha ? casos.local3 : { planilha: null }), null);
    assert.ok(Object.values(casos).filter((r) => r.planilha && r.planilha.aba === 'JUDICIAL' && !(r.local && r.local.mapa)).every((r) => /^ord-/.test(r.planilha.idAto)), 'os casos só da planilha cujas linhas saíram da aba saíram da mesa');
  });

  // 13/12/2026 — o caso que aparecia "devolvido para o promotor" quando já estava lançado no SIMP
  await t('ato novo do mesmo número: o status do ato antigo desce, e os autos passam para o ato novo', async () => {
    const g = P.abas.JUDICIAL.grid, num = '4000001-11.2026.8.11.0027';
    g.push([num, 'DEVOLVIDO p/ promotor após correções/conferências', 'Quatro Fictício', '', 'ANA', '', '', '', '', 'ato-1']); P.versao++;
    await S._ciclo(true);
    const r1 = recDoId('ato-1');
    r1.local = { mapa: '/mapa-do-4000001', docs: [{}] };   // os autos foram anonimizados neste navegador
    // na planilha, o ato é lançado e nasce a linha do ato seguinte, em cima
    g[linhaDoId('JUDICIAL', 'ato-1')][C('STATUS')] = 'LANÇADO SIMP';
    g.splice(1, 0, [num, 'A MINUTAR', 'Quatro Fictício', '', '', '', '', '', '', 'ato-2']); P.versao++;
    await S._ciclo(true);
    const r2 = recDoId('ato-2');
    assert.equal(campo(r1, 'status'), 'LANÇADO SIMP', 'o status do ato antigo é o da planilha');
    assert.ok(r2, 'o ato novo entrou na mesa'); assert.equal(campo(r2, 'status'), 'A MINUTAR');
    assert.equal(r2.local.mapa, '/mapa-do-4000001', 'os autos passaram para o ato novo'); assert.equal(r1.local.mapa, null);
    assert.equal(cel('JUDICIAL', 'ato-1', 'STATUS'), 'LANÇADO SIMP'); assert.equal(cel('JUDICIAL', 'ato-2', 'STATUS'), 'A MINUTAR'); assert.equal(cel('JUDICIAL', 'ato-2', 'AUTOR_MINUTA'), '', 'nada do ato antigo foi escrito na linha nova');
    // a linha do ato sai da planilha (arquivada) e há outra do mesmo número: os autos seguem para ela
    g.splice(linhaDoId('JUDICIAL', 'ato-2'), 1);
    g.splice(1, 0, [num, 'A MINUTAR', 'Quatro Fictício', '', '', '', '', '', '', 'ato-3']); P.versao++;
    await S._ciclo(true);
    assert.equal(recDoId('ato-3').local.mapa, '/mapa-do-4000001', 'linha perdida: os autos vão para o ato vivo do mesmo número');
    assert.ok(!recDoId('ato-2') || !recDoId('ato-2').local.mapa);
    // sem ato novo, o caso com autos cuja linha sumiu fica na mesa, marcado
    g.splice(linhaDoId('JUDICIAL', 'ato-3'), 1); P.versao++;
    await S._ciclo(true);
    const r3 = Object.values(casos).find((r) => r.local && r.local.mapa === '/mapa-do-4000001');
    assert.ok(r3 && r3.planilha.perdida, 'fora da planilha');
  });

  // 13/12/2026 — a escolha das abas
  await t('escolher as abas: a lista do arquivo, as do Graphé marcadas; só as marcadas sincronizam', async () => {
    P.abas.EXTRA_arq = { sheetId: 66, grid: [['SIMP', 'STATUS', 'ID_ATO'], ['000900-005/2020', 'A MINUTAR', 'arq-1']] };
    P.abas.Notas = { sheetId: 77, grid: [['Uma coisa', 'Outra']] };
    P.abas.LOG = { sheetId: 88, oculta: true, grid: [['PJE', 'STATUS', 'ID_ATO']] };
    P.versao++;
    await S._ligarA({ arquivo: 'planilha-de-mentira' });   // sem as abas: abre a escolha e não muda a ligação
    const E = est.escolha;
    assert.ok(E, 'a escolha abriu'); assert.equal(E.nome, 'Graphé de mentira');
    const por = Object.fromEntries(E.abas.map((a) => [a.titulo, a]));
    assert.ok(!por.SINC_INCOGNITUS && !por.LOG, 'o diário e as abas ocultas não aparecem');
    assert.deepEqual(E.abas.filter((a) => a.marcada).map((a) => a.titulo).sort(), ['ATAS_E_ATENDIMENTOS', 'EXTRA', 'JUDICIAL', 'OFICIOS']);
    assert.ok(por.EXTRA_arq.serve && !por.EXTRA_arq.marcada, 'serve, mas não vem marcada'); assert.ok(!por.Notas.serve, 'sem a estrutura');
    assert.deepEqual(Array.from(est.lig.abas), ['JUDICIAL', 'EXTRA', 'OFICIOS', 'ATAS_E_ATENDIMENTOS'], 'a ligação ainda é a de antes');
    // a pessoa desmarca a EXTRA e os atendimentos
    assert.ok(casos.local3.planilha && casos.local3.planilha.aba === 'EXTRA');
    await S._ligarA({ arquivo: E.arquivo, nome: E.nome, abas: ['JUDICIAL', 'OFICIOS'] });
    assert.equal(est.escolha, null); assert.ok(est.lig.escolhida);
    assert.deepEqual(Array.from(est.lig.abas), ['JUDICIAL', 'OFICIOS']);
    assert.ok(!casos.local3.planilha, 'o caso com autos da aba desmarcada fica, sem a ligação');
    assert.ok(!Object.values(casos).some((r) => r.planilha && ['EXTRA', 'ATAS_E_ATENDIMENTOS'].includes(r.planilha.aba)), 'os casos só da aba desmarcada saíram');
    assert.ok(!Object.keys(est.espelho).some((k) => /^(EXTRA|ATAS_E_ATENDIMENTOS)\|/.test(k)));
    await S._ciclo(true);
    assert.deepEqual(Array.from(est.lig.abas), ['JUDICIAL', 'OFICIOS'], 'a aba desmarcada não volta sozinha');
    assert.ok(S.temGuia('OFICIOS') && !S.temGuia('EXTRA') && !S.temGuia('ATAS_E_ATENDIMENTOS'));
    assert.equal(est.situacao, 'em dia', est.msg); assert.ok(S.emDia());
  });

  // 13/12/2026 — sem acesso à planilha, a Mesa não mostra nada
  await t('sem acesso à planilha a Mesa fecha; com a leitura boa, reabre', async () => {
    assert.ok(S.temAcesso(), 'depois de uma leitura boa');
    const G = sb.IncognitusGoogle, valido = G.valido, token = G.token;
    G.valido = () => false; G.token = () => null;   // o acesso do Google venceu
    await S._ciclo(true);
    assert.equal(est.situacao, 'pausado'); assert.ok(!S.temAcesso(), 'acesso vencido: fechada');
    G.valido = valido; G.token = token;
    const lendo = S._ciclo(true);
    assert.ok(!S.temAcesso(), 'enquanto lê de novo, continua fechada');
    await lendo;
    assert.equal(est.situacao, 'em dia', est.msg); assert.ok(S.temAcesso(), 'leitura boa: reabre');
    est.lig = null; assert.ok(!S.temAcesso());   // sem planilha ligada, quem decide é a mesa (mesaFechada só fecha com planilha ligada)
  });

  // 13/12/2026 — resiliência a 503/5xx, 401 invalidando token, lotes no batchGet, espera do Picker, troca limpa e poda de inativos
  await t('503 passageiro tenta de novo sozinho sem derrubar a Mesa; 503 persistente vira rede (retenta sozinho) e preserva est.local', async () => {
    est._espera = async () => {};
    est.lig = { arquivo: 'planilha-de-mentira', nome: 'Graphé de mentira', abas: ['JUDICIAL', 'OFICIOS'], escolhida: true };
    P.abas.JUDICIAL.grid.splice(1, P.abas.JUDICIAL.grid.length - 1,
      ['5000001-11.2026.8.11.0027', 'A MINUTAR', 'Cinco Fictício', '', '', '', '', '', '', 'res-1']);
    P.versao++;
    await S._ciclo(true);
    assert.equal(est.situacao, 'em dia'); assert.ok(S.temAcesso());
    // dois 503 no GET de metadados do Sheets (sonda=ok, meta=503, meta=503, meta=ok) → absorvido sem erro
    falhaProx = [{ status: 200 }, { status: 503, message: 'The service is currently unavailable.' }, { status: 503, message: 'unavailable' }];
    falhaProx.shift(); // sonda passa direto (vamos pôr só nos metadados via sonda=ok: forçamos falha na 2ª e 3ª chamadas)
    const fetchOrig = sb.fetch;
    let n503 = 0;
    sb.fetch = async (url, op) => {
      if (/\/spreadsheets\/[^/?]+\?fields=/.test(url) && n503 < 2) { n503++; return { ok: false, status: 503, json: async () => ({ error: { message: 'unavailable' } }) }; }
      return fetchOrig(url, op);
    };
    await S._ciclo(true);
    sb.fetch = fetchOrig;
    assert.equal(n503, 2, 'tentou de novo automaticamente após 2× 503');
    assert.equal(est.situacao, 'em dia'); assert.ok(S.temAcesso(), 'Mesa continuou aberta');
    // 3× 503 seguidos com edição local pendente → vira "rede" (ritmo = 30s, não null!) e preserva est.local
    const r1 = recDoId('res-1');
    mesa.porCampo(r1, 'status', 'PARA PROMOTOR CORRIGIR');
    est.local = true;
    sb.document.hidden = false;
    sb.fetch = async (url, op) => /\/spreadsheets\//.test(url)
      ? { ok: false, status: 503, json: async () => ({ error: { message: 'The service is currently unavailable.' } }) }
      : fetchOrig(url, op);
    await S._ciclo(true);
    sb.fetch = fetchOrig;
    assert.equal(est.situacao, 'rede', '503 persistente é erro transitório de rede, não erro permanente');
    assert.equal(S._ritmo(), 30000, 'ritmo agenda nova tentativa automática em 30 s');
    assert.equal(est.local, true, 'edição local preservada para a próxima tentativa');
    sb.document.hidden = true;
    // quando o Google volta, a edição local sobe normalmente
    await S._ciclo(false);
    assert.equal(est.situacao, 'em dia');
    assert.equal(cel('JUDICIAL', 'res-1', 'STATUS'), 'PARA PROMOTOR CORRIGIR');
  });

  await t('401 invalida o token no navegador para que Reconectar e clique automático funcionem', async () => {
    const G = sb.IncognitusGoogle, validoOrig = G.valido, tokenOrig = G.token, invOrig = G.invalidar;
    let vivo = true, invChamado = 0;
    G.valido = () => vivo; G.token = () => (vivo ? 'tk-morto' : null);
    G.invalidar = () => { vivo = false; invChamado++; };
    falhaProx = [{ status: 401, message: 'Invalid Credentials' }];
    await S._ciclo(true);
    assert.equal(est.situacao, 'pausado');
    assert.equal(invChamado, 1, 'chamou G.invalidar() no 401');
    assert.equal(G.valido(), false, 'G.valido() virou false');
    G.valido = validoOrig; G.token = tokenOrig; G.invalidar = invOrig;
  });

  await t('batchGet divide muitos intervalos em lotes curtos (URL <= 1500) e mantém todas as colunas', async () => {
    const fetchOrig = sb.fetch;
    const urlsBatch = [];
    sb.fetch = async (url, op) => {
      if (/values:batchGet/.test(url)) urlsBatch.push(url);
      return fetchOrig(url, op);
    };
    P.abas.EXTRA.grid = [CAB.slice(), ['000501-005/2026', 'A MINUTAR', 'Extra Fictício', '', '', '', '', '', '', 'ext-batch-1']];
    P.abas.EXTRA.grid[0][0] = 'SIMP';
    est.lig = { arquivo: 'planilha-de-mentira', nome: 'Graphé de mentira', abas: ['JUDICIAL', 'EXTRA', 'OFICIOS', 'ATAS_E_ATENDIMENTOS'], escolhida: true };
    P.versao++;
    await S._ciclo(true);
    sb.fetch = fetchOrig;
    assert.equal(est.situacao, 'em dia', est.msg);
    const lotesCol = urlsBatch.filter((u) => u.includes('majorDimension=COLUMNS'));
    assert.ok(lotesCol.length >= 2, 'dividiu em múltiplos lotes (' + lotesCol.length + ')');
    assert.ok(lotesCol.every((u) => u.length <= 1550), 'cada URL ficou curta');
    assert.ok(recDoId('ext-batch-1'), 'linha da EXTRA lida corretamente');
  });

  await t('seletor do Google: ligarComEspera aguarda propagação do drive.file (404 → ok) e troca limpa sobras', async () => {
    est._espera = async () => {};
    // cria sobra de outra planilha na mesa
    const orfao = mesa.criar({ pje: '9999999-99.2026.8.11.0027', status: 'A MINUTAR' }, { arquivo: 'planilha-velha', aba: 'JUDICIAL', idAto: 'velho-1' });
    let negados = 0;
    const fetchOrig = sb.fetch;
    sb.fetch = async (url, op) => {
      if (url.includes('planilha-nova') && negados < 2) { negados++; return { ok: false, status: 404, json: async () => ({ error: { message: 'Requested entity was not found.' } }) }; }
      return fetchOrig(url, op);
    };
    await S._ligarComEspera({ arquivo: 'planilha-nova', nome: 'Nova', abas: ['JUDICIAL'] });
    sb.fetch = fetchOrig;
    assert.equal(negados, 2, 'repetiu após 2× 404 do Picker');
    assert.equal(est.lig.arquivo, 'planilha-nova');
    assert.equal(est.situacao, 'em dia');
    assert.ok(!casos[orfao.id], 'caso órfão de outra planilha foi removido');
    assert.equal(S.arquivo(), 'planilha-nova');
  });

  await t('atenção (aba faltando) não é sobrescrita para em dia quando a versão não muda', async () => {
    est.lig = { arquivo: 'planilha-nova', nome: 'Nova', abas: ['JUDICIAL', 'ABA_QUE_SUMIU'], escolhida: true };
    await S._ciclo(true);
    assert.equal(est.situacao, 'atencao');
    await S._ciclo(false);   // versão igual
    assert.equal(est.situacao, 'atencao', 'continuou em atenção');
    est.lig.abas = ['JUDICIAL'];
    await S._ciclo(true);
    assert.equal(est.situacao, 'em dia');
  });

  await t('linha só da planilha que vira LANÇADO SIMP sai da mesa e do espelho; edição local de LANÇADO SIMP sobe antes de sair', async () => {
    P.abas.JUDICIAL.grid.splice(1, P.abas.JUDICIAL.grid.length - 1,
      ['6000001-11.2026.8.11.0027', 'PARA PROMOTOR CORRIGIR', 'Seis Fictício', '', '', '', '', '', '', 'poda-1'],
      ['6000002-22.2026.8.11.0027', 'PARA PROMOTOR CORRIGIR', 'Sete Fictício', '', '', '', '', '', '', 'poda-2']);
    P.versao++;
    await S._ciclo(true);
    const p1 = recDoId('poda-1'), p2 = recDoId('poda-2');
    assert.ok(p1 && p2);
    // p1 vira LANÇADO SIMP na planilha → sai da mesa e do espelho
    P.abas.JUDICIAL.grid[linhaDoId('JUDICIAL', 'poda-1')][C('STATUS')] = 'LANÇADO SIMP';
    // p2 vira LANÇADO SIMP na mesa → sobe para a planilha primeiro, depois sai na próxima leitura
    mesa.porCampo(p2, 'status', 'LANÇADO SIMP');
    P.versao++;
    await S._ciclo(true);
    assert.ok(!recDoId('poda-1'), 'p1 (só planilha, virou LANÇADO SIMP lá) saiu da mesa');
    assert.ok(!est.espelho['JUDICIAL|poda-1'], 'p1 saiu do espelho');
    assert.equal(cel('JUDICIAL', 'poda-2', 'STATUS'), 'LANÇADO SIMP', 'p2 subiu para a planilha');
    await S._ciclo(true);
    assert.ok(!recDoId('poda-2'), 'p2 saiu da mesa depois de gravado na planilha');
  });

  // 13/12/2026 — nova aba MINUTAS_ANPP_ANPC: entra sozinha junto com EXTRA (salvo se desmarcada) e sincroniza nos dois sentidos
  await t('MINUTAS_ANPP_ANPC: entra sozinha com EXTRA, sincroniza ida e volta e respeita desmarcadas', async () => {
    const cabAnpp = CAB.slice(); cabAnpp[0] = 'SIMP';
    P.abas.MINUTAS_ANPP_ANPC = { sheetId: 99, grid: [cabAnpp,
      ['000777-005/2026', 'PARA PROMOTOR CORRIGIR', 'Pessoa ANPP Fictícia', 46372, 'ANA', '', 'https://docs.google.com/document/d/anpp1/edit', 'ANPP Modelo', '', 'anpp-1-2026_12_13_10_00_00']] };
    est.lig = { arquivo: 'planilha-de-mentira', nome: 'Graphé de mentira', abas: ['JUDICIAL', 'EXTRA'], escolhida: true };
    P.versao++;
    await S._ciclo(true);
    assert.ok(est.lig.abas.includes('MINUTAS_ANPP_ANPC'), 'entrou automaticamente na ligação que tem EXTRA');
    assert.equal(est.lig.abas.indexOf('MINUTAS_ANPP_ANPC'), est.lig.abas.indexOf('EXTRA') + 1, 'posicionada logo após EXTRA');
    assert.ok(S.temGuia('MINUTAS_ANPP_ANPC'), 'guia ativa na Mesa');
    assert.match(S.linkDaAba('MINUTAS_ANPP_ANPC'), /#gid=99$/);
    const r = recDoId('anpp-1-2026_12_13_10_00_00');
    assert.ok(r && r.planilha.aba === 'MINUTAS_ANPP_ANPC');
    assert.equal(campo(r, 'pje'), '000777-005/2026');
    // edição na Mesa sobe para MINUTAS_ANPP_ANPC e grava no diário SINC_INCOGNITUS
    const antesD = diario().length;
    mesa.porCampo(r, 'status', 'CORRIGIDO PELO PROMOTOR (ENVIAR)');
    S.mudou(); await S._ciclo(false);
    assert.equal(P.abas.MINUTAS_ANPP_ANPC.grid[1][1], 'CORRIGIDO PELO PROMOTOR (ENVIAR)', 'subiu para a planilha');
    assert.equal(diario().length, antesD + 1, 'registrou no diário');
    assert.equal(diario().at(-1)[3], 'MINUTAS_ANPP_ANPC');
    // se a pessoa desmarcou expressamente, não volta sozinha
    await S._ligarA({ arquivo: 'planilha-de-mentira', nome: 'Graphé de mentira', abas: ['JUDICIAL', 'EXTRA'], desmarcadas: ['MINUTAS_ANPP_ANPC'] });
    P.versao++;
    await S._ciclo(true);
    assert.ok(!est.lig.abas.includes('MINUTAS_ANPP_ANPC'), 'respeitou desmarcadas');
    assert.ok(!recDoId('anpp-1-2026_12_13_10_00_00'), 'saiu da Mesa ao desmarcar');
  });

  // 13/12/2026 — renovação silenciosa de 7 dias: sem token ou após 401, G.renovar() revalida sem derrubar a Mesa
  await t('renovação silenciosa de 7 dias: renova token vencido antes da chamada e após 401 sem pausar a Mesa', async () => {
    const G = sb.IncognitusGoogle, valO = G.valido, tokO = G.token, invO = G.invalidar, renO = G.renovar;
    let tok = null, renovacoes = 0;
    G.valido = () => !!tok; G.token = () => tok;
    G.invalidar = () => { tok = null; };
    G.renovar = async () => { renovacoes++; tok = 'tk-renovado-' + renovacoes; return true; };
    est.lig = { arquivo: 'planilha-de-mentira', nome: 'Graphé de mentira', abas: ['JUDICIAL'], escolhida: true };
    P.versao++;
    await S._ciclo(true);
    assert.equal(est.situacao, 'em dia', 'renovou antes de ler sem pausar');
    assert.equal(renovacoes, 1, 'chamou G.renovar() 1 vez quando o token estava vazio');
    // agora simula 401 no meio de uma chamada com token expirado → renova e conclui normalmente
    falhaProx = [{ status: 401, message: 'Invalid Credentials' }];
    P.versao++;
    await S._ciclo(true);
    assert.equal(est.situacao, 'em dia', 'renovou após 401 e concluiu a leitura');
    assert.equal(renovacoes, 2, 'chamou G.renovar() na recuperação do 401');
    assert.ok(S.temAcesso(), 'Mesa continuou aberta');
    G.valido = valO; G.token = tokO; G.invalidar = invO; G.renovar = renO;
  });

  console.log('transporte: ' + ok + ' testes passaram' + (process.exitCode ? ' (com falhas)' : '') + ' · ' + chamadas.length + ' chamadas à API de mentira');
})();
