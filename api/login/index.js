const { createSessionCookie } = require('../shared/auth');

module.exports = async function (context, req) {
  const password = (req.body && req.body.password) || '';
  const expected = process.env.APP_PASSWORD;

  if (!expected) {
    context.res = {
      status: 500,
      body: { ok: false, error: "Aucun mot de passe n'est configuré côté serveur (variable APP_PASSWORD manquante dans la configuration Azure)." }
    };
    return;
  }

  if (password !== expected) {
    context.res = { status: 401, body: { ok: false, error: 'Mot de passe incorrect.' } };
    return;
  }

  context.res = {
    status: 200,
    headers: { 'Set-Cookie': createSessionCookie() },
    body: { ok: true }
  };
};
