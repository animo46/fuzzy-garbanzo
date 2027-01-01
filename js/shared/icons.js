// The icons, in Triv-ia's style: one 24 × 24 grid, a 3-unit stroke, square ends and sharp corners, drawn in
// the current text colour and sized to the font (1em).

const svg = (body, width = 3) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" ` +
  `stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  arrow: svg('<path d="M4 12h14M12.5 5.5 19 12l-6.5 6.5"/>'),
  back: svg('<path d="M15 4.5 7.5 12l7.5 7.5"/>'),
  next: svg('<path d="M9 4.5 16.5 12 9 19.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  check: svg('<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>'),
  person: svg('<circle cx="12" cy="7.5" r="4.25"/><path d="M3.5 21c0-4.4 3.2-6.8 8.5-6.8s8.5 2.4 8.5 6.8"/>'),
  bars: svg('<path d="M4.5 20v-7M12 20V4M19.5 20V9.5"/>'),
  sliders: svg('<path d="M3 7h6M17 7h4M3 17h4M15 17h6"/><path d="M10.5 4.5h5v5h-5zM8.5 14.5h5v5h-5z"/>'),
  // The sports have more in them, so a finer line
  swim: svg('<path d="M3 6.5c3-3 6 3 9 0s6 3 9 0M3 12.5c3-3 6 3 9 0s6 3 9 0M3 18.5c3-3 6 3 9 0s6 3 9 0"/>', 2.2),
  bike: svg('<circle cx="5" cy="16.5" r="3.9"/><circle cx="19" cy="16.5" r="3.9"/><path d="M5 16.5 8.5 9.5h7l3.5 7M8.5 9.5l3 7 4-7M15.5 9.5l-1-4h3M7 6.5h3"/>', 1.8),
  run: svg('<circle cx="15.5" cy="4" r="1.8"/><path d="M6.5 10 9.5 7.5 13.5 8.5 11 14l4 2.5-1 5M11 14l-2 4H4.5M13.5 8.5l2 3.5h3.5"/>', 2.2),
  strength: svg('<path d="M7 6v12M17 6v12M3.5 9v6M20.5 9v6M7 12h10"/>', 2.2),
};

/** Fills every element with a data-icon, e.g. <span data-icon="arrow"></span>. */
export function drawIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = ICONS[el.dataset.icon]; });
}
