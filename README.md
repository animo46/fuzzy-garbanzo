# Triathlon Training

A mobile-first planner for an Olympic distance triathlon. Each week has swims, rides and runs with heart rate and power
targets, finished training comes in from Strava, and the next week adapts to what was done. Plain HTML, CSS and ES modules:
no build step, no dependencies.

## Run locally

```
npm run serve
npm test
```

Then open http://localhost:8000. Here the plan is kept in the browser, and training is added by hand.

## On claude.ai

The app is also published as a private artifact (`index.html`, `css/`, `js/`, `fonts/`, `images/`), which gives it three things
it can't have elsewhere, with no server or API key:

- a database for the plan, so it's the same on every device (`js/shared/store.js`, in the document `plan/main`)
- the person's own Strava connector, read only (`js/strava.js`: `list_activities` and `get_activity_streams`)
- a weekly review by Claude on the person's own Claude plan (`js/coach.js`)

Its declaration is `db` (rule: `plan` readable and writable by the owner only), `mcp` (those two Strava tools) and `sample`.
Nothing personal goes in this repository: the race date, hours, thresholds and training are all in the app's own data.

## The plan (`js/plan.js`)

- **Shape:** base, then build (14 weeks to go), race prep (6), taper (2) and race week. Every fourth week is easier until race prep.
- **Size:** starts at the hours trained now and grows 8% at most a week, up to the hours available.
- **Adapting:** a week grows only if 85% of the one before was done. Under 60% and it steps back 15%. It holds if the
  week before was missed in part, was over 125% of the plan, or had over 35% of its time at tempo or harder.
- **Hard days:** at most two hard bike or run sessions a week, never on consecutive days. Tempo in base, threshold in build, race effort
  and fast intervals in race prep. The rest is easy.
- **Tests:** a 30-minute threshold test for the run and the bike in the first two full weeks, and again in the build. A test
  recorded on Strava offers its best 20-minute average heart rate as the threshold.
- **Claude's review:** can scale next week from 0.7 to 1.1 and add a note to a session, only when the person accepts it, and
  never over the hours available.

The growth, step-back and hold numbers are judgement, not research. The rest comes from:

- Mostly easy, some tempo and threshold, little above (a "pyramid"). A [2024 meta-analysis](https://pmc.ncbi.nlm.nih.gov/articles/PMC11329428)
  found a small edge for a polarised split in VO2peak, none in time trials, and none below national level.
- Taper: volume down 41 to 60% for up to three weeks with intensity kept
  ([2023 meta-analysis](https://pubmed.ncbi.nlm.nih.gov/37163550/)).
- Heart rate zones and the threshold test:
  [Joe Friel](https://www.trainingpeaks.com/learn/articlees/joe-friel-s-quick-guide-to-setting-zones/). Power zones:
  [Andrew Coggan](https://www.trainingpeaks.com/learn/articles/power-training-levels/).

## Heart rate and power (`js/zones.js`)

Strava's default heart rate zones come from age, and its watts for a bike without a power meter are estimates. So zones come only from
tested thresholds, and power is used only where Strava has a measured recording of it. Recordings are kept as minutes in
3 bpm and 10 W bands, so past weeks are worked out again when a threshold changes.

## Theme

Shared with Triv-ia ([animo46/quiz](https://github.com/animo46/quiz)). `theme.html` shows it with made-up sessions.

- `css/base.css`: the design tokens and shared components. Black ink on white, 3px borders, square corners, Figtree.
  Dark mode follows the phone unless it's chosen in the settings. `css/plan.css` is this app's own.
- Each sport has a colour: put `data-sport="swim"` (or `bike`, `run`, `strength`) on a card, banner or screen.
  Green means done and red means missed, so no sport uses them. Text on a colour is always black.
- `js/shared/icons.js`: the icons. `js/shared/apply-settings.js` puts the appearance and text size on the page before
  it's drawn, so it goes in every page's head.

The font is Figtree, copyright 2022 The Figtree Project Authors, https://github.com/erikdkennedy/figtree, under the
[SIL Open Font License 1.1](https://openfontlicense.org).
