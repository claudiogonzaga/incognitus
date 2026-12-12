// Incognitus web — o Claude do gabinete (12/12/2026, pedido do usuário: "vamos tirar do Graphé o Claude e deixar o uso
// da API do Claude no Incognitus, para estimular a equipe a usar o Incognitus"; "elas vão usar a mesma chave da Anthropic
// que a minha… as contas que eu autorizar, além da minha, podem acessar"; "ter o acesso no Incognitus de qual é o saldo
// que eu tenho da Anthropic").
//
// - Registra a IA "Claude do gabinete" (provedor `gabinete`, no formato da Anthropic, sem chave nesta tela): o pedido vai
//   ao servidor (servidor/claude_gabinete.py), que põe a chave do promotor e debita o gasto, em dólar, da conta de quem
//   pediu. Só existe na web: o aplicativo de mesa continua com a chave de cada um.
// - A janela "Claude do gabinete" (botão no alto e no ⚙ da IA): a conta de quem usa, o gasto do mês e o teto; para o
//   promotor, o saldo estimado da Anthropic, as contas autorizadas (incluir, tirar, teto) e as chaves (que vão direto
//   ao servidor e não voltam à tela).
// Depende de tauri-web.js (window.IncognitusGoogle) e de modulo/ias.js (SkiaIas).
(function () {
  if (!window.SkiaIas || !window.IncognitusGoogle) return;
  const A = SkiaIas.PROVEDORES.anthropic;
  SkiaIas.PROVEDORES.gabinete = {
    rotulo: 'Claude do gabinete (chave do servidor)', curto: 'Claude do gabinete', a: 'ao Claude do gabinete', da: 'do Claude do gabinete',
    A: 'O Claude do gabinete', ondeChave: '', formaChave: '', semChave: true, formato: 'anthropic',
    modelos: A.modelos.slice(), esforcos: A.esforcos.slice(), padrao: A.padrao, esforcoPadrao: A.esforcoPadrao,
  };

  const $g = (id) => document.getElementById(id);
  const escg = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (v) => (v == null ? '—' : 'US$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const dataHora = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const st = { e: null, erro: '', ocupado: false };

  async function pedir(caminho, obj) {
    st.ocupado = true; desenhar();
    try { st.e = await IncognitusGoogle.gabinete(caminho, obj); st.erro = ''; } catch (e) { st.erro = String((e && e.message) || e); }
    st.ocupado = false; desenhar(); desenharCurto(); mostrarBotao();
    // quem está autorizado e nunca escolheu a IA do 🧠 começa no Claude do gabinete (para a equipe trocar o Graphé pelo Incognitus)
    try { if (st.e && st.e.autorizado && typeof estado !== 'undefined' && !estado.ajustes.iaProvedor) estado.ajustes.iaProvedor = 'gabinete'; } catch (x) { /* nada */ }
    return st.e;
  }
  const atualizar = () => pedir('estado', {});

  async function confirmar() {
    try { await IncognitusGoogle.entrarConta(); } catch (e) { st.erro = String((e && e.message) || e); desenhar(); return; }
    await atualizar();
  }

  // ── a janela ──
  function desenhar() {
    const el = $g('gb_corpo'); if (!el) return;
    const e = st.e;
    let h = '';
    if (st.erro) h += '<p class="msg-erro">' + escg(st.erro) + '</p>';
    if (!e) { el.innerHTML = h + '<p class="suave">' + (st.ocupado ? 'consultando o servidor…' : '') + '</p>'; return; }
    if (!e.conta) {
      h += '<p>Para usar o Claude do gabinete, o servidor precisa confirmar, pelo Google, qual é a sua conta.</p>' +
        '<p><button type="button" id="gb_confirmar">Confirmar a minha conta do Google</button></p>';
      el.innerHTML = h; return;
    }
    h += '<p class="gb-conta">Conta: <b>' + escg(e.conta) + '</b>' + (e.dono ? ' <span class="gb-selo">promotor</span>' : '') + '</p>';
    if (!e.autorizado) {
      el.innerHTML = h + '<p class="aviso">Esta conta ainda não está autorizada a usar o Claude do gabinete. Peça ao promotor que a inclua.</p>'; return;
    }
    if (!e.temChave) h += '<p class="aviso">A chave da Anthropic ainda não foi posta no servidor.' + (e.dono ? ' Ponha-a abaixo, em Chaves.' : ' Avise o promotor.') + '</p>';
    h += '<p>Gasto deste mês: <b>' + usd(e.gastoMesUsd) + '</b>' + (e.cotaUsd == null ? ' (sem teto)' : ' de ' + usd(e.cotaUsd)) +
      ' <span class="suave">· ' + (e.pedidosMes || 0) + ' pedido(s); valores estimados em dólar, pelos tokens de cada pedido</span></p>';
    if (e.dono) h += desenharDono(e);
    el.innerHTML = h;
  }

  function desenharDono(e) {
    const s = e.saldo || {};
    let h = '<h3>Saldo da Anthropic</h3>';
    if (s.estimado != null) {
      h += '<p class="gb-saldo">Saldo estimado: <b>' + usd(s.estimado) + '</b></p>' +
        '<p class="suave">Informado: ' + usd(s.informado.usd) + ' em ' + escg(dataHora(s.informado.em)) + '. A conta: ' + escg(s.como) + '.</p>';
    } else {
      h += '<p class="suave">A Anthropic não informa o saldo por programa. Abra a página de cobrança, veja o saldo e digite-o abaixo; daqui em diante o Incognitus desconta o que se gastar.</p>';
    }
    h += '<p>Gasto do mês registrado pela Anthropic (todos os programas que usam a chave, o Graphé inclusive): <b>' +
      (s.gastoMesAnthropic == null ? (s.temAdmin ? '—' : 'precisa da chave de administrador') : usd(s.gastoMesAnthropic)) + '</b>' +
      ' · pelo Incognitus: <b>' + usd(s.gastoMesAqui) + '</b></p>';
    if (s.erro) h += '<p class="msg-erro">' + escg(s.erro) + '</p>';
    h += '<form id="gb_form_saldo" class="linha gb-linha"><input id="gb_saldo" inputmode="decimal" placeholder="saldo que a página da Anthropic mostra agora (US$)">' +
      '<button type="submit" class="ghost pequeno">Informar o saldo</button>' +
      '<a class="gb-link" href="https://console.anthropic.com/settings/billing" target="_blank" rel="noopener">Abrir a cobrança da Anthropic ↗</a></form>';

    h += '<h3>Contas autorizadas</h3><p class="suave">Usam a sua chave pela conta Google delas, com o teto mensal de cada uma (vazio: o padrão, ' + usd(e.cotaPadraoUsd) + ').</p>';
    h += '<table class="gb-tabela"><thead><tr><th>Conta</th><th>Gasto no mês</th><th>Teto (US$)</th><th></th></tr></thead><tbody>' +
      ((e.contas || []).length ? e.contas.map((c) => '<tr><td>' + escg(c.email) + '</td><td>' + usd(c.gastoMesUsd) + ' <span class="suave">(' + c.pedidosMes + ')</span></td>' +
        '<td><input class="gb-cota" data-gb-cota="' + escg(c.email) + '" value="' + (c.cotaUsd == null ? '' : c.cotaUsd) + '" inputmode="decimal"></td>' +
        '<td><button type="button" class="ghost pequeno" data-gb-tirar="' + escg(c.email) + '">Tirar</button></td></tr>').join('')
        : '<tr><td colspan="4" class="suave">Nenhuma conta além da sua.</td></tr>') + '</tbody></table>';
    h += '<form id="gb_form_conta" class="linha gb-linha"><input id="gb_email" type="email" placeholder="conta Google a autorizar (ex.: nome@gmail.com)">' +
      '<button type="submit" class="ghost pequeno">Autorizar</button></form>';
    h += '<p class="dica">A conta autorizada também precisa ser convidada do Incognitus web (a lista de convidados do portal).</p>';

    h += '<h3>Chaves</h3><p class="suave">Vão direto ao servidor e não voltam a esta tela.</p>' +
      '<form id="gb_form_chave" class="linha gb-linha"><input id="gb_chave" type="password" autocomplete="off" placeholder="' + (e.temChave ? 'chave da API posta; cole outra para trocar' : 'chave da API (sk-ant-api…)') + '">' +
      '<button type="submit" class="ghost pequeno">Guardar</button></form>' +
      '<form id="gb_form_admin" class="linha gb-linha"><input id="gb_admin" type="password" autocomplete="off" placeholder="' + (s.temAdmin ? 'chave de administrador posta; cole outra para trocar' : 'chave de administrador (sk-ant-admin…), para o gasto real') + '">' +
      '<button type="submit" class="ghost pequeno">Guardar</button>' +
      '<a class="gb-link" href="https://console.anthropic.com/settings/admin-keys" target="_blank" rel="noopener">Criar a de administrador ↗</a></form>';
    return h;
  }

  // ── a linha curta no ⚙ da IA ──
  function desenharCurto() {
    const el = $g('ia_gabinete'); if (!el || el.hidden) return;
    const e = st.e;
    let t;
    if (st.erro && !e) t = '<span class="msg-erro">' + escg(st.erro) + '</span>';
    else if (!e) t = 'consultando o servidor…';
    else if (!e.conta) t = 'Falta confirmar a sua conta do Google.';
    else if (!e.autorizado) t = '<span class="msg-erro">A conta ' + escg(e.conta) + ' não está autorizada: peça ao promotor.</span>';
    else t = 'Usa a chave do gabinete, no servidor · ' + escg(e.conta) + ' · gasto do mês ' + usd(e.gastoMesUsd) + (e.cotaUsd == null ? '' : ' de ' + usd(e.cotaUsd)) +
      (e.dono && e.saldo && e.saldo.estimado != null ? ' · saldo estimado ' + usd(e.saldo.estimado) : '');
    el.innerHTML = '<p class="dica">' + t + ' <button type="button" class="ghost pequeno" id="gb_abrir2">Contas e saldo…</button></p>';
    $g('gb_abrir2').onclick = abrir;
  }

  function mostrarBotao() {
    const b = $g('bt_gabinete'); if (!b) return;
    b.hidden = !(st.e && st.e.autorizado);
    b.title = st.e && st.e.dono && st.e.saldo && st.e.saldo.estimado != null ? 'Claude do gabinete · saldo estimado ' + usd(st.e.saldo.estimado) : 'Claude do gabinete: gasto, contas e saldo';
  }

  function abrir() {
    const d = $g('dlg_gabinete'); if (!d) return;
    desenhar();
    if (!d.open) d.showModal();
    atualizar();
  }

  function ligar() {
    const d = $g('dlg_gabinete');
    if (!d) return;
    $g('bt_gb_fechar').onclick = () => d.close();
    if ($g('bt_gabinete')) $g('bt_gabinete').onclick = abrir;
    $g('gb_corpo').onclick = async (ev) => {
      const t = ev.target, ds = t.dataset || {};
      if (t.id === 'gb_confirmar') return confirmar();
      if (ds.gbTirar && await window.__TAURI__.dialog.ask('Tirar a conta ' + ds.gbTirar + '? Ela deixa de usar a chave do gabinete.', { okLabel: 'Tirar', cancelLabel: 'Cancelar' })) pedir('contas', { acao: 'tirar', email: ds.gbTirar });
    };
    $g('gb_corpo').onchange = (ev) => {
      const t = ev.target;
      if (t.dataset && t.dataset.gbCota) pedir('contas', { acao: 'cota', email: t.dataset.gbCota, cotaUsd: String(t.value).trim().replace(',', '.') || null });
    };
    $g('gb_corpo').onsubmit = (ev) => {
      ev.preventDefault();
      const f = ev.target.id;
      if (f === 'gb_form_saldo') { const v = $g('gb_saldo').value.trim(); if (v) pedir('saldo', { usd: v }); }
      else if (f === 'gb_form_conta') { const v = $g('gb_email').value.trim(); if (v) pedir('contas', { acao: 'incluir', email: v }); }
      else if (f === 'gb_form_chave') { const v = $g('gb_chave').value.trim(); $g('gb_chave').value = ''; if (v) pedir('chaves', { chave: v }); }
      else if (f === 'gb_form_admin') { const v = $g('gb_admin').value.trim(); $g('gb_admin').value = ''; if (v) pedir('chaves', { admin: v }); }
    };
    atualizar();   // para o botão do alto aparecer a quem está autorizado
  }

  window.IncognitusGabinete = {
    abrir, atualizar, estado: st,
    /** Chamado pelo ⚙ da IA a cada troca de IA: mostra a linha do gabinete só quando ele é o escolhido. */
    naJanelaDaIa(prov) {
      const el = $g('ia_gabinete'); if (!el) return;
      el.hidden = prov !== 'gabinete';
      if (!el.hidden) { desenharCurto(); atualizar(); }
    },
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligar); else ligar();
})();
