import { json, startBox } from './helpers.js';

export { json };
export const KEY = 'clave-ñandú';
export const basic = (password) => ({ authorization: `Basic ${Buffer.from(`:${password}`).toString('base64')}` });
export const header = (password) => ({ 'x-box-password': Buffer.from(password, 'utf8').toString('latin1') });

export async function passwordBox() {
  const box = await startBox();
  const send = (method) => (path, body, headers = {}) => box.request(path, { method, body, headers: { ...json, ...headers } });
  return {
    box,
    put: (path, headers) => send('PUT')(path, 'secreto', headers),
    get: (path, headers = {}) => box.request(path, { headers }),
    post: (path, body, headers) => send('POST')(path, JSON.stringify(body), headers),
  };
}
