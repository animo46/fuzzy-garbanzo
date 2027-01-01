// The app: the week screen and the settings. js/plan.js does the planning; this draws it and saves what changes.

import { fetchNew, problem } from './strava.js';
import { question, readReview } from './coach.js';
import { PHASES, buildWeeks, canMoveTo, currentIndex, reason } from './plan.js';
import { watchAppearance } from './shared/appearance.js';
import { DAYS, addDays, daysBetween, duration, isDate, longDate, todayHere, weekDates, weekday } from './shared/dates.js';
import { ICONS, drawIcons } from './shared/icons.js';
import { changeHours, logSession, newPlan, openStore } from './shared/store.js';
import { KINDS, ZONES, targets, zoneMinutes } from './zones.js';

const $ = id => document.getElementById(id);
const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SPORTS = { swim: 'Swim', bike: 'Bike', run: 'Run' };
const TAGS = { done: ['done', 'Done'], missed: ['missed', 'Missed'], skipped: ['', 'Skipped'] };

let store, plan, weeks, shown;
let today = todayHere();
let mcp = null, sample = null; // Strava and Claude: only on claude.ai
let syncing = false, syncNote = '';
let review = null; // what Claude suggested, until it's accepted: { monday, for, ...readReview() }
let reviewing = null;

// ---------- Saving ----------

let saving = Promise.resolve();
/** Shows a change at once and saves it. One save at a time, in order. */
function change(next) {
  plan = next;
  draw();
  const wanted = next;
  saving = saving.then(async () => {
    if (plan !== wanted) return; // a later change holds this one too
    await store.save(wanted);
    trouble('');
  }).catch(() => trouble('Your last change wasn’t saved. Check your connection, then make it again.'));
  return saving;
}

function trouble(message) { $('trouble').textContent = message; $('trouble').hidden = !message; }

// ---------- The week ----------

const icon = (name, className = 'card-arrow') => `<span class="${className}">${ICONS[name]}</span>`;
const title = s => (s.extra ? `Extra ${SPORTS[s.sport].toLowerCase()}` : s.title);

function countdown() {
  const days = daysBetween(today, plan.race);
  if (days < 0) return 'Race day has been and gone. Set a new one in Settings.';
  if (days === 0) return 'It’s race day. Good luck!';
  return days === 1 ? 'Race day is tomorrow' : `${days} days to race day`;
}

function banner(week) {
  const next = week.when === 'now' && week.sessions.find(s => s.status === 'planned' && s.date >= today);
  if (!next) return '';
  const day = next.date === today ? 'Today' : next.date === addDays(today, 1) ? 'Tomorrow' : DAYS[weekday(next.date)];
  return `<button class="banner" type="button" data-session="${esc(next.id)}" data-sport="${next.sport}">
    <span class="banner-title">${next.title}<small>${day}, ${duration(next.planned)}</small></span>${icon('arrow')}</button>`;
}

function card(s) {
  const [tagClass, tag] = TAGS[s.status] || (s.kind !== 'easy' ? ['', KINDS[s.kind].name] : []);
  return `<li><button class="card" type="button" data-session="${esc(s.id)}" data-sport="${s.sport}">
    ${icon(s.sport, 'card-icon')}
    <span class="card-title"><span class="card-day">${DAYS[weekday(s.date)]}${s.date === today ? ', today' : ''}</span>${title(s)}<small>${
      duration(s.status === 'done' ? s.done : s.planned)}${tag ? ` <span class="card-tag ${tagClass}">${tag}</span>` : ''}</small></span>
    ${icon('arrow')}</button></li>`;
}

function zoneRows(zones) {
  const most = Math.max(...zones);
  return `<dl class="zones">${ZONES.map((name, i) =>
    `<dt>${name}</dt><div class="zone-bar" aria-hidden="true"><span style="width:${most ? 100 * zones[i] / most : 0}%"></span></div><dd>${duration(Math.round(zones[i]))}</dd>`).join('')}</dl>`;
}

function effortPart(week) {
  if (week.when === 'future' || !week.sessions.some(s => s.activity)) return '';
  const { zones, known, load, hardShare } = week.effort;
  return `<section class="part"><h2>How hard</h2>${known
    ? `<p>${Math.round(hardShare * 100)}% of it was at tempo or harder. Training load ${load}, where an hour at threshold is 100.</p>${zoneRows(zones)}`
    : '<p>To see your time in each zone, add your threshold heart rates in Settings once you’ve done the tests.</p>'}</section>`;
}

