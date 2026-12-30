import { el } from '../lib/dom.js';
import { icon } from '../pixel/icons.js';

const MAX_LENGTH = 128;
const TOGGLE = {
  password: { mark: 'eye', label: 'Mostrar contraseña' },
  text: { mark: 'eyeClosed', label: 'Ocultar contraseña' },
};

const shake = (node) => {
  node.classList.remove('is-wrong');
  void node.offsetWidth;
  node.classList.add('is-wrong');
};

export function createPasswordField({ label = 'Contraseña', placeholder = '', autocomplete = 'new-password', onChange = () => {} } = {}) {
  const input = el('input', {
    type: 'password', 'aria-label': label, placeholder, autocomplete, maxlength: MAX_LENGTH,
    autocapitalize: 'off', spellcheck: 'false',
  });
  const toggle = el('button', { class: 'field-toggle', type: 'button', onclick: flip });
  const node = el('span', { class: 'box slug-box password-box' },
    el('span', { class: 'password-lock' }, icon('lock', { scale: 1 })), input, toggle);

  function show(visible) {
    input.type = visible ? 'text' : 'password';
    const { mark, label: action } = TOGGLE[input.type];
    toggle.replaceChildren(icon(mark));
    toggle.setAttribute('aria-label', action);
    toggle.title = action;
  }

  function flip() {
    show(input.type === 'password');
    onChange();
  }

  input.addEventListener('input', () => {
    node.classList.remove('is-wrong');
    onChange();
  });
  show(false);

  return {
    node,
    input,
    value: () => input.value,
    isHidden: () => input.type === 'password',
    refuse() {
      shake(node);
      input.select();
    },
    clear() {
      input.value = '';
      show(false);
    },
  };
}
