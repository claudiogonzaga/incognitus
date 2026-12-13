// Incognitus web — o núcleo da sincronização com a planilha do Google (09/12/2026, pedido do usuário: "vc altera no
// incognitus, na sua conta do google, e ele altera na planilha -- e vice e versa"). Sem rede e sem página: só as regras,
// para serem testadas em Node (testes/sinc/nucleo.test.mjs). O transporte é o sinc.js.
//
// O CONTRATO DA PLANILHA: cabeçalho na linha 1, colunas achadas pelo NOME (a ordem pode mudar), sem os enfeites do
// cabeçalho ("🤖 FEEDBACK_PARA_IA" vale FEEDBACK_PARA_IA). Aba compatível = identificador (PJE, SIMP ou NUMERO) + STATUS +
// ID_ATO. Coluna que não está no mapa abaixo nunca é tocada.
//
// A JUNÇÃO DE TRÊS PONTAS: o "espelho" guarda o valor de cada célula na última sincronização. Por célula:
//   · só a mesa difere do espelho  → grava na planilha;
//   · só a planilha difere          → grava na mesa;
//   · as duas diferem (e entre si)  → vence a PLANILHA; o valor da mesa vai para a lista de conflitos.
(function (raiz) {
'use strict';

/** O mapa campo da mesa ↔ coluna da planilha. sentido: '↔' (os dois), '←' (só da planilha), 'vazio' (→ só em célula vazia). */
const CAMPOS = [
  { campo: 'pje', colunas: ['PJE', 'SIMP', 'NUMERO'], sentido: '←', tipo: 'texto' },
  { campo: 'status', colunas: ['STATUS'], sentido: '↔', tipo: 'texto' },
  { campo: 'requerido', colunas: ['REQUERIDO'], sentido: '↔', tipo: 'texto' },
  { campo: 'autor', colunas: ['AUTOR_MINUTA'], sentido: '↔', tipo: 'texto' },
  { campo: 'prazo', colunas: ['ULTIMO_DIA_DO_PRAZO'], sentido: '↔', tipo: 'data' },
  { campo: 'urgencia', colunas: ['URGENCIA_DO_ASSUNTO'], sentido: '↔', tipo: 'texto' },
  { campo: 'proximoAto', colunas: ['PROXIMO_ATO'], sentido: '↔', tipo: 'texto' },
  { campo: 'feedback', colunas: ['FEEDBACK'], sentido: '↔', tipo: 'texto' },
  { campo: 'feedbackIa', colunas: ['FEEDBACK_PARA_IA'], sentido: '↔', tipo: 'texto' },
  { campo: 'modeloIa', colunas: ['MODELO_IA'], sentido: '↔', tipo: 'texto' },
  { campo: 'linkMinuta', colunas: ['LINK_MINUTA'], sentido: 'vazio', tipo: 'link' },
  { campo: 'template', colunas: ['TEMPLATE'], sentido: 'vazio', tipo: 'template' },
  { campo: 'dataMinuta', colunas: ['DATA_DA_MINUTA'], sentido: '←', tipo: 'data' },
  { campo: 'linkPdf', colunas: ['LINK_PDF'], sentido: '←', tipo: 'link' },
  { campo: 'linkPasta', colunas: ['LINK_PASTA_DO_CASO'], sentido: '←', tipo: 'link' },
  { campo: 'linkTranscricao', colunas: ['LINK_TRANSCRICAO'], sentido: '←', tipo: 'link' },
  { campo: 'obs', colunas: ['OBS'], sentido: '←', tipo: 'texto' },
];
// 12/12/2026 (as guias da Mesa: Judicial, Extrajudicial, Ofícios, Atendimentos e atas): as abas OFICIOS e
// ATAS_E_ATENDIMENTOS do Graphé têm outras colunas e, por ora, SÓ DESCEM para a mesa (tudo '←'): o diário do Graphé
// (SINC_ABAS_DADOS) só aplica os efeitos da edição na JUDICIAL e na EXTRA, então o Incognitus não escreve nelas.
const CAMPOS_OFICIOS = [
  { campo: 'pje', colunas: ['NUMERO_OFICIO'], sentido: '←', tipo: 'texto' },
  { campo: 'ano', colunas: ['ANO'], sentido: '←', tipo: 'texto' },
  { campo: 'status', colunas: ['STATUS'], sentido: '←', tipo: 'texto' },
  { campo: 'autor', colunas: ['AUTOR_MINUTA'], sentido: '←', tipo: 'texto' },
  { campo: 'destinatario', colunas: ['DESTINATARIO'], sentido: '←', tipo: 'texto' },
  { campo: 'simp', colunas: ['SIMP'], sentido: '←', tipo: 'texto' },
  { campo: 'assunto', colunas: ['ASSUNTO'], sentido: '←', tipo: 'texto' },
  { campo: 'linkMinuta', colunas: ['LINK_MINUTA'], sentido: '←', tipo: 'link' },
  { campo: 'template', colunas: ['TEMPLATE'], sentido: '←', tipo: 'template' },
  { campo: 'dataMinuta', colunas: ['DATA_DA_MINUTA'], sentido: '←', tipo: 'data' },
];
const CAMPOS_ATAS = [
  { campo: 'pje', colunas: ['SIMP'], sentido: '←', tipo: 'texto' },
  { campo: 'dataAtendimento', colunas: ['DATA_ATENDIMENTO'], sentido: '←', tipo: 'data' },
  { campo: 'hora', colunas: ['HORA'], sentido: '←', tipo: 'hora' },
  { campo: 'atendido', colunas: ['ATENDIDO'], sentido: '←', tipo: 'texto' },
  { campo: 'autor', colunas: ['AUTOR_MINUTA'], sentido: '←', tipo: 'texto' },
  { campo: 'assunto', colunas: ['ASSUNTO'], sentido: '←', tipo: 'texto' },
  { campo: 'linkMinuta', colunas: ['LINK_MINUTA'], sentido: '←', tipo: 'link' },
  { campo: 'template', colunas: ['TEMPLATE'], sentido: '←', tipo: 'template' },
  { campo: 'obs', colunas: ['OUTRAS_INFORMACOES'], sentido: '←', tipo: 'texto' },
];
const ID = 'ID_ATO';
const IDENTIFICADORES = ['PJE', 'SIMP', 'NUMERO'];
/** Os tipos de aba: os campos, a coluna do número, se o STATUS é obrigatório e se o Incognitus só lê. */
const TIPOS = {
  padrao: { campos: CAMPOS, ident: IDENTIFICADORES, status: true, rotulo: 'PJE (ou SIMP, ou NUMERO)' },
  oficios: { campos: CAMPOS_OFICIOS, ident: ['NUMERO_OFICIO'], status: true, rotulo: 'NUMERO_OFICIO', soLeitura: true },
  atas: { campos: CAMPOS_ATAS, ident: ['SIMP'], status: false, rotulo: 'SIMP', soLeitura: true },
};
const ABA_ANPP = 'MINUTAS_ANPP_ANPC', ABA_OFICIOS = 'OFICIOS', ABA_ATAS = 'ATAS_E_ATENDIMENTOS', ABA_ATAS_ANTIGA = 'ATENDIMENTOS';
/** O nome de uma aba para comparar: sem acento, em maiúsculas, o que não é letra nem número vira "_" ("Ofícios" → OFICIOS). */
function nomeDeAba(nome) {
  return String(nome || '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}
/** O tipo de uma aba pelo nome dela (as do Graphé); qualquer outra segue o contrato padrão. 13/12/2026: o nome é comparado
 *  sem acento e sem caixa, e as atas aceitam a ordem trocada (ATENDIMENTOS_E_ATAS). */
function tipoDaAba(nome) {
  const n = nomeDeAba(nome);
  return n === ABA_OFICIOS || n === 'OFICIO' ? 'oficios'
    : (n === ABA_ATAS || n === ABA_ATAS_ANTIGA || n === 'ATENDIMENTOS_E_ATAS' || n === 'ATAS') ? 'atas' : 'padrao';
}
/** A guia da Mesa em que as linhas de uma aba aparecem (o nome da aba do Graphé): OFICIOS, ATAS_E_ATENDIMENTOS, MINUTAS_ANPP_ANPC, EXTRA ou JUDICIAL. */
function guiaDaAba(nome) {
  const t = tipoDaAba(nome);
  if (t === 'oficios') return ABA_OFICIOS;
  if (t === 'atas') return ABA_ATAS;
  const n = nomeDeAba(nome);
  if (n === ABA_ANPP || /^MINUTAS?_ANPP(_ANPC)?$/.test(n) || n === 'ANPP_ANPC') return ABA_ANPP;
  return /^EXTRA(JUDICIAL)?$/.test(n) ? 'EXTRA' : 'JUDICIAL';
}
/** A aba pode ser sincronizada? Tem a coluna do número e, onde o tipo pede, o STATUS (o ID_ATO o Incognitus pode criar). */
function abaServe(rel) {
  const T = TIPOS[rel && rel.tipo] || TIPOS.padrao;
  return !!(rel && rel.ident && (!T.status || 'STATUS' in rel.colunas));
}
const ATAS_DIAS = 30;   // o atendimento fica na mesa por 30 dias; o que ainda deve o cadastro no SIMP, até ser cadastrado
const STATUS_INATIVOS = ['LANÇADO SIMP', 'FEITO, MAS NÃO UTILIZADO', 'PETICIONADO PJE'];

/** O nome de um cabeçalho sem os enfeites: a primeira palavra em MAIÚSCULAS_COM_SUBLINHADO ('' se não há). */
function nomeDoCabecalho(h) {
  const m = String(h == null ? '' : h).toUpperCase().match(/[A-Z][A-Z0-9_]*/);
  return m ? m[0] : '';
}

/** O relatório de uma aba: { ok, msg, colunas: { NOME: índice }, faltam: [], repetidas: [], semId, tipo }.
 *  `tipo`: 'padrao' (o de sempre), 'oficios' ou 'atas' (tipoDaAba). */
function validarContrato(cabecalhos, tipo) {
  const T = TIPOS[tipo] || TIPOS.padrao, nomeTipo = TIPOS[tipo] ? tipo : 'padrao';
  const colunas = {}, repetidas = [];
  (cabecalhos || []).forEach((h, i) => {
    const n = nomeDoCabecalho(h);
    if (!n) return;
    if (n in colunas) { if (!repetidas.includes(n)) repetidas.push(n); return; }
    colunas[n] = i;
  });
  const ident = T.ident.find((x) => x in colunas) || null;
  const faltam = [];
  if (!ident) faltam.push(T.rotulo);
  if (T.status && !('STATUS' in colunas)) faltam.push('STATUS');
  const semId = !(ID in colunas);
  const usadas = T.campos.map((c) => c.colunas.find((n) => n in colunas)).filter(Boolean);
  const doContrato = new Set([ID, ...T.ident, ...T.campos.flatMap((c) => c.colunas)]);
  const ok = !faltam.length && !semId && !repetidas.some((n) => doContrato.has(n));
  let msg;
  if (repetidas.some((n) => doContrato.has(n))) msg = 'Há colunas com o mesmo nome (' + repetidas.filter((n) => doContrato.has(n)).join(', ') + '): renomeie uma delas.';
  else if (faltam.length) msg = 'Faltam colunas: ' + faltam.join(', ') + '.';
  else if (semId) msg = 'Falta a coluna ID_ATO (o identificador de cada linha). O Incognitus pode criá-la no fim da aba.';
  else msg = T.soLeitura ? 'Pronta: ' + usadas.length + ' colunas lidas (o Incognitus só lê esta aba).' : 'Pronta: ' + usadas.length + ' colunas sincronizadas.';
  return { ok, msg, colunas, ident, faltam, repetidas, semId, usadas, tipo: nomeTipo };
}

// ── os valores ───────────────────────────────────────────────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
/** Número de série de data do Sheets (dias desde 30/12/1899) → 'aaaa-mm-dd' ('' se fora do intervalo 1900–9999). */
function serialParaIso(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 1 || num > 2958465) return '';
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(num * 86400000));
  if (Number.isNaN(d.getTime())) return '';
  return String(d.getUTCFullYear()).padStart(4, '0') + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}
/** 'aaaa-mm-dd' → número de série do Sheets. */
function isoParaSerial(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000);
}
/** Uma data em qualquer das formas da planilha (série, 'd/m/aaaa', 'aaaa-mm-dd', com hora) → 'aaaa-mm-dd' ou ''. */
function dataIso(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') return serialParaIso(v) || String(v);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) { const a = m[3].length === 2 ? '20' + m[3] : m[3]; return a + '-' + pad(m[2]) + '-' + pad(m[1]); }
  return s;   // texto que não é data ("SEM PRAZO"): fica como está
}
/** A hora da planilha (fração do dia, 'HH:MM', 'HH:MM:SS') → 'HH:MM' ('' se vazia; o texto, se não for hora). */
function horaTexto(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') {
    const min = Math.round((((v % 1) + 1) % 1) * 1440) % 1440;
    return pad(Math.floor(min / 60)) + ':' + pad(min % 60);
  }
  const m = String(v).trim().match(/^(\d{1,2})[:hH](\d{2})/);
  return m ? pad(m[1]) + ':' + m[2] : String(v).trim();
}
const dataBr = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso || ''); };

