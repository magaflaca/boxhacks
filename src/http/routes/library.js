import { fail } from '../../core/errors.js';
import { DEFAULT_EXPIRY, EXPIRY_OPTIONS } from '../../core/expiry.js';
import { servedType } from '../../core/mime.js';
import { MIN_LENGTH } from '../../core/passwords.js';
import { readJson } from '../body.js';
import { identify } from '../identity.js';
import { send, sendJson } from '../respond.js';

export function registerLibraryRoutes(router, { library, access, config }) {
  function requireFile(slug) {
    return library.find(slug) || fail(404, 'not_found', 'Ese archivo no existe o ya caducó.');
  }

  function requireOwned(req, slug) {
    const file = requireFile(slug);
    if (identify(req)?.owner !== file.owner) fail(403, 'not_owner', 'Solo quien subió el archivo puede cambiarlo o borrarlo.');
    return file;
  }

  router.on('GET', '/api/config', ({ res }) => {
    sendJson(res, 200, {
      public_url: config.publicUrl,
      max_bytes: config.maxFileBytes,
      expiry_options: EXPIRY_OPTIONS,
      default_expiry: DEFAULT_EXPIRY,
      password_min: MIN_LENGTH,
    });
  });

  router.on('GET', '/api/files', ({ req, res }) => {
    const identity = identify(req);
    const files = identity ? library.ownedBy(identity.owner).map(library.present) : [];
    sendJson(res, 200, { files });
  });

  router.on('GET', '/api/files/:slug', async ({ req, res, params }) => {
    const file = requireFile(params.slug);
    if (identify(req)?.owner !== file.owner) await access.authorize(req, file);
    sendJson(res, 200, library.present(file));
  });

  router.on('PATCH', '/api/files/:slug', async ({ req, res, params }) => {
    const { slug, password } = await readJson(req);
    sendJson(res, 200, library.present(await library.edit(requireOwned(req, params.slug), { slug, password })));
  });

  router.on('POST', '/api/files/:slug/unlock', async ({ req, res, params }) => {
    const { password } = await readJson(req);
    const file = requireFile(params.slug);
    const headers = await access.unlock(req, file, password);
    sendJson(res, 200, { ...library.present(file), inline: servedType(file.mime).inline }, headers);
  });

  router.on('DELETE', '/api/files/:slug', async ({ req, res, params }) => {
    await library.destroy(requireOwned(req, params.slug));
    send(res, 204);
  });

  router.on('GET', '/api/slugs/:slug', async ({ res, params }) => {
    try {
      await library.assertAvailable(params.slug);
      sendJson(res, 200, { available: true });
    } catch (error) {
      if (!error.status) throw error;
      sendJson(res, 200, { available: false, reason: error.code, message: error.message });
    }
  });
}
