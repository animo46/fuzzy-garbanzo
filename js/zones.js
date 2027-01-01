// How hard: the five heart rate zones, the targets for each kind of session, and what a recording says.
//
// Heart rate zones are Joe Friel's, as shares of threshold heart rate (the average for the last 20 minutes of a hard
// 30-minute effort alone). Power ranges are Andrew Coggan's, as shares of threshold power.
// trainingpeaks.com: "Joe Friel's Quick Guide to Setting Zones" and "Power Training Levels".

export const ZONES = ['Recovery', 'Easy', 'Tempo', 'Threshold', 'Above threshold'];
// Where zones 2, 3, 4 and 5 begin
const EDGES = { run: [0.85, 0.9, 0.95, 1], bike: [0.81, 0.9, 0.94, 1] };
const POWER_EDGES = [0.56, 0.76, 0.91, 1.06];

export const KINDS = {
  easy: { name: 'Easy', effort: 'Easy, 3 out of 10. You can talk in full sentences.', hr: { run: [0, 0.89], bike: [0, 0.89] }, power: [0.56, 0.75] },
  tempo: { name: 'Tempo', effort: 'Brisk, 5 to 6 out of 10. You can say a sentence, not hold a conversation.', hr: { run: [0.9, 0.94], bike: [0.9, 0.93] }, power: [0.76, 0.9] },
  race: { name: 'Race effort', effort: 'Strong but in control, 6 to 7 out of 10. What you’d hold on race day.', hr: { run: [0.95, 0.99], bike: [0.92, 0.97] }, power: [0.85, 0.95] },
  threshold: { name: 'Threshold', effort: 'Hard, 7 to 8 out of 10. A few words at a time.', hr: { run: [0.95, 1], bike: [0.94, 1] }, power: [0.91, 1.05] },
  vo2: { name: 'Fast', effort: 'Very hard, 9 out of 10, with easy rests between.', hr: { run: [1.03, 1.06], bike: [1.03, 1.06] }, power: [1.06, 1.2] },
  test: { name: 'Test', effort: 'As hard as you can hold evenly to the end.' },
};

const thresholdHr = (sport, t = {}) => (sport === 'run' ? t.runHr : sport === 'bike' ? t.bikeHr : 0) || 0;

/** The heart rate and power to aim for, as text, where the thresholds are known. */
export function targets(kind, sport, t = {}) {
  const k = KINDS[kind], hr = thresholdHr(sport, t), out = [];
  if (hr && k.hr?.[sport]) {
    const [low, high] = k.hr[sport].map(x => Math.round(x * hr));
    out.push(low ? `Heart rate ${low} to ${high}` : `Heart rate under ${high}`);
  }
  if (sport === 'bike' && t.ftp && k.power) out.push(`Power ${Math.round(k.power[0] * t.ftp)} to ${Math.round(k.power[1] * t.ftp)} W`);
  return out;
}

const zoneOf = (share, edges) => edges.filter(edge => share >= edge).length;

/**
 * Minutes in each zone for an activity, or null if it can't be told. Bike power is used when there's a power meter and a
 * threshold power; otherwise heart rate. hr and watts are { lowest value of a band: minutes }, in bands of 3 bpm and 10 W.
 */
export function zoneMinutes(activity, t = {}) {
  const usePower = activity.sport === 'bike' && t.ftp && activity.watts;
  const threshold = usePower ? t.ftp : thresholdHr(activity.sport, t);
  const bands = usePower ? activity.watts : activity.hr;
  if (!threshold || !bands) return null;
  const half = usePower ? 5 : 1.5;
  const zones = [0, 0, 0, 0, 0];
  for (const [low, minutes] of Object.entries(bands)) {
    zones[zoneOf((Number(low) + half) / threshold, usePower ? POWER_EDGES : EDGES[activity.sport])] += minutes;
  }
  return zones;
}

// Points for an hour in each zone; an hour at threshold is 100
const HOUR = [35, 55, 75, 100, 120];

