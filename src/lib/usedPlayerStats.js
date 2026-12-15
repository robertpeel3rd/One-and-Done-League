// Points-per-start math for the Used Players tab. Pure functions, no reads:
// everything comes from data the app already loaded.
import { pointsForWeek } from "./seasonStandings.js";

// A start counts only once its game is final:
//  - any week before the current one is final
//  - the current week is final once the player's game is marked completed
//  - after the regular season (Sleeper reports post/off) everything is final
export function isStartFinal({ week, player, currentWeek, seasonType }) {
  if (seasonType === "post" || seasonType === "off") return true;
  if (!currentWeek) return false;
  if (week < currentWeek) return true;
  if (week === currentWeek) return player?.gameCompleted === true;
  return false;
}

// -> { points: number|null, final: boolean }  (null points = show a dash)
export function startPoints({ playerId, week, player, scoresByPlayer, currentWeek, seasonType }) {
  const final = isStartFinal({ week, player, currentWeek, seasonType });
  return { final, points: final ? pointsForWeek(scoresByPlayer, playerId, week) : null };
}

// entries: [{ pos, points|null }] -> { QB: {sum, n}, ... } finished starts only
export function addToTotals(totals, pos, points) {
  if (points === null || points === undefined) return;
  const t = totals[pos] || (totals[pos] = { sum: 0, n: 0 });
  t.sum += points;
  t.n += 1;
}

// One row per position that has any finished start (yours or the league's).
// avg is null when there are no finished starts (shown as a dash, never 0).
export function positionRows(order, mine, league) {
  return order
    .filter((pos) => (mine[pos]?.n || 0) > 0 || (league[pos]?.n || 0) > 0)
    .map((pos) => {
      const m = mine[pos], l = league[pos];
      const you = m && m.n ? m.sum / m.n : null;
      const lg = l && l.n ? l.sum / l.n : null;
      return { pos, you, starts: m?.n || 0, league: lg, diff: you !== null && lg !== null ? you - lg : null };
    });
}
