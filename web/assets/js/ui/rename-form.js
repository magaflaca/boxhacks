import { api } from '../lib/api.js';
import { el } from '../lib/dom.js';
import { bareUrl } from '../lib/format.js';
import { iconButton } from './row.js';
import { mountSlugField } from './slug-field.js';

const SLUG_MAX = 48;

export function createRenameForm(file, { onRenamed, onClose }) {
  const [before, after] = bareUrl(file.url).split(`/${file.slug}`);
  const input = el('input', {
    'aria-label': 'Nuevo nombre del enlace', value: file.slug, maxlength: SLUG_MAX,
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
  });
  const status = el('span', { class: 'slug-status', 'aria-live': 'polite' });
  const save = iconButton('check', 'Guardar enlace');
  save.type = 'submit';

  const node = el('form', { class: 'rename' },
    el('span', { class: 'box slug-box' },
      el('span', { class: 'slug-prefix' }, `${before}/`),
      input,
      el('span', { class: 'slug-prefix' }, after)),
    el('span', { class: 'rename-foot' }, status, save, iconButton('cross', 'Cancelar', onClose)));

  const field = mountSlugField(input, status, { current: file.slug });

  node.addEventListener('submit', async (event) => {
    event.preventDefault();
    const slug = field.value();
    if (!slug || slug === file.slug) return onClose();
    save.disabled = true;
    try {
      onRenamed(await api.rename(file.slug, slug));
    } catch (error) {
      field.fail(error.message);
      save.disabled = false;
    }
  });
  node.addEventListener('keydown', (event) => event.key === 'Escape' && onClose());

  return { node, focus: () => input.select() };
}
