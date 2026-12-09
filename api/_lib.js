'use strict';
/* Funções partilhadas: sessão, palavra-passe e ligação ao Supabase. */
const crypto = require('crypto');

const COOKIE = 'hub_sess';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 dias
const PRECISAS = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'HUB_PASSWORD'];

/* O que ainda falta preencher na Vercel (só os nomes, nunca os valores). */
function emFalta() {
  return PRECISAS.filter(function (n) { return !String(process.env[n] || '').trim(); });
}
function need(name) {
  const v = String(process.env[name] || '').trim();
  if (!v) throw new Error('Falta a variável ' + name);
  return v;
}
function sha(t) { return crypto.createHash('sha256').update(t).digest(); }
function igual(a, b) { return crypto.timingSafeEqual(sha(a), sha(b)); }
/* Mudar a palavra-passe termina todas as sessões abertas. */
function assinar(exp) {
  return crypto.createHmac('sha256', sha(need('SUPABASE_SECRET_KEY') + '|' + need('HUB_PASSWORD'))).update('hub.' + exp).digest('hex');
}
function novaSessao() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return exp + '.' + assinar(exp);
}
function comSessao(req) {
  if (emFalta().length) return false;
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=(\\d+)\\.([a-f0-9]+)').exec(req.headers.cookie || '');
  return !!m && Number(m[1]) > Date.now() / 1000 && igual(m[2], assinar(m[1]));
}
function palavraCerta(pw) { return igual(String(pw).normalize('NFKC'), need('HUB_PASSWORD').normalize('NFKC')); }
function cookieHeader(valor, maxAge) {
  const seguro = process.env.HUB_INSECURE_COOKIE === '1' ? '' : '; Secure';
  return COOKIE + '=' + valor + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + seguro;
}
async function readJson(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
    if (Buffer.isBuffer(req.body)) return req.body.length ? JSON.parse(req.body.toString('utf8')) : {};
    return req.body;
  }
  const partes = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > 3500000) throw new Error('Pedido grande demais');
    partes.push(c);
  }
  const t = Buffer.concat(partes).toString('utf8');
  return t ? JSON.parse(t) : {};
}
function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
/* Só aceita pedidos feitos a partir do próprio site. */
function sameSite(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}
async function supabase(metodo, caminho, corpo) {
  const chave = need('SUPABASE_SECRET_KEY');
  const base = need('SUPABASE_URL').replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const h = { apikey: chave, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  if (chave.startsWith('eyJ')) h.Authorization = 'Bearer ' + chave; // chaves antigas
  const r = await fetch(base + '/rest/v1/' + caminho, { method: metodo, headers: h, body: corpo ? JSON.stringify(corpo) : undefined });
  const t = await r.text();
  let body = null;
  try { body = JSON.parse(t); } catch (e) { /* resposta sem JSON */ }
  return { status: r.status, body: body };
}

module.exports = { MAX_AGE, emFalta, comSessao, novaSessao, palavraCerta, cookieHeader, readJson, send, sameSite, supabase };
