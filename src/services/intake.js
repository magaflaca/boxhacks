import { parseExpiry } from '../core/expiry.js';
import { hashPassword } from '../core/passwords.js';

export function createIntake({ spool, library, sync }) {
  async function validate({ slug, expires, declaredBytes }) {
    const ttlSeconds = parseExpiry(expires);
    if (slug) await library.assertAvailable(slug);
    await spool.assertRoom(declaredBytes);
    return ttlSeconds;
  }

  async function prepare({ password, ...options }) {
    const ttlSeconds = await validate(options);
    return { slug: options.slug, ttlSeconds, passwordHash: await hashPassword(password) };
  }

  async function commit(stored, details) {
    try {
      const file = await library.register({ ...stored, ...details });
      sync.kick();
      return file;
    } catch (error) {
      await discard(stored);
      throw error;
    }
  }

  const receive = (stream) => spool.receive(stream);
  const discard = (stored) => spool.remove(stored.storageId);

  return { validate, prepare, receive, commit, discard };
}
