'use strict';
/* Lê os calendários do Google pelos endereços secretos iCal (variável GOOGLE_CALENDARIOS, opcional). Só leitura.
   Os endereços nunca saem do servidor nem vão para os registos. */
const { comSessao, send } = require('./_lib');

const FUSO = 'Europe/Lisbon';
const DIA = 86400000;
const SEMANA = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
/* Os calendários com estes nomes só entram na agenda por horas: não contam como compromisso nem descontam no tempo livre. */
const SO_AGENDA = ['rotinas', 'trabalho', 'estrategico', 'operacional', 'estudos', 'familia'];
function calendario(nome) {
  if (nome.indexOf('@') > -1) return 'principal';
  return nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '') || 'principal';
}

/* ---------- datas: uma "data de parede" é um UTC falso com a hora local ---------- */
const formatos = {};
function parede(instante, fuso) {
  let f = formatos[fuso];
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) { return parede(instante, FUSO); }
    formatos[fuso] = f;
  }
  const p = {};
  f.formatToParts(new Date(instante)).forEach(function (x) { p[x.type] = +x.value; });
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
function instante(w, fuso) {
  if (fuso === 'UTC') return w;
  const t = w - (parede(w, fuso) - w);
  return w - (parede(t, fuso) - t);
}
function data(valor, params) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(valor.trim());
  if (!m) return null;
  const w = Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  const diaInteiro = !m[4];
  const fuso = diaInteiro || m[7] ? 'UTC' : (params.TZID || FUSO);
  return { w: w, fuso: fuso, diaInteiro: diaInteiro, t: instante(w, fuso) };
}
function duracao(v) {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v || '');
  return m ? ((+m[1] || 0) * 7 + (+m[2] || 0)) * DIA + (+m[3] || 0) * 3600000 + (+m[4] || 0) * 60000 + (+m[5] || 0) * 1000 : 0;
}

