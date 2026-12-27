import { el } from '../lib/dom.js';
import { expiryLabel } from '../lib/format.js';
import { mountSlugField } from './slug-field.js';

export function mountOptions({ slugInput, slugStatus, expiryGroup }, { expiry_options, default_expiry }) {
  expiryGroup.append(...expiry_options.map((code) =>
    el('label', { class: 'segment' },
      el('input', { type: 'radio', name: 'expires', value: code, checked: code === default_expiry }),
      el('span', {}, expiryLabel(code)))));

  const slugField = mountSlugField(slugInput, slugStatus);

  return {
    read: () => ({
      slug: slugField.value(),
      expires: expiryGroup.querySelector('input:checked').value,
    }),
    clearSlug: slugField.clear,
  };
}
