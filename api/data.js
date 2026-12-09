'use strict';
/* Lê e grava as tarefas no Supabase, só com sessão iniciada. */
const { comSessao, readJson, send, sameSite, supabase } = require('./_lib');

const KEY = 'tarefas-v1';
const SEM_LIGACAO = 'Não consegui falar com o Supabase. Confirma o endereço e a chave na Vercel, e que correste o ficheiro supabase.sql.';

module.exports = async function (req, res) {
  try {
    if (!comSessao(req)) return send(res, 401, { ok: false });

    if (req.method === 'GET') {
      const r = await supabase('GET', 'hub_docs?select=value,updated&key=eq.' + KEY);
      if (r.status !== 200 || !Array.isArray(r.body)) return send(res, 502, { ok: false, erro: SEM_LIGACAO });
      if (!r.body.length) return send(res, 200, { ok: true, found: false });
      return send(res, 200, { ok: true, found: true, value: r.body[0].value, updated: r.body[0].updated });
    }

    if (req.method === 'POST') {
      if (!sameSite(req)) return send(res, 403, { ok: false });
      const b = await readJson(req);
      if (b.key !== KEY || typeof b.value !== 'string' || b.value.length > 1900000) return send(res, 400, { ok: false });
      const updated = new Date().toISOString();
      const base = typeof b.base === 'string' && b.base ? b.base : null;
      /* só grava se ninguém tiver gravado entretanto (outro separador ou o telemóvel) */
      const r = base
        ? await supabase('PATCH', 'hub_docs?key=eq.' + KEY + '&updated=eq.' + encodeURIComponent(base), { value: b.value, updated: updated })
        : await supabase('POST', 'hub_docs', { key: KEY, value: b.value, updated: updated });
      if (r.status === 409 || (base && r.status === 200 && Array.isArray(r.body) && !r.body.length)) return send(res, 409, { ok: false, conflito: true });
      if (r.status !== 200 && r.status !== 201) return send(res, 502, { ok: false, erro: SEM_LIGACAO });
      return send(res, 200, { ok: true, updated: updated });
    }

    return send(res, 405, { ok: false });
  } catch (e) {
    return send(res, 500, { ok: false });
  }
};
