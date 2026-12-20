// Points per start by position, as a 3-week rolling average, from data the
// app already loads. Pure functions (no reads).
import { pointsForWeek } from "./seasonStandings.js";

export const TREND_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DST"];
export const WINDOW = 3;
const REGULAR_SEASON_WEEKS = 18;

// Last week whose games are all done: the week before the current one during
// the season; every regular-season week once the season is over.
export function lastCompletedWeek(currentWeek, seasonType) {
  if (seasonType === "post" || seasonType === "off") return REGULAR_SEASON_WEEKS;
  if (!currentWeek) return 0;
  return Math.min(REGULAR_SEASON_WEEKS, currentWeek - 1);
}

// -> { weeks: [3..last], league: {QB:[...]}, mine: {QB:[...|null]}, season: {QB: avg} }
export function computePositionTrends({ lineups, players, scoresByPlayer, lastWeek, myTeamId }) {
  const posById = new Map(players.map((p) => [p.id, p.pos]));
  const cells = { league: {}, mine: {} };
  TREND_POSITIONS.forEach((p) => {
    cells.league[p] = {};
    cells.mine[p] = {};
  });
  const add = (bucket, pos, week, pts) => {
    const c = bucket[pos][week] || (bucket[pos][week] = { sum: 0, n: 0 });
    c.sum += pts;
    c.n += 1;
  };
  lineups.forEach((l) => {
    if (!(l.week >= 1 && l.week <= lastWeek)) return;
    Object.values(l.slots || {}).forEach((pid) => {
      const pos = pid && posById.get(pid);
      if (!pos || !cells.league[pos]) return;
      const pts = pointsForWeek(scoresByPlayer, pid, l.week);
      add(cells.league, pos, l.week, pts);
      if (l.teamId === myTeamId) add(cells.mine, pos, l.week, pts);
    });
  });
  const rolling = (bucket, w) => {
    let sum = 0, n = 0;
    for (let k = w - WINDOW + 1; k <= w; k++) {
      const c = bucket[k];
      if (c) { sum += c.sum; n += c.n; }
    }
    return n ? sum / n : null;
  };
  const weeks = [];
  for (let w = WINDOW; w <= lastWeek; w++) weeks.push(w);
  const out = { weeks, league: {}, mine: {}, season: {} };
  TREND_POSITIONS.forEach((p) => {
    out.league[p] = weeks.map((w) => rolling(cells.league[p], w));
    out.mine[p] = weeks.map((w) => rolling(cells.mine[p], w));
    let sum = 0, n = 0;
    Object.values(cells.league[p]).forEach((c) => { sum += c.sum; n += c.n; });
    out.season[p] = n ? sum / n : null;
  });
  return out;
}
