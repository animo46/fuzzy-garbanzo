import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeeks, canMoveTo, currentIndex, reason } from '../js/plan.js';
import { changeHours, logSession, newPlan } from '../js/shared/store.js';
import { duration, mondayOf, weekDates, weekday } from '../js/shared/dates.js';

// Made-up dates: a Monday start and a Sunday race, 20 weeks on
const START = '2030-01-07', RACE = '2030-05-26';
const plan = (more = {}) => ({ ...newPlan({ race: RACE, now: 3, hours: 5, today: START }), ...more });
const doShare = (p, week, share) => week.sessions.reduce(
  (q, s) => logSession(q, s.id, { status: 'done', minutes: s.planned * share }), p);

test('dates', () => {
  assert.equal(weekday(START), 0);
  assert.equal(mondayOf(RACE), '2030-05-20');
  assert.equal(weekDates('2030-01-28'), '28 January to 3 February');
  assert.equal(weekDates(START), '7 to 13 January');
  assert.deepEqual([45, 60, 65].map(duration), ['45 min', '1 h', '1 h 05']);
});

test('runs from the start to race week, through every phase in order', () => {
  const weeks = buildWeeks(plan(), START);
  assert.equal(weeks.length, 20);
  assert.deepEqual([...new Set(weeks.map(w => w.phase))], ['base', 'build', 'peak', 'taper', 'race']);
  assert.ok(weeks.at(-1).sessions.every(s => s.date < '2030-05-25'));
});

test('starts at what is trained now, grows gently and keeps to the hours', () => {
  const weeks = buildWeeks(plan(), START);
  assert.ok(Math.abs(weeks[0].planned - 180) <= 10);
  assert.ok(weeks.every(w => w.planned <= 320));
  assert.ok(Math.max(...weeks.map(w => w.planned)) >= 290);
  const full = weeks.filter(w => !w.easy && w.left > 2);
  full.slice(1).forEach((w, i) => assert.ok(w.planned <= full[i].planned * 1.25, `week ${w.index}`));
  assert.ok(weeks[18].planned < weeks[17].planned && weeks[19].planned < weeks[18].planned);
});

test('the next week follows what was done', () => {
  const p = plan(), next = '2030-01-14';
  const [first, usual] = buildWeeks(p, START);
  const after = share => buildWeeks(doShare(p, first, share), next)[1];
  assert.equal(after(1).change, 'up');
  assert.equal(after(1).planned, usual.planned);
  assert.equal(after(0.7).change, 'short');
  assert.ok(after(0.7).planned < usual.planned);
  assert.equal(after(0.3).change, 'down');
  assert.ok(after(0.3).planned < after(0.7).planned);
  assert.equal(after(1.5).change, 'over');
  assert.ok(after(1.5).planned <= first.planned + 20); // the test week has a longer session
});

test('nothing logged counts as missed once the day has gone', () => {
  const weeks = buildWeeks(plan(), '2030-01-14');
  assert.ok(weeks[0].sessions.every(s => s.status === 'missed'));
  assert.equal(weeks[1].change, 'down');
  assert.match(reason(weeks, 1), /Cut back/);
});

test('training outside the plan counts', () => {
  const extras = [{ id: 'x', date: '2030-01-09', sport: 'bike', minutes: 180 }];
  const weeks = buildWeeks(plan({ extras }), '2030-01-14');
  assert.equal(weeks[0].done, 180);
  assert.equal(weeks[1].change, 'up');
});

test('a moved session keeps its place in the week until its new day has gone', () => {
  const id = `${START}:swim`;
  const weeks = buildWeeks(logSession(plan(), id, { date: '2030-01-11' }), '2030-01-10');
  const swim = weeks[0].sessions.find(s => s.id === id);
  assert.equal(swim.date, '2030-01-11');
  assert.equal(swim.status, 'planned');
  assert.ok(!canMoveTo(plan(), RACE) && !canMoveTo(plan(), '2030-01-06') && canMoveTo(plan(), START));
});

test('starting midweek drops the days already gone, and holds the next week', () => {
  const p = newPlan({ race: RACE, now: 3, hours: 5, today: '2030-01-11' });
  const weeks = buildWeeks(p, '2030-01-14');
  assert.deepEqual(weeks[0].sessions.map(s => s.sport), ['run', 'bike']);
  assert.equal(weeks[1].change, 'hold');
});

