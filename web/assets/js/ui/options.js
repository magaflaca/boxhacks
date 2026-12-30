import { el } from '../lib/dom.js';
import { expiryLabel } from '../lib/format.js';
import { createPasswordField } from './password-field.js';
import { mountSlugField } from './slug-field.js';
import { createStatus } from './status.js';

export function mountOptions({ slugInput, slugStatus, expiryGroup, passwordSlot, passwordStatus }, { expiry_options, default_expiry, password_min }) {
  expiryGroup.append(...expiry_options.map((code) =>
    el('label', { class: 'segment' },
      el('input', { type: 'radio', name: 'expires', value: code, checked: code === default_expiry }),
      el('span', {}, expiryLabel(code)))));

  const slugField = mountSlugField(slugInput, slugStatus);
  const hint = createStatus(passwordStatus);
  const isShort = () => password.value().length > 0 && password.value().length < password_min;
  const password = createPasswordField({
    placeholder: 'opcional',
    onChange: () => hint.show('idle', isShort() ? `mínimo ${password_min} caracteres` : ''),
  });
  passwordSlot.append(password.node);

  function accept() {
    if (!isShort()) return true;
    hint.show('bad', `La contraseña necesita al menos ${password_min} caracteres.`);
    password.refuse();
    return false;
  }

  return {
    accept,
    read: () => ({
      slug: slugField.value(),
      password: password.value(),
      expires: expiryGroup.querySelector('input:checked').value,
    }),
    reset() {
      slugField.clear();
      password.clear();
    },
  };
}
