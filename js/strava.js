// Training from Strava, through the person's own Strava connector on claude.ai. Read only.

import { addDays } from './shared/dates.js';
import { analyse } from './zones.js';

const SERVER = 'Strava';
const SPORTS = {
  Ride: 'bike', VirtualRide: 'bike', GravelRide: 'bike', MountainBikeRide: 'bike', EBikeRide: 'bike',
  Run: 'run', TrailRun: 'run', VirtualRun: 'run', Swim: 'swim',
};
const LOOK_BACK = 21; // days: an activity can reach Strava late

/** One activity from Strava's list, as the plan keeps it; null for other sports. Names and places aren't kept. */
export function fromStrava(a) {
  const sport = SPORTS[a?.sport_type];
  const date = String(a?.start_local || '').slice(0, 10);
  const minutes = Math.round((a?.summary?.moving_time || 0) / 60);
  if (!sport || !minutes || !/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d+$/.test(a.id)) return null;
  return { id: String(a.id), date, sport, minutes, km: Math.round((a.summary.distance || 0) / 100) / 10 };
}

/** What's new on Strava since the plan began: { id: activity }, each with its heart rate and power worked out. */
export async function fetchNew(plan, today, mcp) {
  const known = plan.activities || {};
  const since = Object.keys(known).length && addDays(today, -LOOK_BACK) > plan.start ? addDays(today, -LOOK_BACK) : plan.start;
  const list = [];
  for (let page = 0, after; page < 5; page++) {
    const { payload } = await mcp.callTool(SERVER, 'list_activities', { range_start: `${since}T00:00:00`, first: 100, ...(after && { after }) });
    if (!Array.isArray(payload?.activities)) throw new Error('unexpected answer');
    list.push(...payload.activities);
    after = payload.has_next_page && payload.end_cursor;
    if (!after) break;
  }
  const found = list.map(fromStrava).filter(a => a && !known[a.id]);
  for (const a of found) {
    try {
      const { payload } = await mcp.callTool(SERVER, 'get_activity_streams',
        { activity_id: a.id, streams: ['time', 'heart_rate', 'watts', 'velocity_smooth'], resolution: 300 });
      Object.assign(a, analyse(payload, a.sport, a.minutes));
    } catch (error) {
      if (error?.code !== 'tool_error') throw error; // a recording with no detail is still training done
    }
  }
  return Object.fromEntries(found.map(a => [a.id, a]));
}

/** What to tell the person when it doesn't work. */
export function problem(error) {
  switch (error?.code) {
    case 'needs_reauth': return 'Strava needs reconnecting, in Claude’s Settings under Connectors.';
    case 'server_not_connected': case 'server_not_found': return 'Strava isn’t connected. Add it in Claude’s Settings under Connectors.';
    case 'not_granted': case 'consent_required': case 'not_in_manifest': case 'approval_required': return 'This page needs your permission to read Strava.';
    case 'rate_limited': return 'Strava is busy. Try again in a few minutes.';
    default: return 'Strava couldn’t be reached. Try again later.';
  }
}
