import assert from 'node:assert/strict';
import { test } from 'node:test';
import { basic, header, KEY, passwordBox } from './password-helpers.js';

const from = (ip) => ({ 'x-real-ip': ip });

test('frena los intentos fallidos por ip sin afectar a quien ya acertó', async (t) => {
  const { box, put, get, post } = await passwordBox();
  t.after(() => box.close());
  await put('/f.txt?slug=fuerza', header(KEY));
  const pass = await post('/api/files/fuerza/unlock', { password: KEY }, from('9.9.9.9'));
  const cookie = pass.headers.get('set-cookie').split(';')[0];
  const tries = await Promise.all(Array.from({ length: 25 }, (_, i) =>
    post('/api/files/fuerza/unlock', { password: `intento-${i}` }, from('9.9.9.9')).then((response) => response.status)));
  assert.deepEqual([tries.filter((s) => s === 401).length, tries.filter((s) => s === 429).length], [20, 5]);
  assert.equal((await get('/fuerza', { ...basic(KEY), ...from('9.9.9.9') })).status, 429);
  assert.equal((await get('/fuerza', { cookie, ...from('9.9.9.9') })).status, 200);
  assert.equal((await get('/fuerza', { ...basic(KEY), ...from('8.8.8.8') })).status, 200);
});
