// Incognitus — a COMPACTAÇÃO da saída (11/12/2026, pedido do usuário: "retirar os espaços e outros caracteres que não
// contribuem para a compreensão").
//
// O texto que o pdftotext -layout devolve é diagramação: nos autos medidos, 60–68% do texto anonimizado eram espaços de
// recuo, e a página com marca-d'água na diagonal chegava a 62 mil espaços e 400 linhas só com 1–3 dígitos. A IA que lê
// o arquivo anexado gastava a leitura nisso e parava antes do fim, sem avisar. Aqui, DEPOIS do motor, do contexto e do
// porteiro (as regras deles leem o leiaute; por isso a extração e a anonimização seguem sobre o texto cru):
//   - o PDF anonimizado mantém a diagramação e perde só a marca-d'água de dígitos (semMarcaDagua);
//   - o texto que vai à IA e o .txt saem compactados (paginas, txt). Por página:
//       1. invisíveis: saem o hífen opcional (U+00AD), os de largura zero, o BOM e os de controle; o espaço rígido e a
//          tabulação viram espaço;
//       2. marca-d'água de dígitos: a página com 12+ linhas só de 1–3 dígitos, espalhadas em 6+ colunas, perde essas
//          linhas (a coluna de tabela e a lista numerada ficam: estão alinhadas numa coluna só);
//       3. rodapé repetido: "Este documento foi gerado pelo usuário … em …" (e a sobra "«…» em dd/mm/aaaa" do carimbo
//          sobreposto), "Número do documento: …", a URL de consulta do PJe e "Este arquivo foi gerado através do SIMP…";
//       4. por linha: sem recuo e sem espaço no fim; "Nome........:" vira "Nome:"; 4+ sinais iguais seguidos
//          (. _ - = ~ *) viram 3; 3+ espaços viram 2 (a coluna de tabela continua separada);
//       5. no máximo uma linha em branco seguida.
// NÃO SAEM: o marcador "===== PÁGINA n =====", o "Num. … - Pág. …" (o ID que a minuta cita), os carimbos de assinatura
// com data e hora, os tokens, os números, as quebras de linha e qualquer palavra do texto.
// O texto termina em "===== FIM DOS AUTOS — N páginas =====" (quem lê confere que chegou ao fim) e o cabeçalho ganha a
// linha "COMPACTAÇÃO: …" com o que saiu (nada some calado).
//
// As funções abaixo são AS MESMAS do graphe.js do Graphé (o bloco "COMPACTAÇÃO DA SAÍDA", motor 1.13.0), com os mesmos
// nomes; quando o motor em uso já as traz, a suíte (scripts/regressao_motor.cjs, seção 7) compara as duas. Mexeu aqui,
// mexa lá. Tudo por regra (expressões regulares), no computador.
(function (raiz) {
'use strict';

// as três dependências que no Graphé vêm do resto do motor
var ANON_FIM_CABECALHO = '═══ FIM DO CABEÇALHO — INÍCIO DOS AUTOS ═══';
var ANON_INICIO_PARTE2 = '═══ PARTE 2 — TRANSCRIÇÕES (MESMOS TOKENS DA PARTE 1) ═══';
/** Faixas compactas: [3,4,5,9] → "3–5, 9". */
function _anonFaixas_(nums) {
  if (!nums || !nums.length) return '—';
  var out = [], ini = nums[0], ant = nums[0];
  for (var i = 1; i <= nums.length; i++) {
    if (i < nums.length && nums[i] === ant + 1) { ant = nums[i]; continue; }
    out.push(ini === ant ? String(ini) : ini + '–' + ant);
    if (i < nums.length) { ini = nums[i]; ant = nums[i]; }
  }
  return out.join(', ');
}

// ── o bloco do graphe.js (sem alteração) ───────────────────────────────────────────────────────────────────────
var ANON_COMPACTO_ROTULO = 'COMPACTAÇÃO:';
var ANON_COMPACTO_FIM = '===== FIM DOS AUTOS';
var ANON_COMPACTO_MARCA_LINHAS = 12;    // linhas só com 1–3 dígitos na página…
var ANON_COMPACTO_MARCA_COLUNAS = 6;    // …espalhadas em colunas diferentes: marca-d'água na diagonal, não coluna de tabela
var ANON_RE_COMPACTO_INVISIVEL = /[\u0000-\u0008\u000B-\u001F\u007F­​-‍⁠﻿]/g;
var ANON_RE_COMPACTO_ESPACO = /[\t   -   　]/g;
var ANON_RE_COMPACTO_FRAG = /^( *)\d{1,3} *$/;
// (até a data e o SIGILOSO, não até o fim da linha: o "Num. … - Pág." que o leiaute puser na mesma linha fica)
var ANON_RE_COMPACTO_GERADO = / *Este +documento +foi +gerado +pelo +usu[áa]rio(?![A-Za-zÀ-ÿ])(?:(?:(?! {3}).){0,80}? +em +(\d{2}\/\d{2}\/\d{4})(?: +\d{2}:\d{2}(?::\d{2})?)?|(?:(?! {3}).){0,80})(?: +SIGILOSO(?![A-Za-zÀ-ÿ]))?/i;
var ANON_RE_COMPACTO_GERADO_RESTO = /^ *(?:«[^»\n]{1,40}»|\[omitido\]|[\d.*xX\-]{3,14}) +em +(\d{2}\/\d{2}\/\d{4})(?: +\d{2}:\d{2}(?::\d{2})?)?(?: +SIGILOSO)? *$/;
var ANON_RE_COMPACTO_SIMP = / *Este +arquivo +foi +gerado +atrav[ée]s +[dn]o +SIMP(?![A-Za-zÀ-ÿ])(?: *- *MPMT)?(?: +utilizando +a +integra[çc][ãa]o +MNI)?/gi;
var ANON_RE_COMPACTO_NUMDOC = / *N[úu]mero +do +documento *: *\d{15,}/gi;
var ANON_RE_COMPACTO_URL_PJE = / *https?:\/\/\S*\/Processo\/ConsultaDocumento\/listView\.seam\?x=\d+/gi;
var ANON_RE_COMPACTO_URL_PJE_INTEIRA = /^https?:\/\/\S*\/Processo\/ConsultaDocumento\/listView\.seam\?x=\d+$/i;
var ANON_RE_COMPACTO_TEM_PJE = /N[úu]mero +do +documento *: *\d{15,}|listView\.seam/i;
var ANON_RE_COMPACTO_SO_NUMDOC = /^ *\d{29} *$/;
var ANON_RE_COMPACTO_MARCADOR = /^===== PÁGINA (\d+) =====[ \t]*$/gm;
var ANON_RE_COMPACTO_MARCADOR_1 = /^===== PÁGINA (\d+) =====[ \t]*(?:\n|$)/;
var ANON_RE_COMPACTO_LINHA_FIM = /\n*^===== FIM DOS AUTOS[^\n]*$/gm;
var ANON_RE_COMPACTO_LINHA_CAB = /^COMPACTAÇÃO:[^\n]*\n?/m;

/** O que a compactação tirou (vai para a linha "COMPACTAÇÃO:" do cabeçalho). */
function _anonCompactoEstado_() {
  return { paginas: 0, rodapes: 0, marca: [], marcaLinhas: 0, geradoEm: '', sigiloso: false, antes: 0, depois: 0 };
}

/** A página sem a marca-d'água de dígitos: com 12+ linhas só de 1–3 dígitos, em 6+ colunas, essas linhas saem (e o branco
 *  que elas deixam encolhe para uma linha). O resto da diagramação fica: é o que o PDF anonimizado mostra.
 *  { texto, n } — n = linhas tiradas (0 = a página não tem a marca e volta como veio). */
function _anonSemMarcaDagua_(pagina) {
  var s = String(pagina == null ? '' : pagina);
  var ls = s.split('\n'), frag = {}, n = 0, colunas = {}, nCol = 0, i, m;
  if (ls.length < ANON_COMPACTO_MARCA_LINHAS) return { texto: s, n: 0 };
  for (i = 0; i < ls.length; i++) {
    if ((m = ANON_RE_COMPACTO_FRAG.exec(ls[i].replace(/\t/g, ' '))) === null) continue;
    frag[i] = 1; n++;
    if (!colunas[m[1].length]) { colunas[m[1].length] = 1; nCol++; }
  }
  if (n < ANON_COMPACTO_MARCA_LINHAS || nCol < ANON_COMPACTO_MARCA_COLUNAS) return { texto: s, n: 0 };
  var out = [], branco = 0;
  for (i = 0; i < ls.length; i++) {
    if (frag[i]) continue;
    if (!ls[i].trim()) { if (++branco > 1) continue; } else branco = 0;
    out.push(ls[i]);
  }
  return { texto: out.join('\n'), n: n };
}

/** Uma linha: sem recuo e sem espaço no fim; "Nome........:" → "Nome:"; 4+ sinais iguais seguidos → 3; 3+ espaços → 2. */
function _anonCompactarLinha_(l) {
  l = l.replace(/^ +| +$/g, '');
  if (!l) return '';
  if (l.indexOf('....') >= 0) l = l.replace(/\.{4,} *:/g, ':');
  return l.replace(/([._\-=~*])\1{3,}/g, '$1$1$1').replace(/ {3,}/g, '  ');
}

/** O texto de UMA página (sem o marcador), compactado. `est` acumula o que saiu; `num` = o número da página. */
function _anonCompactarPagina_(pagina, est, num) {
  est = est || _anonCompactoEstado_();
  var s = String(pagina == null ? '' : pagina).replace(ANON_RE_COMPACTO_INVISIVEL, '').replace(ANON_RE_COMPACTO_ESPACO, ' ');
  var sm = _anonSemMarcaDagua_(s);
  if (sm.n) { s = sm.texto; est.marcaLinhas += sm.n; if (num && est.marca.indexOf(num) < 0) est.marca.push(num); }
  var temPje = ANON_RE_COMPACTO_TEM_PJE.test(s);
  var ls = s.split('\n'), out = [], branco = true, restoGerado = false, m;
  var conta = function () { est.rodapes++; return ''; };
  for (var i = 0; i < ls.length; i++) {
    var l = ls[i], tinha = l.length > 0 && /\S/.test(l);
    if (restoGerado && tinha) {
      // o carimbo sobreposto: "…gerado pelo usuário «X»" numa linha e "«Y» em dd/mm/aaaa" na de baixo
      restoGerado = false;
      if ((m = ANON_RE_COMPACTO_GERADO_RESTO.exec(l)) !== null) {
        if (!est.geradoEm) est.geradoEm = m[1];
        if (/SIGILOSO/.test(l)) est.sigiloso = true;
        continue;
      }
    }
    if (l.length > 3) {
      if ((m = ANON_RE_COMPACTO_GERADO.exec(l)) !== null) {
        if (m[1]) { if (!est.geradoEm) est.geradoEm = m[1]; } else restoGerado = true;
        if (/SIGILOSO/.test(m[0])) est.sigiloso = true;
        est.rodapes++;
        l = l.slice(0, m.index) + l.slice(m.index + m[0].length);
      }
      if (l.indexOf('SIMP') >= 0) l = l.replace(ANON_RE_COMPACTO_SIMP, conta);
      if (temPje) {
        l = l.replace(ANON_RE_COMPACTO_NUMDOC, conta).replace(ANON_RE_COMPACTO_URL_PJE, conta);
        if (ANON_RE_COMPACTO_SO_NUMDOC.test(l)) { est.rodapes++; l = ''; }
        else if (l.indexOf('listView') >= 0 && ANON_RE_COMPACTO_URL_PJE_INTEIRA.test(l.replace(/ +/g, ''))) { est.rodapes++; l = ''; }   // a URL que o OCR partiu
      }
      l = _anonCompactarLinha_(l);
    } else l = l.replace(/^ +| +$/g, '');
    if (!l) {
      if (tinha) continue;   // a linha era só rodapé: sai sem deixar uma linha em branco no lugar
      if (!branco) { out.push(''); branco = true; }
      continue;
    }
    out.push(l);
    branco = false;
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out.join('\n');
}

/** Páginas com o marcador na 1ª linha ("===== PÁGINA n =====", como as do Incognitus): cada uma compactada, o marcador fica. */
function _anonCompactarPaginas_(paginas, est) {
  est = est || _anonCompactoEstado_();
  var out = (paginas || []).map(function (p, i) {
    p = String(p == null ? '' : p);
    est.antes += p.length;
    var m = ANON_RE_COMPACTO_MARCADOR_1.exec(p);
    var c = _anonCompactarPagina_(m ? p.slice(m[0].length) : p, est, m ? +m[1] : i + 1);
    c = m ? '===== PÁGINA ' + m[1] + ' =====' + (c ? '\n' + c : '') : c;
    est.depois += c.length;
    return c;
  });
  est.paginas += out.length;
  return out;
}

/** A linha que fecha os autos: quem lê (pessoa ou IA) confere que chegou ao fim do arquivo. */
function _anonLinhaFimDosAutos_(n) {
  return ANON_COMPACTO_FIM + ' — ' + n + (n === 1 ? ' página' : ' páginas') + ' =====';
}

/** O CORPO de um .txt de autos anonimizados (as páginas com "===== PÁGINA n =====" e, se houver, a PARTE 2 das
 *  transcrições, que fica como está): { texto, info }. Sem marcador de página, nada muda (info.paginas = 0). Refazer sobre
 *  um corpo já compactado não muda nada. */
function _anonCompactarCorpo_(corpo) {
  var s = String(corpo == null ? '' : corpo), est = _anonCompactoEstado_();
  est.antes = s.length;
  var q = s.indexOf(ANON_INICIO_PARTE2), parte2 = '';
  if (q >= 0) { parte2 = s.slice(q).replace(/\s+$/, ''); s = s.slice(0, q); }
  s = s.replace(ANON_RE_COMPACTO_LINHA_FIM, '');
  var marcas = [], m;
  ANON_RE_COMPACTO_MARCADOR.lastIndex = 0;
  while ((m = ANON_RE_COMPACTO_MARCADOR.exec(s)) !== null) marcas.push({ i: m.index, f: m.index + m[0].length, n: +m[1] });
  if (!marcas.length) { est.depois = est.antes; return { texto: String(corpo == null ? '' : corpo), info: est }; }
  var out = [], antes = s.slice(0, marcas[0].i).replace(/\s+$/, '');
  if (antes) out.push(antes);
  for (var k = 0; k < marcas.length; k++) {
    var c = _anonCompactarPagina_(s.slice(marcas[k].f, k + 1 < marcas.length ? marcas[k + 1].i : s.length), est, marcas[k].n);
    out.push('===== PÁGINA ' + marcas[k].n + ' =====' + (c ? '\n' + c : ''));
  }
  est.paginas = marcas.length;
  var texto = out.join('\n\n') + '\n\n' + _anonLinhaFimDosAutos_(marcas.length) + (parte2 ? '\n\n\n' + parte2 : '');
  est.depois = texto.length;
  return { texto: texto, info: est };
}

/** Soma o que saiu numa rodada ao que já tinha saído (o incremento do PJe: as páginas antigas já estão compactadas). */
function _anonCompactacaoSomar_(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  var marca = (a.marca || []).concat((b.marca || []).filter(function (n) { return (a.marca || []).indexOf(n) < 0; })).sort(function (x, y) { return x - y; });
  return { paginas: b.paginas || a.paginas || 0, rodapes: (a.rodapes || 0) + (b.rodapes || 0), marca: marca,
    marcaLinhas: (a.marcaLinhas || 0) + (b.marcaLinhas || 0), geradoEm: a.geradoEm || b.geradoEm || '', sigiloso: !!(a.sigiloso || b.sigiloso),
    antes: (a.antes || 0) + (b.antes || 0), depois: b.depois || a.depois || 0 };
}

/** A linha do cabeçalho: o que a compactação tirou e o que ficou. */
function _anonLinhaCompactacao_(info) {
  info = info || {};
  var saiu = [], rod = [];
  if (info.geradoEm) rod.push('PDF gerado em ' + info.geradoEm);
  if (info.sigiloso) rod.push('marcado SIGILOSO');
  if (info.rodapes) saiu.push(info.rodapes + (info.rodapes === 1 ? ' linha' : ' linhas') + ' de rodapé repetido do PJe/SIMP' + (rod.length ? ' (' + rod.join('; ') + ')' : ''));
  if (info.marca && info.marca.length) saiu.push('a marca-d\'água de dígitos ' + (info.marca.length === 1 ? 'da pág. ' : 'das págs. ') + _anonFaixas_(info.marca) +
    ' (' + (info.marcaLinhas || 0) + ' linhas)');
  return ANON_COMPACTO_ROTULO + ' texto sem recuo, sem espaços nem linhas em branco repetidos e sem caracteres invisíveis' +
    (saiu.length ? '; saíram ' + saiu.join(' e ') : '') + '. Ficaram os marcadores de página, o "Num. … - Pág.", os carimbos de assinatura e todo o ' +
    'conteúdo; a diagramação original está no PDF. Os autos terminam na linha "' + ANON_COMPACTO_FIM + '".';
}

/** O cabeçalho com a linha "COMPACTAÇÃO: …" logo antes do fim (troca a que houver; info nula só tira). */
function _anonCabComCompactacao_(cab, info) {
  var s = String(cab == null ? '' : cab).replace(ANON_RE_COMPACTO_LINHA_CAB, '');
  if (!info) return s;
  var k = s.lastIndexOf(ANON_FIM_CABECALHO), linha = _anonLinhaCompactacao_(info);
  return k >= 0 ? s.slice(0, k) + linha + '\n' + s.slice(k) : s.replace(/\s+$/, '') + '\n' + linha;
}

/** Um .txt inteiro (cabeçalho + corpo): { texto, info, mudou }. O que não é .txt de autos anonimizados volta como veio.
 *  No arquivo já compactado, a linha do cabeçalho fica como está (a conta do que saiu é a da primeira vez). */
function _anonCompactarTxt_(txt) {
  var s = String(txt == null ? '' : txt), p = s.indexOf(ANON_FIM_CABECALHO);
  if (p < 0) return { texto: s, info: null, mudou: false };
  var cab = s.slice(0, p + ANON_FIM_CABECALHO.length), r = _anonCompactarCorpo_(s.slice(p + ANON_FIM_CABECALHO.length).replace(/^\s+/, ''));
  if (!r.info.paginas) return { texto: s, info: r.info, mudou: false };
  var jaTinha = ANON_RE_COMPACTO_LINHA_CAB.test(cab);
  if (!jaTinha || r.info.rodapes || r.info.marcaLinhas) cab = _anonCabComCompactacao_(cab, r.info);
  var texto = cab + '\n\n' + r.texto + '\n';
  return { texto: texto, info: r.info, mudou: texto !== s };
}

/** Confere a compactação antes de gravar por cima: os mesmos marcadores de página, na mesma ordem, e as mesmas contagens
 *  do que não pode sair ("Num. … - Pág.", carimbos de assinatura, tokens fora do rodapé tirado). '' = confere; senão, o motivo. */
function _anonCompactacaoConfere_(antes, depois) {
  var a = String(antes == null ? '' : antes), b = String(depois == null ? '' : depois);
  var lista = function (s, re) { return (s.match(re) || []); };
  var pa = lista(a, /^===== PÁGINA \d+ =====/gm).join('|'), pb = lista(b, /^===== PÁGINA \d+ =====/gm).join('|');
  if (pa !== pb) return 'os marcadores de página mudaram';
  var conta = function (s, re) { return lista(s, re).length; };
  if (conta(a, /Num\. *\d+ *- *P[áa]g\./g) !== conta(b, /Num\. *\d+ *- *P[áa]g\./g)) return 'mudou a contagem de "Num. … - Pág."';
  var reAss = /assinad[oa] +(?:eletronicamente|digitalmente|de +forma +digital) +por/gi;
  if (conta(a, reAss) !== conta(b, reAss)) return 'mudou a contagem de carimbos de assinatura';
  // os tokens: só podem faltar os que estavam no rodapé "gerado pelo usuário «…»" (e na sobra "«…» em dd/mm/aaaa" dele)
  var noRodape = conta(a, /gerado +pelo +usu[áa]rio[^\n«]*«/gi) + conta(a, /^[ \t]*«[^»\n]{1,40}»[ \t]+em[ \t]+\d{2}\/\d{2}\/\d{4}/gm);
  var ta = conta(a, /«[^»\n]{1,60}»/g), tb = conta(b, /«[^»\n]{1,60}»/g);
  if (tb > ta || ta - tb > noRodape) return 'mudou a contagem de tokens (' + ta + ' → ' + tb + ')';
  return '';
}
// ── fim do bloco do graphe.js ──────────────────────────────────────────────────────────────────────────────────

var api = {
  estado: _anonCompactoEstado_, pagina: _anonCompactarPagina_, paginas: _anonCompactarPaginas_, corpo: _anonCompactarCorpo_,
  txt: _anonCompactarTxt_, semMarcaDagua: _anonSemMarcaDagua_, somar: _anonCompactacaoSomar_, linha: _anonLinhaCompactacao_,
  cabecalho: _anonCabComCompactacao_, fimDosAutos: _anonLinhaFimDosAutos_, confere: _anonCompactacaoConfere_, faixas: _anonFaixas_,
  FIM: ANON_COMPACTO_FIM, ROTULO: ANON_COMPACTO_ROTULO
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else raiz.Compactar = api;
})(typeof window !== 'undefined' ? window : globalThis);
