// node testes/sinc/oauth_semana.test.mjs — testa o fluxo de acesso Google de 7 dias no _middleware.js do portal
// (dados fictícios; sem rede real).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const mwCaminho = process.env.MIDDLEWARE_PATH || path.resolve(aqui, '../../../consciencia-sinc-abas/functions/incognitus/webapp/_middleware.js');
if (!fs.existsSync(mwCaminho)) {
  console.log('oauth_semana: pulado (middleware não encontrado em ' + mwCaminho + ')');
  process.exit(0);
}
const { onRequest } = await import(pathToFileURL(mwCaminho).href);

const ORIGIN = 'https://consciencia.eco.br';
const BASE = '/incognitus/webapp';
const EMAIL = 'pessoa.ficticia@exemplo.test';
const ENV = {
  INCOGNITUS_WEB_CLIENTE: '1234567890-ficticio.apps.googleusercontent.com',
  INCOGNITUS_WEB_CLIENTE_SEGREDO: 'segredo-oauth-ficticio-para-teste',
  INCOGNITUS_WEB_CONVIDADOS: EMAIL,
  INCOGNITUS_WEB_SEGREDO: 'segredo-hmac-ficticio-para-teste-2026',
};

const enc = new TextEncoder();
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function fazerCookieSessao(email) {
  const dados = b64url(enc.encode(JSON.stringify({ e: email, x: Date.now() + 30 * 86400000 })));
  const k = await crypto.subtle.importKey('raw', enc.encode(ENV.INCOGNITUS_WEB_SEGREDO), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64url(await crypto.subtle.sign('HMAC', k, enc.encode(dados)));
  return 'incognitus_web=' + dados + '.' + sig;
}
const cookieSessao = await fazerCookieSessao(EMAIL);

let fetchMock = async () => { throw new Error('fetch inesperado'); };
globalThis.fetch = (url, op) => fetchMock(String(url), op || {});

async function chamar(caminho, { method = 'GET', cookies = [cookieSessao], body, origin = ORIGIN, env = ENV } = {}) {
  const headers = new Headers();
  if (cookies && cookies.length) headers.set('Cookie', cookies.join('; '));
  if (origin) headers.set('Origin', origin);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const req = new Request(ORIGIN + BASE + caminho, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  return onRequest({ request: req, env, next: async () => new Response('ok') });
}
const pegarCookieGoogle = (res) => {
  const sc = res.headers.get('Set-Cookie') || '';
  const m = sc.match(/incognitus_google_rt=([^;]*)/);
  return m ? 'incognitus_google_rt=' + m[1] : '';
};

let ok = 0;
async function t(nome, fn) {
  try { await fn(); ok++; } catch (e) { console.error('✗ ' + nome + '\n  ' + (e.stack || e.message)); process.exitCode = 1; }
}

await t('google-cliente informa temRefresh=true e diasGoogle=7 quando segredo existe (e false sem segredo)', async () => {
  const r1 = await chamar('/google-cliente');
  assert.equal(r1.status, 200);
  const j1 = await r1.json();
  assert.equal(j1.temRefresh, true);
  assert.equal(j1.temSessaoGoogle, false);
  assert.equal(j1.diasGoogle, 7);
  const r2 = await chamar('/google-cliente', { env: Object.assign({}, ENV, { INCOGNITUS_WEB_CLIENTE_SEGREDO: '' }) });
  const j2 = await r2.json();
  assert.equal(j2.temRefresh, false);
});

let cookieGoogle = '';
await t('google-trocar troca code por access_token + refresh_token cifrado em cookie HttpOnly de 7 dias', async () => {
  let corpoToken = '';
  fetchMock = async (url, op) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      corpoToken = op.body;
      return new Response(JSON.stringify({
        access_token: 'ya29.ficticio-1', expires_in: 3600, refresh_token: '1//rt-ficticio-1',
        scope: 'https://www.googleapis.com/auth/drive.file openid email',
      }), { status: 200 });
    }
    if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) {
      return new Response(JSON.stringify({ email: EMAIL }), { status: 200 });
    }
    throw new Error('url inesperada: ' + url);
  };
  const r = await chamar('/google-trocar', { method: 'POST', body: { code: '4/codigo-ficticio' } });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.equal(j.access_token, 'ya29.ficticio-1');
  assert.ok(j.ate > Date.now() + 6 * 86400000, 'validade de ~7 dias');
  const params = new URLSearchParams(corpoToken);
  assert.equal(params.get('grant_type'), 'authorization_code');
  assert.equal(params.get('redirect_uri'), 'postmessage');
  assert.equal(params.get('client_secret'), ENV.INCOGNITUS_WEB_CLIENTE_SEGREDO);
  const sc = r.headers.get('Set-Cookie') || '';
  assert.match(sc, /incognitus_google_rt=[^;]+/);
  assert.match(sc, /Max-Age=604800/);
  assert.match(sc, /HttpOnly/);
  assert.match(sc, /Secure/);
  assert.match(sc, /SameSite=Lax/);
  assert.ok(!sc.includes('rt-ficticio-1'), 'refresh_token nunca aparece em claro no cookie');
  cookieGoogle = pegarCookieGoogle(r);
  // agora google-cliente reconhece a sessão Google ativa
  const rc = await chamar('/google-cliente', { cookies: [cookieSessao, cookieGoogle] });
  const jc = await rc.json();
  assert.equal(jc.temSessaoGoogle, true);
  assert.ok(jc.ateGoogle > Date.now() + 6 * 86400000);
});

