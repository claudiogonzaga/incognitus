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
async function fetchFalso(url, op) {
  op = op || {};
  chamadas.push((op.method || 'GET') + ' ' + url.replace(/\?.*/, ''));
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
    return resp({ properties: { title: 'Graphé de mentira' }, sheets: Object.entries(P.abas).map(([t, a]) => ({ properties: { title: t, sheetId: a.sheetId } })) });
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
};
const guarda = {};
const sb = {
  console, URL, Intl, Date, Math, JSON, Promise, encodeURIComponent, setTimeout: () => 0, clearTimeout: () => {},
  fetch: fetchFalso, location: { origin: 'https://exemplo.test' },
  document: { hidden: true, querySelector: () => null, addEventListener() {}, createElement: () => ({}), body: { appendChild() {} } },
  SkiaMesa: mesa,
  IncognitusGoogle: { valido: () => true, token: () => 'tk', entrar: async () => ({}), info: async () => ({ sessao: 'teste@exemplo.test' }),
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

  console.log('transporte: ' + ok + ' testes passaram' + (process.exitCode ? ' (com falhas)' : '') + ' · ' + chamadas.length + ' chamadas à API de mentira');
})();
