const crypto = require('crypto');

function getSecret() {
  return process.env.SESSION_SECRET || 'changez-moi-dans-la-configuration-azure';
}

function sign(expiry) {
  return crypto.createHmac('sha256', getSecret()).update(String(expiry)).digest('hex');
}

function createSessionCookie() {
  const expiry = Date.now() + 7 * 24 * 3600 * 1000; // 7 jours
  const token = `${expiry}.${sign(expiry)}`;
  return `ff_session=${token}; HttpOnly; Secure; SameSite=Lax; Max-Age=604800; Path=/`;
}

function clearSessionCookie() {
  return 'ff_session=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/';
}

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  });
  return out;
}

function isAuthenticated(req) {
  const cookies = parseCookies(req.headers && req.headers.cookie);
  const token = cookies['ff_session'];
  if (!token || !token.includes('.')) return false;
  const [expiryStr, sig] = token.split('.');
  const expiry = Number(expiryStr);
  if (!expiry || Number.isNaN(expiry) || Date.now() > expiry) return false;
  return sign(expiry) === sig;
}

module.exports = { createSessionCookie, clearSessionCookie, isAuthenticated };
