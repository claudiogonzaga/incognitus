// Incognitus — a janela do ASSINAR (01/12/2026). Fluxo único: soltar os PDFs na área do Assinar (ou, no aplicativo, a
// Ação Rápida "Assinar com o Incognitus" do Finder / o item do menu do Windows) e eles saem assinados: no aplicativo,
// "<nome> (assinado).pdf" na mesma pasta; na web, o download (vários num .zip). Na primeira vez, o certificado A1 (.pfx)
// e a senha, uma vez só. O carimbo e a confirmação biométrica ficam nas Configurações.
// O PDF assinado é montado pelo assinatura.js; os comandos `assinatura_*` são do Rust no aplicativo e da camada do
// navegador (tauri-web.js) na web. A chave privada não passa por aqui: só a cadeia (pública) e a assinatura pronta.
(function () {
'use strict';
const ehWeb = () => document.documentElement.classList.contains('web');
const msgDe = (e) => String((e && e.message) || e || 'erro');
const b64 = {
  de: (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
  para: (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); },
};
let situacao = null, pfx = null, espera = [], fila = Promise.resolve();

const dataBr = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
const vencido = (iso) => /^\d{4}-\d{2}-\d{2}/.test(iso || '') && new Date(iso.slice(0, 10) + 'T23:59:59') < new Date();
function carimbo() {
  const v = String(estado.ajustes.assinaturaCarimbo || 'rodape-centro');
  if (v === 'nenhum') return { posicao: 'nenhum', lado: 'centro' };
  const [posicao, lado] = v.split('-');
  return { posicao: posicao === 'cabecalho' ? 'cabecalho' : 'rodape', lado: ['esquerda', 'centro', 'direita'].includes(lado) ? lado : 'centro' };
}

function desenhar() {
  const s = situacao || {}, ok = !!s.configurado;
  $('ass_config').hidden = ok;
  $('ass_alvo').hidden = !ok;
  const cert = ok ? s.titular + (s.validoAte ? ' · válido até ' + dataBr(s.validoAte) : '') : '';
  $('ass_cert').textContent = ok ? 'Certificado: ' + cert + (vencido(s.validoAte) ? ' — VENCIDO' : '') : '';
  $('ass_aj_cert').textContent = ok ? 'Certificado em uso: ' + cert + (s.emissor ? ' (emitido por ' + s.emissor + ')' : '') + '.'
    : 'Nenhum certificado configurado: abra o Assinar (no alto da janela) para escolher o seu.';
  $('bt_ass_esquecer').hidden = !ok;
  $('bt_ass_trocar').textContent = ok ? 'Trocar o certificado' : 'Configurar o certificado';
  $('op_ass_carimbo').value = estado.ajustes.assinaturaCarimbo || 'rodape-centro';
  const bio = !ehWeb() && s.biometriaDisponivel;
  $('ass_bio_rotulo').hidden = !bio;
  $('ass_bio_nome').textContent = /Win/.test(navigator.platform) ? 'Windows Hello' : 'Touch ID (ou a senha do Mac)';
  $('op_ass_bio').checked = !!s.biometria;
  $('op_ass_bio').disabled = !ok;
  const acao = $('bt_ass_acao');
  acao.hidden = ehWeb() || s.acaoRapida == null;
  acao.textContent = (s.acaoRapida ? 'Reinstalar' : 'Instalar') + (/Win/.test(navigator.platform) ? ' o “Assinar com o Incognitus” no menu do Windows' : ' a Ação Rápida “Assinar com o Incognitus” no Finder');
}

async function atualizar() {
  try { situacao = await invoke('assinatura_situacao'); } catch (e) { situacao = { configurado: false }; }
  desenhar();
  return situacao;
}

async function abrir() {
  mostrarAba('assinar');
  await atualizar();
  if (!situacao.configurado) setTimeout(() => $('bt_ass_pfx').focus(), 0);
}

// ── a configuração (uma vez) ───────────────────────────────────────────────────────────────────────────────────────
async function escolherPfx() {
  try {
    const c = ehWeb() ? await invoke('assinatura_escolher_certificado')
      : await T.dialog.open({ multiple: false, directory: false, filters: [{ name: 'Certificado A1', extensions: ['pfx', 'p12', 'PFX', 'P12'] }] });
    if (!c) return;
    pfx = c;
    $('ass_pfx_nome').textContent = nomeDe(c);
    $('bt_ass_guardar').disabled = !$('ass_senha').value;
    $('ass_senha').focus();
  } catch (e) { mostrarErroCfg(msgDe(e)); }
}
function mostrarErroCfg(t) { $('ass_cfg_msg').textContent = t || ''; $('ass_cfg_msg').hidden = !t; }
async function guardar() {
  const senha = $('ass_senha').value;
  if (!pfx || !senha) return;
  $('bt_ass_guardar').disabled = true;
  mostrarErroCfg('');
  try {
    situacao = await invoke('assinatura_configurar', { caminho: pfx, senha });
    $('ass_senha').value = '';
    pfx = null;
    $('ass_pfx_nome').textContent = '';
    desenhar();
    if (espera.length) { const p = espera; espera = []; assinar(p); }
  } catch (e) {
    mostrarErroCfg(msgDe(e));
    $('bt_ass_guardar').disabled = false;
  }
}

// ── o lote ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function linha(nome) {
  const li = document.createElement('li');
  li.className = 'andando';
  li.innerHTML = '<span class="st">…</span><span class="nome"></span><span class="det suave"></span>';
  li.querySelector('.nome').textContent = nome;
  $('ass_lista').prepend(li);
  return {
    ok(destino) {
      li.className = 'ok';
      li.querySelector('.st').textContent = '✓';
      li.querySelector('.nome').textContent = nomeDe(destino);
      li.querySelector('.det').textContent = 'assinado';
      if (!ehWeb()) {
        const b = document.createElement('button');
        b.className = 'ghost mini';
        b.textContent = 'Mostrar';
        b.onclick = () => invoke('revelar', { caminho: destino }).catch(() => {});
        li.appendChild(b);
      }
    },
    erro(t) { li.className = 'erro'; li.querySelector('.st').textContent = '✕'; li.querySelector('.det').textContent = t; },
  };
}

/** Assina os PDFs (caminhos do app; na web, os do armazenamento do navegador). Um lote de cada vez. */
function assinar(caminhos) {
  fila = fila.then(() => lote(caminhos)).catch((e) => registrar('assinar: ' + msgDe(e)));
  return fila;
}
async function lote(caminhos) {
  if (!caminhos || !caminhos.length) return;
  mostrarAba('assinar');
  if (!(await atualizar()).configurado) {
    espera = espera.concat(caminhos);
    mostrarErroCfg('Configure o certificado (uma vez só) e os ' + caminhos.length + ' PDF(s) serão assinados em seguida.');
    return;
  }
  const pdfs = [];
  for (const c of caminhos) {
    if (/\.pdf$/i.test(c)) pdfs.push(c);
    else linha(nomeDe(c)).erro('não é PDF');
  }
  if (!pdfs.length) return;
  const linhas = new Map(pdfs.map((c) => [c, linha(nomeDe(c))]));
  let cadeia;
  try {
    cadeia = (await invoke('assinatura_preparar')).map(b64.de);
  } catch (e) {
    for (const l of linhas.values()) l.erro(msgDe(e));
    return;
  }
  const assinador = { cadeia, assinar: async (bytes) => b64.de(await invoke('assinatura_assinar', { dados: b64.para(bytes) })) };
  const op = { carimbo: carimbo(), perfil: estado.ajustes.assinaturaPerfil === 'pbad' ? 'pbad' : 'adobe' };
  const prontos = [];
  for (const c of pdfs) {
    const l = linhas.get(c);
    try {
      const lido = await invoke('assinatura_ler', { caminho: c });
      const bytes = new Uint8Array(lido instanceof ArrayBuffer ? lido : lido.buffer || lido);
      const saida = await Assinatura.assinarPdf(bytes, assinador, Object.assign({ quando: new Date() }, op));
      const destino = await invoke('assinatura_gravar', { origem: c, dados: b64.para(saida) });
      prontos.push(destino);
      l.ok(destino);
    } catch (e) {
      l.erro(msgDe(e));
      registrar('assinar ' + nomeDe(c) + ': ' + msgDe(e));
    }
  }
  if (ehWeb() && prontos.length) await invoke('assinatura_entregar', { caminhos: prontos }).catch((e) => avisar(msgDe(e)));
}

/** Os PDFs soltos na janela com o Assinar aberto. */
function soltar(caminhos) { assinar(caminhos || []); }

/** Os PDFs que chegaram pela Ação Rápida / menu do Windows (`--assinar`), antes ou depois de a janela abrir. */
async function buscarPendentes() {
  try {
    const p = await invoke('assinatura_pendentes');
    if (p && p.length) assinar(p);
  } catch (e) { /* hospedado ou web: não há */ }
}

function ligar() {
  $('bt_assinar').onclick = abrir;
  $('bt_ass_voltar').onclick = () => mostrarAba('anon');
  $('bt_ass_pfx').onclick = escolherPfx;
  $('ass_senha').oninput = () => { $('bt_ass_guardar').disabled = !(pfx && $('ass_senha').value); };
  $('ass_senha').onkeydown = (ev) => { if (ev.key === 'Enter' && !$('bt_ass_guardar').disabled) guardar(); };
  $('bt_ass_guardar').onclick = guardar;
  $('bt_ass_pdfs').onclick = async () => {
    const r = await T.dialog.open({ multiple: true, directory: false, filters: [{ name: 'PDF', extensions: ['pdf', 'PDF'] }] });
    if (r) assinar([].concat(r));
  };
  $('op_ass_carimbo').onchange = () => { estado.ajustes.assinaturaCarimbo = $('op_ass_carimbo').value; gravarAjustes(); };
  $('op_ass_bio').onchange = async () => {
    try { situacao = await invoke('assinatura_biometria', { ligar: $('op_ass_bio').checked }); $('ass_aj_msg').textContent = ''; }
    catch (e) { $('ass_aj_msg').textContent = msgDe(e); }
    desenhar();
  };
  $('bt_ass_trocar').onclick = () => { $('dlg_ajustes').close(); abrir().then(() => { situacao = Object.assign({}, situacao, { configurado: false }); desenhar(); }); };
  $('bt_ass_esquecer').onclick = async () => {
    const ok = await T.dialog.ask('Esquecer o certificado? ' + (ehWeb() ? 'Ele sai da memória desta aba.' : 'A cópia dele e a senha saem deste computador (o seu arquivo .pfx original não muda).') +
      ' Para assinar de novo, será preciso escolhê-lo e digitar a senha outra vez.', { title: 'Incognitus', kind: 'warning' });
    if (!ok) return;
    try { await invoke('assinatura_esquecer'); $('ass_aj_msg').textContent = 'Certificado esquecido.'; }
    catch (e) { $('ass_aj_msg').textContent = msgDe(e); }
    await atualizar();
  };
  $('bt_ass_acao').onclick = async () => {
    try { situacao = Object.assign({}, situacao, { acaoRapida: await invoke('assinatura_acao_rapida') }); $('ass_aj_msg').textContent = 'Pronto: selecione PDFs e use “Assinar com o Incognitus”.'; }
    catch (e) { $('ass_aj_msg').textContent = msgDe(e); }
    desenhar();
  };
  $('bt_ajustes').addEventListener('click', () => { atualizar(); });
  if (T.event && T.event.listen) T.event.listen('incognitus-assinar', buscarPendentes).catch(() => {});
  atualizar().then(buscarPendentes);
}

window.AssinarJanela = { abrir, assinar, soltar, atualizar };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligar); else ligar();
})();
