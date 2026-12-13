// Incognitus web — a Mesa de trabalho sincronizada com uma planilha do Google (09/12/2026, pedido do usuário: "vc altera
// no incognitus, na sua conta do google, e ele altera na planilha -- e vice e versa"; "só a pessoa dona daquela conta do
// google vê os dados").
//
//   · O navegador fala DIRETO com o Google (API do Sheets e do Drive), com o acesso da própria pessoa (drive.file: o app
//     só enxerga a planilha que ela escolheu no seletor do Google, ou que ele mesmo criou). Nada passa pelo portal.
//   · As linhas casam pelo ID_ATO, nunca pela posição (o Graphé reordena a planilha a cada 10 min).
//   · As regras (o contrato, a junção de três pontas, os formatos) ficam no sinc_nucleo.js; aqui, o transporte, o ritmo e
//     a janela "Planilha".
//   · O que o Incognitus grava vai também para o diário (aba oculta SINC_INCOGNITUS, se existir): o Graphé aplica os
//     efeitos da edição (datas, ciclos, ordem) na rodada dele. O Incognitus nunca cria essa aba, nem apaga ou ordena linha,
//     nem escreve na linha 1 (salvo a coluna ID_ATO, se a pessoa pedir).
(function () {
'use strict';
const N = window.SkiaSincNucleo, G = window.IncognitusGoogle;
if (!N || !G) return;
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/';
const DRIVE = 'https://www.googleapis.com/drive/v3/files/';
const DIARIO = 'SINC_INCOGNITUS';
// 12/12/2026 (as guias da Mesa): as quatro abas de trabalho do Graphé. OFICIOS e ATAS_E_ATENDIMENTOS só descem (sinc_nucleo.js).
const ABAS_PADRAO = ['JUDICIAL', 'EXTRA', N.ABA_OFICIOS, N.ABA_ATAS];
const ehPadrao = (aba) => N.tipoDaAba(aba) === 'padrao';
const M = () => window.SkiaMesa;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const est = {
  lig: null,            // { arquivo, nome, abas: ['JUDICIAL', 'EXTRA'] }
  espelho: {},          // { 'ABA|ID_ATO': { campo: valor normalizado } }
  ordem: {},            // { 'ABA|ID_ATO': posição } — a linha de cada caso na planilha, na última leitura: a Mesa segue essa ordem
  escolha: null,        // a escolha das abas em andamento: { arquivo, nome, abas: [{ titulo, rel, serve, padrao, marcada }] }
  conflitos: [],        // [{ chave, recId, numero, campo, meu, planilha, quando }]
  ajustes: { novasSozinho: false, renovarSozinho: true },
  relatorio: {},        // { ABA: relatório do contrato }
  gids: {},             // { ABA: sheetId } — para o link "abrir na planilha" de cada guia
  situacao: 'desligado', msg: '', ultima: 0, versao: null, lidoEm: 0,
  rodando: false, pendente: false, local: false, mexeuEm: Date.now(), timer: null, guardar: null, sessao: '',
};

function erro(tipo, msg) { const e = new Error(msg); e.tipo = tipo; return e; }
// 13/12/2026 (pedido do usuário: "quando o Incognitus perde a conexão com a tabela, ele não deve mostrar nada ... só mostra
// quando tem acesso à tabela, que é o banco de dados dele"): com a planilha ligada, a Mesa só mostra os casos depois de uma
// leitura boa nesta visita e enquanto o acesso vale. Acesso vencido, sem acesso, erro ou sem conexão: a Mesa fica vazia.
const SEM_ACESSO = ['pausado', 'sem-acesso', 'erro', 'rede'];
const temAcesso = () => !!est.lig && est.lidoEm > 0 && !SEM_ACESSO.includes(est.situacao);
function situ(s, msg) {
  const antes = temAcesso();
  est.situacao = s; est.msg = msg || '';
  if (SEM_ACESSO.includes(s)) est.lidoEm = 0;   // a próxima leitura é obrigatória, e a Mesa só reabre depois dela
  desenharSelo(); desenharFaixa(); if (dlg && dlg.open) desenharJanela();
  if (antes !== temAcesso()) { try { M().desenhar(); } catch (e) { /* a mesa ainda não subiu */ } }
}

// ── a guarda (por conta, cifrada: tauri-web.js) ──────────────────────────────────────────────────────────────────────
async function carregar() {
  try {
    const t = await G.ler('sinc');
    if (t) { const j = JSON.parse(t); Object.assign(est, { lig: j.lig || null, espelho: j.espelho || {}, conflitos: j.conflitos || [], ordem: j.ordem || {}, ultima: +j.ultima || 0, ajustes: Object.assign(est.ajustes, j.ajustes || {}) }); }
  } catch (e) { /* começa do zero */ }
}
function salvar() {
  clearTimeout(est.guardar);
  est.guardar = setTimeout(() => {
    G.gravar('sinc', JSON.stringify({ lig: est.lig, espelho: est.espelho, conflitos: est.conflitos.slice(-200), ordem: est.ordem, ultima: est.ultima, ajustes: est.ajustes })).catch(() => {});
  }, 300);
}

// ── o Google ─────────────────────────────────────────────────────────────────────────────────────────────────────────
async function api(url, op) {
  op = op || {};
  const tk = G.token();
  if (!tk) throw erro('pausado', 'O acesso ao Google venceu (dura cerca de 1 hora): clique em Reconectar.');
  let r;
  try {
    r = await fetch(url, { method: op.method || 'GET', body: op.body ? JSON.stringify(op.body) : undefined,
      headers: Object.assign({ authorization: 'Bearer ' + tk }, op.body ? { 'content-type': 'application/json' } : {}) });
  } catch (e) { throw erro('rede', 'Sem conexão com o Google. Tento de novo sozinho.'); }
  if (r.ok) return r.status === 204 ? null : r.json();
  let m = '';
  try { m = ((await r.json()).error || {}).message || ''; } catch (e) { m = ''; }
  if (r.status === 401) throw erro('pausado', 'O acesso ao Google venceu: clique em Reconectar.');
  if (r.status === 429) throw erro('rede', 'O Google pediu um intervalo. Tento de novo em um minuto.');
  if ((r.status === 403 || r.status === 404) && !/has not been used|disabled|API key/i.test(m)) {
    throw erro('sem-acesso', 'O Incognitus não tem acesso a esta planilha. Clique em "Escolher no Drive" e confirme a planilha no seletor do Google.');
  }
  throw erro('erro', 'O Google respondeu ' + r.status + (m ? ': ' + m : '') + '.');
}
const aspas = (aba) => "'" + String(aba).replace(/'/g, "''") + "'";
const enc = encodeURIComponent;

/** Lê as abas ligadas: o cabeçalho e só as colunas do contrato. { abas: { ABA: { sheetId, rel, defs, linhas, ix } }, diario } */
async function lerPlanilha() {
  const id = est.lig.arquivo;
  const meta = await api(SHEETS + id + '?fields=properties.title,sheets.properties(sheetId,title)');
  const props = {};
  (meta.sheets || []).forEach((s) => { props[s.properties.title] = s.properties; });
  if (meta.properties && meta.properties.title && est.lig.nome !== meta.properties.title) { est.lig.nome = meta.properties.title; salvar(); }
  // a ligação feita antes das guias (só JUDICIAL e EXTRA) ganha as outras abas do Graphé que a planilha tiver; depois que a
  // pessoa escolheu as abas (13/12/2026, `escolhida`), vale só o que ela marcou
  if (!est.lig.escolhida && est.lig.abas.some((a) => a === 'JUDICIAL' || a === 'EXTRA')) {
    const novas = ABAS_PADRAO.filter((a) => props[a] && !est.lig.abas.includes(a));
    if (novas.length) { est.lig.abas = est.lig.abas.concat(novas); salvar(); }
  }
  const nomes = est.lig.abas.filter((n) => props[n]);
  est.gids = {};
  nomes.forEach((n) => { est.gids[n] = props[n].sheetId; });
  const out = { abas: {}, diario: props[DIARIO] ? props[DIARIO].sheetId : null, faltam: est.lig.abas.filter((n) => !props[n]) };
  if (!nomes.length) return out;
  const cab = await api(SHEETS + id + '/values:batchGet?' + nomes.map((n) => 'ranges=' + enc(aspas(n) + '!1:1')).join('&'));
  const pedidos = [];
  nomes.forEach((n, k) => {
    const h = ((cab.valueRanges[k] || {}).values || [[]])[0] || [];
    const rel = N.validarContrato(h, N.tipoDaAba(n));
    const defs = N.camposDaAba(rel);
    out.abas[n] = { nome: n, sheetId: props[n].sheetId, rel, defs, linhas: [], ix: { porId: {}, repetidos: [] } };
    est.relatorio[n] = rel;
    if (!rel.ok && !rel.semId) return;
    const cols = new Set(defs.map((d) => d.indice));
    if (N.ID in rel.colunas) cols.add(rel.colunas[N.ID]);
    for (const c of cols) pedidos.push({ aba: n, col: c });
  });
  if (pedidos.length) {
    const vr = await api(SHEETS + id + '/values:batchGet?majorDimension=COLUMNS&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&' +
      pedidos.map((p) => 'ranges=' + enc(aspas(p.aba) + '!' + N.letra(p.col) + '2:' + N.letra(p.col))).join('&'));
    pedidos.forEach((p, k) => {
      const col = (((vr.valueRanges[k] || {}).values || [])[0]) || [], linhas = out.abas[p.aba].linhas;
      col.forEach((v, i) => { (linhas[i] = linhas[i] || [])[p.col] = v; });
    });
    for (const n of nomes) { const a = out.abas[n]; if (a.rel.ok) a.ix = N.indexarLinhas(a.rel, a.linhas); }
  }
  return out;
}

// ── a junção da mesa inteira com a planilha ──────────────────────────────────────────────────────────────────────────
const numeroDe = (rec) => String(M().campo(rec, 'pje') || '').trim();
/** A aba de um número: o do PJe/SEEU (CNJ) vai para a JUDICIAL; o do SIMP, para a EXTRA. */
function abaDoNumero(num) {
  const abas = est.lig.abas.filter(ehPadrao);
  if (/^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/.test(num) && abas.includes('JUDICIAL')) return 'JUDICIAL';
  if (/^\d{6}-\d{3}\/\d{4}$/.test(num) && abas.includes('EXTRA')) return 'EXTRA';
  return abas[0];
}
/** A aba de um caso sem linha: a guia em que ele está na mesa (se for aba ligada, de escrita); senão, a do número. */
function abaDoRec(rec) {
  const g = M().guia ? M().guia(rec) : '';
  return g && ehPadrao(g) && est.lig.abas.includes(g) ? g : abaDoNumero(numeroDe(rec));
}
const hojeIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const ligadoAqui = (rec) => !!(rec.planilha && rec.planilha.arquivo === est.lig.arquivo && rec.planilha.idAto);
const temAutos = (rec) => !!(rec.local && rec.local.mapa);
const ligadoAquiSeguro = (rec) => !!(est.lig && rec && rec.planilha && rec.planilha.arquivo === est.lig.arquivo && rec.planilha.idAto);

function juntarTudo(pl) {
  const mesa = M(), recs = Object.values(mesa.casos());
  const porChave = {};
  for (const r of recs) if (ligadoAqui(r)) porChave[r.planilha.aba + '|' + r.planilha.idAto] = r;
  const vistos = new Set(), escritas = [], semLinha = [];
  const soltos = recs.filter((r) => !r.planilha && temAutos(r) && !mesa.campo(r, 'arquivado'));
  const hoje = hojeIso(), ordem = {};
  for (const a of Object.values(pl.abas)) {
    if (!a.rel.ok) continue;
    const tipo = a.rel.tipo, leitura = tipo !== 'padrao', base = Math.max(0, est.lig.abas.indexOf(a.nome)) * 1e6;
    for (const id of a.ix.repetidos) vistos.add(a.nome + '|' + id);   // ID repetido: o Graphé refaz; até lá, a linha fica parada
    for (const [id, linha] of Object.entries(a.ix.porId)) {
      const chave = a.nome + '|' + id, plan = N.valoresDaLinha(a.defs, linha.valores);
      vistos.add(chave);
      ordem[chave] = base + linha.linha;   // 13/12/2026: a Mesa mostra as linhas na ordem da planilha
      let rec = porChave[chave];
      // ofícios, atas e atendimentos (só leitura): o que deixou de ser trabalho (enviado; atendimento antigo) sai da mesa
      if (rec && leitura && !temAutos(rec) && !N.ativa(tipo, espelhoDe(a.defs, plan), hoje)) { mesa.remover(rec.id); delete est.espelho[chave]; continue; }
      if (!rec) {
        if (!N.ativa(tipo, espelhoDe(a.defs, plan), hoje)) continue;
        // um caso com autos aqui e sem linha, do mesmo número: liga (só nas abas de processo; ofício e atendimento não têm autos)
        const num = String(plan.pje || '').trim(), k = num && !leitura ? soltos.findIndex((r) => numeroDe(r) === num && abaDoRec(r) === a.nome) : -1;
        if (k >= 0) { rec = soltos.splice(k, 1)[0]; rec.planilha = { arquivo: est.lig.arquivo, aba: a.nome, idAto: id }; mesa.gravar(); }
        else {
          // só na planilha: entra na mesa (sem autos neste navegador)
          const campos = {};
          for (const d of a.defs) { const v = N.paraMesa(d, plan[d.campo]); if (v !== '') campos[d.campo] = v; }
          mesa.criar(campos, { arquivo: est.lig.arquivo, aba: a.nome, idAto: id });
          est.espelho[chave] = espelhoDe(a.defs, plan);
          continue;
        }
      }
      rec.planilha.perdida = false;
      const meu = {};
      for (const d of a.defs) meu[d.campo] = mesa.campo(rec, d.campo);
      const j = N.juntarLinha(a.defs, meu, plan, est.espelho[chave]);
      for (const x of j.paraMesa) mesa.porCampo(rec, x.campo, x.valor, 'planilha');
      for (const c of j.conflitos) {
        est.conflitos = est.conflitos.filter((y) => !(y.chave === chave && y.campo === c.campo));
        est.conflitos.push(Object.assign({ chave, recId: rec.id, numero: plan.pje || '', quando: Date.now() }, c));
      }
      // o espelho só anda para o que a planilha já tem: o que vai ser gravado entra no espelho depois de conferido
      const esp = j.espelho;
      for (const x of j.paraPlanilha) {
        const d = a.defs.find((y) => y.campo === x.campo);
        esp[x.campo] = N.normalizar(d, plan[x.campo]);
        const quem = rec.campos[x.campo] && rec.campos[x.campo].por;
        escritas.push({ aba: a.nome, sheetId: a.sheetId, id, def: d, de: plan[x.campo], para: x.para, origem: quem === 'IA' ? 'IA' : 'pessoa', chave });
      }
      est.espelho[chave] = esp;
    }
  }
  for (const [chave, n] of Object.entries(est.ordem)) if (!(chave in ordem) && !pl.abas[chave.slice(0, chave.lastIndexOf('|'))]) ordem[chave] = n;   // aba que não foi lida agora
  est.ordem = ordem;
  // linhas que sumiram da planilha
  for (const [chave, rec] of Object.entries(porChave)) {
    if (vistos.has(chave) || !pl.abas[rec.planilha.aba] || !pl.abas[rec.planilha.aba].rel.ok) continue;
    if (!temAutos(rec)) { mesa.remover(rec.id); delete est.espelho[chave]; }
    else if (!rec.planilha.perdida) { rec.planilha.perdida = true; mesa.gravar(); }
  }
  for (const r of soltos) semLinha.push(r);
  passarAosAtosNovos(pl, hoje);
  return { escritas, semLinha };
}
const ordemDe = (rec) => { const n = rec && rec.planilha ? est.ordem[rec.planilha.aba + '|' + rec.planilha.idAto] : null; return n == null ? 1e12 : n; };
/** 13/12/2026 (pedido do usuário: o procedimento aparecia "devolvido para o promotor" quando já estava lançado no SIMP): na
 *  planilha, o mesmo número tem uma linha por ATO. O caso com autos aqui continuava preso à linha do ato antigo — finda
 *  (LANÇADO SIMP, PETICIONADO PJE…) ou que já saiu da planilha — e era ele que aparecia quando a pessoa pegava o ato novo
 *  para minutar. Agora os autos passam para o ato novo do mesmo número (a linha viva, ainda sem autos, mais alta da aba). */
function passarAosAtosNovos(pl, hoje) {
  const mesa = M();
  if (!mesa.passarAutos) return 0;
  const vivo = (r) => !r.planilha.perdida && N.ativa('padrao', { status: mesa.campo(r, 'status') }, hoje);
  const ligados = Object.values(mesa.casos()).filter((r) => ligadoAqui(r) && ehPadrao(r.planilha.aba) && pl.abas[r.planilha.aba] && pl.abas[r.planilha.aba].rel.ok);
  const livres = ligados.filter((r) => !temAutos(r) && vivo(r));
  let n = 0;
  for (const r of ligados) {
    if (!livres.length) break;
    if (!temAutos(r) || vivo(r)) continue;
    const num = numeroDe(r);
    if (!num) continue;
    const novo = livres.filter((x) => x.planilha.aba === r.planilha.aba && numeroDe(x) === num).sort((a, b) => ordemDe(a) - ordemDe(b))[0];
    if (novo && mesa.passarAutos(r, novo)) { livres.splice(livres.indexOf(novo), 1); n++; }
  }
  return n;
}
function espelhoDe(defs, plan) { const o = {}; for (const d of defs) o[d.campo] = N.normalizar(d, plan[d.campo]); return o; }

// ── a gravação, conferida ────────────────────────────────────────────────────────────────────────────────────────────
function celula(sheetId, linha, col, valor) {
  return { updateCells: { range: { sheetId, startRowIndex: linha, endRowIndex: linha + 1, startColumnIndex: col, endColumnIndex: col + 1 },
    rows: [{ values: [valor ? { userEnteredValue: valor } : {}] }], fields: 'userEnteredValue' } };   // sem valor: a célula fica vazia
}
const txt = (v) => ({ stringValue: String(v == null ? '' : v) });
function linhaDoDiario(aba, id, coluna, de, para, origem) {
  return { values: [new Date().toISOString(), est.sessao || M().quemSou(), origem || 'pessoa', aba, id, coluna, de, para, '', '']
    .map((v) => ({ userEnteredValue: txt(v) })) };
}
function diarioReq(pl, linhas) {
  return pl.diario == null || !linhas.length ? [] : [{ appendCells: { sheetId: pl.diario, rows: linhas, fields: 'userEnteredValue' } }];
}

/** Grava as células e confere: a linha ainda tem o ID que tinha? Se a planilha foi reordenada no meio, devolve à célula
 *  errada o que ela tinha e grava na linha certa. Só o que foi conferido anda no espelho. */
async function gravar(pl, escritas) {
  if (!escritas.length) return 0;
  const reqs = [], diario = [];
  for (const w of escritas) {
    const a = pl.abas[w.aba], linha = a.ix.porId[w.id].linha, cel = N.paraCelula(w.def, w.para);
    w.linha = linha; w.cel = cel;
    reqs.push(celula(w.sheetId, linha, w.def.indice, cel.valor));
    diario.push(linhaDoDiario(w.aba, w.id, w.def.coluna, w.def.tipo === 'data' ? N.dataBr(N.dataIso(w.de)) : N.normalizar(w.def, w.de), cel.texto, w.origem));
  }
  await api(SHEETS + est.lig.arquivo + ':batchUpdate', { method: 'POST', body: { requests: reqs.concat(diarioReq(pl, diario)) } });
  // a conferência: relê as colunas e acha cada ID
  const depois = await lerPlanilha();
  const reparos = [];
  let ok = 0;
  for (const w of escritas) {
    const a2 = depois.abas[w.aba];
    if (!a2 || !a2.rel.ok) continue;
    const onde = a2.ix.porId[w.id], idNaLinha = String(((a2.linhas[w.linha - 1] || [])[a2.rel.colunas[N.ID]]) || '').trim();
    if (idNaLinha !== w.id) {
      // a linha mudou de lugar entre a leitura e a gravação: a célula gravada é de outra linha (outro ID)
      const antes = pl.abas[w.aba].ix.porId[idNaLinha];
      const agora = (a2.linhas[w.linha - 1] || [])[w.def.indice];
      if (antes && N.normalizar(w.def, agora) === N.normalizar(w.def, w.para)) {
        const volta = antes.valores[w.def.indice];
        reparos.push(celula(w.sheetId, w.linha, w.def.indice, volta == null || volta === '' ? null : (typeof volta === 'number' ? { numberValue: volta } : txt(volta))));
      }
      if (onde) reparos.push(celula(w.sheetId, onde.linha, w.def.indice, w.cel.valor));
      w.reparada = !!onde;
    }
    if (idNaLinha === w.id || w.reparada) { est.espelho[w.chave] = Object.assign(est.espelho[w.chave] || {}, { [w.def.campo]: N.normalizar(w.def, w.para) }); ok++; }
  }
  if (reparos.length) await api(SHEETS + est.lig.arquivo + ':batchUpdate', { method: 'POST', body: { requests: reparos } });
  salvar();
  return ok;
}

/** Põe na planilha os casos (com autos aqui) que ainda não têm linha: uma linha nova LÁ EM CIMA (linha 2) de cada aba, com
 *  STATUS A MINUTAR (ou o da mesa) e um ID_ATO novo no formato do Graphé. */
async function porNaPlanilha(recs) {
  if (!est.lig || !recs.length) return 0;
  const pl = await lerPlanilha(), mesa = M(), porAba = {};
  for (const rec of recs) {
    if (rec.planilha) continue;
    const aba = abaDoRec(rec);
    if (!pl.abas[aba] || !pl.abas[aba].rel.ok) throw erro('erro', 'A aba ' + aba + ' não está pronta: ' + ((est.relatorio[aba] || {}).msg || 'não existe') + '.');
    (porAba[aba] = porAba[aba] || []).push(rec);
  }
  const reqs = [], diario = [], feitos = [];
  for (const [aba, lista] of Object.entries(porAba)) {
    const a = pl.abas[aba], usados = {};
    Object.keys(a.ix.porId).forEach((id) => { usados[id] = 1; });
    reqs.push({ insertDimension: { range: { sheetId: a.sheetId, dimension: 'ROWS', startIndex: 1, endIndex: 1 + lista.length }, inheritFromBefore: false } });
    const larg = 1 + Math.max(a.rel.colunas[N.ID], ...a.defs.map((d) => d.indice));
    lista.forEach((rec, k) => {
      const num = numeroDe(rec), id = N.idAtoNovo(num, usados), linha = Array.from({ length: larg }, () => ({}));
      const pos = (col, v) => { linha[col] = { userEnteredValue: v }; };
      pos(a.rel.colunas[N.ID], txt(id));
      const esp = {};
      diario.push(linhaDoDiario(aba, id, '*', '', 'linha nova', 'pessoa'));
      for (const d of a.defs) {
        let v = mesa.campo(rec, d.campo);
        if (d.campo === 'pje') v = num;
        if (d.campo === 'status' && !v) v = 'A MINUTAR';
        const n = N.normalizar(d, v);
        esp[d.campo] = (d.sentido === '←' && d.campo !== 'pje') ? '' : n;
        if (!n || (d.sentido === '←' && d.campo !== 'pje')) { esp[d.campo] = ''; continue; }
        const cel = N.paraCelula(d, v);
        pos(d.indice, cel.valor);
        diario.push(linhaDoDiario(aba, id, d.coluna, '', cel.texto, rec.campos[d.campo] && rec.campos[d.campo].por === 'IA' ? 'IA' : 'pessoa'));
      }
      reqs.push({ updateCells: { start: { sheetId: a.sheetId, rowIndex: 1 + k, columnIndex: 0 }, rows: [{ values: linha }], fields: 'userEnteredValue' } });
      feitos.push({ rec, aba, id, esp });
    });
  }
  if (!feitos.length) return 0;
  await api(SHEETS + est.lig.arquivo + ':batchUpdate', { method: 'POST', body: { requests: reqs.concat(diarioReq(pl, diario)) } });
  for (const f of feitos) {
    f.rec.planilha = { arquivo: est.lig.arquivo, aba: f.aba, idAto: f.id };
    if (!mesa.campo(f.rec, 'status')) mesa.porCampo(f.rec, 'status', 'A MINUTAR', 'planilha');
    est.espelho[f.aba + '|' + f.id] = f.esp;
  }
  mesa.gravar(); salvar();
  return feitos.length;
}

/** A coluna ID_ATO, no fim da aba (planilha que não é do Graphé), com um ID para cada linha que tem número. */
async function criarColunaId(aba) {
  const meta = await api(SHEETS + est.lig.arquivo + '?fields=sheets.properties(sheetId,title,gridProperties.columnCount)');
  const p = (meta.sheets || []).map((s) => s.properties).find((x) => x.title === aba);
  if (!p) throw erro('erro', 'A aba ' + aba + ' não existe.');
  const vr = await api(SHEETS + est.lig.arquivo + '/values/' + enc(aspas(aba)) + '?majorDimension=ROWS');
  const linhas = vr.values || [], rel = N.validarContrato(linhas[0] || [], N.tipoDaAba(aba));
  if (!rel.ident) throw erro('erro', 'A aba ' + aba + ' não tem a coluna do número (' + N.TIPOS[rel.tipo].rotulo + ').');
  if (!rel.semId) return 0;
  const col = Math.max(p.gridProperties.columnCount, (linhas[0] || []).length), usados = {};
  const valores = [{ values: [{ userEnteredValue: txt(N.ID) }] }];
  for (let i = 1; i < linhas.length; i++) {
    const num = String((linhas[i] || [])[rel.colunas[rel.ident]] || '').trim();
    valores.push({ values: [num ? { userEnteredValue: txt(N.idAtoNovo(num, usados)) } : {}] });
  }
  await api(SHEETS + est.lig.arquivo + ':batchUpdate', { method: 'POST', body: { requests: [
    { appendDimension: { sheetId: p.sheetId, dimension: 'COLUMNS', length: 1 } },
    { updateCells: { start: { sheetId: p.sheetId, rowIndex: 0, columnIndex: col }, rows: valores, fields: 'userEnteredValue' } },
  ] } });
  return linhas.length - 1;
}

/** Uma planilha nova, no Drive de quem usa, com a aba CASOS e as colunas do contrato. */
async function criarPlanilha() {
  const cols = ['PJE', 'STATUS', 'REQUERIDO', 'URGENCIA_DO_ASSUNTO', 'ULTIMO_DIA_DO_PRAZO', 'AUTOR_MINUTA', 'PROXIMO_ATO', 'OBS', 'FEEDBACK',
    'FEEDBACK_PARA_IA', 'LINK_MINUTA', 'TEMPLATE', 'LINK_PDF', 'LINK_PASTA_DO_CASO', 'MODELO_IA', 'DATA_DA_MINUTA', N.ID];
  const j = await api(SHEETS, { method: 'POST', body: {
    properties: { title: 'Incognitus — casos', locale: 'pt_BR', timeZone: 'America/Cuiaba' },
    sheets: [{ properties: { title: 'CASOS', gridProperties: { frozenRowCount: 1 } },
      data: [{ startRow: 0, startColumn: 0, rowData: [{ values: cols.map((c) => ({ userEnteredValue: txt(c), userEnteredFormat: { textFormat: { bold: true } } })) }] }] }],
  } });
  const sid = j.sheets[0].properties.sheetId, st = cols.indexOf('STATUS'), pz = cols.indexOf('ULTIMO_DIA_DO_PRAZO');
  await api(SHEETS + j.spreadsheetId + ':batchUpdate', { method: 'POST', body: { requests: [
    { setDataValidation: { range: { sheetId: sid, startRowIndex: 1, startColumnIndex: st, endColumnIndex: st + 1 },
      rule: { condition: { type: 'ONE_OF_LIST', values: M().STATUS.map((s) => ({ userEnteredValue: s })) }, showCustomUi: true, strict: false } } },
    { repeatCell: { range: { sheetId: sid, startRowIndex: 1, startColumnIndex: pz, endColumnIndex: pz + 1 },
      cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd/MM/yyyy' } } }, fields: 'userEnteredFormat.numberFormat' } },
  ] } });
  return { arquivo: j.spreadsheetId, nome: 'Incognitus — casos', abas: ['CASOS'] };
}

// ── o seletor do Google (Picker): é ele que dá ao app o acesso à planilha escolhida ──────────────────────────────────
let pickerP = null;
function carregarPicker() {
  if (!pickerP) pickerP = new Promise((ok, falha) => {
    const sc = document.createElement('script');
    sc.src = 'https://apis.google.com/js/api.js'; sc.async = true;
    sc.onload = () => window.gapi.load('picker', { callback: ok, onerror: () => falha(erro('erro', 'O seletor do Google não carregou.')) });
    sc.onerror = () => { pickerP = null; falha(erro('erro', 'O seletor do Google não carregou.')); };
    document.head.appendChild(sc);
  });
  return pickerP;
}
async function escolherNoDrive(idSugerido) {
  const info = await G.info();
  if (!info.chavePicker) throw erro('erro', 'O seletor do Google ainda não foi configurado neste site. Por ora, use "Criar uma planilha nova".');
  if (!G.valido()) await G.entrar();
  await carregarPicker();
  const P = window.google.picker;
  // o seletor do Google abre por baixo de um <dialog> modal: a janela "Planilha" sai da frente e volta depois
  const reabrir = !!(dlg && dlg.open);
  if (reabrir) dlg.close();
  const volta = (x) => { if (reabrir && dlg && !dlg.open) dlg.showModal(); return x; };
  return new Promise((ok0) => {
    const ok = (x) => ok0(volta(x));
    const vista = new P.DocsView(P.ViewId.SPREADSHEETS).setMode(P.DocsViewMode.LIST);
    if (idSugerido && typeof vista.setFileIds === 'function') vista.setFileIds(idSugerido);
    const seletor = new P.PickerBuilder().addView(vista).setOAuthToken(G.token()).setDeveloperKey(info.chavePicker)
      .setAppId(String(info.cliente || '').split('-')[0]).setOrigin(location.origin).setLocale('pt-BR').setTitle('Escolha a planilha do Incognitus')
      .setCallback((d) => {
        if (d.action === P.Action.PICKED && d.docs && d.docs[0]) ok({ arquivo: d.docs[0].id, nome: d.docs[0].name });
        else if (d.action === P.Action.CANCEL) ok(null);
      }).build();
    seletor.setVisible(true);
  });
}

// ── o ciclo e o ritmo ───────────────────────────────────────────────────────────────────────────────────────────────
async function sonda() {
  try { const j = await api(DRIVE + est.lig.arquivo + '?fields=version'); return j.version; } catch (e) { if (e.tipo === 'pausado') throw e; return null; }
}
async function ciclo(forcar) {
  if (est.rodando) { est.pendente = true; return; }
  if (!est.lig) return situ('desligado');
  if (!G.valido()) return situ('pausado', 'Clique em Reconectar para voltar a sincronizar.');
  est.rodando = true;
  try {
    const v = await sonda();
    if (!forcar && !est.local && v && v === est.versao && Date.now() - est.lidoEm < 120000) { situ('em dia'); return; }
    situ('lendo');
    est.local = false;
    const pl = await lerPlanilha();
    est.semLinha = [];
    const r = juntarTudo(pl);
    est.semLinha = r.semLinha;
    if (r.escritas.length) { situ('enviando', r.escritas.length + ' célula(s)'); await gravar(pl, r.escritas); }
    if (est.ajustes.novasSozinho && r.semLinha.length) await porNaPlanilha(r.semLinha.slice(0, 20));
    est.versao = await sonda(); est.lidoEm = est.ultima = Date.now();
    salvar();
    situ(pl.faltam.length ? 'atencao' : 'em dia', pl.faltam.length ? 'A planilha não tem a aba ' + pl.faltam.join(' e ') + ': abra Planilha → Escolher as abas.' : '');
  } catch (e) {
    situ(e.tipo || 'erro', (e && e.message) || String(e));
  } finally {
    est.rodando = false;
    try { M().desenhar(); } catch (e) { /* nada */ }
    if (est.pendente) { est.pendente = false; agendar(1500); } else agendar(ritmo());
  }
}
function ritmo() {
  if (document.hidden || !est.lig) return null;
  if (est.situacao === 'rede') return 60000;
  if (['pausado', 'sem-acesso', 'erro'].includes(est.situacao)) return null;
  return Date.now() - est.mexeuEm > 300000 ? 60000 : 20000;
}
function agendar(ms) { clearTimeout(est.timer); if (ms != null) est.timer = setTimeout(() => ciclo(false), ms); }

// ── o selo e a janela ───────────────────────────────────────────────────────────────────────────────────────────────
let selo = null, dlg = null;
const ROTULOS = { desligado: 'Planilha', lendo: 'Planilha · lendo…', enviando: 'Planilha · enviando…', 'em dia': 'Planilha · em dia',
  pausado: 'Planilha · reconectar', 'sem-acesso': 'Planilha · sem acesso', rede: 'Planilha · sem conexão', erro: 'Planilha · erro', atencao: 'Planilha · atenção' };
function desenharSelo() {
  if (!selo) return;
  const n = est.conflitos.length;
  selo.textContent = (ROTULOS[est.situacao] || 'Planilha') + (n ? ' · ' + n + ' conflito' + (n > 1 ? 's' : '') : '');
  selo.classList.toggle('sinc-alerta', ['pausado', 'sem-acesso', 'erro', 'atencao'].includes(est.situacao) || n > 0);
  selo.classList.toggle('sinc-ok', est.situacao === 'em dia' && !n);
  selo.title = est.msg || (est.lig ? 'Sincronizando com ' + (est.lig.nome || 'a planilha') : 'Ligar a Mesa de trabalho a uma planilha do Google');
}
const quando = (ms) => { if (!ms) return 'ainda não'; const s = Math.round((Date.now() - ms) / 1000); return s < 60 ? 'há ' + s + ' s' : s < 5400 ? 'há ' + Math.round(s / 60) + ' min' : s < 172800 ? 'há ' + Math.round(s / 3600) + ' h' : 'há ' + Math.round(s / 86400) + ' dias'; };
const dataHora = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' às ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
// 13/12/2026 (pedido do usuário: a Mesa mostrava um status velho sem avisar): quando a Mesa NÃO está em dia com a planilha
// — o acesso do Google venceu, a planilha está sem acesso, a leitura deu erro —, uma faixa em cima das linhas diz desde
// quando, e os status ficam esmaecidos. O que a Mesa mostra nessa hora é a última leitura, não a planilha de agora.
let faixa = null;
const PARADA = ['pausado', 'sem-acesso', 'erro', 'rede', 'atencao'];
function desenharFaixa() {
  if (!faixa) return;
  const mostra = !!est.lig && PARADA.includes(est.situacao);
  faixa.hidden = !mostra;
  if (!mostra) return;
  const fim = ' A Mesa só mostra os casos com acesso à planilha' + (est.ultima ? ' (última leitura: ' + dataHora(est.ultima) + ').' : '.');
  let t, bt;
  if (est.situacao === 'atencao') { t = est.msg; bt = ['escolher', 'Escolher as abas']; }
  else if (est.situacao === 'pausado') { t = 'Sem acesso à planilha: o acesso ao Google venceu (dura cerca de 1 hora).' + fim; bt = ['reconectar', 'Reconectar']; }
  else if (est.situacao === 'sem-acesso') { t = 'Sem acesso à planilha: o Incognitus perdeu a permissão de abri-la.' + fim; bt = ['drive', 'Escolher no Drive']; }
  else { t = 'Sem acesso à planilha: ' + (est.msg || 'a leitura falhou.') + fim; bt = ['agora', 'Tentar de novo']; }
  faixa.innerHTML = '<span>⚠ ' + esc(t) + '</span><button type="button" class="pequeno" data-sinc-faixa="' + bt[0] + '">' + bt[1] + '</button>';
}
const NOMES_CAMPOS = { status: 'Status', requerido: 'Requerido', autor: 'Autor', prazo: 'Prazo', urgencia: 'Urgência', proximoAto: 'Próximo ato',
  feedback: 'Feedback', feedbackIa: 'Feedback para a IA', modeloIa: 'Modelo da IA' };

function desenharJanela() {
  const c = dlg.querySelector('.sinc-corpo');
  const L = est.lig;
  let h = '';
  if (est.escolha) {
    // 13/12/2026 (pedido do usuário: "deve ser possível escolher quais planilhas ... do arquivo você quer sincronizar"; "isso
    // evita esse tipo de erro"): as abas do arquivo, cada uma com o que o Incognitus achou nela; a pessoa marca as que quer
    const E = est.escolha, boas = E.abas.filter((a) => a.serve), outras = E.abas.filter((a) => !a.serve);
    h += '<p>Quais abas de <b>' + esc(E.nome || 'a planilha') + '</b> o Incognitus deve sincronizar? A Mesa mostra só as abas marcadas, com o nome que elas têm na planilha.</p>' +
      '<ul class="sinc-lista sinc-abas">' + boas.map((a) => '<li><label><input type="checkbox" data-sinc-aba="1" value="' + esc(a.titulo) + '"' + (a.marcada ? ' checked' : '') + '> <b>' + esc(a.titulo) + '</b></label> ' +
        '<span class="suave">' + esc(a.rel.msg) + (a.padrao ? '' : ' · entra na guia ' + N.guiaDaAba(a.titulo)) + '</span></li>').join('') + '</ul>' +
      (outras.length ? '<details class="sinc-outras"><summary>' + outras.length + ' aba(s) sem a estrutura do Incognitus (não entram)</summary><p class="suave">' + outras.map((a) => esc(a.titulo)).join(' · ') + '</p></details>' : '') +
      '<div class="linha"><button type="button" data-sinc="confirmar-abas">Sincronizar estas abas</button><button type="button" class="ghost" data-sinc="cancelar-abas">Cancelar</button></div>';
  } else if (!L) {
    h += '<p>Ligue a Mesa de trabalho a uma planilha do Google que siga a estrutura do Incognitus (a do Graphé serve). Daí em diante, ' +
      'o que mudar aqui muda na planilha, e o que mudar lá muda aqui. Só a sua conta do Google vê os dados: o navegador fala direto com o Google.</p>' +
      '<label class="sinc-campo"><span>Link da planilha</span><input type="url" id="sinc_link" placeholder="https://docs.google.com/spreadsheets/d/…" spellcheck="false"></label>' +
      '<div class="linha"><button type="button" data-sinc="ligar">Ligar</button><button type="button" class="ghost" data-sinc="drive">Escolher no Drive</button>' +
      '<button type="button" class="ghost" data-sinc="criar">Criar uma planilha nova</button></div>';
  } else {
    h += '<p><b>' + esc(L.nome || 'Planilha') + '</b> · <a href="https://docs.google.com/spreadsheets/d/' + esc(L.arquivo) + '/edit" target="_blank" rel="noopener">abrir</a></p>';
    h += '<p class="suave">' + esc(est.msg || (est.situacao === 'em dia' ? 'Em dia' : est.situacao)) + ' · última leitura ' + quando(est.ultima) + '</p>';
    if (['pausado', 'sem-acesso'].includes(est.situacao)) h += '<div class="linha"><button type="button" data-sinc="' + (est.situacao === 'pausado' ? 'reconectar' : 'drive') + '">' +
      (est.situacao === 'pausado' ? 'Reconectar' : 'Escolher no Drive') + '</button></div>';
    h += '<h3>Abas sincronizadas</h3><ul class="sinc-lista">' + L.abas.map((a) => {
      const r = est.relatorio[a];
      return '<li><b>' + esc(a) + '</b>: ' + esc(r ? r.msg : 'ainda não lida') + (r && r.semId && r.ident ? ' <button type="button" class="ghost mini" data-sinc="criar-id" data-aba="' + esc(a) + '">Criar a coluna ID_ATO</button>' : '') + '</li>';
    }).join('') + '</ul><div class="linha"><button type="button" class="ghost" data-sinc="escolher">Escolher as abas</button></div>';
    if (est.conflitos.length) {
      h += '<h3>Conflitos (venceu a planilha)</h3><ul class="sinc-lista">' + est.conflitos.slice(-30).reverse().map((x, k) => {
        const i = est.conflitos.length - 1 - k;
        return '<li>' + esc(x.numero || 'caso') + ' · ' + esc(NOMES_CAMPOS[x.campo] || x.campo) + ': ficou <b>' + esc(x.planilha || '(vazio)') + '</b>; o seu era <b>' + esc(x.meu || '(vazio)') + '</b> ' +
          '<button type="button" class="ghost mini" data-sinc="meu" data-i="' + i + '">Manter o meu</button><button type="button" class="ghost mini" data-sinc="ok" data-i="' + i + '">OK</button></li>';
      }).join('') + '</ul>';
    }
    const sl = (est.semLinha || []);
    if (sl.length) {
      h += '<h3>Casos sem linha na planilha (' + sl.length + ')</h3><ul class="sinc-lista">' + sl.slice(0, 30).map((r) =>
        '<li>' + esc(numeroDe(r) || 'sem número') + ' <span class="suave">→ ' + esc(abaDoRec(r)) + '</span> <button type="button" class="ghost mini" data-sinc="por" data-rec="' + esc(r.id) + '">Pôr na planilha</button></li>').join('') + '</ul>' +
        '<div class="linha"><button type="button" class="ghost" data-sinc="por-todos">Pôr todos</button></div>';
    }
    h += '<label class="sinc-chk"><input type="checkbox" data-sinc-ajuste="novasSozinho"' + (est.ajustes.novasSozinho ? ' checked' : '') + '> Pôr na planilha, sozinho, os casos novos (uma linha em cima, A MINUTAR)</label>';
    h += '<label class="sinc-chk"><input type="checkbox" data-sinc-ajuste="renovarSozinho"' + (est.ajustes.renovarSozinho ? ' checked' : '') + '> Reconectar ao Google sozinho, no primeiro clique na página (a janela do Google abre e fecha)</label>';
    h += '<div class="linha"><button type="button" data-sinc="agora">Sincronizar agora</button><button type="button" class="ghost" data-sinc="desligar">Desligar</button></div>';
  }
  h += '<p class="sinc-msg' + (est.avisoErro ? ' erro' : '') + '" aria-live="polite">' + esc(est.aviso || '') + '</p>';
  c.innerHTML = h;
}
// o aviso da última ação fica guardado: a janela se redesenha no fim da ação e não pode apagá-lo
function msgJanela(t, erroSim) { est.aviso = t || ''; est.avisoErro = !!erroSim; const p = dlg && dlg.querySelector('.sinc-msg'); if (p) { p.textContent = est.aviso; p.classList.toggle('erro', est.avisoErro); } }

/** As abas de uma planilha e o que o Incognitus achou em cada uma (sem as ocultas e sem o diário):
 *  { nome, abas: [{ titulo, rel, serve, padrao }] }. `padrao`: é uma das quatro abas de trabalho do Graphé. */
async function abasDaPlanilha(arquivo) {
  const meta = await api(SHEETS + arquivo + '?fields=properties.title,sheets.properties(sheetId,title,hidden)');
  const titulos = (meta.sheets || []).map((x) => x.properties).filter((p) => !p.hidden && p.title !== DIARIO).map((p) => p.title);
  const cab = titulos.length ? await api(SHEETS + arquivo + '/values:batchGet?' + titulos.map((t) => 'ranges=' + enc(aspas(t) + '!1:1')).join('&')) : { valueRanges: [] };
  return { nome: (meta.properties || {}).title || '', abas: titulos.map((t, k) => {
    const rel = N.validarContrato((((cab.valueRanges[k] || {}).values || [[]])[0]) || [], N.tipoDaAba(t));
    return { titulo: t, rel, serve: N.abaServe(rel), padrao: ABAS_PADRAO.includes(t) };
  }) };
}
/** Abre a escolha das abas de uma planilha. `marcadas`: as que já estão ligadas (para mudar a escolha); sem elas, vêm
 *  marcadas as quatro do Graphé que a planilha tiver ou, se não é a do Graphé, todas as que servem. */
async function abrirEscolha(arquivo, marcadas) {
  const r = await abasDaPlanilha(arquivo);
  if (!r.abas.some((a) => a.serve)) throw erro('erro', 'Nenhuma aba desta planilha tem a estrutura do Incognitus (colunas PJE/SIMP, STATUS e ID_ATO).');
  const temPadrao = r.abas.some((a) => a.serve && a.padrao);
  for (const a of r.abas) a.marcada = a.serve && (marcadas ? marcadas.includes(a.titulo) : (temPadrao ? a.padrao : true));
  est.escolha = { arquivo, nome: r.nome, abas: r.abas };
}
/** Liga a Mesa às abas escolhidas de uma planilha. Sem `alvo.abas`, abre a escolha das abas e não liga nada ainda. */
async function ligarA(alvo) {
  if (!alvo) return;
  if (!alvo.abas || !alvo.abas.length) return abrirEscolha(alvo.arquivo, null);
  const lig = { arquivo: alvo.arquivo, nome: alvo.nome || '', abas: alvo.abas.slice(), escolhida: true };
  const antes = est.lig;
  est.lig = lig;
  try {
    const meta = await api(SHEETS + lig.arquivo + '?fields=properties.title,sheets.properties(sheetId,title)');
    lig.nome = meta.properties.title;
  } catch (e) { est.lig = antes; throw e; }
  if (!antes || antes.arquivo !== lig.arquivo) { soltarDaPlanilha(lig.arquivo); est.espelho = {}; est.conflitos = []; est.ordem = {}; }
  else soltarAbas(lig.arquivo, antes.abas.filter((a) => !lig.abas.includes(a)));
  est.relatorio = {}; est.versao = null; est.escolha = null;
  salvar();
  await ciclo(true);
}

/** As abas que a pessoa desmarcou: o caso só de lá sai da mesa; o que tem autos aqui fica, sem a ligação. */
function soltarAbas(arquivo, abas) {
  if (!abas.length) return;
  for (const r of Object.values(M().casos())) {
    if (!r.planilha || r.planilha.arquivo !== arquivo || !abas.includes(r.planilha.aba)) continue;
    if (!temAutos(r)) M().remover(r.id); else delete r.planilha;
  }
  const fora = (chave) => abas.includes(chave.slice(0, chave.lastIndexOf('|')));
  for (const k of Object.keys(est.espelho)) if (fora(k)) delete est.espelho[k];
  for (const k of Object.keys(est.ordem)) if (fora(k)) delete est.ordem[k];
  est.conflitos = est.conflitos.filter((x) => !fora(x.chave));
  M().gravar();
}

/** Tira da mesa o que veio de outra planilha (ou de todas, sem `fica`): o caso só de lá sai; o que tem autos aqui fica, sem a ligação. */
function soltarDaPlanilha(fica) {
  for (const r of Object.values(M().casos())) {
    if (!r.planilha || r.planilha.arquivo === fica) continue;
    if (!temAutos(r)) M().remover(r.id); else delete r.planilha;
  }
  M().gravar();
}

async function acao(qual, el) {
  msgJanela('');
  try {
    if (qual === 'ligar') {
      const id = N.idDaPlanilha(dlg.querySelector('#sinc_link').value);
      if (!id) return msgJanela('Cole o link de uma planilha do Google (docs.google.com/spreadsheets/…).', true);
      if (!G.valido()) await G.entrar();
      try { await ligarA({ arquivo: id }); }
      catch (e) {
        if (e.tipo !== 'sem-acesso') throw e;
        msgJanela('Confirme a planilha no seletor do Google (é ele que dá ao Incognitus o acesso a ela).');
        const alvo = await escolherNoDrive(id);
        if (!alvo) return msgJanela('Nada foi ligado: o seletor foi fechado sem escolher a planilha.');
        // o acesso dado no seletor leva alguns segundos para valer na API
        for (let k = 0; ; k++) {
          try { await ligarA(alvo); break; }
          catch (e2) { if (e2.tipo !== 'sem-acesso' || k >= 4) throw e2; await new Promise((r) => setTimeout(r, 2500)); }
        }
      }
    } else if (qual === 'drive') {
      const alvo = await escolherNoDrive(est.lig && est.lig.arquivo);
      if (alvo) await ligarA(Object.assign(alvo, est.lig && est.lig.arquivo === alvo.arquivo ? { abas: est.lig.abas } : {}));
    } else if (qual === 'criar') {
      if (!G.valido()) await G.entrar();
      await ligarA(await criarPlanilha());
    } else if (qual === 'escolher') {
      if (!G.valido()) await G.entrar();
      await abrirEscolha(est.lig.arquivo, est.lig.abas);
      if (!dlg || !dlg.open) abrirJanela();
    } else if (qual === 'confirmar-abas') {
      const E = est.escolha, abas = E ? E.abas.filter((a) => a.serve && a.marcada).map((a) => a.titulo) : [];
      if (!E) return;
      if (!abas.length) return msgJanela('Marque pelo menos uma aba.', true);
      if (!G.valido()) await G.entrar();
      await ligarA({ arquivo: E.arquivo, nome: E.nome, abas });
    } else if (qual === 'cancelar-abas') {
      est.escolha = null;
    } else if (qual === 'reconectar') {
      if (est.renovando) return;
      await G.entrar(); await ciclo(true);
    } else if (qual === 'agora') {
      if (!G.valido()) await G.entrar();
      await ciclo(true);
    } else if (qual === 'desligar') {
      if (!confirm('Desligar a planilha? Ela fica como está; deste navegador saem o espelho e os casos que só existem na planilha.')) return;
      soltarDaPlanilha(null);
      Object.assign(est, { lig: null, espelho: {}, conflitos: [], relatorio: {}, semLinha: [], gids: {}, ordem: {}, ultima: 0, escolha: null });
      M().gravar(); salvar(); situ('desligado'); M().desenhar();
    } else if (qual === 'criar-id') {
      if (!G.valido()) await G.entrar();
      const n = await criarColunaId(el.dataset.aba);
      msgJanela('Coluna ID_ATO criada (' + n + ' linha(s)).'); await ciclo(true);
    } else if (qual === 'meu' || qual === 'ok') {
      const x = est.conflitos[+el.dataset.i];
      if (x && qual === 'meu') { const rec = M().casos()[x.recId]; if (rec) M().porCampo(rec, x.campo, x.campo === 'template' ? { nome: x.meu } : x.meu); }
      est.conflitos.splice(+el.dataset.i, 1); salvar();
    } else if (qual === 'por' || qual === 'por-todos') {
      if (!G.valido()) await G.entrar();
      const lista = qual === 'por' ? (est.semLinha || []).filter((r) => r.id === el.dataset.rec) : (est.semLinha || []);
      const n = await porNaPlanilha(lista);
      msgJanela(n + ' linha(s) nova(s) na planilha.'); await ciclo(true);
    }
  } catch (e) { msgJanela((e && e.message) || String(e), true); console.warn('[planilha]', e); if (!dlg || !dlg.open) situ(est.situacao, (e && e.message) || String(e)); }
  if (dlg && dlg.open) desenharJanela();
  desenharSelo(); desenharFaixa();
}

function abrirJanela() {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'web-caixa sinc-dlg';
    dlg.innerHTML = '<div class="linha"><h2>Planilha</h2><span class="cresce"></span><button type="button" class="ghost mini" data-sinc-fechar="1" aria-label="Fechar">✕</button></div><div class="sinc-corpo"></div>';
    dlg.addEventListener('close', () => { if (est.escolha) { est.escolha = null; } });
    dlg.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-sinc-fechar]')) return dlg.close();
      const b = ev.target.closest('[data-sinc]');
      if (b && !b.disabled) { b.disabled = true; acao(b.dataset.sinc, b).finally(() => { b.disabled = false; }); }
    });
    dlg.addEventListener('change', (ev) => {
      // a escolha das abas fica guardada a cada marca: a janela se redesenha sozinha (a cada leitura) e não pode perdê-la
      const m = ev.target.closest('[data-sinc-aba]');
      if (m && est.escolha) { const x = est.escolha.abas.find((y) => y.titulo === m.value); if (x) x.marcada = m.checked; return; }
      const a = ev.target.closest('[data-sinc-ajuste]');
      if (a) { est.ajustes[a.dataset.sincAjuste] = a.checked; salvar(); if (a.checked) agendar(500); }
    });
    document.body.appendChild(dlg);
  }
  desenharJanela();
  dlg.showModal();
}

// ── a entrada ───────────────────────────────────────────────────────────────────────────────────────────────────────
let iniciado = false;
async function iniciar() {
  if (iniciado || !M()) return;
  iniciado = true;
  await carregar();
  try { est.sessao = (await G.info()).sessao || ''; } catch (e) { est.sessao = ''; }
  const topo = document.querySelector('#fila_secao .topo-direita');
  if (topo) {
    selo = document.createElement('button');
    selo.type = 'button'; selo.className = 'ghost pequeno sinc-selo'; selo.id = 'bt_planilha';
    selo.onclick = () => { if (est.situacao === 'pausado') acao('reconectar'); else abrirJanela(); };
    topo.insertBefore(selo, topo.firstChild);
  }
  const cabeca = document.querySelector('#fila_secao .linha.topo');
  if (cabeca) {
    faixa = document.createElement('div');
    faixa.className = 'sinc-faixa'; faixa.id = 'sinc_faixa'; faixa.hidden = true; faixa.setAttribute('role', 'status');
    faixa.onclick = (ev) => { const b = ev.target.closest('[data-sinc-faixa]'); if (b && !b.disabled) { b.disabled = true; acao(b.dataset.sincFaixa, b).finally(() => { b.disabled = false; }); } };
    cabeca.insertAdjacentElement('afterend', faixa);
    setInterval(desenharFaixa, 60000);
  }
  situ(est.lig ? 'pausado' : 'desligado', est.lig ? 'Clique para reconectar ao Google e voltar a sincronizar.' : '');
  try { M().desenhar(); } catch (e) { /* nada */ }   // a ligação acabou de ser lida da guarda: sem acesso, a Mesa fecha já
  if (est.lig) { try { G.cliente().catch(() => {}); } catch (e) { /* nada */ } }
  // 13/12/2026: o acesso do Google dura cerca de 1 hora e renová-lo pede um gesto da pessoa. Em vez de esperar que ela veja
  // o selo "reconectar" (e a Mesa ficar velha sem ninguém notar), o primeiro clique na página, em qualquer lugar, renova.
  document.addEventListener('click', (ev) => {
    if (!est.lig || !est.ajustes.renovarSozinho || G.valido() || est.renovando || Date.now() - (est.tentouEm || 0) < 600000) return;
    if (ev.target && ev.target.closest && ev.target.closest('.sinc-selo, .sinc-dlg, .sinc-faixa')) return;
    est.renovando = true; est.tentouEm = Date.now();
    G.entrar().then(() => ciclo(true)).catch(() => situ('pausado', 'Clique em Reconectar para voltar a sincronizar.')).finally(() => { est.renovando = false; });
  }, true);
  let ultimo = 0;
  const mexeu = () => { const t = Date.now(); if (t - ultimo > 5000) { ultimo = t; const parado = t - est.mexeuEm > 300000; est.mexeuEm = t; if (parado && est.lig) agendar(500); } };
  ['mousemove', 'keydown', 'click'].forEach((e) => document.addEventListener(e, mexeu, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && est.lig) agendar(500); });
}

