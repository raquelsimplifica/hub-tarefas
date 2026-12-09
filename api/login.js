'use strict';
const { emFalta, palavraCerta, novaSessao, cookieHeader, readJson, send, sameSite, MAX_AGE } = require('./_lib');

/* Limite simples de tentativas por endereço. */
const falhas = new Map();
const JANELA = 15 * 60 * 1000;
const MAX_FALHAS = 6;

module.exports = async function (req, res) {
  try {
    if (req.method !== 'POST') return send(res, 405, { ok: false });
    if (!sameSite(req)) return send(res, 403, { ok: false });
    const falta = emFalta();
    if (falta.length) return send(res, 500, { ok: false, erro: 'Falta preencher na Vercel: ' + falta.join(', ') + '. Depois faz Redeploy.' });
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '?').split(',')[0].trim();
    const agora = Date.now();
    const reg = falhas.get(ip);
    const recente = reg && agora - reg.t < JANELA;
    if (recente && reg.n >= MAX_FALHAS) return send(res, 429, { ok: false, erro: 'Muitas tentativas. Espera uns minutos.' });
    const body = await readJson(req);
    const ok = typeof body.password === 'string' && body.password.length <= 200 && palavraCerta(body.password);
    if (!ok) {
      falhas.set(ip, { n: recente ? reg.n + 1 : 1, t: recente ? reg.t : agora });
      await new Promise(function (r) { setTimeout(r, 900); });
      return send(res, 401, { ok: false, erro: 'Palavra-passe errada.' });
    }
    falhas.delete(ip);
    res.setHeader('Set-Cookie', cookieHeader(novaSessao(), MAX_AGE));
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 500, { ok: false });
  }
};