/** O valor comparável de um campo: o da mesa (`rec`) ou o da célula. Texto aparado; data em ISO; template pelo nome. */
function normalizar(def, v) {
  if (v == null) return '';
  if (def.tipo === 'template') return String(typeof v === 'object' ? (v.nome || '') : v).trim();
  if (def.tipo === 'data') return dataIso(v);
  if (def.tipo === 'hora') return horaTexto(v);
  return String(v).replace(/\r\n/g, '\n').trim();
}
/** O valor para a mesa, vindo da célula (o template vira { nome }). */
function paraMesa(def, v) {
  const n = normalizar(def, v);
  if (def.tipo === 'template') return n ? { nome: n } : '';
  return n;
}
/** O valor para a célula: { userEnteredValue } da API e o texto para o diário. A data vai como número de série
 *  (a célula guarda o formato dela); o resto, como texto. Texto que começa com "=" vai com apóstrofo (nunca fórmula). */
function paraCelula(def, v) {
  const n = normalizar(def, v);
  if (def.tipo === 'data') {
    const s = isoParaSerial(n);
    if (s != null) return { valor: { numberValue: s }, texto: dataBr(n) };
  }
  return { valor: { stringValue: /^[=+]/.test(n) ? "'" + n : n }, texto: n };
}

// ── a junção ─────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Junta mesa, planilha e espelho de UMA linha ligada.
 *   defs: os CAMPOS presentes na aba; mesa: { campo: valor } (valores da mesa); planilha: { campo: valor da célula };
 *   espelho: { campo: valor normalizado } ou undefined (primeira vez).
 * Devolve { paraPlanilha: [{ campo, de, para }], paraMesa: [{ campo, valor }], conflitos: [{ campo, meu, planilha }], espelho }.
 */
