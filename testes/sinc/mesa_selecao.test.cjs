// node testes/sinc/mesa_selecao.test.cjs — prova dos checkboxes das linhas da Mesa (locais e só da planilha),
// do "Marcar todas" (data-marcar-todos) e da habilitação dos botões da barra de ações. Dados 100% fictícios.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

const RAIZ = path.join(__dirname, '../..');
const srcApp = fs.readFileSync(path.join(RAIZ, 'modulo/app.js'), 'utf8');
const srcAuto = fs.readFileSync(path.join(RAIZ, 'modulo/minuta_modelo.js'), 'utf8');

// Corta o bloco final de boot (iniciar) do app.js e o ligarAuto() do minuta_modelo.js para testar a lógica pura no vm
const corteBoot = srcApp.indexOf('\nasync function iniciar(');
assert.ok(corteBoot > 0, 'achou iniciar() em modulo/app.js');
const corteAuto = srcAuto.indexOf('\n(function ligarAuto(');
assert.ok(corteAuto > 0, 'achou ligarAuto() em modulo/minuta_modelo.js');

function criarAmbiente() {
  const els = {};
  const mkEl = (id) => {
    const el = {
      id, hidden: false, disabled: false, textContent: '', value: '', checked: false, indeterminate: false,
      dataset: {}, style: {},
      classList: {
        _s: new Set(),
        toggle(c, v) { if (v === undefined) v = !this._s.has(c); v ? this._s.add(c) : this._s.delete(c); },
        add(c) { this._s.add(c); },
        remove(c) { this._s.delete(c); },
        contains(c) { return this._s.has(c); },
      },
      _html: '',
      get innerHTML() { return this._html; },
      set innerHTML(h) {
        this._html = String(h || '');
        this._parsed = parseCaixas(this._html);
      },
      _parsed: { todos: null, caixas: [] },
      contains: () => false,
      querySelector(sel) {
        if (sel === '[data-marcar-todos]') return this._parsed.todos;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '[data-marcar]') return this._parsed.caixas;
        return [];
      },
    };
    return el;
  };
  function parseCaixas(html) {
    let todos = null;
    const mTodos = html.match(/<input\b[^>]*\bdata-marcar-todos="1"[^>]*>/);
    if (mTodos) todos = { checked: /\bchecked\b/.test(mTodos[0]), indeterminate: false, dataset: { marcarTodos: '1' } };
    const caixas = [...html.matchAll(/<input\b[^>]*\bdata-marcar="([^"]+)"[^>]*>/g)].map((m) => ({
      checked: /\bchecked\b/.test(m[0]),
      dataset: { marcar: m[1] },
    }));
    return { todos, caixas };
  }
  const getEl = (id) => (els[id] || (els[id] = mkEl(id)));

  let dialogRetorno = null;
  const expandidos = {};
  const ctx = {
    console, Math, Date, JSON, Set, Map, Promise, Error, RegExp, Object, Array, String, Number, Boolean,
    parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
    setTimeout: () => 1, clearTimeout: () => {},
    crypto: { randomUUID: (() => { let n = 0; return () => 'uuid-ficticio-' + (++n); })() },
    location: { href: 'https://consciencia.eco.br/incognitus/webapp/' },
    SkiaIas: {
      PROVEDORES: { anthropic: { padrao: 'claude-opus-4-6', modelos: [['claude-opus-4-6', 'Claude Opus 4.6']], esforcos: ['low', 'high'], esforcoPadrao: 'high', da: 'da Anthropic' }, local: { contexto: 32768, modelos: [] } },
      ESFORCOS: { low: 'Baixo', medium: 'Médio', high: 'Alto' },
      normalizar: (e) => ({ provedor: e.provedor || 'anthropic', modelo: e.modelo || 'claude-opus-4-6', esforco: e.esforco || 'high' }),
      nomeDoModelo: (_p, m) => m || 'Claude Opus 4.6',
    },
    document: {
      activeElement: null,
      getElementById: getEl,
      documentElement: { classList: { contains: (c) => c === 'web' } },
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    window: {
      addEventListener: () => {},
      __TAURI__: {
        core: {
          invoke: async (cmd, args) => {
            if (cmd.endsWith('expandir_caminhos')) return (args.caminhos || []).flatMap((c) => expandidos[c] || [c]);
            return null;
          },
        },
        dialog: {
          message: async () => {},
          open: async () => dialogRetorno,
        },
      },
    },
  };
  ctx.window.window = ctx.window;
  ctx.window.document = ctx.document;
  ctx.window.SkiaSinc = {
    ligada: () => true,
    temAcesso: () => true,
    situacao: () => 'em dia',
    arquivo: () => 'planilha-ficticia',
    abas: () => ['JUDICIAL', 'EXTRA', 'OFICIOS', 'ATAS_E_ATENDIMENTOS'],
    temGuia: (g) => ['JUDICIAL', 'EXTRA', 'OFICIOS', 'ATAS_E_ATENDIMENTOS'].includes(g),
    guiaDaAba: (a) => a,
    linkDaAba: (a) => 'https://docs.google.com/spreadsheets/d/planilha-ficticia/edit#gid=' + a,
    ordem: (rec) => (rec && rec.planilha && rec.planilha.ordem != null ? rec.planilha.ordem : null),
    mudou: () => {},
  };

  vm.createContext(ctx);
  vm.runInContext(srcApp.slice(0, corteBoot) + '\n' + srcAuto.slice(0, corteAuto) + `
    globalThis.__teste = {
      estado, mesa, desenhar, desenharAcoes, marcadosDaMesa, alvosDaAcao, autoAlvos,
      chaveMarcar, adicionar, garantirRec, passarAutos, linhaDaPlanilha, linhaDoOficio, linhaDoAtendimento,
      irParaGuia, SkiaMesa: window.SkiaMesa,
      clicarTodos(marcar) {
        for (const x of document.getElementById('fila').querySelectorAll('[data-marcar]')) {
          const k = chaveMarcar(x.dataset.marcar);
          marcar ? estado.marcados.add(k) : estado.marcados.delete(k);
        }
        desenhar();
      },
      clicarLinha(valor, marcar) {
        const k = chaveMarcar(valor);
        marcar ? estado.marcados.add(k) : estado.marcados.delete(k);
        desenhar();
      },
    };
  `, ctx);
  return { T: ctx.__teste, els, getEl, setDialog: (v) => { dialogRetorno = v; }, window: ctx.window };
}

