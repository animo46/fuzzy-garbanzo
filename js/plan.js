// The plan: every week from the start to race day, worked out from what was planned and what was done.
// Nothing here touches the page or the saved data, so tests/plan.test.mjs can check it.
//
// The "load" is the minutes in a full week. It starts at what the person trains now and grows towards the hours they can
// give, by no more than GROWTH a week. Each week's load depends on how much of the week before was done, and how hard.
// README.md says where the method comes from.

import { addDays, daysBetween, duration, mondayOf } from './shared/dates.js';
import { intensity } from './zones.js';

const GROWTH = 1.08;
const STEP_BACK = 0.85;
const EASY = 0.7;
const TAPER = { 2: 0.6, 1: 0.45, 0: 0.35 }; // by weeks left: 40 to 60% less, with some hard work kept in
const ENOUGH = 0.85;   // this much of a week done: the next one grows
const TOO_LITTLE = 0.6; // less than this: the next one steps back
const TOO_MUCH = 1.25; // more than this: no growth on top
const TOO_HARD = 0.35; // more than this at tempo or harder: no growth on top
const TEST = 50; // minutes: 15 to warm up, 30 hard, 5 easy

export const PHASES = {
  base: { name: 'Base', about: 'Easy miles to build fitness, with a little tempo.' },
  build: { name: 'Build', about: 'Two threshold sessions a week on top of the miles.' },
  peak: { name: 'Race prep', about: 'Race effort on the bike, fast running, and running off the bike.' },
  taper: { name: 'Taper', about: 'Much less training, with short bursts to stay sharp.' },
  race: { name: 'Race week', about: 'Short and easy, to stay loose.' },
};

const phaseFor = left => (left === 0 ? 'race' : left <= 2 ? 'taper' : left <= 6 ? 'peak' : left <= 14 ? 'build' : 'base');

/** '3 × 8 min': as many as fill a share of the session, from 2 to 6. */
const sets = (minutes, share, each) => `${Math.max(2, Math.min(6, Math.round(minutes * share / each)))} × ${each} min`;

// One swim, two rides and two runs, weighted to the bike and the run. No more than two of the rides and runs are hard in
// any week, never two days running. Saturday's run is short, so it can be a parkrun.
// `what` gives [title, kind (in zones.js), detail] by phase. 'easy' is for easier weeks.
const SESSIONS = [
  { id: 'swim', sport: 'swim', day: 1, share: 0.13, what: {
    base: () => ['Technique swim', 'easy', 'Short lengths with plenty of rest. Long, relaxed strokes and steady breathing.'],
    build: m => ['Threshold swim', 'threshold', `After an easy warm-up, ${Math.max(4, Math.round(m / 5))} × 100 m at the fastest pace you can repeat, with 20 seconds’ rest.`],
    peak: () => ['Race distance swim', 'race', 'Build up to 1,500 m without stopping. Look up every few strokes, as in open water.'],
    taper: () => ['Easy swim', 'easy', 'Relaxed, with 4 × 50 m at race effort.'],
    easy: () => ['Easy swim', 'easy', 'Relaxed lengths. Stop while it still feels good.'] } },
  { id: 'long-run', sport: 'run', day: 2, share: 0.19, what: {
    base: () => ['Longer run', 'easy', 'Easy all the way. Walk up hills if that keeps it easy.'],
    build: () => ['Longer run', 'easy', 'Easy all the way, on tired legs if it has to be. The hard running is on Saturday.'],
    peak: () => ['Longer run', 'easy', 'Easy all the way.'],
    taper: () => ['Easy run', 'easy', 'Short and relaxed.'],
    easy: () => ['Easy run', 'easy', 'Slower than you think. Keep it relaxed.'] } },
  { id: 'ride', sport: 'bike', day: 3, share: 0.2, what: {
    base: m => ['Tempo ride', 'tempo', `Warm up for 10 minutes, then ${sets(m, 0.5, 8)} at tempo with 3 minutes easy between.`],
    build: m => ['Threshold ride', 'threshold', `Warm up for 10 minutes, then ${sets(m, 0.45, 8)} at threshold with 4 minutes easy between.`],
    peak: m => ['Race effort ride', 'race', `Warm up for 10 minutes, then ${sets(m, 0.6, 15)} at race effort with 5 minutes easy between.`],
    taper: () => ['Short, sharp ride', 'race', 'Easy, with 3 × 3 min at race effort in the middle.'],
    easy: () => ['Easy ride', 'easy', 'Light on the pedals, and flat if you can.'] } },
  { id: 'run', sport: 'run', day: 5, share: 0.16, what: {
    base: () => ['Easy run', 'easy', 'Relaxed, with 4 quick 20-second strides near the end. An easy parkrun counts.'],
    build: m => ['Threshold run', 'threshold', `Warm up for 10 minutes, then ${sets(m, 0.4, 6)} at threshold with 2 minutes easy between. A hard parkrun can replace it.`],
    peak: m => ['Fast run', 'vo2', `Warm up for 10 minutes, then ${sets(m, 0.3, 3)} fast with 3 minutes easy between.`],
    taper: () => ['Short, sharp run', 'race', 'Easy, with 3 × 2 min at race effort in the middle.'],
    easy: () => ['Easy run', 'easy', 'Relaxed, and no racing.'] } },
  { id: 'long-ride', sport: 'bike', day: 6, share: 0.32, what: {
    base: () => ['Long ride', 'easy', 'Steady, on roads you enjoy. Practise eating and drinking on the bike.'],
    build: () => ['Long ride', 'easy', 'Steady. Hills are fine, but keep the effort easy.'],
    peak: () => ['Ride, then run', 'easy', 'Steady. Make the last 10 to 15 minutes a run, straight off the bike.'],
    taper: () => ['Easy ride', 'easy', 'Shorter than usual. Check the bike over for race day.'],
    easy: () => ['Easy ride', 'easy', 'Shorter and flatter than usual.'] } },
];
const TESTS = {
  run: ['Threshold run test', 'test', 'Warm up for 15 minutes. Then run for 30 minutes alone, as hard as you can hold evenly. Your average heart rate over the last 20 minutes is your threshold.'],
  ride: ['Threshold ride test', 'test', 'Warm up for 15 minutes. Then ride for 30 minutes on a flat road or trainer, as hard as you can hold evenly. Your average heart rate over the last 20 minutes is your threshold.'],
};

