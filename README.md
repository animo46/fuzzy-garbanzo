# Triathlon Training

A mobile-first triathlon training planner. Plain HTML, CSS and ES modules: no build step, no dependencies.

So far this is the base theme, shared with Triv-ia ([animo46/quiz](https://github.com/animo46/quiz)). `index.html` shows it
with made-up sessions.

## Run locally

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Theme

- `css/base.css`: the design tokens and shared components. Black ink on white, 3px borders, square corners, Figtree.
  Dark mode follows the phone unless it's chosen in the settings.
- Each sport has a colour: put `data-sport="swim"` (or `bike`, `run`, `strength`) on a card, banner or screen.
  Green means done and red means missed, so no sport uses them. Text on a colour is always black.
- `js/shared/icons.js`: the icons.
- `js/shared/apply-settings.js`: puts the appearance and text size on the page before it's drawn, so it goes in every
  page's head. `js/shared/settings.js` changes them.

The font is Figtree, copyright 2022 The Figtree Project Authors, https://github.com/erikdkennedy/figtree, under the
[SIL Open Font License 1.1](https://openfontlicense.org).
