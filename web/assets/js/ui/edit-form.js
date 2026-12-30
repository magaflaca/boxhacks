import { api } from '../lib/api.js';
import { el } from '../lib/dom.js';
import { bareUrl } from '../lib/format.js';
import { createPasswordField } from './password-field.js';
import { iconButton } from './row.js';
import { mountSlugField } from './slug-field.js';

const SLUG_MAX = 48;
const PLACEHOLDER = { open: 'sin contraseña', protected: 'escribe otra para cambiarla', removing: 'se quitará al guardar' };

function removalButton(password, placeholder) {
  let removing = false;
  const button = el('button', { class: 'box text-button', type: 'button', onclick: toggle });

  function toggle() {
    removing = !removing;
    render();
  }

  function render() {
    if (removing) password.clear();
    password.input.disabled = removing;
    password.input.placeholder = removing ? PLACEHOLDER.removing : placeholder;
    button.textContent = removing ? 'Mantener contraseña' : 'Quitar contraseña';
  }

  render();
  return { button, isRemoving: () => removing };
}

export function createEditForm(file, { onSaved, onClose }) {
  const [before, after] = bareUrl(file.url).split(`/${file.slug}`);
  const input = el('input', {
    'aria-label': 'Nombre del enlace', value: file.slug, maxlength: SLUG_MAX,
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
  });
  const status = el('span', { class: 'slug-status', 'aria-live': 'polite' });
  const save = iconButton('check', 'Guardar');
  save.type = 'submit';

  const placeholder = file.protected ? PLACEHOLDER.protected : PLACEHOLDER.open;
  const password = createPasswordField({ placeholder });
  const removal = file.protected ? removalButton(password, placeholder) : null;

  const node = el('form', { class: 'edit-form' },
    el('span', { class: 'box slug-box' },
      el('span', { class: 'slug-prefix' }, `${before}/`),
      input,
      el('span', { class: 'slug-prefix' }, after)),
    password.node,
    status,
    el('span', { class: 'edit-foot' }, removal?.button, save, iconButton('cross', 'Cancelar', onClose)));

  const field = mountSlugField(input, status, { current: file.slug });

  function changes() {
    const slug = field.value();
    return {
      ...(slug && slug !== file.slug && { slug }),
      ...(password.value() && { password: password.value() }),
      ...(removal?.isRemoving() && { password: null }),
    };
  }

  node.addEventListener('submit', async (event) => {
    event.preventDefault();
    const wanted = changes();
    if (!Object.keys(wanted).length) return onClose();
    save.disabled = true;
    try {
      onSaved(await api.edit(file.slug, wanted));
    } catch (error) {
      field.fail(error.message);
      save.disabled = false;
    }
  });
  node.addEventListener('keydown', (event) => event.key === 'Escape' && onClose());

  return { node, focus: () => input.select() };
}
