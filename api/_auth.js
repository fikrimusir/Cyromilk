const jwt = require('jsonwebtoken');
const cookie = require('cookie');

const COOKIE_NAME = 'cryomilk_session';

function getJwtSecret() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
    throw new Error('Server misconfiguration: JWT_SECRET must be set (min 16 chars).');
  }
  return process.env.JWT_SECRET;
}

function setAuthCookie(res, payload) {
  const token = jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
  // Session cookie (no maxAge/expires) so closing the browser window clears it.
  const serialized = cookie.serialize(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/'
  });
  res.setHeader('Set-Cookie', serialized);
}

function clearAuthCookie(res) {
  const serialized = cookie.serialize(COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0
  });
  res.setHeader('Set-Cookie', serialized);
}

function getAuthUser(req) {
  const cookies = cookie.parse(req.headers.cookie || '');
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  try {
    return jwt.verify(token, getJwtSecret());
  } catch {
    return null;
  }
}

module.exports = { setAuthCookie, clearAuthCookie, getAuthUser };
