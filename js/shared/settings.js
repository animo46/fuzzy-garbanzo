// The settings, kept in this browser: { theme: 'light' | 'dark', text: 'large' }.
// Only what differs from the defaults is kept. apply-settings.js puts them on the page.

const KEY = 'training:settings';

export function getSettings() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

/** Changes one setting; undefined goes back to the default. */
export function setSetting(name, value) {
  const settings = { ...getSettings(), [name]: value };
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode: not kept */ }
  window.applySettings?.();
}
