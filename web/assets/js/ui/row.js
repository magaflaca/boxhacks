import { el } from '../lib/dom.js';
import { fileKind, icon } from '../pixel/icons.js';

const COPIED_MS = 1400;

export const COPIED_EVENT = 'box:copied';

const kindIcon = (mime) => el('span', { class: 'row-icon' }, icon(fileKind(mime), { scale: 2 }));

const lockMark = () => el('span', { class: 'row-lock', title: 'Con contraseña' }, icon('lock', { scale: 1, label: 'Con contraseña' }));

export function fileRow({ mime, title, meta, locked = false, actions = [] }) {
  const metaText = el('span', {}, meta);
  const node = el('li', { class: 'row' },
    kindIcon(mime),
    el('span', { class: 'row-main' }, el('span', { class: 'row-title' }, title),
      el('span', { class: 'row-meta' }, locked && lockMark(), metaText)),
    el('span', { class: 'row-actions' }, ...actions));
  return { node, setMeta: (text) => (metaText.textContent = text) };
}

export function editRow({ mime, form }) {
  return el('li', { class: 'row is-editing' }, kindIcon(mime), form);
}

export function iconButton(name, label, onClick = () => {}) {
  return el('button', { class: 'icon-button', type: 'button', 'aria-label': label, title: label, onclick: onClick }, icon(name));
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function copyButton(text) {
  const button = iconButton('copy', 'Copiar enlace', async () => {
    if (!(await copyText(text))) return;
    flashCopied(button);
  });
  return button;
}

export function flashCopied(button) {
  document.dispatchEvent(new Event(COPIED_EVENT));
  button.replaceChildren(icon('check'));
  button.classList.add('is-done');
  setTimeout(() => {
    button.replaceChildren(icon('copy'));
    button.classList.remove('is-done');
  }, COPIED_MS);
}
