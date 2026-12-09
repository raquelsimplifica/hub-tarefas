'use strict';
/* Entrega o gestor de tarefas, só a quem entrou com a palavra-passe. */
const fs = require('fs');
const path = require('path');
const { comSessao } = require('./_lib');

module.exports = function (req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!comSessao(req)) {
    res.statusCode = 302;
    res.setHeader('Location', '/login.html');
    return res.end();
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.end(fs.readFileSync(path.join(__dirname, '..', 'private', 'tarefas.html'), 'utf8'));
};