await t('google-trocar recusa outra origem, escopo sem drive.file ou conta diferente da sessão', async () => {
  const rOrig = await chamar('/google-trocar', { method: 'POST', body: { code: 'x' }, origin: 'https://site-estranho.test' });
  assert.equal(rOrig.status, 403);
  let revogado = '';
  fetchMock = async (url) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'ya29.bad', refresh_token: '1//rt-bad', scope: 'openid email' }), { status: 200 });
    }
    if (url.startsWith('https://oauth2.googleapis.com/revoke')) { revogado = url; return new Response('', { status: 200 }); }
    throw new Error('url inesperada: ' + url);
  };
  const rEsc = await chamar('/google-trocar', { method: 'POST', body: { code: 'x' } });
  assert.equal(rEsc.status, 403);
  assert.ok(revogado.includes('rt-bad'), 'revogou o token sem escopo');
  revogado = '';
  fetchMock = async (url) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'ya29.outro', refresh_token: '1//rt-outro', scope: 'https://www.googleapis.com/auth/drive.file openid email' }), { status: 200 });
    }
    if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) return new Response(JSON.stringify({ email: 'outra@exemplo.test' }), { status: 200 });
    if (url.startsWith('https://oauth2.googleapis.com/revoke')) { revogado = url; return new Response('', { status: 200 }); }
    throw new Error('url inesperada: ' + url);
  };
  const rEmail = await chamar('/google-trocar', { method: 'POST', body: { code: 'x' } });
  assert.equal(rEmail.status, 403);
  assert.ok(revogado.includes('rt-outro'), 'revogou o token de outra conta');
});

await t('google-renovar renova silenciosamente e acompanha rotação de refresh_token', async () => {
  let corpo = '';
  fetchMock = async (url, op) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      corpo = op.body;
      return new Response(JSON.stringify({ access_token: 'ya29.ficticio-2', expires_in: 3600, refresh_token: '1//rt-ficticio-2' }), { status: 200 });
    }
    throw new Error('url inesperada: ' + url);
  };
  const r = await chamar('/google-renovar', { method: 'POST', cookies: [cookieSessao, cookieGoogle] });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.equal(j.access_token, 'ya29.ficticio-2');
  assert.equal(new URLSearchParams(corpo).get('refresh_token'), '1//rt-ficticio-1');
  const novoCookie = pegarCookieGoogle(r);
  assert.ok(novoCookie && novoCookie !== cookieGoogle, 'atualizou o cookie cifrado com o refresh_token rotacionado');
  cookieGoogle = novoCookie;
});

await t('google-renovar limpa cookie em invalid_grant e preserva cookie em falha temporária 503', async () => {
  fetchMock = async () => new Response(JSON.stringify({ error: 'temporarily_unavailable' }), { status: 503 });
  const r503 = await chamar('/google-renovar', { method: 'POST', cookies: [cookieSessao, cookieGoogle] });
  const j503 = await r503.json();
  assert.equal(j503.ok, false);
  assert.equal(j503.rede, true);
  assert.equal(j503.vencido, false);
  assert.ok(!(r503.headers.get('Set-Cookie') || '').includes('Max-Age=0'), 'não apaga o cookie em erro transitório');

  fetchMock = async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
  const rRev = await chamar('/google-renovar', { method: 'POST', cookies: [cookieSessao, cookieGoogle] });
  const jRev = await rRev.json();
  assert.equal(jRev.ok, false);
  assert.equal(jRev.vencido, true);
  assert.match(rRev.headers.get('Set-Cookie') || '', /Max-Age=0/);
});

await t('google-sair revoga e apaga o cookie; /sair apaga os dois cookies', async () => {
  let revogado = '';
  fetchMock = async (url) => { revogado = url; return new Response('', { status: 200 }); };
  const r = await chamar('/google-sair', { method: 'POST', cookies: [cookieSessao, cookieGoogle] });
  assert.equal(r.status, 200);
  assert.ok(revogado.includes('rt-ficticio-2'));
  assert.match(r.headers.get('Set-Cookie') || '', /incognitus_google_rt=.*Max-Age=0/);

  const rs = await chamar('/sair', { method: 'GET', cookies: [cookieSessao, cookieGoogle] });
  assert.equal(rs.status, 302);
  const todosSc = typeof rs.headers.getSetCookie === 'function' ? rs.headers.getSetCookie().join(' | ') : (rs.headers.get('Set-Cookie') || '');
  assert.match(todosSc, /incognitus_web=.*Max-Age=0/);
  assert.match(todosSc, /incognitus_google_rt=.*Max-Age=0/);
});

console.log('oauth_semana: ' + ok + ' testes passaram' + (process.exitCode ? ' (com falhas)' : ''));
