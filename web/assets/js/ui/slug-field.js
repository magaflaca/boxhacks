import { api } from '../lib/api.js';
import { debounce } from '../lib/dom.js';
import { createStatus } from './status.js';

export function mountSlugField(input, status, { current = '' } = {}) {
  const { show } = createStatus(status);
  let turn = 0;

  const value = () => input.value.trim();

  const verify = debounce(async (slug, asked) => {
    if (asked !== turn) return;
    const result = await api.checkSlug(slug).catch(() => null);
    if (asked !== turn || !result) return;
    if (result.available) show('ok', 'libre');
    else show('bad', result.message);
  }, 250);

  input.addEventListener('input', () => {
    turn++;
    show('idle');
    if (value() && value().toLowerCase() !== current.toLowerCase()) verify(value(), turn);
  });

  return {
    value,
    fail(message) {
      turn++;
      show('bad', message);
    },
    clear() {
      turn++;
      input.value = '';
      show('idle');
    },
  };
}
