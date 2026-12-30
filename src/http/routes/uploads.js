import busboy from 'busboy';
import { HttpError, fail } from '../../core/errors.js';
import { headerPassword } from '../access.js';

function readMultipart(req, onFile) {
  return new Promise((resolve, reject) => {
    const fields = {};
    const pending = [];
    const parser = busboy({ headers: req.headers, defParamCharset: 'utf8' });
    parser.on('field', (name, value) => (fields[name] = value));
    parser.on('file', (_field, stream, info) => {
      const task = onFile(stream, info.filename, fields);
      task.catch(() => stream.resume());
      pending.push(task);
    });
    parser.on('error', async () => {
      await Promise.allSettled(pending);
      reject(new HttpError(400, 'bad_form', 'El formulario llegó incompleto.'));
    });
    parser.on('close', async () => {
      const failed = (await Promise.allSettled(pending)).find((task) => task.status === 'rejected');
      if (failed) reject(failed.reason);
      else resolve(fields);
    });
    req.pipe(parser);
  });
}

export function registerUploadRoutes(router, { intake, replies: { begin, reply } }) {
  async function putRaw({ req, res, url, params }) {
    if (url.searchParams.has('password')) {
      fail(400, 'password_in_url', 'No pongas la contraseña en la URL: envíala en la cabecera X-Box-Password.');
    }
    const identity = begin(req);
    const details = await intake.prepare({
      slug: url.searchParams.get('slug') || undefined,
      expires: url.searchParams.get('expires') || undefined,
      password: headerPassword(req),
      declaredBytes: Number(req.headers['content-length']) || 0,
    });
    const stored = await intake.receive(req);
    reply(req, res, identity, [await intake.commit(stored, { ...details, filename: params.filename, owner: identity.owner })]);
  }

  async function receiveForm(req, owner) {
    const received = [];
    const assertSingle = (slug, count) => {
      if (slug && count > 1) fail(400, 'slug_needs_single_file', 'Un nombre personalizado solo vale para un archivo.');
    };
    try {
      const { slug, expires, password = headerPassword(req) } = await readMultipart(req, async (stream, filename, known) => {
        assertSingle(known.slug, received.length + 1);
        await intake.validate(known);
        received.push({ filename, stored: await intake.receive(stream) });
      });
      if (!received.length) fail(400, 'no_file', 'Falta el campo "file".');
      assertSingle(slug, received.length);

      const details = await intake.prepare({ slug, expires, password });
      const files = [];
      while (received.length) {
        const { filename, stored } = received.shift();
        files.push(await intake.commit(stored, { ...details, filename, owner }));
      }
      return files;
    } catch (error) {
      await Promise.all(received.map(({ stored }) => intake.discard(stored)));
      throw error;
    }
  }

  async function postMultipart({ req, res }) {
    if (!/^multipart\/form-data/i.test(req.headers['content-type'] || '')) {
      fail(415, 'bad_content_type', 'Usa multipart/form-data con un campo "file", o PUT con el archivo en el cuerpo.');
    }
    const identity = begin(req);
    reply(req, res, identity, await receiveForm(req, identity.owner));
  }

  router.on('POST', '/api/files', postMultipart);
  router.on('POST', '/', postMultipart);
  router.on('PUT', '/api/files/:filename', putRaw);
  router.on('PUT', '/:filename', putRaw);
}