test('new hours leave weeks already trained as they were', () => {
  const today = '2030-03-06';
  let p = plan();
  for (let i = 0; i < 9; i++) p = doShare(p, buildWeeks(p, today)[i], 1);
  const before = buildWeeks(p, today);
  const after = buildWeeks(changeHours(p, 4, today), today);
  const now = currentIndex(before, today);
  assert.deepEqual(after.slice(0, now + 1).map(w => w.planned), before.slice(0, now + 1).map(w => w.planned));
  assert.ok(after.slice(now + 1).every(w => w.planned <= 275));
});

test('a race any day, and very soon, still makes a plan', () => {
  for (let d = 7; d <= 20; d++) {
    const race = `2030-01-${String(d + 1).padStart(2, '0')}`;
    const weeks = buildWeeks(newPlan({ race, now: 3, hours: 5, today: START }), START);
    assert.ok(weeks.length >= 1);
    weeks.forEach((w, i) => { assert.ok(reason(weeks, i)); w.sessions.forEach(s => assert.ok(s.date < race)); });
  }
});

test('hard weeks: two hard rides and runs at most, never on days in a row', () => {
  for (const w of buildWeeks(plan(), START)) {
    const hard = w.sessions.filter(s => s.sport !== 'swim' && s.kind !== 'easy');
    assert.ok(hard.length <= 2, `week ${w.index}`);
    if (hard.length === 2) assert.ok(Math.abs(hard[1].date.slice(8) - hard[0].date.slice(8)) !== 1);
  }
});

test('threshold tests come early, and again in the build', () => {
  const tests = buildWeeks(plan(), START).flatMap(w => w.sessions.filter(s => s.kind === 'test').map(s => `${w.left}:${s.sport}`));
  assert.deepEqual(tests, ['18:run', '17:bike', '10:run', '9:bike']);
});

const activity = (id, date, sport, minutes, more) => ({ id, date, sport, minutes, ...more });
const withActivities = (...list) => plan({ activities: Object.fromEntries(list.map(a => [a.id, a])) });

test('Strava training fills in the nearest session of its sport, and the rest is extra', () => {
  const p = withActivities(activity('1', '2030-01-10', 'bike', 50), activity('2', '2030-01-10', 'bike', 20), activity('3', '2030-01-07', 'run', 30));
  const [week] = buildWeeks(p, '2030-01-14');
  const ride = week.sessions.find(s => s.id.endsWith(':ride'));
  assert.equal(ride.activity.id, '1');
  assert.equal(week.sessions.filter(s => s.extra).length, 2);
  assert.equal(week.done, 100);
  assert.equal(week.sessions.find(s => s.id.endsWith(':long-run')).status, 'missed');
});

test('a manual entry isn’t counted again when its recording arrives', () => {
  const p = { ...withActivities(activity('1', '2030-01-08', 'swim', 31), activity('2', '2030-01-07', 'run', 20)),
    extras: [{ id: 'x', date: '2030-01-07', sport: 'run', minutes: 20 }] };
  const [week] = buildWeeks(logSession(p, `${START}:swim`, { status: 'done', minutes: 30 }), '2030-01-08');
  assert.equal(week.done, 50);
});

test('a week done too hard stops the next one growing', () => {
  const p = { ...withActivities(...['08:swim', '09:run', '10:bike', '12:run', '13:bike'].map((x, i) =>
    activity(String(i), `2030-01-${x.slice(0, 2)}`, x.slice(3), 38, { hr: { 165: 38 } }))), thresholds: { runHr: 170, bikeHr: 165 } };
  const weeks = buildWeeks(p, '2030-01-14');
  assert.equal(weeks[1].change, 'hard');
  assert.match(reason(weeks, 1), /100% of last week/);
});

test('a review changes its week within limits', () => {
  const base = buildWeeks(plan(), START)[6].planned;
  const reviewed = scale => buildWeeks(plan({ reviews: { '2030-02-18': { scale, notes: { ride: 'Easier' } } } }), START)[6];
  assert.ok(reviewed(0.1).planned >= base * 0.65 && reviewed(0.1).planned < base * 0.8);
  assert.ok(reviewed(9).planned <= base * 1.15);
  assert.equal(reviewed(1).sessions.find(s => s.id.endsWith(':ride')).note, 'Easier');
});