function juntarLinha(defs, mesa, planilha, espelho) {
  const out = { paraPlanilha: [], paraMesa: [], conflitos: [], espelho: {} };
  for (const def of defs) {
    const k = def.campo;
    const m = normalizar(def, mesa[k]), p = normalizar(def, planilha[k]);
    const temBase = espelho && Object.prototype.hasOwnProperty.call(espelho, k), b = temBase ? espelho[k] : undefined;
    let fim = p;
    if (m === p) fim = p;
    else if (def.sentido === '←') { out.paraMesa.push({ campo: k, valor: paraMesa(def, planilha[k]) }); }
    else if (def.sentido === 'vazio') {
      // → só em célula vazia; a planilha preenchida vence e desce para a mesa
      if (!p && m) { out.paraPlanilha.push({ campo: k, de: '', para: mesa[k] }); fim = m; }
      else if (p) out.paraMesa.push({ campo: k, valor: paraMesa(def, planilha[k]) });
    } else if (!temBase) {
      // primeira vez: a planilha preenchida vence; vazia, recebe o da mesa
      if (p) out.paraMesa.push({ campo: k, valor: paraMesa(def, planilha[k]) });
      else { out.paraPlanilha.push({ campo: k, de: '', para: mesa[k] }); fim = m; }
    } else if (m === b) out.paraMesa.push({ campo: k, valor: paraMesa(def, planilha[k]) });
    else if (p === b) { out.paraPlanilha.push({ campo: k, de: p, para: mesa[k] }); fim = m; }
    else { out.conflitos.push({ campo: k, meu: m, planilha: p }); out.paraMesa.push({ campo: k, valor: paraMesa(def, planilha[k]) }); }
    out.espelho[k] = fim;
  }
  return out;
}

