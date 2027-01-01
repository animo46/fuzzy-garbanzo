// Dates as 'YYYY-MM-DD' strings, so they compare and sort as text and never shift with the clocks.

const DAY = 86400000;
const ms = date => Date.parse(`${date}T00:00:00Z`);

/** Today where the person is. */
export function todayHere(now = new Date()) {
  const two = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const isDate = value => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(ms(value));
export const addDays = (date, days) => new Date(ms(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((ms(to) - ms(from)) / DAY);
/** 0 for Monday to 6 for Sunday. */
export const weekday = date => (new Date(ms(date)).getUTCDay() + 6) % 7;
export const mondayOf = date => addDays(date, -weekday(date));

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];

const day = date => Number(date.slice(8));
const month = date => MONTHS[Number(date.slice(5, 7)) - 1];

/** '4 January' */
export const shortDate = date => `${day(date)} ${month(date)}`;
/** 'Monday 4 January' */
export const longDate = date => `${DAYS[weekday(date)]} ${shortDate(date)}`;
/** '4 to 10 January', '28 December to 3 January' */
export function weekDates(monday) {
  const sunday = addDays(monday, 6);
  return month(monday) === month(sunday) ? `${day(monday)} to ${shortDate(sunday)}` : `${shortDate(monday)} to ${shortDate(sunday)}`;
}

/** '45 min', '1 h', '1 h 30' */
export function duration(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}