function reviewPart(week) {
  const accepted = week.review;
  const past = accepted ? `<section class="part"><h2>Claude’s review</h2>${reviewText(accepted)}</section>` : '';
  if (!sample || week.when === 'future' || !weeks[shown + 1]) return past;
  const suggested = review?.monday === week.monday ? review : null;
  if (reviewing) return `${past}<section class="part"><h2>Next week</h2><p role="status">Claude is looking at your week…</p></section>`;
  if (!suggested) return `${past}<section class="part"><h2>Next week</h2><p>Claude can look at this week and suggest changes to the next.</p>
    <button class="btn btn-block" type="button" id="ask">Review this week</button></section>`;
  return `${past}<section class="part"><h2>Claude suggests</h2>${reviewText(suggested)}
    <div class="dialog-actions"><button class="btn btn-primary" type="button" id="accept">Use for next week</button>
    <button class="btn" type="button" id="dismiss">Keep my plan as it is</button></div></section>`;
}

const SESSION_NAMES = { swim: 'Swim', 'long-run': 'Longer run', ride: 'Midweek ride', run: 'Shorter run', 'long-ride': 'Long ride' };
function reviewText(r) {
  const size = r.scale > 1 ? `${Math.round((r.scale - 1) * 100)}% more training` : r.scale < 1 ? `${Math.round((1 - r.scale) * 100)}% less training` : 'No change to the amount';
  const items = [...(r.points || []), ...Object.entries(r.notes || {}).map(([id, note]) => `${SESSION_NAMES[id]}: ${note}`)];
  return `<p>${esc(r.summary)}</p>${items.length ? `<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}<p><b>${size}.</b></p>`;
}

function draw() {
  weeks = buildWeeks(plan, today);
  shown = Math.max(0, Math.min(shown ?? currentIndex(weeks, today), weeks.length - 1));
  const week = weeks[shown];
  const now = currentIndex(weeks, today);
  const name = week.when === 'now' ? 'This week' : shown === now + 1 ? 'Next week' : shown === now - 1 ? 'Last week' : `Week ${shown + 1}`;
  const share = week.planned ? Math.min(100, Math.round(100 * week.done / week.planned)) : 0;
  const focused = document.activeElement?.id;
  const future = week.when === 'future';

  $('countdown').textContent = countdown();
  $('week').innerHTML = `
    ${banner(week)}
    <div class="week-nav">
      <button class="icon-btn" type="button" id="before" aria-label="Week before"${shown === 0 ? ' disabled' : ''}>${ICONS.back}</button>
      <div aria-live="polite"><h2>${name}</h2><p>${weekDates(week.monday)}</p></div>
      <button class="icon-btn" type="button" id="after" aria-label="Week after"${shown === weeks.length - 1 ? ' disabled' : ''}>${ICONS.next}</button>
    </div>
    <div class="week-sum">
      <div class="week-total"><b>${future ? `${duration(week.planned)} planned` : `${duration(week.done)} of ${duration(week.planned)} done`}</b>
        <span class="card-tag">${PHASES[week.phase].name}</span></div>
      ${future ? '' : `<div class="meter" role="img" aria-label="${share}% of the week done"><span style="width:${share}%"></span></div>`}
      <p>${reason(weeks, shown)}</p>
    </div>
    <ul class="cards">
      ${week.sessions.map(card).join('')}
      ${week.hasRace ? `<li><div class="banner race-card"><span class="banner-title">Race day</span><p><b>${longDate(plan.race)}</b></p>
        <p>1.5 km swim, 40 km ride, 10 km run</p></div></li>` : ''}
    </ul>
    ${future ? '' : `<div class="dialog-actions">
      ${mcp ? `<button class="btn btn-primary" type="button" id="sync"${syncing ? ' disabled' : ''}>${syncing ? 'Reading Strava…' : 'Update from Strava'}</button>` : ''}
      <button class="btn" type="button" id="add">Add training by hand</button>
      <p class="muted" role="status">${esc(syncNote)}</p></div>`}
    ${effortPart(week)}${reviewPart(week)}`;
  if (focused && focused !== document.activeElement?.id) $(focused)?.focus({ preventScroll: true });
}

// ---------- Strava and Claude ----------

async function sync() {
  if (syncing || !mcp) return;
  syncing = true;
  syncNote = '';
  draw();
  try {
    const found = await fetchNew(plan, today, mcp);
    const count = Object.keys(found).length;
    syncNote = count ? `${count} new from Strava.` : 'Nothing new on Strava.';
    syncing = false;
    change({ ...plan, strava: true, activities: { ...plan.activities, ...found } });
  } catch (error) {
    syncing = false;
    syncNote = problem(error);
    draw();
  }
}

function askFeeling() {
  openSheet(`<form>${head('Review this week')}
    <label class="field">How did it feel?
      <textarea id="feeling" maxlength="600" placeholder="Tired, strong, any aches, a busy week ahead"></textarea>
      <small>You can leave this empty. Claude uses your own Claude plan for this, not API credits.</small></label>
    <div class="dialog-actions"><button class="btn btn-primary">Ask Claude</button></div></form>`, form => {
    form.addEventListener('submit', event => {
      event.preventDefault();
      const feeling = $('feeling').value.trim();
      $('sheet').close();
      getReview(feeling);
    });
  });
}

async function getReview(feeling) {
  const index = shown, monday = weeks[index].monday, next = weeks[index + 1].monday;
  reviewing = true;
  draw();
  try {
    const { text } = await sample(question(plan, weeks, index, feeling), { cache: false });
    review = { monday, next, ...readReview(text) };
    trouble('');
  } catch (error) {
    trouble(error?.code === 'rate_limited' ? 'You’ve reached your Claude limit for now. Try again later.'
      : error?.code === 'not_granted' ? 'This page needs your permission to ask Claude.' : 'Claude couldn’t review the week. Try again.');
  }
  reviewing = null;
  draw();
}

// ---------- Sheets ----------

const head = name => `<div class="sheet-head"><h2 id="sheet-title">${name}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${ICONS.close}</button></div>`;

function openSheet(html, ready) {
  const sheet = $('sheet');
  sheet.innerHTML = html;
  ready?.(sheet.firstElementChild);
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}

const dayChoices = (week, chosen, allowed) => DAYS.map((day, i) => {
  const date = addDays(week.monday, i);
  return `<label><input type="radio" name="day" value="${date}" aria-label="${day}"${date === chosen ? ' checked' : ''}${
    allowed(date) ? '' : ' disabled'}><span>${day[0]}</span></label>`;
}).join('');
const minutesField = value => `<label class="field">Minutes
  <input type="number" name="minutes" inputmode="numeric" min="1" max="900" step="1" value="${value}" autocomplete="off" required></label>`;

function recorded(s) {
  const a = s.activity, zones = zoneMinutes(a, plan.thresholds);
  const facts = [a.km && `${a.km} km`, a.avgHr && `average heart rate ${a.avgHr}`, a.avgWatts && `average power ${a.avgWatts} W`].filter(Boolean);
  const key = s.sport === 'run' ? 'runHr' : 'bikeHr';
  const offer = s.kind === 'test' && a.best20 && plan.thresholds?.[key] !== a.best20;
  return `<p><b>From Strava:</b> ${duration(a.minutes)}${facts.length ? `, ${facts.join(', ')}` : ''}.</p>
    ${zones ? zoneRows(zones) : ''}
    ${a.drift > 5 && s.kind === 'easy' ? `<p>Your heart worked ${Math.round(a.drift)}% harder for the same ${s.sport === 'run' ? 'pace' : 'power'} in the second half. Go a little easier next time, and see it shrink as you get fitter.</p>` : ''}
    ${offer ? `<p>Your best 20 minutes averaged ${a.best20} beats a minute. If you went as hard as you could, that’s your threshold.</p>
      <button class="btn btn-block" type="button" data-do="threshold">Set it to ${a.best20}</button>` : ''}`;
}

function openSession(id) {
  const week = weeks[shown];
  const s = week.sessions.find(x => x.id === id);
  if (!s) return;
  const byHand = !s.activity;
  const aims = s.extra ? [] : [KINDS[s.kind].effort, ...targets(s.kind, s.sport, plan.thresholds)];
  openSheet(`<form>${head(title(s))}
    <p class="muted" id="when">${longDate(s.date)}${s.extra ? '' : `, ${duration(s.planned)} planned`}</p>
    ${s.extra ? '' : `<p>${s.detail}</p>${s.note ? `<p class="note">Claude: ${esc(s.note)}</p>` : ''}
      <ul class="targets" data-sport="${s.sport}"><li>${KINDS[s.kind].name}</li>${aims.map(a => `<li>${a}</li>`).join('')}</ul>`}
    ${s.activity ? recorded(s) : ''}
    ${byHand && !s.extra ? `<fieldset class="field"><legend>Day</legend><div class="choices">${dayChoices(week, s.date, d => canMoveTo(plan, d))}</div></fieldset>` : ''}
    ${byHand ? `${minutesField(s.done || s.planned)}<div class="dialog-actions">
      <button class="btn btn-primary">${s.status === 'done' ? 'Save' : 'Done'}</button>
      ${s.extra ? '<button class="btn btn-danger" type="button" data-do="remove">Remove</button>'
        : s.status === 'done' || s.status === 'skipped' ? '<button class="btn" type="button" data-do="undo">Not done yet</button>'
        : '<button class="btn" type="button" data-do="skip">Skip it</button>'}</div>` : ''}
  </form>`, form => {
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!byHand) return;
      const minutes = Number(form.elements.minutes.value);
      $('sheet').close();
      change(s.extra
        ? { ...plan, extras: plan.extras.map(e => (e.id === id ? { ...e, minutes } : e)) }
        : logSession(plan, id, { status: 'done', minutes }));
    });
    form.addEventListener('change', event => {
      if (event.target.name !== 'day') return;
      const date = event.target.value;
      change(logSession(plan, id, { date: date === s.usual ? undefined : date }));
      $('when').textContent = `${longDate(date)}, ${duration(s.planned)} planned`;
    });
    form.addEventListener('click', event => {
      const action = event.target.closest('[data-do]')?.dataset.do;
      if (!action) return;
      $('sheet').close();
      if (action === 'remove') change({ ...plan, extras: plan.extras.filter(e => e.id !== id) });
      else if (action === 'threshold') change({ ...plan, thresholds: { ...plan.thresholds, [s.sport === 'run' ? 'runHr' : 'bikeHr']: s.activity.best20 } });
      else change(logSession(plan, id, { status: action === 'skip' ? 'skipped' : undefined, minutes: undefined }));
    });
  });
}

function openExtra() {
  const week = weeks[shown], sunday = addDays(week.monday, 6);
  openSheet(`<form>${head('Add training')}
    <p class="muted">Something you did that wasn’t in the plan. It counts towards the week.</p>
    <fieldset class="field"><legend>Sport</legend><div class="choices">${Object.entries(SPORTS).map(([value, name]) =>
      `<label><input type="radio" name="sport" value="${value}"${value === 'bike' ? ' checked' : ''}><span>${name}</span></label>`).join('')}</div></fieldset>
    <fieldset class="field"><legend>Day</legend><div class="choices">${dayChoices(week, today < sunday ? today : sunday, d => d <= today)}</div></fieldset>
    ${minutesField(45)}
    <div class="dialog-actions"><button class="btn btn-primary">Add</button></div></form>`, form => {
    form.addEventListener('submit', event => {
      event.preventDefault();
      const { day, sport, minutes } = form.elements;
      $('sheet').close();
      change({ ...plan, extras: [...(plan.extras || []), { id: `extra:${Date.now()}`, date: day.value, sport: sport.value, minutes: Number(minutes.value) }] });
    });
  });
}

function openPlan() {
  const now = currentIndex(weeks, today);
  openSheet(`<div>${head('Whole plan')}<ol class="plan-list">${weeks.map((w, i) => `<li>${
    i === 0 || weeks[i - 1].phase !== w.phase ? `<div class="plan-phase"><h3>${PHASES[w.phase].name}</h3><p class="muted">${PHASES[w.phase].about}</p></div>` : ''}
    <button class="plan-row" type="button" data-week="${i}"${i === now ? ' aria-current="date"' : ''}>
    <span>${weekDates(w.monday)}<small>${w.when === 'past' ? `${duration(w.done)} done of ${duration(w.planned)}`
      : `${duration(w.planned)}${w.easy ? ', easier week' : ''}${w.sessions.some(s => s.kind === 'test') ? ', threshold test' : ''}`}</small></span>${ICONS.next}</button></li>`).join('')}</ol></div>`);
}

// ---------- Settings ----------

const choices = (name, values, chosen) => {
  $(name).innerHTML = values.map(v => `<label><input type="radio" name="${name}" value="${v}"${v === chosen ? ' checked' : ''}><span>${v}</span></label>`).join('');
};
const chosen = name => Number(document.querySelector(`input[name="${name}"]:checked`).value);
const NUMBERS = { 'run-hr': ['runHr', 'Run threshold heart rate'], 'bike-hr': ['bikeHr', 'Bike threshold heart rate'], ftp: ['ftp', 'Bike threshold power'] };

function show(view) {
  for (const id of ['loading', 'week-view', 'setup-view']) $(id).hidden = id !== view;
  scrollTo(0, 0);
}

function openSetup() {
  choices('now', [1, 2, 3, 4, 5, 6], 3);
  choices('hours', [3, 4, 5, 6, 7, 8], plan?.hours.at(-1).hours ?? 5);
  $('race').value = plan?.race || '';
  for (const [id, [key]] of Object.entries(NUMBERS)) $(id).value = plan?.thresholds?.[key] || '';
  $('now-field').hidden = $('close-setup').hidden = $('clear').hidden = $('thresholds').hidden = false;
  if (plan) $('now-field').hidden = true;
  else $('close-setup').hidden = $('clear').hidden = $('thresholds').hidden = true;
  $('intro').hidden = Boolean(plan);
  $('setup-title').textContent = plan ? 'Settings' : 'Your plan';
  $('hours-note').textContent = plan ? 'A change counts from next Monday.' : 'The plan builds up to this.';
  $('save').textContent = plan ? 'Save' : 'Make my plan';
  $('form-error').hidden = true;
  show('setup-view');
}

$('plan-form').addEventListener('submit', event => {
  event.preventDefault();
  const fail = message => { $('form-error').textContent = message; $('form-error').hidden = false; };
  const race = $('race').value;
  if (!isDate(race)) return fail('Choose the day of your race.');
  const days = daysBetween(today, race);
  if (days < 1 && race !== plan?.race) return fail('Race day needs to be after today.');
  if (days > 730) return fail('Race day needs to be within two years.');
  const thresholds = {};
  for (const [id, [key, name]] of Object.entries(NUMBERS)) {
    const input = $(id), value = Number(input.value);
    if (!input.validity.valid) return fail(`${name} needs to be a whole number from ${input.min} to ${input.max}.`);
    if (value) thresholds[key] = value;
  }
  if (!plan) shown = undefined;
  change(plan ? { ...changeHours(plan, chosen('hours'), today), race, thresholds }
    : newPlan({ race, now: chosen('now'), hours: chosen('hours'), today }));
  show('week-view');
});

$('clear').addEventListener('click', () => $('clear-dialog').showModal());
$('clear-yes').addEventListener('click', async () => {
  $('clear-dialog').close();
  try {
    await saving;
    await store.clear();
    plan = null; shown = undefined; review = null;
    openSetup();
  } catch { $('form-error').textContent = 'The plan couldn’t be deleted. Try again.'; $('form-error').hidden = false; }
});

// ---------- Taps ----------

document.addEventListener('click', event => {
  const at = selector => event.target.closest(selector);
  const session = at('[data-session]'), week = at('[data-week]');
  if (at('[data-close]')) at('dialog').close();
  else if (event.target.matches('dialog.sheet')) { // outside the sheet
    if (event.clientY < event.target.getBoundingClientRect().top) event.target.close();
  } else if (session) openSession(session.dataset.session);
  else if (week) { shown = Number(week.dataset.week); $('sheet').close(); draw(); scrollTo(0, 0); }
  else if (at('#open-plan')) openPlan();
  else if (at('#open-setup')) openSetup();
  else if (at('#close-setup')) show('week-view');
  else if (at('#add')) openExtra();
  else if (at('#sync')) sync();
  else if (at('#ask')) askFeeling();
  else if (at('#dismiss')) { review = null; draw(); }
  else if (at('#accept')) {
    const { monday, next, ...accepted } = review;
    review = null;
    shown += 1;
    change({ ...plan, reviews: { ...plan.reviews, [next]: accepted } });
    scrollTo(0, 0);
  } else if (at('#before')) { shown -= 1; draw(); }
  else if (at('#after')) { shown += 1; draw(); }
});

// A new day while the page was open
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !plan || today === todayHere()) return;
  const wasNow = shown === currentIndex(weeks, today);
  today = todayHere();
  if (wasNow) shown = undefined;
  draw();
});

// ---------- Start ----------

drawIcons();
watchAppearance();

const slow = setTimeout(() => { $('loading-text').textContent = 'This is taking a while. Check your connection, or reload the page.'; }, 10000);
try {
  store = await openStore();
  plan = await store.load();
  clearTimeout(slow);
  if (plan) { draw(); show('week-view'); } else openSetup();
  store.watch(next => {
    if (!next || JSON.stringify(next) === JSON.stringify(plan)) return;
    plan = next;
    draw();
    if ($('week-view').hidden && $('setup-view').hidden) show('week-view');
  });
  const use = name => window.claude?.use?.(name).catch(() => null) ?? null;
  use('sample')?.then(s => { sample = s; if (plan && s) draw(); });
  use('mcp')?.then(m => { mcp = m; if (!plan || !m) return; if (plan.strava) sync(); else draw(); });
} catch (error) {
  clearTimeout(slow);
  $('loading-text').textContent = error?.message?.startsWith('The plan') ? error.message : 'Your plan couldn’t be opened. Reload the page to try again.';
}
