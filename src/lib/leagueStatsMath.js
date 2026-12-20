// Dry powder and Pick quality for the League Stats page. Pure functions; all
// inputs are data the app already loads (lineups, players, liveScores).
import { pointsForWeek } from "./seasonStandings.js";

export const LINEUP_SLOTS = { QB: 1, RB: 2, WR: 2, TE: 1, K: 1, DST: 1, FLEX: 1 };
const FLEX_OK = new Set(["RB", "WR", "TE"]);
export const STAT_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DST"];

// ---------- Dry powder ----------

// Newest remaining-week projections: only docs from the latest sync run count.
export function latestRemainingProjections(scoresByPlayer, currentWeek) {
  let run = 0;
  for (const d of Object.values(scoresByPlayer)) if (d?.remainingProjRun > run) run = d.remainingProjRun;
  const proj = {};
  const weeks = new Set();
  if (!run) return { proj, weeks: [], run: 0 };
  for (const [pid, d] of Object.entries(scoresByPlayer)) {
    if (d?.remainingProjRun !== run || !d.remainingProj) continue;
    for (const [wk, pts] of Object.entries(d.remainingProj)) {
      const w = Number(wk);
      if (w > currentWeek && pts > 0) {
        (proj[pid] ||= {})[w] = pts;
        weeks.add(w);
      }
    }
  }
  return { proj, weeks: [...weeks].sort((a, b) => a - b), run };
}

// Best lineups a team could still field in the remaining weeks, each unused
// player at most once (greedy: highest projections first). -> {total, byPos}
export function dryPowderForTeam({ usedIds, posById, injuredIds, proj, weeks }) {
  const options = [];
  for (const [pid, byWeek] of Object.entries(proj)) {
    if (usedIds.has(pid) || injuredIds.has(pid)) continue;
    const pos = posById.get(pid);
    if (!pos || !(pos in LINEUP_SLOTS)) continue;
    for (const w of weeks) if (byWeek[w] > 0) options.push({ pid, pos, w, pts: byWeek[w] });
  }
  options.sort((a, b) => b.pts - a.pts);
  const open = {};
  weeks.forEach((w) => (open[w] = { ...LINEUP_SLOTS }));
  const taken = new Set();
  const byPos = Object.fromEntries(STAT_POSITIONS.map((p) => [p, 0]));
  let total = 0;
  for (const o of options) {
    if (taken.has(o.pid)) continue;
    const slots = open[o.w];
    let slot = null;
    if (slots[o.pos] > 0) slot = o.pos;
    else if (FLEX_OK.has(o.pos) && slots.FLEX > 0) slot = "FLEX";
    if (!slot) continue;
    slots[slot] -= 1;
    taken.add(o.pid);
    byPos[o.pos] += o.pts;
    total += o.pts;
  }
  return { total, byPos };
}

export function computeDryPowder({ teams, lineups, players, scoresByPlayer, currentWeek }) {
  const { proj, weeks } = latestRemainingProjections(scoresByPlayer, currentWeek);
  if (weeks.length === 0) return { weeks, rows: [], average: null };
  const posById = new Map(players.map((p) => [p.id, p.pos]));
  const injuredIds = new Set(players.filter((p) => p.injuryStatus === "IR").map((p) => p.id));
  const used = new Map(teams.map((t) => [t.id, new Set()]));
  lineups.forEach((l) => {
    const set = used.get(l.teamId);
    if (set) Object.values(l.slots || {}).forEach((pid) => pid && set.add(pid));
  });
  const rows = teams
    .map((t) => ({ team: t, ...dryPowderForTeam({ usedIds: used.get(t.id), posById, injuredIds, proj, weeks }) }))
    .sort((a, b) => b.total - a.total);
  const average = rows.reduce((s, r) => s + r.total, 0) / rows.length;
  const posAverage = Object.fromEntries(
    STAT_POSITIONS.map((p) => [p, rows.reduce((s, r) => s + r.byPos[p], 0) / rows.length])
  );
  return { weeks, rows, average, posAverage };
}

// ---------- Pick quality ----------

// Each start is ranked among the players that team still had available at
// that position that week (not used in an earlier week, and not one of the
// team's other starters that week). Rank 1 = best available option.
export function computePickQuality({ teams, lineups, players, scoresByPlayer, lastWeek }) {
  const posById = new Map(players.map((p) => [p.id, p.pos]));
  // Per week + position: every player's points that week (> 0 only).
  const pool = {};
  const poolFor = (w, pos) => {
    const key = `${w}|${pos}`;
    if (!pool[key]) {
      const list = [];
      for (const p of players) {
        if (p.pos !== pos) continue;
        const pts = pointsForWeek(scoresByPlayer, p.id, w);
        if (pts > 0) list.push([p.id, pts]);
      }
      pool[key] = list;
    }
    return pool[key];
  };

  const byTeam = new Map(teams.map((t) => [t.id, []]));
  lineups.forEach((l) => {
    if (byTeam.has(l.teamId) && l.week >= 1 && l.week <= lastWeek) byTeam.get(l.teamId).push(l);
  });

  const rows = teams.map((t) => {
    const ls = byTeam.get(t.id).sort((a, b) => a.week - b.week);
    const firstUse = new Map();
    ls.forEach((l) => Object.values(l.slots || {}).forEach((pid) => {
      if (pid && (!firstUse.has(pid) || firstUse.get(pid) > l.week)) firstUse.set(pid, l.week);
    }));
    let n = 0, rankSum = 0, best = 0;
    const byPos = {};
    ls.forEach((l) => {
      const starters = Object.values(l.slots || {}).filter(Boolean);
      const startSet = new Set(starters);
      starters.forEach((pid) => {
        const pos = posById.get(pid);
        if (!pos || !STAT_POSITIONS.includes(pos)) return;
        const mine = pointsForWeek(scoresByPlayer, pid, l.week);
        let rank = 1;
        for (const [other, pts] of poolFor(l.week, pos)) {
          if (pts <= mine || startSet.has(other)) continue;
          const fu = firstUse.get(other);
          if (fu !== undefined && fu < l.week) continue; // already used earlier
          rank += 1;
        }
        n += 1;
        rankSum += rank;
        if (rank === 1) best += 1;
        const b = byPos[pos] || (byPos[pos] = { n: 0, rankSum: 0, best: 0 });
        b.n += 1;
        b.rankSum += rank;
        if (rank === 1) b.best += 1;
      });
    });
    return { team: t, starts: n, avgRank: n ? rankSum / n : null, bestPct: n ? (best / n) * 100 : null, byPos };
  });
  rows.sort((a, b) => (a.avgRank ?? 99) - (b.avgRank ?? 99));
  return rows;
}

// Per position: a team's avg rank / best-pick % next to the league's (all
// teams' starts at that position pooled).
export function pickQualityByPosition(rows, team) {
  const league = {};
  rows.forEach((r) => Object.entries(r.byPos).forEach(([pos, b]) => {
    const l = league[pos] || (league[pos] = { n: 0, rankSum: 0, best: 0 });
    l.n += b.n; l.rankSum += b.rankSum; l.best += b.best;
  }));
  return STAT_POSITIONS.filter((p) => league[p]).map((pos) => {
    const m = team.byPos[pos], l = league[pos];
    return {
      pos,
      avgRank: m && m.n ? m.rankSum / m.n : null,
      leagueAvg: l.rankSum / l.n,
      bestPct: m && m.n ? (m.best / m.n) * 100 : null,
    };
  });
}