/** Training load: an hour at threshold is 100. Without zones, it's taken as easy. */
export function loadOf(activity, t) {
  const zones = zoneMinutes(activity, t);
  return zones ? zones.reduce((sum, minutes, i) => sum + minutes * HOUR[i] / 60, 0) : activity.minutes * HOUR[1] / 60;
}

/** The week's zones and load together. */
export function intensity(activities, t) {
  const zones = [0, 0, 0, 0, 0];
  let known = 0, load = 0;
  for (const a of activities) {
    load += loadOf(a, t);
    const z = zoneMinutes(a, t);
    if (z) z.forEach((minutes, i) => { zones[i] += minutes; known += minutes; });
  }
  return { zones, known, load: Math.round(load), hardShare: known ? (zones[2] + zones[3] + zones[4]) / known : 0 };
}

const mean = (samples, get) => {
  const time = samples.reduce((sum, s) => sum + s.dt, 0);
  return time ? samples.reduce((sum, s) => sum + get(s) * s.dt, 0) / time : 0;
};

/**
 * What's kept of a recording. streams is what Strava returns: lists of the same length, time in seconds.
 * Returns avgHr, hr and watts bands, best20 (the highest 20-minute average heart rate) and drift (how much more the
 * heart worked for the same pace or power in the second half, in %), each only if it can be worked out.
 */
export function analyse(streams, sport, minutes) {
  const time = streams?.time, hr = streams?.heart_rate, watts = streams?.watts;
  if (!Array.isArray(time) || time.length < 10) return {};
  const gaps = time.slice(1).map((t, i) => t - time[i]).sort((a, b) => a - b);
  const longest = Math.max(5, 4 * gaps[gaps.length >> 1]); // a longer gap is a stop
  const samples = time.slice(1).map((t, i) => ({
    t, dt: Math.min(longest, Math.max(0, t - time[i])), hr: hr?.[i + 1], watts: watts?.[i + 1], speed: streams.velocity_smooth?.[i + 1],
  }));
  const total = samples.reduce((sum, s) => sum + s.dt, 0);
  if (!total) return {};
  const scale = minutes / total;
  const bands = (get, size) => {
    const out = {};
    for (const s of samples) {
      const value = get(s);
      if (!(value >= 0)) continue;
      const low = Math.floor(value / size) * size;
      out[low] = (out[low] || 0) + s.dt * scale;
    }
    for (const low of Object.keys(out)) out[low] = Math.round(out[low] * 10) / 10;
    return out;
  };
  const result = {};
  const beats = samples.filter(s => s.hr > 30);
  if (beats.length > samples.length * 0.8) {
    result.avgHr = Math.round(mean(beats, s => s.hr));
    result.hr = bands(s => (s.hr > 30 ? s.hr : undefined), 3);
    let best = 0;
    for (let i = 0, j = 0, sum = 0, span = 0; j < beats.length; j++) {
      sum += beats[j].hr * beats[j].dt; span += beats[j].dt;
      while (span - beats[i].dt >= 1200) { sum -= beats[i].hr * beats[i].dt; span -= beats[i].dt; i++; }
      if (span >= 1140) best = Math.max(best, sum / span);
    }
    if (best) result.best20 = Math.round(best);
  }
  // Strava only gives a ride's power second by second when it was measured
  if (sport === 'bike' && watts) {
    result.watts = bands(s => s.watts ?? 0, 10);
    result.avgWatts = Math.round(mean(samples, s => s.watts ?? 0));
  }
  const output = sport === 'bike' ? (watts ? s => s.watts ?? 0 : null) : sport === 'run' && streams.velocity_smooth ? s => s.speed ?? 0 : null;
  if (result.avgHr && output && minutes >= 40) {
    const half = beats.length >> 1;
    const [a, b] = [beats.slice(0, half), beats.slice(half)].map(part => mean(part, output) / mean(part, s => s.hr));
    if (a) result.drift = Math.round((1 - b / a) * 1000) / 10;
  }
  return result;
}