/* ---------- leitura do ficheiro iCal ---------- */
function ler(texto) {
  const linhas = texto.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const eventos = [];
  let nome = '', ev = null, dentro = 0;
  linhas.forEach(function (l) {
    const m = /^([A-Za-z0-9-]+)((?:;[^=;:]+=(?:"[^"]*"|[^;:]*))*):(.*)$/.exec(l);
    if (!m) return;
    const chave = m[1].toUpperCase(), valor = m[3], params = {};
    m[2].replace(/;([^=;]+)=("[^"]*"|[^;]*)/g, function (_, k, v) { params[k.toUpperCase()] = v.replace(/^"|"$/g, ''); });
    if (chave === 'BEGIN') { if (valor === 'VEVENT') ev = { fora: [], pessoas: [] }; else if (ev) dentro++; return; }
    if (chave === 'END') { if (valor === 'VEVENT') { if (ev) eventos.push(ev); ev = null; } else if (ev) dentro--; return; }
    if (!ev) { if (chave === 'X-WR-CALNAME') nome = valor; return; }
    if (dentro) return; /* alarmes */
    if (chave === 'DTSTART') ev.inicio = data(valor, params);
    else if (chave === 'DTEND') ev.fim = data(valor, params);
    else if (chave === 'DURATION') ev.dur = duracao(valor);
    else if (chave === 'RECURRENCE-ID') ev.original = data(valor, params);
    else if (chave === 'EXDATE') valor.split(',').forEach(function (v) { const d = data(v, params); if (d) ev.fora.push(d.t); });
    else if (chave === 'RRULE') ev.regra = valor.split(';').reduce(function (r, p) { const i = p.indexOf('='); r[p.slice(0, i)] = p.slice(i + 1); return r; }, {});
    else if (chave === 'SUMMARY') ev.titulo = valor.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
    else if (chave === 'UID') ev.uid = valor;
    else if (chave === 'STATUS') ev.estado = valor.toUpperCase();
    else if (chave === 'TRANSP') ev.transp = valor.toUpperCase();
    else if (chave === 'ATTENDEE') ev.pessoas.push({ email: valor.replace(/^mailto:/i, '').toLowerCase(), resposta: params.PARTSTAT });
  });
  return { nome: nome, eventos: eventos };
}

/* ---------- repetições ---------- */
function calha(r, ini, w) { /* a regra calha neste dia? (ini e w são datas de parede) */
  const a = new Date(ini), b = new Date(w), n = +r.INTERVAL || 1;
  const sem = function (d) { return (d.getUTCDay() + 6) % 7; };
  const dias = Math.round((w - ini) / DIA);
  const porDia = r.BYDAY ? r.BYDAY.split(',') : null;
  const doMes = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null;
  const meses = r.BYMONTH ? r.BYMONTH.split(',').map(Number) : null;
  if (meses && meses.indexOf(b.getUTCMonth() + 1) < 0) return false;
  if (r.FREQ === 'DAILY') return dias % n === 0 && (!porDia || porDia.indexOf(SEMANA[sem(b)]) > -1);
  if (r.FREQ === 'WEEKLY') {
    const primeiro = Math.max(0, SEMANA.indexOf(r.WKST || 'MO'));
    const base = ini - ((sem(a) - primeiro + 7) % 7) * DIA;
    if (Math.floor((w - base) / (7 * DIA)) % n !== 0) return false;
    return porDia ? porDia.indexOf(SEMANA[sem(b)]) > -1 : sem(a) === sem(b);
  }
  if (r.FREQ === 'MONTHLY' || r.FREQ === 'YEARLY') {
    const salto = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
    if (r.FREQ === 'MONTHLY' && salto % n !== 0) return false;
    if (r.FREQ === 'YEARLY') {
      if ((b.getUTCFullYear() - a.getUTCFullYear()) % n !== 0) return false;
      if (!meses && a.getUTCMonth() !== b.getUTCMonth()) return false;
    }
    const ultimo = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + 1, 0)).getUTCDate();
    const dia = b.getUTCDate();
    if (doMes) return doMes.some(function (x) { return (x > 0 ? x : ultimo + x + 1) === dia; });
    if (porDia) {
      const posicoes = r.BYSETPOS ? r.BYSETPOS.split(',').map(Number) : null;
      if (posicoes) {
        const todos = [];
        for (let d = 1; d <= ultimo; d++) if (porDia.indexOf(SEMANA[sem(new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), d)))]) > -1) todos.push(d);
        return posicoes.some(function (p) { return todos[p > 0 ? p - 1 : todos.length + p] === dia; });
      }
      return porDia.some(function (x) {
        const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(x);
        if (!m || m[2] !== SEMANA[sem(b)]) return false;
        const k = +m[1] || 0;
        return !k || (k > 0 ? Math.ceil(dia / 7) === k : Math.ceil((ultimo - dia + 1) / 7) === -k);
      });
    }
    return a.getUTCDate() === dia;
  }
  return false;
}
function inicios(ev, ate) {
  if (!ev.regra) return [ev.inicio.t];
  const r = ev.regra, out = [];
  const limite = r.UNTIL ? data(r.UNTIL, {}) : null;
  /* um UNTIL só com dia inclui esse dia inteiro */
  const fimRegra = limite ? limite.t + (limite.diaInteiro ? DIA - 1 : 0) : Infinity;
  let vistos = 0;
  for (let i = 0, w = ev.inicio.w; i < 8000; i++, w += DIA) {
    if (i && !calha(r, ev.inicio.w, w)) continue;
    const t = instante(w, ev.inicio.fuso);
    if (t > ate || t > fimRegra || (r.COUNT && vistos >= +r.COUNT)) break;
    /* O Google deixa de mostrar uma repetição diária sem fim ao fim de 730 vezes; o hub faz o mesmo. */
    if (r.FREQ === 'DAILY' && !r.UNTIL && !r.COUNT && vistos >= 730) break;
    vistos++;
    out.push(t);
  }
  return out;
}