window.SkiaSinc = {
  iniciar,
  /** a mesa mudou um campo (que não veio da planilha): sincroniza logo */
  mudou() { if (!est.lig) return; est.local = true; if (G.valido()) agendar(1500); },
  ligada: () => !!est.lig,
  aba: (rec) => (rec && rec.planilha && rec.planilha.aba) || '',
  /** as abas ligadas e o link de cada uma (12/12/2026, as guias da Mesa: "abrir na planilha") */
  abas: () => (est.lig ? est.lig.abas.slice() : []),
  /** a guia da Mesa em que as linhas de uma aba aparecem, e se alguma aba ligada cai numa guia (13/12/2026) */
  guiaDaAba: (aba) => N.guiaDaAba(aba),
  temGuia: (guia) => !!est.lig && est.lig.abas.some((a) => N.guiaDaAba(a) === guia),
  linkDaAba: (guia) => {
    if (!est.lig) return '';
    const a = est.lig.abas.includes(guia) ? guia : est.lig.abas.find((x) => N.guiaDaAba(x) === guia);
    return a && est.gids[a] != null ? 'https://docs.google.com/spreadsheets/d/' + est.lig.arquivo + '/edit#gid=' + est.gids[a] : '';
  },
  /** a posição do caso na planilha, na última leitura (null: sem linha) — a Mesa mostra as linhas nessa ordem */
  ordem: (rec) => { const n = ligadoAquiSeguro(rec) ? est.ordem[rec.planilha.aba + '|' + rec.planilha.idAto] : null; return n == null ? null : n; },
  /** a Mesa mostra a planilha de agora? */
  emDia: () => !!est.lig && !PARADA.includes(est.situacao),
  /** com a planilha ligada, a Mesa só mostra os casos quando isto é true (leitura boa nesta visita e acesso valendo) */
  temAcesso,
  abrirEscolha: () => acao('escolher'),
  situacao: () => est.situacao,
  _est: est, _ciclo: ciclo, _porNaPlanilha: porNaPlanilha, _ligarA: ligarA, _acao: acao, _abasDaPlanilha: abasDaPlanilha,   // para os testes (testes/sinc/transporte.test.cjs)
};
})();
