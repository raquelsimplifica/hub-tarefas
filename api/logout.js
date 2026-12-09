'use strict';
const { cookieHeader } = require('./_lib');

module.exports = function (req, res) {
  res.setHeader('Set-Cookie', cookieHeader('', 0));
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 302;
  res.setHeader('Location', '/login.html');
  res.end();
};
