import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { fail } from '../core/errors.js';
import { matchesPassword } from '../core/passwords.js';
import { buildCookie, readCookie } from './cookies.js';
import { clientIp, createRateLimit } from './rate-limit.js';

const PASS_MS = 12 * 60 * 60_000;
const PROVEN_MAX = 1000;
const FAILURES = {
  max: 20,
  windowMs: 15 * 60_000,
  message: 'Demasiados intentos fallidos. Espera unos minutos.',
};
const CHALLENGE = { 'www-authenticate': 'Basic realm="boxhacks", charset="UTF-8"' };

function decodeText(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return bytes.toString('latin1');
  }
}

export function headerPassword(req) {
  const value = req.headers['x-box-password'];
  return value ? decodeText(Buffer.from(value, 'latin1')) : undefined;
}

function basicPassword(req) {
  const encoded = /^Basic\s+(\S+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!encoded) return undefined;
  const pair = decodeText(Buffer.from(encoded, 'base64'));
  return pair.slice(pair.indexOf(':') + 1) || undefined;
}

export function createFileAccess({ masterKey, secureCookies }) {
  const secret = Buffer.from(hkdfSync('sha256', masterKey, '', 'boxhacks/file-access', 32));
  const limitFailures = createRateLimit(FAILURES);

  const cookieName = (file) => `box_open_${file.storage_id.slice(0, 16)}`;

  const proven = new Set();

  const sign = (file, purpose, value) =>
    createHmac('sha256', secret).update(`${purpose}:${file.storage_id}:${file.password_hash}:${value}`).digest();

  function hasPass(req, file) {
    const [until, signature] = (readCookie(req, cookieName(file)) || '').split('.');
    if (!signature || !(Number(until) > Date.now())) return false;
    const given = Buffer.from(signature, 'base64url');
    const expected = sign(file, 'pass', until);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  function remember(proof) {
    if (proven.size >= PROVEN_MAX) proven.delete(proven.values().next().value);
    proven.add(proof);
  }

  // El limite va antes que `proven`: si no, un bloqueado podria seguir probando claves gratis.
  async function verify(req, file, password) {
    const forgive = limitFailures(clientIp(req));
    const proof = sign(file, 'password', password).toString('base64');
    if (!proven.has(proof)) {
      if (!(await matchesPassword(password, file.password_hash))) {
        fail(401, 'wrong_password', 'Contraseña incorrecta.');
      }
      remember(proof);
    }
    forgive();
  }

  async function authorize(req, file) {
    if (!file.password_hash || hasPass(req, file)) return;
    const password = headerPassword(req) ?? basicPassword(req);
    if (password) return verify(req, file, password);
    // Los navegadores no reciben el reto: abririan su dialogo nativo en lugar de nuestra pagina.
    const headers = req.headers['sec-fetch-mode'] ? {} : CHALLENGE;
    fail(401, 'password_required', 'Este archivo pide contraseña. Usa la cabecera X-Box-Password o curl -u :CLAVE.', headers);
  }

  async function unlock(req, file, password) {
    if (!file.password_hash) return {};
    if (typeof password !== 'string' || !password) fail(400, 'bad_password', 'Escribe la contraseña.');
    await verify(req, file, password);
    const until = Math.min(Date.now() + PASS_MS, file.expires_at);
    const pass = `${until}.${sign(file, 'pass', until).toString('base64url')}`;
    const maxAge = Math.max(0, Math.floor((until - Date.now()) / 1000));
    return { 'set-cookie': buildCookie(cookieName(file), pass, maxAge, secureCookies) };
  }

  return { authorize, unlock };
}
