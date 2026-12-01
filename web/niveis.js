// Incognitus web — os três níveis de anonimização e a revisão profunda pelo Qwen do servidor (01/12/2026, pedido do usuário:
// "A gente poderia ter 3 níveis de anonimização. Anonimização leve, anonimização rigorosa e anonimização profunda. Ou
// seja, a utilização do Queen seria essa profunda").
//
//   Leve      = as regras (a antiga anonimização simples).
//   Rigorosa  = as regras + o contexto (município, cargo, empresa, autoridades…) + o modelo de linguagem do navegador.
//   Profunda  = tudo isso + a revisão do Qwen do servidor, que responde a três perguntas sobre o texto JÁ anonimizado:
//     1. o que ainda permite identificar alguém?            → vira token, sempre (depois da validação local);
//     2. o que foi tokenizado sem ser pessoa?               → o token sai só com dupla confirmação (duas passadas do
//                                                             Qwen, com instruções diferentes) ou com o contexto local
//                                                             confirmando todas as ocorrências; na dúvida, fica;
//     3. o que foi tokenizado e atrapalha a análise?        → o token ganha um atributo de lista fechada e genérica
//                                                             ("agente político municipal", "filho de «X»"); nunca sai.
//   As decisões vão, com o valor real, para a lista CONFIRA (pasta privada), em linhas JSON: dados para o classificador.
//
// Este arquivo é só da web: app.js continua igual ao do aplicativo (o Qwen do servidor não entra no aplicativo). Ele
// troca a chave simples/profunda e a opção "rigorosa" pelo seletor de três níveis e embrulha desenharModo, gravarCaso,
// repassarCaso e testeDePontaAPonta (funções globais do app.js).
//
// INVARIANTE: ao Qwen vai só o texto anonimizado, conferido de novo pelo porteiro; o mapa nunca vai. As decisões que
// dependem do valor real (o cargo, a lista conhecida) são tomadas aqui, no navegador.
(function () {
'use strict';

const NIVEIS = {
  leve: { rotulo: 'Leve', modo: 'simples', rigoroso: false },
  rigorosa: { rotulo: 'Rigorosa', modo: 'profundo', rigoroso: true },
  profunda: { rotulo: 'Profunda', modo: 'profundo', rigoroso: true },
};
// os ajustes antigos: a "simples" vira a leve; o resto (a profunda, que era o padrão), a rigorosa
const nivelAtual = () => (NIVEIS[estado.ajustes.nivel] ? estado.ajustes.nivel : (estado.ajustes.modo === 'simples' ? 'leve' : 'rigorosa'));
const profundaLigada = () => (estado.e2e ? !!estado.e2eProfunda : nivelAtual() === 'profunda');

/** O nível manda no modo (contexto) e na leitura rigorosa, que o app.js lê. */
function aplicarNivel() {
  const N = NIVEIS[nivelAtual()];   // o nível só é gravado quando quem usa escolhe (escolherNivel)
  if (!estado.e2e) { estado.ajustes.modo = N.modo; estado.ajustes.rigoroso = N.rigoroso; }
  const r = $('op_rigoroso'); if (r) r.checked = !!estado.ajustes.rigoroso;
}
function desenharNivel() {
  const n = nivelAtual();
  document.querySelectorAll('#nivel_anon [data-nivel]').forEach((b) => {
    const sim = b.dataset.nivel === n;
    b.setAttribute('aria-checked', String(sim)); b.classList.toggle('ligado', sim); b.tabIndex = sim ? 0 : -1;
  });
}
const msgNivel = (t, fica) => {
  const el = $('nivel_msg'); if (!el) return;
  el.textContent = t || ''; clearTimeout(msgNivel.t);
  if (t && !fica) msgNivel.t = setTimeout(() => { el.textContent = ''; }, 6000);
};
async function escolherNivel(n) {
  if (!NIVEIS[n]) return;
  if (estado.rodando) { msgNivel('Espere a anonimização em curso terminar.'); return; }
  estado.ajustes.nivel = n;
  aplicarNivel(); desenharModoOriginal(); desenharNivel();
  await gravarAjustes();
  if (n === 'leve') { msgNivel(''); return; }
  // o modelo do navegador (110 MB, só na primeira vez) já começa a baixar
  try { await baixarModelo((t) => msgNivel(t, true)); msgNivel('Modelo pronto.'); }
  catch (e) { msgNivel('Não consegui baixar o modelo: ' + ((e && e.message) || e), true); }
}

// ── os embrulhos das funções do app.js ─────────────────────────────────────────────────────────────────────────
const desenharModoOriginal = desenharModo;
desenharModo = function () { aplicarNivel(); desenharModoOriginal(); desenharNivel(); };

let grupoAtual = null;
const gravarCasoOriginal = gravarCaso;
gravarCaso = async function (g, nomesUsados) {
  grupoAtual = g;
  try { return await gravarCasoOriginal(g, nomesUsados); }
  finally {
    if (grupoAtual === g) grupoAtual = null;
    // a palavra do aviso acompanha o nome novo do nível
    for (const i of g.itens || []) i.avisos = (i.avisos || []).map((a) => a.replace(/^anonimização simples:/, 'anonimização leve:'));
  }
};

const repassarCasoOriginal = repassarCaso;
repassarCaso = async function (r) {
  const rep = await repassarCasoOriginal(r);
  const g = grupoAtual;
  if (g && profundaLigada()) await revisaoProfunda(r, g);
  return rep;
};

const testeOriginal = testeDePontaAPonta;
testeDePontaAPonta = function (p) { estado.e2eProfunda = !!(p && p.profunda); return testeOriginal(p); };

// ── a revisão profunda ─────────────────────────────────────────────────────────────────────────────────────────
const TAM_TRECHO = 12000;          // caracteres por pedido (≈ 4.300 tokens): cabe folgado nos 32 mil do Qwen do servidor
const MAX_TRECHOS = 150;           // ≈ 1,8 milhão de caracteres; acima disso, o resto fica só com a rigorosa (aviso)
const SAIDA_A = 2500, SAIDA_B = 300;
const PESSOAS = new Set(['AUTOR', 'REU', 'VITIMA', 'TESTEMUNHA', 'TEST', 'PES', 'PRENOME']);
const DESFAZIVEIS = new Set(['PES', 'PRENOME', 'ALCUNHA', 'APELIDO']);   // pergunta 2: nunca réu, vítima, contexto ou autoridade
const CATEGORIAS_EXCESSO = new Set(['lei', 'logradouro', 'instituicao', 'figura_historica', 'palavra_comum']);
const TIPO_Q1 = { pessoa: 'PES', apelido: 'APELIDO', empresa: 'EMPRESA', fazenda: 'FAZENDA', municipio: 'MUNICIPIO', endereco: 'END', outro: 'DADO' };
const PARENTESCOS = new Set(('pai mãe filho filha irmão irmã cônjuge esposo esposa marido companheiro companheira avô avó neto neta tio tia ' +
  'sobrinho sobrinha primo prima sogro sogra genro nora cunhado cunhada padrasto madrasta enteado enteada namorado namorada').split(' '));
const PAPEIS_PROC = new Set(('investigado investigada réu ré vítima testemunha declarante informante noticiante autor autora requerente requerido ' +
  'requerida representante legal').split(' '));

/** A classe genérica de um cargo (o valor real do «CARGO_NN» fica aqui; vai à IA só a classe). Sem classe: nada. */
function classeDoCargo(c) {
  const k = Contexto.chave(c);
  if (!k) return '';
  if (/\b(PREFEIT[OA]|VICE PREFEIT[OA]|VEREADOR[A]?|SECRETARI[OA] MUNICIPAL|PRESIDENTE DA CAMARA)\b/.test(k)) return 'agente político municipal';
  if (/\b(GOVERNADOR[A]?|VICE GOVERNADOR[A]?|DEPUTAD[OA] ESTADUAL|SECRETARI[OA] DE ESTADO|SECRETARI[OA] ESTADUAL)\b/.test(k)) return 'agente político estadual';
  if (/\b(PRESIDENTE DA REPUBLICA|SENADOR[A]?|DEPUTAD[OA] FEDERAL|MINISTR[OA] DE ESTADO)\b/.test(k)) return 'agente político federal';
  if (/\b(JUIZ[A]?|MAGISTRAD[OA]|DESEMBARGADOR[A]?|PROMOTOR[A]?|PROCURADOR[A]? DE JUSTICA|DEFENSOR[A]? PUBLIC[OA]|PROCURADOR[A]? DA REPUBLICA)\b/.test(k)) return 'membro do sistema de justiça';
  if (/\b(DELEGAD[OA]|POLICIA[LS]?|INVESTIGADOR[A]?|ESCRIVA[OE]|ESCRIVAO|AGENTE PENITENCIARIO|GUARDA MUNICIPAL|SOLDADO|CABO|SARGENTO|SUBTENENTE|TENENTE|CAPITAO|MAJOR|CORONEL|BOMBEIRO)\b/.test(k)) return 'autoridade ou agente policial';
  if (/\b(TABELIA[OE]|TABELIAO|NOTARI[OA]|REGISTRADOR[A]?|OFICIAL DE REGISTRO|OFICIAL DO CARTORIO|CARTORARI[OA])\b/.test(k)) return 'delegatário de serviço público';
  if (/\b(SECRETARI[OA]|DEPUTAD[OA])\b/.test(k)) return 'agente político';
  if (/\b(SERVIDOR[A]?|FUNCIONARI[OA] PUBLIC[OA]|ASSESSOR[A]?|DIRETOR[A]?|COORDENADOR[A]?|FISCAL|AGENTE DE SAUDE|AGENTE COMUNITARI[OA]|ENFERMEIR[OA]|PROFESSOR[A]?|TECNIC[OA] (?:ADMINISTRATIV|DE ENFERMAGEM)|CONSELHEIR[OA] TUTELAR|PROCURADOR[A]? DO MUNICIPIO|CONTROLADOR[A]?|TESOUREIR[OA]|PREGOEIR[OA])\b/.test(k)) return 'servidor ou agente público';
  return '';
}

// o porteiro compila o mapa uma vez por objeto (cache): cada uso depois de mudar o mapa leva uma cópia nova
const copiaDoMapa = (m) => Object.assign({}, m, { tokens: Object.assign({}, m.tokens) });
const ESPERA = () => new Promise((res) => setTimeout(res));
const umaLinha = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const NAO_E_DADO = /^(lei|decreto|c[óo]digo|constitui|s[úu]mula|resolu|portaria|provimento|tribunal|supremo|superior|minist[ée]rio|poder|estado|uni[ãa]o|munic[ií]pio de|delegacia|pol[ií]cia|vara|comarca|promotoria|defensoria|procuradoria|secretaria|prefeitura|c[âa]mara|ju[ií]z|ju[ií]za|desembargador|ministr[oa]|relator|rel\.|min\.|des\.|art\.|artigo|inciso|par[áa]grafo)(?![a-zà-ÿ])/i;
const TEM_MAIUSCULA = /[A-ZÀ-Þ]/;

/** As páginas do caso em trechos de até TAM_TRECHO caracteres, com o documento e a página marcados. */
function trechosDoCaso(r) {
  const out = [];
  let atual = '';
  const fecha = () => { if (atual.trim()) out.push(atual); atual = ''; };
  for (const [k, d] of (r.documentos || []).entries()) {
    for (let p = 0; p < d.paginas.length; p++) {
      const pag = String(d.paginas[p] || '').trim();
      if (!pag) continue;
      const cab = '— documento ' + (k + 1) + ', página ' + (p + 1) + ' —\n';
      for (let i = 0; i < pag.length; i += TAM_TRECHO - 200) {
        const bloco = cab + pag.slice(i, i + TAM_TRECHO - 200) + '\n\n';
        if (atual.length + bloco.length > TAM_TRECHO) fecha();
        atual += bloco;
      }
    }
  }
  fecha();
  return out;
}

/** O Qwen do servidor, sem diálogo: o porteiro troca no pedido o que ainda estiver em claro (não deveria haver nada). */
async function perguntarQwen(sistema, usuario, saida, mapaObj) {
  const P = SkiaIas.PROVEDORES.local, v = String(estado.ajustes.autoIa || '');
  const ia = SkiaIas.normalizar({ provedor: 'local', modelo: v.startsWith('local|') ? v.slice(6) : P.padrao, esforco: '' });
  ia.endereco = ''; ia.contexto = +estado.ajustes.localContexto || P.contexto; ia.api = SkiaIas.apiLocal('');
  const corpo = { model: ia.modelo, max_tokens: saida, temperature: 0.1, system: sistema, messages: [{ role: 'user', content: [{ type: 'text', text: usuario }] }] };
  const rep = Porteiro.tarjarPedido(corpo, mapaSemClaros(copiaDoMapa(mapaObj)));
  const r = await invoke('ia_enviar', { corpo: JSON.stringify(SkiaIas.para('local', corpo, ia)), cabecalhos: {}, provedor: 'local', endereco: '' });
  return { json: jsonDaResposta(textoDaResposta(SkiaIas.de('local', r.json))), modelo: ia.modelo, tarjados: rep.total };
}
// erro de leitura do JSON: tenta de novo e, se insistir, pula o trecho; erro de conexão: a revisão para
const ehErroDeJson = (e) => e instanceof SyntaxError || /JSON/.test(String((e && e.message) || ''));
async function comUmaTentativaAMais(fn) {
  try { return await fn(); } catch (e) { await new Promise((res) => setTimeout(res, 1500)); return fn(); }
}

const SISTEMA_A = [
  'Você revisa autos de processo já pseudonimizados. O texto entre « e » é um marcador que já substitui um dado real',
  '(por exemplo «Sócrates», «REU_01», «CARGO_01», «MUNICIPIO_01»): trate-o como protegido. Responda só com um objeto JSON, sem comentário.',
  '',
  'TAREFA 1 (vazamentos). Liste o que, fora dos marcadores, ainda permite identificar uma pessoa real deste caso: nome ou sobrenome de',
  'pessoa natural, apelido, nome de empresa ou de estabelecimento, de fazenda ou sítio, de município ou distrito, endereço (rua com',
  'número, bairro). Copie o trecho exatamente como está no texto, só o nome, sem o que vem em volta. Não liste nome de lei, de tribunal,',
  'de órgão público, de ministro, desembargador ou relator de julgado citado, de autor de doutrina, de santo ou de personagem histórico,',
  'nem datas, valores, números de artigo ou palavras comuns.',
  '',
  'TAREFA 2 (excessos). Liste os marcadores que, pelo contexto, NÃO substituem uma pessoa natural deste caso, e sim o nome de uma lei',
  '("Lei «X»"), de um logradouro ("Rua «X»"), de uma instituição pública ("Escola Estadual «X»"), de uma figura histórica ou uma palavra',
  'comum. Só quando o contexto deixa isso claro.',
  '',
  'TAREFA 3 (papéis). Para cada marcador de pessoa cujo papel o texto deixa claro, diga: o cargo ou a função pública que a pessoa exerce',
  '(se o cargo estiver num marcador, copie o marcador, como «CARGO_01»); o parentesco com outra pessoa marcada (por exemplo "filho" de',
  '«X»); e o papel no processo (investigado, vítima, testemunha, declarante, informante, noticiante, autor, requerido). Deixe vazio o que',
  'o texto não disser. "confianca" vai de 0 a 1.',
  '',
  'Formato exato:',
  '{"vazamentos":[{"trecho":"","tipo":"pessoa|apelido|empresa|fazenda|municipio|endereco|outro"}],',
  ' "excessos":[{"marcador":"«»","categoria":"lei|logradouro|instituicao|figura_historica|palavra_comum","motivo":""}],',
  ' "papeis":[{"marcador":"«»","cargo":"","parente_de":"","parentesco":"","papel_processual":"","confianca":0}]}',
  'Use listas vazias quando não houver nada.',
].join('\n');

const sistemaB = (m) => [
  'Você confere um marcador em autos de processo pseudonimizados. O marcador ' + m + ' substitui um dado real. Pelos trechos abaixo,',
  'decida se ' + m + ' é o nome de uma pessoa natural envolvida no caso (parte, testemunha, parente, servidor…) ou outra coisa (nome de',
  'lei, de rua, de instituição pública, de figura histórica, palavra comum). Responda "pessoa_natural": false só se em TODOS os trechos',
  'ficar claro que não é pessoa do caso. Responda só com JSON, sem comentário:',
  '{"pessoa_natural": true, "categoria": "pessoa|lei|logradouro|instituicao|figura_historica|palavra_comum", "confianca": 0}',
].join('\n');

// a confirmação local da pergunta 2: TODAS as ocorrências vêm logo depois de "Lei", "Rua", "Escola Estadual"…
const ANTES_NAO_PESSOA = /(?:^|[^A-Za-zÀ-ÿ])(?:lei|rua|avenida|av\.|travessa|alameda|rodovia|estrada|pra[çc]a|escola|col[ée]gio|creche|hospital|edif[ií]cio|ponte|bairro|vila|jardim|residencial|loteamento|instituto|funda[çc][ãa]o|programa|opera[çc][ãa]o|projeto|pr[êe]mio|est[áa]dio|gin[áa]sio|aeroporto)(?:\s+(?:n[º°o.]?\s*[\d.\/-]+|estadual|municipal|federal|dr\.?|doutor[a]?|professor[a]?|prof\.?|presidente|governador|senador|deputad[oa]|prefeito|vereador|padre|dom|santa|santo|s[ãa]o|marechal|general|coronel|d[aeo]s?|[,(])\s*)*\s*$/i;

// o veto local da pergunta 2: uma ocorrência com cara de pessoa ("o senhor «X» disse", "«X», brasileiro") segura o token
const ANTES_PESSOA = /(?:^|[^A-Za-zÀ-ÿ])(?:sr\.?|sra\.?|senhor[a]?|dona|seu|dr\.?|dra\.?|v[ií]tima|testemunha|declarante|depoente|informante|investigad[oa]|indiciad[oa]|acusad[oa]|denunciad[oa]|r[ée]u|r[ée]|autor[a]?|requerente|requerid[oa]|genitor[a]?|m[ãa]e|pai|filh[oa]|irm[ãa]o?|esposa|marido|companheir[oa]|namorad[oa]|vizinh[oa]|ti[oa]|av[óô]|prim[oa]|amig[oa]|propriet[aá]ri[oa]|nome)[\s.,:]*(?:d[aeo]s?\s+|[oa]\s+)?$/i;
const DEPOIS_PESSOA = /^\s*,?\s*(?:brasileir[oa]|solteir[oa]|casad[oa]|portador[a]?|inscrit[oa]|CPF|RG\b|nascid[oa]|residente|domiciliad[oa]|filh[oa]\s+de|vulgo|disse|declarou|afirmou|relatou|narrou|informou|contou|negou|confessou|compareceu|foi\s+ouvid[oa])/i;
const comCaraDePessoa = (o) => ANTES_PESSOA.test(o.antes.split('\n').pop()) || DEPOIS_PESSOA.test(o.depois);

/** As ocorrências de um token no caso: { doc, pag, antes, depois }. */
function ocorrencias(r, token) {
  const out = [];
  for (const [k, d] of (r.documentos || []).entries()) {
    d.paginas.forEach((pag, p) => {
      let i = -1;
      while ((i = pag.indexOf(token, i + 1)) >= 0) out.push({ doc: k, pag: p, antes: pag.slice(Math.max(0, i - 160), i), depois: pag.slice(i + token.length, i + token.length + 160) });
    });
  }
  return out;
}
const amostra = (lista, n) => (lista.length <= n ? lista : Array.from({ length: n }, (_, j) => lista[Math.floor(j * lista.length / n)]));

/** Troca um token pelo texto em todo o caso (o padrão do aplicativo, aplicarAprendizado) e o tira do mapa. */
function tirarToken(r, mapaObj, token) {
  const valor = String(mapaObj.tokens[token].valor);
  const f = (t) => (typeof t === 'string' && t.includes(token) ? t.split(token).join(valor) : t);
  r.cabecalho = f(r.cabecalho);
  for (const d of r.documentos || []) { d.paginas = d.paginas.map(f); if (typeof d.texto === 'string') d.texto = f(d.texto); if (typeof d.nomeIa === 'string') d.nomeIa = f(d.nomeIa); }
  delete mapaObj.tokens[token];
  for (const k of Object.keys(mapaObj.indice || {})) if (mapaObj.indice[k] === token) delete mapaObj.indice[k];
}

/** A revisão profunda de um caso, no lugar (r: o resultado do motor depois do repasse do porteiro). Não lança: se o Qwen
 *  falhar, o caso segue com a rigorosa e a linha do caso diz por quê. */
async function revisaoProfunda(r, g) {
  const its = g.itens || [], t0 = Date.now();
  const andar = (feitas, total, msg) => { its.forEach((i) => { i.etapa = 'rigoroso'; i.nerMsg = msg; i.ner = { feitas, total }; }); desenhar(); };
  const avisar = (t) => { if (its[0]) its[0].avisos.push(t); };
  const mapaObj = JSON.parse(r.mapaJson), registros = [], est = { trechos: 0, pulados: 0, tokenizados: 0, recusados: 0, desfeitos: 0, mantidos: 0, atributos: 0 };
  let modelo = '';
  try {
    let lista = trechosDoCaso(r);
    if (lista.length > MAX_TRECHOS) { avisar('revisão profunda: o caso é longo demais; só os primeiros ' + MAX_TRECHOS + ' de ' + lista.length + ' trechos foram revistos pelo Qwen'); lista = lista.slice(0, MAX_TRECHOS); }
    est.trechos = lista.length;
    const vaz = [], exc = new Map(), pap = [];
    // ── passada A: as três perguntas, trecho a trecho ──
    for (let k = 0; k < lista.length; k++) {
      andar(k, lista.length, 'revisão profunda (Qwen do servidor): trecho ' + (k + 1) + ' de ' + lista.length);
      let res;
      try {
        res = await comUmaTentativaAMais(() => perguntarQwen(SISTEMA_A, 'Trecho ' + (k + 1) + ' de ' + lista.length + ' dos autos:\n\n' + lista[k], SAIDA_A, mapaObj));
      } catch (e) {
        if (ehErroDeJson(e)) { est.pulados++; registros.push({ q: 'trecho', trecho: k + 1, decisao: 'pulado', motivo: 'JSON ilegível' }); continue; }
        throw e;
      }
      modelo = res.modelo;
      const j = res.json || {};
      for (const v of Array.isArray(j.vazamentos) ? j.vazamentos : []) vaz.push({ trecho: String((v && v.trecho) || ''), tipo: String((v && v.tipo) || '').toLowerCase(), n: k });
      for (const x of Array.isArray(j.excessos) ? j.excessos : []) {
        const m = String((x && x.marcador) || '').trim();
        if (!m) continue;
        const e = exc.get(m) || { categorias: [], motivos: [] };
        e.categorias.push(String(x.categoria || '').toLowerCase()); if (x.motivo) e.motivos.push(umaLinha(x.motivo).slice(0, 160));
        exc.set(m, e);
      }
      for (const p of Array.isArray(j.papeis) ? j.papeis : []) if (p && p.marcador) pap.push(p);
    }
    if (est.pulados === lista.length) throw new Error('o Qwen não devolveu JSON legível em nenhum trecho');

    // ── pergunta 2: o excesso só sai com dupla confirmação (passada B) ou com o contexto local ──
    const cand = [...exc].filter(([m, e]) => mapaObj.tokens[m] && DESFAZIVEIS.has(mapaObj.tokens[m].tipo) && e.categorias.some((c) => CATEGORIAS_EXCESSO.has(c)));
    for (const [k, [m, e]] of cand.entries()) {
      andar(k, cand.length, 'revisão profunda (Qwen do servidor): conferindo ' + (k + 1) + ' de ' + cand.length + ' marcador(es) suspeito(s)');
      const oc = ocorrencias(r, m), valor = mapaObj.tokens[m].valor, tipo = mapaObj.tokens[m].tipo;
      const reg = { q: 'excesso', token: m, valor, tipo, ocorrencias: oc.length, passadaA: e, passadaB: null, confirmacao: null, decisao: 'mantido' };
      if (oc.some(comCaraDePessoa)) reg.veto = 'uma ocorrência tem contexto de pessoa';
      else if (oc.length && oc.every((o) => ANTES_NAO_PESSOA.test(o.antes.split('\n').pop()))) reg.confirmacao = 'contexto local';
      else {
        const trechos = amostra(oc, 12).map((o, n) => (n + 1) + '. …' + umaLinha(o.antes.slice(-140)) + ' ' + m + ' ' + umaLinha(o.depois.slice(0, 140)) + '…').join('\n');
        try {
          const b = (await comUmaTentativaAMais(() => perguntarQwen(sistemaB(m), 'Trechos em que ' + m + ' aparece (' + oc.length + ' no caso):\n' + trechos, SAIDA_B, mapaObj))).json || {};
          reg.passadaB = { pessoa_natural: b.pessoa_natural, categoria: b.categoria, confianca: b.confianca };
          if (b.pessoa_natural === false && CATEGORIAS_EXCESSO.has(String(b.categoria || '').toLowerCase()) && +b.confianca >= 0.8) reg.confirmacao = 'dupla';
        } catch (er) { if (!ehErroDeJson(er)) throw er; reg.passadaB = { erro: 'JSON ilegível' }; }
      }
      if (reg.confirmacao) { tirarToken(r, mapaObj, m); reg.decisao = 'destokenizado'; est.desfeitos++; } else est.mantidos++;
      registros.push(reg);
    }

    // ── pergunta 1: o vazamento vira token, sempre, depois da validação local ──
    const nao = new Set(aprendidos().filter((x) => !x.pessoal).map((x) => chaveApr(x.valor)));
    const aceitos = [], vistos = new Set();
    for (const v of vaz) {
      const t = v.trecho.trim().replace(/^[\s,.;:()"“”']+|[\s,.;:()"“”']+$/g, ''), tipo = TIPO_Q1[v.tipo] || 'DADO';
      if (!t || vistos.has(Contexto.chave(t))) continue;
      vistos.add(Contexto.chave(t));
      const palavras = t.split(/\s+/).length;
      const motivo = t.length < 3 || t.length > 80 ? 'tamanho' : /[«»]/.test(t) ? 'tem marcador' : !lista[v.n].includes(t) ? 'não está no texto' :
        !TEM_MAIUSCULA.test(t) && tipo !== 'END' ? 'sem nome próprio' : NAO_E_DADO.test(t) ? 'lei, órgão ou autoridade' :
        tipo === 'DADO' && palavras < 2 ? 'genérico' : palavras > 8 ? 'longo demais' : nao.has(chaveApr(t)) ? 'você ensinou que não é dado pessoal' : '';
      if (motivo) { est.recusados++; registros.push({ q: 'vazamento', trecho: t, tipo, decisao: 'recusado', motivo }); continue; }
      aceitos.push({ valor: t, tipo, origem: 'qwen' });
    }
    const novos = Contexto.registrar(mapaObj, aceitos, (x) => nao.has(chaveApr(x)));
    if (novos.length) {
      const mapaAgora = copiaDoMapa(mapaObj);
      r.cabecalho = Porteiro.tarjar(r.cabecalho, mapaAgora).texto;
      for (const d of r.documentos || []) {
        for (let p = 0; p < d.paginas.length; p++) { d.paginas[p] = Porteiro.tarjar(d.paginas[p], mapaAgora).texto; if (p % 25 === 24) await ESPERA(); }
        if (typeof d.texto === 'string') d.texto = Porteiro.tarjar(d.texto, mapaAgora).texto;
        if (typeof d.nomeIa === 'string') d.nomeIa = Porteiro.tarjar(d.nomeIa, mapaAgora).texto;
      }
    }
    for (const n of novos) {
      const oc = ocorrencias(r, n.token);
      if (!oc.length) { delete mapaObj.tokens[n.token]; continue; }   // um achado mais comprido o cobriu
      est.tokenizados++;
      registros.push({ q: 'vazamento', trecho: n.valor, tipo: n.tipo, token: n.token, decisao: 'tokenizado', ocorrencias: oc.length,
        contexto: umaLinha(oc[0].antes.slice(-100)) + ' ' + n.token + ' ' + umaLinha(oc[0].depois.slice(0, 100)) });
    }

    // ── pergunta 3: atributos de lista fechada, na legenda do cabeçalho; o token nunca sai ──
    const attrs = new Map();
    const pos = (tok, a, p) => {
      if (!a) return;
      const s = attrs.get(tok) || new Set();
      if (s.has(a) || s.size >= 3) return;
      s.add(a); attrs.set(tok, s); est.atributos++;
      registros.push({ q: 'papel', token: tok, valor: mapaObj.tokens[tok].valor, atributo: a, confianca: +p.confianca || 0 });
    };
    for (const p of pap) {
      const tok = String(p.marcador).trim(), e = mapaObj.tokens[tok];
      if (!e || !PESSOAS.has(e.tipo) || !(+p.confianca >= 0.7)) continue;
      const cargo = String(p.cargo || '').trim(), mc = cargo.match(/«[^»]+»/);
      const valorCargo = mc ? (mapaObj.tokens[mc[0]] && mapaObj.tokens[mc[0]].tipo === 'CARGO' ? mapaObj.tokens[mc[0]].valor : '') : cargo;
      pos(tok, classeDoCargo(valorCargo), p);
      const grau = String(p.parentesco || '').trim().toLowerCase(), de = String(p.parente_de || '').match(/«[^»]+»/);
      if (PARENTESCOS.has(grau) && de && de[0] !== tok && mapaObj.tokens[de[0]] && PESSOAS.has(mapaObj.tokens[de[0]].tipo)) pos(tok, grau + ' de ' + de[0], p);
      const papel = String(p.papel_processual || '').trim().toLowerCase();
      if ((e.tipo === 'PES' || e.tipo === 'PRENOME') && PAPEIS_PROC.has(papel)) pos(tok, papel, p);
    }
    const ancora = '\n\nINSTRUÇÃO PARA A IA';
    if (attrs.size) {
      const linha = '\nAtributos genéricos das pessoas (revisão profunda): ' + [...attrs].map(([t, s]) => t + ': ' + [...s].join(', ')).join(' · ') + '.' + ancora;
      if (r.cabecalho.includes(ancora)) r.cabecalho = r.cabecalho.replace(ancora, linha);
      for (const d of r.documentos || []) if (typeof d.texto === 'string' && d.texto.includes(ancora)) d.texto = d.texto.replace(ancora, linha);
    }
  } catch (e) {
    const motivo = umaLinha((e && e.message) || e).slice(0, 200);
    avisar('revisão profunda não feita (' + motivo + '): ficou a anonimização rigorosa');
    registros.push({ q: 'revisao', decisao: 'interrompida', motivo });
    est.erro = motivo;
    // o que já foi decidido até o erro vale (o mapa e o texto andaram juntos)
  }
  const s = Math.round((Date.now() - t0) / 1000);
  r.mapaJson = JSON.stringify(mapaObj, null, 1);
  r.estatisticas = Object.assign({}, r.estatisticas, { profunda: Object.assign({ segundos: s, modelo }, est) });
  if (!est.erro) avisar('revisão profunda (Qwen do servidor, ' + s + ' s): ' + est.tokenizados + ' trecho(s) tarjado(s) a mais, ' + est.desfeitos + ' marcador(es) desfeito(s), ' +
    est.atributos + ' atributo(s) anotado(s)' + (est.pulados ? ', ' + est.pulados + ' trecho(s) sem resposta legível' : ''));
  r.confira = String(r.confira || '') + '\n\n5. REVISÃO PROFUNDA (Qwen do servidor' + (modelo ? ', ' + modelo : '') + ')\n' +
    (est.erro ? 'Interrompida: ' + est.erro + '. O que foi decidido antes disso vale.\n' : '') +
    'Trechos revistos: ' + est.trechos + (est.pulados ? ' (' + est.pulados + ' sem resposta legível)' : '') + ' · tarjados a mais: ' + est.tokenizados +
    ' · sugestões recusadas pela validação: ' + est.recusados + ' · marcadores desfeitos: ' + est.desfeitos + ' · mantidos: ' + est.mantidos +
    ' · atributos: ' + est.atributos + ' · ' + s + ' s.\n' +
    'Regras: o vazamento vira token sempre (depois da validação); o marcador só sai com dupla confirmação ou com o contexto confirmando todas as ocorrências; o atributo é de lista fechada e o token nunca sai.\n' +
    'Decisões (uma por linha, JSON; para treinar o classificador):\n' + registros.map((x) => JSON.stringify(x)).join('\n') + '\n';
  if (estado.e2e) registrar('profunda: ' + JSON.stringify(est));
}

// ── o seletor ──────────────────────────────────────────────────────────────────────────────────────────────────
function ligarSeletor() {
  const grupo = $('nivel_anon');
  if (!grupo) return;
  grupo.addEventListener('click', (ev) => { const b = ev.target.closest('[data-nivel]'); if (b) escolherNivel(b.dataset.nivel); });
  grupo.addEventListener('keydown', (ev) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
    const ord = Object.keys(NIVEIS), k = ord.indexOf(nivelAtual()), n = ord[(k + (ev.key === 'ArrowRight' ? 1 : ord.length - 1)) % ord.length];
    ev.preventDefault(); escolherNivel(n).then(() => { const b = grupo.querySelector('[data-nivel="' + n + '"]'); if (b) b.focus(); });
  });
  desenharModo();
}
ligarSeletor();

window.IncognitusNiveis = { NIVEIS, nivelAtual, classeDoCargo, trechosDoCaso, revisaoProfunda, ANTES_NAO_PESSOA, tirarToken, ocorrencias };
})();
