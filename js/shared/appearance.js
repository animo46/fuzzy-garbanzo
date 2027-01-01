import { getSettings, setSetting } from './settings.js';

/** Makes the page's Appearance and Text size choices work. */
export function watchAppearance() {
  for (const name of ['theme', 'text']) {
    document.querySelectorAll(`input[name="${name}"]`).forEach(input => {
      input.checked = input.value === (getSettings()[name] || '');
      input.addEventListener('change', () => setSetting(name, input.value || undefined));
    });
  }
}
