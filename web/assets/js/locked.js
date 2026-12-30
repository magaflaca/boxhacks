import { api } from './lib/api.js';
import { $ } from './lib/dom.js';
import { play } from './lib/sound.js';
import { icon } from './pixel/icons.js';
import { createMascot } from './pixel/mascot.js';
import { mountChrome } from './ui/chrome.js';
import { createPasswordField } from './ui/password-field.js';
import { createStatus } from './ui/status.js';

const REVEAL_MS = 700;

mountChrome();

const name = decodeURIComponent(location.pathname.slice(1));
const form = $('#unlock');
const button = $('#unlock-button');
const mascot = createMascot($('#mascot'));
const status = createStatus($('#unlock-status'));

const password = createPasswordField({
  autocomplete: 'off',
  placeholder: 'contraseña',
  onChange: () => {
    status.show('idle');
    mascot.setMood(password.value() && password.isHidden() ? 'shy' : 'idle');
  },
});

const showLock = (mark) => $('#lock-icon').replaceChildren(icon(mark, { scale: 4 }));

function celebrate(file) {
  showLock('unlock');
  mascot.setMood('happy');
  play('done');
  const downloads = !file.inline || new URLSearchParams(location.search).has('dl');
  $('#unlock-text').textContent = downloads ? `Abierto. Se está descargando ${file.name}` : 'Abierto';
  if (downloads) {
    password.node.remove();
    button.textContent = 'Descargar otra vez';
    form.onsubmit = (event) => {
      event.preventDefault();
      location.reload();
    };
  }
  setTimeout(() => location.reload(), REVEAL_MS);
}

function refuse(message) {
  mascot.setMood('sad');
  play('error');
  status.show('bad', message);
  password.refuse();
}

form.onsubmit = async (event) => {
  event.preventDefault();
  if (!password.value()) return password.input.focus();
  button.disabled = true;
  try {
    celebrate(await api.unlock(name, password.value()));
  } catch (error) {
    refuse(error.message);
  }
  button.disabled = false;
};

$('#file-name').textContent = name;
$('#unlock-entry').prepend(password.node);
showLock('lock');
password.input.focus();
