import { drawIcons } from './shared/icons.js';
import { getSettings, setSetting } from './shared/settings.js';

drawIcons();

for (const name of ['theme', 'text']) {
  document.querySelectorAll(`input[name="${name}"]`).forEach(input => {
    input.checked = input.value === (getSettings()[name] || '');
    input.addEventListener('change', () => setSetting(name, input.value || undefined));
  });
}

const dialog = document.getElementById('dialog');
document.getElementById('open-dialog').addEventListener('click', () => dialog.showModal());
