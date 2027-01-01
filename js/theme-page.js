import { watchAppearance } from './shared/appearance.js';
import { drawIcons } from './shared/icons.js';

drawIcons();
watchAppearance();

const dialog = document.getElementById('dialog');
document.getElementById('open-dialog').addEventListener('click', () => dialog.showModal());