/** Os campos que existem numa aba (pelo relatório do contrato), com o índice da coluna. */
function camposDaAba(rel) {
  const out = [];
  for (const def of (TIPOS[rel.tipo] || TIPOS.padrao).campos) {
    const nome = def.colunas.find((n) => n in rel.colunas);
    if (nome) out.push(Object.assign({}, def, { coluna: nome, indice: rel.colunas[nome] }));
  }
  return out;
}

/** As linhas de uma aba lida (valores crus, sem o cabeçalho), por ID_ATO: { porId: { id: { linha, valores } }, repetidos }.
 *  `linha` é o índice 0-based na aba (o cabeçalho é 0). ID repetido não entra (o Graphé o refaz na rodada de 10 min). */
function indexarLinhas(rel, linhas) {
  const cId = rel.colunas[ID], porId = {}, vistos = {}, repetidos = [];
  (linhas || []).forEach((l, i) => {
    const id = String((l || [])[cId] == null ? '' : l[cId]).trim();
    if (!id) return;
    if (vistos[id]) { if (!repetidos.includes(id)) repetidos.push(id); delete porId[id]; return; }
    vistos[id] = 1;
    porId[id] = { linha: i + 1, valores: l };
  });
  return { porId, repetidos };
}

/** Os valores de uma linha por campo: { campo: valor cru }. */
function valoresDaLinha(defs, valores) {
  const o = {};
  for (const d of defs) o[d.campo] = valores[d.indice] == null ? '' : valores[d.indice];
  return o;
}