const toFive = minutes => Math.max(15, Math.round(minutes / 5) * 5);
const sum = (list, get) => list.reduce((total, item) => total + get(item), 0);

/** The most minutes a week, from the hours set for that week: hours is [{ from, hours }], oldest first. */
function budgetFor(hours, monday) {
  const entry = hours.filter(h => h.from <= monday).at(-1) || hours[0];
  return entry.hours * 60;
}

const isEasy = (i, left) => i > 0 && left > 6 && left % 4 === 3;

/** Which weeks have a threshold test: the first two full weeks, and two more in the build. { index: 'run' | 'ride' } */
function testWeeks(total) {
  const weeks = [];
  for (let i = 1; i < total; i++) if (total - 1 - i > 6 && !isEasy(i, total - 1 - i)) weeks.push(i);
  const tests = {};
  const late = weeks.filter(i => total - 1 - i <= 10);
  if (weeks.length >= 2) { tests[weeks[0]] = 'run'; tests[weeks[1]] = 'ride'; }
  if (late.length >= 2 && weeks.indexOf(late[0]) >= 6) { tests[late[0]] = 'run'; tests[late[1]] = 'ride'; }
  return tests;
}

/** Pairs recordings with sessions: same sport, within a day, nearest first. Returns { session id: activity }. */
function match(sessions, activities) {
  const pairs = [];
  for (const s of sessions) {
    if (s.status === 'skipped') continue;
    for (const a of activities) {
      const days = Math.abs(daysBetween(s.date, a.date));
      if (a.sport === s.sport && days <= 1) pairs.push({ s, a, days, off: Math.abs(a.minutes - s.planned) });
    }
  }
  pairs.sort((x, y) => x.days - y.days || x.off - y.off);
  const found = {}, used = new Set();
  for (const { s, a } of pairs) {
    if (found[s.id] || used.has(a.id)) continue;
    found[s.id] = a;
    used.add(a.id);
  }
  return found;
}

/**
 * Every week of the plan. `plan` is { race, start, now, hours: [{ from, hours }], ... } and, all optional:
 *   log[id]: { status: 'done' | 'skipped', minutes, date } for a session; date is the day it moved to
 *   extras: [{ id, date, sport, minutes }], training added by hand that wasn't in the plan
 *   activities[id]: { id, date, sport, minutes, ... } from Strava, with what analyse() in zones.js found
 *   thresholds: { runHr, bikeHr, ftp }
 *   reviews[monday]: { scale, notes: { session: text } }, Claude's changes to that week, once accepted
 */
