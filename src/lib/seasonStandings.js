// Season standings with the season tiebreak order (decided Dec 2026):
//   1. most total League Points
//   2. most Weekly first-place finishes (a tied first place gives every tied
//      team a credit)
//   3. most total Weekly Points over the season
//   4. most season touchdowns
//   5. most season yards (no field goals)
// Teams still level after step 5 stay in team-list order and are flagged
// `tiedWithNext`, because the commissioner decides those.
//
// Used by the Standings tab, the Standings Race, and the season archive
// script, so all three always agree.
import { rankTeams, leaguePointsFromRanking, round2 } from "./ranking.js";

// Prefer the per-week map; only trust the single `points` field when it was
// computed for that exact week (same rule the tabs use).
export function pointsForWeek(scoresByPlayer, playerId, week) {
  const doc = scoresByPlayer[playerId];
  if (!doc) return 0;
  if (doc.weeklyPoints && typeof doc.weeklyPoints[week] === "number") return doc.weeklyPoints[week];
  if (doc.week === week) return doc.points || 0;
  return 0;
}

// One record per team per week: League Points (with commissioner overrides),
// weekly points, TDs, yards, field goals, and whether the team finished first.
export function weeklyTable({ teams, lineups, scoresByPlayer, overrides, weeks }) {
  return weeks.map((week) => {
    const ranked = rankTeams({
      teams, lineups, scoresByPlayer, week,
      getPoints: (pid, w) => pointsForWeek(scoresByPlayer, pid, w),
    });
    const computed = leaguePointsFromRanking(ranked, teams.length);
    const top = ranked[0];
    const byTeam = {};
    ranked.forEach((r, i) => {
      const key = `${r.id}_${week}`;
      const sameAsTop = top && r.pts === top.pts && r.td === top.td && r.yd === top.yd && r.fg === top.fg;
      byTeam[r.id] = {
        week,
        place: i + 1,
        pts: r.pts,
        td: r.td,
        yd: r.yd,
        fg: r.fg,
        lp: key in overrides ? overrides[key] : computed[r.id] || 0,
        // A week nobody has scored in yet is not a first-place finish.
        first: Boolean(sameAsTop && top.pts > 0),
      };
    });
    return byTeam;
  });
}

function compareSeason(a, b) {
  return (
    b.leaguePoints - a.leaguePoints ||
    b.firstPlaces - a.firstPlaces ||
    b.weeklyPoints - a.weeklyPoints ||
    b.td - a.td ||
    b.yd - a.yd
  );
}

// Standings after the given weeks of a table made by weeklyTable().
// Returns rows best-first: { id, name, ownerUid, leaguePoints, firstPlaces,
// weeklyPoints, td, yd, tiedWithNext } (plus the original team fields).
export function standingsFromTable(teams, table) {
  const rows = teams.map((t, index) => {
    let leaguePoints = 0, firstPlaces = 0, weeklyPoints = 0, td = 0, yd = 0;
    table.forEach((wk) => {
      const r = wk[t.id];
      if (!r) return;
      leaguePoints += r.lp;
      if (r.first) firstPlaces += 1;
      weeklyPoints += r.pts;
      td += r.td;
      yd += r.yd;
    });
    return { ...t, index, leaguePoints, firstPlaces, weeklyPoints: round2(weeklyPoints), td, yd, tiedWithNext: false };
  });
  rows.sort((a, b) => compareSeason(a, b) || a.index - b.index);
  rows.forEach((r, i) => {
    r.tiedWithNext = i < rows.length - 1 && compareSeason(r, rows[i + 1]) === 0;
  });
  return rows;
}

export function computeSeason({ teams, lineups, scoresByPlayer, overrides, weeks }) {
  const table = weeklyTable({ teams, lineups, scoresByPlayer, overrides, weeks });
  return { table, standings: standingsFromTable(teams, table) };
}
