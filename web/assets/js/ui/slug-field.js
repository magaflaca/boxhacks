import { api } from '../lib/api.js';
import { debounce } from '../lib/dom.js';
import { icon } from '../pixel/icons.js';

const MARKS = { ok: 'check', bad: 'cross' };

export function mountSlugField(input, status, { current = '' } = {}) {
  let turn = 0;

  const value = () => input.value.trim();

  function show(state, message = '') {
    status.dataset.state = state;
    status.replaceChildren(...(MARKS[state] ? [icon(MARKS[state], { scale: 1 })] : []), message);
  }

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