export function buildWeeks(plan, today) {
  const { race, start, now, hours, log = {}, extras = [], activities = {}, thresholds = {}, reviews = {} } = plan;
  const first = mondayOf(start);
  const total = daysBetween(first, mondayOf(race)) / 7 + 1;
  const tests = testWeeks(total);
  const weeks = [];
  let load = now * 60;
  let change = 'first';

  for (let i = 0; i < total; i++) {
    const monday = addDays(first, i * 7);
    const sunday = addDays(monday, 6);
    const left = total - 1 - i;
    const phase = phaseFor(left);
    const easy = isEasy(i, left);
    const budget = budgetFor(hours, monday);
    const before = Math.min(load, budget);
    const grows = change === 'up' && left > 2 && !easy; // an easier week waits for the next full one
    if (grows) load = Math.min(load * GROWTH, budget);
    else if (change === 'down') load = Math.max(load * STEP_BACK, Math.min(60, budget));
    load = Math.min(load, budget);
    if (grows && load <= before) change = 'full';

    const review = reviews[monday];
    const scale = review ? Math.max(0.7, Math.min(left <= 2 ? 1 : 1.1, review.scale || 1)) : 1;
    const minutes = Math.min(budget, load * (TAPER[left] ?? (easy ? EASY : 1)) * scale);
    const inWeek = date => date >= monday && date <= sunday;
    const recorded = Object.values(activities).filter(a => a.date >= start && inWeek(a.date));
    const wanted = easy ? 'easy' : phase === 'race' ? 'taper' : phase;
    const all = SESSIONS.map(s => {
      const id = `${monday}:${s.id}`;
      const entry = log[id] || {};
      const isTest = tests[i] === s.id;
      const planned = isTest ? Math.max(TEST, toFive(minutes * s.share)) : toFive(minutes * s.share);
      const usual = addDays(monday, s.day);
      const [title, kind, detail] = isTest ? TESTS[s.id] : s.what[wanted](planned);
      return { id, sport: s.sport, title, kind, detail, usual, date: entry.date || usual, planned, status: entry.status,
        logged: entry.minutes, note: review?.notes?.[s.id] };
    });
    // None before the plan began, and none from the day before the race on
    const sessions = all.filter(s => s.usual >= start && s.usual < addDays(race, -1));
    const found = match(sessions, recorded);
    for (const s of sessions) {
      const activity = found[s.id];
      if (activity) { s.activity = activity; s.date = activity.date; s.status = 'done'; }
      s.done = s.status === 'done' ? s.logged ?? activity?.minutes ?? s.planned : 0;
      s.status ||= s.date < today ? 'missed' : 'planned';
    }
    const used = new Set(Object.values(found).map(a => a.id));
    const added = [
      ...recorded.filter(a => !used.has(a.id)).map(a => ({ id: `strava:${a.id}`, date: a.date, sport: a.sport, activity: a, done: a.minutes })),
      ...extras.filter(e => inWeek(e.date) && !recorded.some(a => a.sport === e.sport && a.date === e.date)).map(e => ({ ...e, done: e.minutes })),
    ].map(e => ({ ...e, title: 'Extra', extra: true, status: 'done' }));

    const planned = sum(sessions, s => s.planned);
    const done = sum(sessions, s => s.done) + sum(added, e => e.done);
    const effort = intensity(recorded, thresholds);
    weeks.push({
      index: i, monday, left, phase, easy, planned, done, change, effort, review,
      when: today > sunday ? 'past' : today < monday ? 'future' : 'now',
      sessions: [...sessions, ...added].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      hasRace: left === 0,
    });

    // What this week means for the next. Sessions still to come count as if they'll be done.
    const expected = done + sum(sessions.filter(s => s.status === 'planned'), s => s.planned);
    const share = planned ? expected / planned : 1;
    const whole = sessions.length === all.length;
    if (whole && share < TOO_LITTLE) change = 'down';
    else if (share > TOO_MUCH) change = 'over';
    else if (effort.known > 60 && effort.hardShare > TOO_HARD) change = 'hard';
    else if (!whole || share < ENOUGH) change = whole ? 'short' : 'hold';
    else change = 'up';
  }
  return weeks;
}

/** One or two sentences on why a week is the size it is. */
export function reason(weeks, index) {
  const week = weeks[index];
  const before = weeks[index - 1];
  if (week.left === 0) return 'Short and easy, to stay loose for race day.';
  if (week.left <= 2) return 'Much less training, with a little race effort to stay sharp, so you get to race day fresh.';
  if (week.easy) return 'An easier week, to let the training sink in.';
  if (!before) return 'Your first week. It starts from the hours you train now.';
  if (week.when === 'future' && before.when === 'future') return 'A forecast. It will change with what you do before then.';
  const last = before.when === 'now' ? 'this week' : 'last week';
  switch (week.change) {
    case 'up': return `A little more, because ${before.when === 'now' ? 'this week is on track' : 'you did last week’s training'}.`;
    case 'full': return 'As much as the hours you set allow.';
    case 'short': return `No increase, because some of ${last}’s training was missed.`;
    case 'down': return `Cut back, because most of ${last}’s training was missed. It builds up again from here.`;
    case 'over': return `No increase, because ${last} was well over the plan, at ${duration(before.done)}.`;
    case 'hard': return `No increase, because ${Math.round(before.effort.hardShare * 100)}% of ${last} was at tempo or harder. Keep the easy sessions easy.`;
    default: return 'The same amount as your first week, now with all five sessions.';
  }
}

/** The week `today` is in: the first before the plan starts, the last once it's over. */
export const currentIndex = (weeks, today) =>
  Math.max(0, Math.min(weeks.length - 1, Math.floor(daysBetween(weeks[0].monday, today) / 7)));

/** Whether a session can go on a day: inside the plan, and not on or after the race. */
export const canMoveTo = (plan, date) => date >= plan.start && date < plan.race;
