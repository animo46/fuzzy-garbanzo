import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, loadOf, targets, zoneMinutes } from '../js/zones.js';
import { fromStrava } from '../js/strava.js';
import { readReview } from '../js/coach.js';

const steady = (n, hr, more = {}) => ({ time: Array.from({ length: n }, (_, i) => i * 10), heart_rate: Array(n).fill(hr), ...more });

test('targets follow the thresholds, and say nothing without them', () => {
  assert.deepEqual(targets('threshold', 'run', { runHr: 170 }), ['Heart rate 162 to 170']);
  assert.deepEqual(targets('tempo', 'bike', { bikeHr: 160, ftp: 200 }), ['Heart rate 144 to 149', 'Power 152 to 180 W']);
  assert.deepEqual(targets('tempo', 'bike', {}), []);
  assert.deepEqual(targets('threshold', 'swim', { runHr: 170 }), []);
});

test('a recording becomes minutes in each zone', () => {
  const a = { sport: 'run', minutes: 60, ...analyse(steady(361, 170), 'run', 60) };
  assert.equal(a.avgHr, 170);
  assert.equal(a.best20, 170);
  const zones = zoneMinutes(a, { runHr: 172 });
  assert.ok(Math.abs(zones[3] - 60) < 0.5);
  assert.ok(Math.abs(loadOf(a, { runHr: 172 }) - 100) < 1);
  assert.equal(zoneMinutes(a, {}), null);
});

test('a stop isn’t counted as training, and the total is the moving time', () => {
  const s = steady(200, 120);
  s.time = s.time.map((t, i) => (i > 100 ? t + 2400 : t));
  const a = { sport: 'bike', minutes: 33, ...analyse(s, 'bike', 33) };
  assert.ok(Math.abs(zoneMinutes(a, { bikeHr: 160 })[0] - 33) < 0.5);
});

test('best 20 minutes finds the hard part; drift compares the halves', () => {
  const s = steady(361, 130, { velocity_smooth: Array(361).fill(3) });
  for (let i = 180; i < 361; i++) s.heart_rate[i] = 143;
  const a = analyse(s, 'run', 60);
  assert.equal(a.best20, 143);
  assert.ok(a.drift > 8 && a.drift < 10);
});

test('power is used only when it was measured', () => {
  const a = { sport: 'bike', minutes: 60, ...analyse(steady(361, 120, { watts: Array(361).fill(200) }), 'bike', 60) };
  assert.ok(zoneMinutes(a, { bikeHr: 160, ftp: 200 })[3] > 59);
  assert.ok(zoneMinutes(a, { bikeHr: 160 })[0] > 59);
});

test('missing or odd recordings are left alone', () => {
  assert.deepEqual(analyse(undefined, 'run', 30), {});
  assert.deepEqual(analyse({ time: [0, 1] }, 'run', 30), {});
  assert.equal(analyse({ time: steady(50, 1).time }, 'swim', 30).avgHr, undefined);
  assert.equal(fromStrava({ id: '1', sport_type: 'Walk', start_local: '2030-01-07T09:00:00', summary: { moving_time: 600 } }), null);
  assert.deepEqual(fromStrava({ id: '1', sport_type: 'Ride', name: 'x', start_local: '2030-01-07T09:00:00', summary: { moving_time: 1810, distance: 12345 } }),
    { id: '1', date: '2030-01-07', sport: 'bike', minutes: 30, km: 12.3 });
});

test('a review is read strictly', () => {
  const r = readReview('Here: {"summary":"Good week.","points":["a",1,"b","c","d"],"scale":3,"notes":{"ride":"Easy","hack":"x"}}');
  assert.deepEqual(r, { summary: 'Good week.', points: ['a', 'b', 'c'], scale: 1.1, notes: { ride: 'Easy' } });
  assert.throws(() => readReview('No JSON here'));
});