/* Compromissos entre dois dias (AAAA-MM-DD), já na hora de Lisboa. */
function compromissos(ficheiros, de, ate) {
  const iso = function (w) { return new Date(w).toISOString().slice(0, 10); };
  const fimPedido = Date.parse(ate + 'T23:59:59Z') + DIA;
  const out = new Map();
  const lidos = ficheiros.map(ler);
  /* Uma hora de onde se mudou uma repetição fica vazia, mesmo que o Google a traga noutra série ou noutro ficheiro. */
  const chaveHora = function (cal, ev, t) { return calendario(cal.nome) + '|' + (ev.titulo || '').toLowerCase().trim() + '|' + t; };
  const saidos = new Set();
  lidos.forEach(function (cal) {
    cal.eventos.forEach(function (e) { if (e.original && e.inicio && e.inicio.t !== e.original.t) saidos.add(chaveHora(cal, e, e.original.t)); });
  });
  lidos.forEach(function (cal) {
    const eu = cal.nome.indexOf('@') > -1 ? cal.nome.toLowerCase() : '';
    const qual = calendario(cal.nome), soAgenda = SO_AGENDA.indexOf(qual) > -1;
    const mudados = new Set(cal.eventos.filter(function (e) { return e.original; }).map(function (e) { return e.uid + '|' + e.original.t; }));
    cal.eventos.forEach(function (ev) {
      if (!ev.inicio || ev.estado === 'CANCELLED') return;
      if (eu && ev.pessoas.some(function (p) { return p.email === eu && p.resposta === 'DECLINED'; })) return;
      const comprimento = ev.fim ? ev.fim.t - ev.inicio.t : ev.dur || (ev.inicio.diaInteiro ? DIA : 0);
      inicios(ev, fimPedido).forEach(function (t) {
        if (ev.regra && (ev.fora.indexOf(t) > -1 || mudados.has(ev.uid + '|' + t) || saidos.has(chaveHora(cal, ev, t)))) return;
        const titulo = (ev.titulo || 'Sem título').slice(0, 120);
        const juntar = function (d, h, min, livre) {
          const chave = d + '|' + h + '|' + min + '|' + titulo.toLowerCase().trim();
          /* repetido em dois calendários: fica o que conta como compromisso */
          if (d < de || d > ate || (soAgenda && out.has(chave) && !out.get(chave).extra)) return;
          out.set(chave, { t: titulo, d: d, h: h, min: min, livre: livre, c: qual, extra: soAgenda });
        };
        if (ev.inicio.diaInteiro) {
          for (let x = t, n = 0; x < t + Math.max(comprimento, DIA) && n < 62; x += DIA, n++) juntar(iso(x), '', 0, true);
          return;
        }
        const w = parede(t, FUSO);
        juntar(iso(w), new Date(w).toISOString().slice(11, 16), Math.min(720, Math.round(comprimento / 60000)), ev.transp === 'TRANSPARENT');
      });
    });
  });
  return Array.from(out.values()).sort(function (a, b) { return (a.d + a.h).localeCompare(b.d + b.h); });
}

async function descarregar(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('calendário: ' + r.status);
  return r.text();
}

module.exports = async function (req, res) {
  try {
    if (req.method !== 'GET') return send(res, 405, { ok: false });
    if (!comSessao(req)) return send(res, 401, { ok: false });
    const urls = String(process.env.GOOGLE_CALENDARIOS || '').split(/[\s,;]+/).filter(function (x) { return x.startsWith('https://calendar.google.com/calendar/ical/'); });
    if (!urls.length) return send(res, 200, { ok: true, ligado: false, eventos: [] });
    const lidos = await Promise.allSettled(urls.map(descarregar));
    const bons = lidos.filter(function (x) { return x.status === 'fulfilled'; }).map(function (x) { return x.value; });
    const dia = function (n) { return new Date(parede(Date.now(), FUSO) + n * DIA).toISOString().slice(0, 10); };
    return send(res, 200, { ok: true, ligado: true, falhas: urls.length - bons.length, eventos: compromissos(bons, dia(-14), dia(70)) });
  } catch (e) {
    console.error('calendario:', e.name);
    return send(res, 500, { ok: false });
  }
};
module.exports.compromissos = compromissos;