let ok = 0;
async function t(nome, fn) {
  await fn();
  ok++;
}

(async () => {
  await t('linhas só da planilha em EXTRA têm checkbox individual, "Marcar todas" funciona (checked/indeterminate) e barra de ações habilita', async () => {
    const { T, getEl } = criarAmbiente();
    T.estado.worker = { pedir: async () => ({}) };
    T.estado.ajustes.guia = 'EXTRA';

    const r1 = T.SkiaMesa.criar(
      { pje: '007546-005/2026', requerido: 'A APURAR', status: '🔧CORRIGIR/REFAZER | PCA', autor: 'ANNY', prazo: '2026-03-10', linkMinuta: 'https://docs.google.com/document/d/doc1/edit' },
      { arquivo: 'planilha-ficticia', aba: 'EXTRA', idAto: 'ato-1', ordem: 1 }
    );
    const r2 = T.SkiaMesa.criar(
      { pje: '007549-005/2026', requerido: 'A APURAR', status: 'A MINUTAR', autor: '', prazo: '2026-03-10' },
      { arquivo: 'planilha-ficticia', aba: 'EXTRA', idAto: 'ato-2', ordem: 2 }
    );
    const r3 = T.SkiaMesa.criar(
      { pje: '007915-001/2024', requerido: 'CONSTRUTORA FICTÍCIA', status: 'PARA PROMOTOR CORRIGIR', autor: 'CLAUDIO', prazo: '2026-03-10', linkMinuta: 'https://docs.google.com/document/d/doc3/edit' },
      { arquivo: 'planilha-ficticia', aba: 'EXTRA', idAto: 'ato-3', ordem: 3 }
    );

    T.desenhar();
    const fila = getEl('fila');
    const caixas0 = fila.querySelectorAll('[data-marcar]');
    assert.equal(caixas0.length, 3, 'as 3 linhas só da planilha renderizam checkbox data-marcar');
    assert.deepEqual(caixas0.map((c) => c.dataset.marcar), ['rec:' + r1.id, 'rec:' + r2.id, 'rec:' + r3.id]);
    assert.equal(fila.querySelector('[data-marcar-todos]').checked, false);
    assert.equal(fila.querySelector('[data-marcar-todos]').indeterminate, false);
    assert.equal(getEl('sel_n').textContent, 'Marque as linhas e aplique:');
    assert.equal(getEl('bt_rodar').disabled, true);

    // 1) Selecionar apenas 01 linha (com linkMinuta → Refazer, Minuta pelo modelo, Corrigir e Anonimizar habilitados)
    T.clicarLinha('rec:' + r1.id, true);
    assert.equal(fila.querySelector('[data-marcar-todos]').checked, false);
    assert.equal(fila.querySelector('[data-marcar-todos]').indeterminate, true, 'cabeçalho fica indeterminate com 1 de 3 marcada');
    assert.equal(fila.querySelectorAll('[data-marcar]')[0].checked, true);
    assert.equal(fila.querySelectorAll('[data-marcar]')[1].checked, false);
    assert.equal(getEl('sel_n').textContent, '1 linha marcada');
    assert.equal(getEl('bt_rodar').disabled, false, 'Anonimizar habilita para 1 linha da planilha');
    assert.equal(getEl('bt_rodar').textContent, 'Anonimizar (1)');
    assert.equal(getEl('ac_gerar').disabled, true, 'já tem linkMinuta → Gerar fica desabilitado');
    assert.equal(getEl('ac_refazer').disabled, false, 'já tem linkMinuta → Refazer habilita');
    assert.equal(getEl('ac_corrigir').disabled, false, 'Corrigir (PCA) habilita para 1 caso');
    assert.equal(getEl('ac_auto').disabled, false, 'Minuta pelo modelo habilita para 1 caso');
    assert.equal(getEl('ac_reid').disabled, true, 'Desanonimizar exige mapa local');

    // Trocar seleção para 01 linha SEM minuta (A MINUTAR → Gerar habilita, Refazer desabilita)
    T.clicarLinha('rec:' + r1.id, false);
    T.clicarLinha('rec:' + r2.id, true);
    assert.equal(getEl('sel_n').textContent, '1 linha marcada');
    assert.equal(getEl('ac_gerar').disabled, false, 'sem minuta → Gerar habilita');
    assert.equal(getEl('ac_refazer').disabled, true, 'sem minuta → Refazer fica desabilitado');
    assert.equal(getEl('ac_corrigir').disabled, false);
    assert.equal(getEl('ac_auto').disabled, false);

    // 2) Clicar em "Marcar todas" (data-marcar-todos) → marca todas as 3 linhas e mantém cabeçalho checked
    T.clicarTodos(true);
    assert.equal(fila.querySelector('[data-marcar-todos]').checked, true, 'cabeçalho permanece marcado');
    assert.equal(fila.querySelector('[data-marcar-todos]').indeterminate, false);
    assert.ok(fila.querySelectorAll('[data-marcar]').every((c) => c.checked), 'todas as linhas marcadas');
    assert.equal(getEl('sel_n').textContent, '3 linhas marcadas');
    assert.equal(getEl('bt_rodar').disabled, false);
    assert.equal(getEl('bt_rodar').textContent, 'Anonimizar (3)');
    assert.equal(getEl('ac_auto').disabled, true, 'Minuta pelo modelo só vale para 1 caso');

    // 3) Desmarcar todas pelo cabeçalho
    T.clicarTodos(false);
    assert.equal(fila.querySelector('[data-marcar-todos]').checked, false);
    assert.equal(fila.querySelector('[data-marcar-todos]').indeterminate, false);
    assert.ok(fila.querySelectorAll('[data-marcar]').every((c) => !c.checked), 'todas desmarcadas');
    assert.equal(getEl('sel_n').textContent, 'Marque as linhas e aplique:');
  });

  await t('guias de leitura (OFICIOS e ATAS_E_ATENDIMENTOS) continuam sem checkbox; transição de autos transfere a marcação e preserva linkMinuta', async () => {
    const { T, getEl } = criarAmbiente();
    T.estado.worker = { pedir: async () => ({}) };
    T.estado.ajustes.guia = 'EXTRA';

    const rec = T.SkiaMesa.criar(
      { pje: '007546-005/2026', requerido: 'A APURAR', status: '🔧CORRIGIR/REFAZER | PCA', autor: 'ANNY', linkMinuta: 'https://docs.google.com/document/d/doc1/edit' },
      { arquivo: 'planilha-ficticia', aba: 'EXTRA', idAto: 'ato-1', ordem: 1 }
    );
    T.SkiaMesa.criar(
      { pje: '12', ano: '2026', status: 'AGUARDANDO', destinatario: 'Prefeitura Fictícia', assunto: 'Requisição' },
      { arquivo: 'planilha-ficticia', aba: 'OFICIOS', idAto: 'ofi-1', ordem: 1 }
    );

    // Guia OFICIOS não tem checkbox
    T.irParaGuia('OFICIOS');
    assert.equal(getEl('fila').querySelector('[data-marcar-todos]'), null);
    assert.equal(getEl('fila').querySelectorAll('[data-marcar]').length, 0);

    // Volta para EXTRA, marca a linha da planilha e adiciona autos para ela
    T.irParaGuia('EXTRA');
    T.clicarLinha('rec:' + rec.id, true);
    assert.ok(T.estado.marcados.has('rec:' + rec.id));

    const criados = await T.adicionar(['/Arquivos/autos_007546-005_2026.pdf'], rec.id);
    assert.equal(criados.length, 1);
    assert.ok(!T.estado.marcados.has('rec:' + rec.id), 'tirou a chave rec: ao entrar o arquivo do caso');
    assert.ok(T.estado.marcados.has(criados[0].id), 'transferiu a marcação para o item da fila');

    // Simula fim da anonimização: caso fica pronto com mapa e preserva linkMinuta na linha e Refazer habilitado
    const it = criados[0];
    it.etapa = 'pronto';
    it.saida = { pdf: '/Saida/autos_anon.pdf', mapa: '/Saida/priv/autos — MAPA.json' };
    T.estado.autosAnon[it.saida.mapa] = 'texto anonimizado fictício';
    T.desenhar();

    assert.equal(rec.local.mapa, it.saida.mapa, 'autos entraram no registro da planilha');
    assert.match(getEl('fila').innerHTML, /https:\/\/docs\.google\.com\/document\/d\/doc1\/edit/, 'linkMinuta do Google Docs continua acessível na linha');
    assert.equal(getEl('sel_n').textContent, '1 linha marcada');
    assert.equal(getEl('ac_reid').disabled, false, 'com mapa local, Desanonimizar habilita');
    assert.equal(getEl('ac_refazer').disabled, false, 'com linkMinuta da planilha, Refazer habilita');
    assert.equal(getEl('ac_gerar').disabled, true, 'com linkMinuta da planilha, Gerar fica desabilitado');
  });

  console.log('mesa_selecao: ' + ok + ' testes passaram');
})();