const ehInativo = (status) => STATUS_INATIVOS.includes(String(status || '').trim());
/** O ofício já saiu (como no Graphé: STATUS com ENVIADO, fora o "ENVIADO ASSESSORIA"). */
const oficioEnviado = (status) => /\bENVIADO\b/.test(String(status || '').toUpperCase()) && !/ENVIADO ASSESSORIA/.test(String(status || '').toUpperCase());
/** A linha ainda é trabalho da mesa? `campos`: { campo: valor } (da célula ou da mesa); `hoje`: 'aaaa-mm-dd'.
 *    padrão: STATUS que não é final; ofícios: nem final, nem enviado;
 *    atas e atendimentos: tem o atendido e (deve o cadastro no SIMP, ou é dos últimos 30 dias, ou não tem data). */
function ativa(tipo, campos, hoje) {
  const c = campos || {};
  if (tipo === 'oficios') return !ehInativo(c.status) && !oficioEnviado(c.status);
  if (tipo === 'atas') {
    if (!String(c.atendido == null ? '' : c.atendido).trim()) return false;
    if (/CADASTRAR/i.test(String(c.pje || ''))) return true;
    const d = dataIso(c.dataAtendimento), h = dataIso(hoje || new Date().toISOString());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return true;
    return (Date.parse(h + 'T12:00:00Z') - Date.parse(d + 'T12:00:00Z')) / 86400000 <= ATAS_DIAS;
  }
  return !ehInativo(c.status);
}

/** O ID_ATO novo, no MESMO formato do _idAtoNovo_ do Graphé: "<número>-<aaaa_MM_dd_HH_mm_ss>", na hora de Cuiabá; "/" e
 *  espaços viram "_"; sem algarismo, SEM_NUMERO. `usados`: { id: 1 } (é atualizado). `agora`: ms (para os testes). */
function idAtoNovo(numero, usados, agora) {
  const txt = String(numero == null ? '' : numero).trim().replace(/[\/\s]+/g, '_').replace(/[^0-9A-Za-z.\-_]/g, '');
  const base = /[0-9]/.test(txt) ? txt : 'SEM_NUMERO';
  let ms = agora == null ? Date.now() : agora, id;
  usados = usados || {};
  do { id = base + '-' + horaCuiaba(ms); ms += 1000; } while (usados[id]);
  usados[id] = 1;
  return id;
}
/** 'aaaa_MM_dd_HH_mm_ss' na hora de Cuiabá (America/Cuiaba). */
function horaCuiaba(ms) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Cuiaba', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const p = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return p.year + '_' + p.month + '_' + p.day + '_' + (p.hour === '24' ? '00' : p.hour) + '_' + p.minute + '_' + p.second;
}

/** A letra da coluna (índice 0-based → 'A', 'AB'…). */
function letra(i) { let s = '', n = i + 1; while (n > 0) { const t = (n - 1) % 26; s = String.fromCharCode(65 + t) + s; n = Math.floor((n - t) / 26); } return s; }

/** O ID e o link de uma planilha a partir do que a pessoa colou (link ou ID); null se não parece planilha. */
function idDaPlanilha(texto) {
  const s = String(texto || '').trim();
  const m = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/) || s.match(/^([A-Za-z0-9_-]{30,})$/);
  return m ? m[1] : null;
}

const api = { CAMPOS, TIPOS, ABA_ANPP, ABA_OFICIOS, ABA_ATAS, tipoDaAba, guiaDaAba, nomeDeAba, abaServe, ativa, oficioEnviado, horaTexto, ID, STATUS_INATIVOS, nomeDoCabecalho, validarContrato, camposDaAba, indexarLinhas, valoresDaLinha,
  normalizar, paraMesa, paraCelula, juntarLinha, dataIso, serialParaIso, isoParaSerial, dataBr, idAtoNovo, horaCuiaba,
  letra, idDaPlanilha, ehInativo };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else raiz.SkiaSincNucleo = api;
})(typeof window !== 'undefined' ? window : globalThis);
