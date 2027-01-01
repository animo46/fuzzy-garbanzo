// The plan as it's kept. js/plan.js says what's in it. As an artifact on claude.ai it's in the artifact's own database, so
// every device has it and Claude can read it; anywhere else it's in this browser.

import { addDays, isDate, mondayOf } from './dates.js';

const KEY = 'training:plan';
const PATH = 'plan/main';

const usable = plan => (plan && isDate(plan.race) && isDate(plan.start) && plan.hours?.length ? plan : null);

/** Opens wherever the plan is kept: { load(), save(plan), clear(), watch(changed) }. */
export async function openStore() {
  if (!window.claude?.use) return browserStore();
  const db = await window.claude.use('db');
  if (!db) throw new Error('The plan could not be opened. Check you’re signed in to Claude, then reload.');
  const doc = db.doc(PATH);
  return {
    load: async () => usable(copy((await doc.get()).data())),
    save: plan => doc.set(copy(plan)),
    clear: () => doc.delete(),
    watch: changed => doc.onSnapshot(snap => { if (!snap.metadata?.hasPendingWrites) changed(usable(copy(snap.data()))); }, () => {}),
  };
}

const copy = value => (value === undefined || value === null ? null : JSON.parse(JSON.stringify(value)));

function browserStore() {
  const load = () => { try { return usable(JSON.parse(localStorage.getItem(KEY))); } catch { return null; } };
  return {
    load: async () => load(),
    save: async plan => localStorage.setItem(KEY, JSON.stringify(plan)),
    clear: async () => localStorage.removeItem(KEY),
    watch: changed => addEventListener('storage', event => { if (event.key === KEY) changed(load()); }),
  };
}

export const newPlan = ({ race, now, hours, today }) =>
  ({ race, start: today, now: Math.min(now, hours), hours: [{ from: mondayOf(today), hours }], log: {}, extras: [] });

/** New hours count from next Monday, so weeks already trained stay as they were. */
export function changeHours(plan, hours, today) {
  const from = addDays(mondayOf(today), 7);
  const kept = plan.hours.filter(h => h.from < from);
  if (kept.at(-1).hours !== hours) kept.push({ from, hours });
  return { ...plan, hours: kept };
}

/** Changes what's logged for a session; an undefined value is taken out. */
export function logSession(plan, id, change) {
  const entry = { ...plan.log?.[id], ...change };
  for (const key of Object.keys(entry)) if (entry[key] === undefined) delete entry[key];
  const log = { ...plan.log, [id]: entry };
  if (!Object.keys(entry).length) delete log[id];
  return { ...plan, log };
}
