import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { fail } from './errors.js';

export const MIN_LENGTH = 4;
const MAX_LENGTH = 128;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

const scryptAsync = promisify(scrypt);
let queue = Promise.resolve();

// De uno en uno: asi una avalancha de intentos no acapara los hilos que sirven archivos.
function derive(password, salt) {
  const result = queue.then(() => scryptAsync(password.normalize('NFC'), salt, HASH_BYTES, COST));
  queue = result.catch(() => {});
  return result;
}

function assertPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_LENGTH || password.length > MAX_LENGTH) {
    fail(400, 'bad_password', `La contraseña debe tener entre ${MIN_LENGTH} y ${MAX_LENGTH} caracteres.`);
  }
}

export async function hashPassword(password) {
  if (password === undefined || password === null || password === '') return null;
  assertPassword(password);
  const salt = randomBytes(SALT_BYTES);
  return `${salt.toString('base64url')}.${(await derive(password, salt)).toString('base64url')}`;
}

export async function matchesPassword(password, stored) {
  if (password.length > MAX_LENGTH) return false;
  const [salt, hash] = stored.split('.').map((part) => Buffer.from(part, 'base64url'));
  return timingSafeEqual(await derive(password, salt), hash);
}
