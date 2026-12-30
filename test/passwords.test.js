import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { get as httpGet } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { openDatabase } from '../src/store/database.js';
import { basic, header, json, KEY, passwordBox } from './password-helpers.js';

describe('archivos con contraseña', () => {
  let box, put, get, post;
  before(async () => ({ box, put, get, post } = await passwordBox()));
  after(() => box.close());

  test('la contraseña acompaña a la subida y protege contenido y datos', async () => {
    const file = await (await put('/plan.txt?slug=plan', header(KEY))).json();
    assert.equal(file.protected, true);
    assert.ok(!JSON.stringify(file).includes('password'));

    for (const path of ['/plan', '/plan.txt', '/api/files/plan']) {
      const response = await get(path, json);
      assert.equal(response.status, 401, path);
      const body = await response.json();
      assert.equal(body.error, 'password_required');
      assert.ok(!JSON.stringify(body).includes('plan.txt'));
      assert.equal((await get(path, header(KEY))).status, 200, path);
      assert.equal((await get(path, basic(KEY))).status, 200, path);
      assert.equal((await get(path, { ...json, ...header('otra-clave') })).status, 401, path);
    }
    assert.equal((await box.request('/plan', { method: 'HEAD' })).status, 401);
    assert.equal((await get('/plan', { range: 'bytes=0-2' })).status, 401);
    assert.equal(await (await get('/plan', basic(KEY))).text(), 'secreto');
  });

  test('un archivo protegido no se guarda en cachés ni responde 304 sin permiso', async () => {
    await put('/c.txt?slug=cache', header(KEY));
    const open = await get('/cache', header(KEY));
    assert.equal(open.headers.get('cache-control'), 'private, no-store');
    assert.equal(open.headers.get('access-control-allow-origin'), null);
    assert.equal((await get('/cache', { 'if-none-match': open.headers.get('etag') })).status, 401);
  });

  test('el reto Basic llega a las herramientas pero no al navegador', async () => {
    await put('/r.txt?slug=reto', header(KEY));
    const bare = await new Promise((resolve) => httpGet(`${box.origin}/reto`, (response) => resolve(response.resume())));
    assert.equal(bare.statusCode, 401);
    assert.match(bare.headers['www-authenticate'], /^Basic/);
    const page = await get('/reto', { accept: 'text/html', 'sec-fetch-mode': 'navigate' });
    assert.equal(page.status, 401);
    assert.equal(page.headers.get('www-authenticate'), null);
    assert.match(await page.text(), /<form/);
  });

  test('desbloquear entrega una cookie ligada al archivo y a su contraseña', async () => {
    const { token } = await (await put('/v.mp4?slug=video', header(KEY))).json();
    await put('/w.mp4?slug=otro', header(KEY));
    assert.equal((await post('/api/files/video/unlock', { password: 'incorrecta' })).status, 401);
    assert.equal((await post('/api/files/video/unlock', {})).status, 400);

    const unlocked = await post('/api/files/video/unlock', { password: KEY });
    assert.equal(unlocked.status, 200);
    assert.equal((await unlocked.json()).inline, true);
    const setCookie = unlocked.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly; SameSite=Lax/);
    const cookie = setCookie.split(';')[0];

    assert.equal((await get('/video.mp4', { cookie, range: 'bytes=0-2' })).status, 206);
    const [name, value] = cookie.split('=');
    const [until, signature] = value.split('.');
    assert.equal((await get('/video', { cookie: `${name}=${Number(until) + 1}.${signature}` })).status, 401);
    const other = box.files.bySlug('otro').storage_id.slice(0, 16);
    assert.equal((await get('/otro', { cookie: `box_open_${other}=${value}` })).status, 401);

    const patch = (body) => box.request('/api/files/video', {
      method: 'PATCH', body: JSON.stringify(body), headers: { ...json, authorization: `Bearer ${token}` },
    });
    assert.equal((await patch({ password: 'nueva-clave' })).status, 200);
    assert.equal((await get('/video', { cookie })).status, 401);
    assert.equal((await get('/video', basic('nueva-clave'))).status, 200);
  });

  test('se puede poner, combinar con el enlace y quitar después', async () => {
    const { token } = await (await put('/n.txt?slug=nota')).json();
    const patch = (slug, body, bearer = token) => box.request(`/api/files/${slug}`, {
      method: 'PATCH', body: JSON.stringify(body), headers: { ...json, authorization: `Bearer ${bearer}` },
    });
    assert.equal((await patch('nota', { password: KEY }, 'x'.repeat(32))).status, 403);
    assert.equal((await patch('nota', {})).status, 400);
    assert.equal((await patch('nota', { password: 'abc' })).status, 400);
    assert.equal((await patch('nota', { slug: 'nota2', password: 'abc' })).status, 400);
    assert.equal((await get('/nota')).status, 200);

    const both = await (await patch('nota', { slug: 'nota2', password: KEY })).json();
    assert.deepEqual([both.slug, both.protected], ['nota2', true]);
    assert.equal((await get('/nota2')).status, 401);
    assert.equal((await (await patch('nota2', { slug: 'nota3' })).json()).protected, true);
    assert.equal((await (await patch('nota3', { password: null })).json()).protected, false);
    assert.equal((await get('/nota3')).status, 200);
  });

  test('en formularios protege aunque el campo llegue después del archivo', async () => {
    const form = new FormData();
    form.append('file', new Blob(['secreto']), 'tarde.txt');
    form.append('slug', 'tarde');
    form.append('password', KEY);
    assert.equal((await box.request('/', { method: 'POST', body: form })).status, 201);
    assert.equal((await get('/tarde')).status, 401);
    assert.equal((await get('/tarde', basic(KEY))).status, 200);
  });

  test('la subida troceada también admite contraseña', async () => {
    const session = await (await post('/api/uploads', { name: 't.bin', size: 5, slug: 'trozos', password: KEY })).json();
    await box.request(`/api/uploads/${session.id}/chunks/0`, { method: 'PUT', body: '12345' });
    const auth = { authorization: `Bearer ${session.token}` };
    assert.equal((await (await post(`/api/uploads/${session.id}/complete`, {}, auth)).json()).protected, true);
    assert.equal((await get('/trozos')).status, 401);
    assert.equal((await post('/api/uploads', { name: 't.bin', size: 5, password: 'abc' })).status, 400);
  });

  test('rechaza la contraseña en la url en vez de subir sin proteger', async () => {
    const response = await put('/x.txt?slug=en-url&password=hola1234');
    assert.equal(response.status, 400);
    assert.equal((await get('/en-url')).status, 404);
  });
});

test('la base de datos antigua gana la columna sin perder archivos', () => {
  const dir = mkdtempSync(join(tmpdir(), 'boxdb-'));
  const path = join(dir, 'box.db');
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE files (slug TEXT PRIMARY KEY COLLATE NOCASE, storage_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    ext TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, owner TEXT NOT NULL, created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL, accessed_at INTEGER NOT NULL, is_local INTEGER NOT NULL DEFAULT 1, drive_id TEXT, wrapped_key BLOB);
    INSERT INTO files VALUES ('a', 'id', 'a.txt', 'txt', 'text/plain', 1, 'o', 1, 2, 1, 1, NULL, NULL)`);
  old.close();
  openDatabase(path).close();
  const db = openDatabase(path);
  const row = db.prepare('SELECT slug, password_hash FROM files').get();
  db.close();
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual({ ...row }, { slug: 'a', password_hash: null });
});
