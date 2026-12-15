// League Points for every completed week, plus cumulative totals and rank
// after each week, using the same ranking rules as the Standings tab
// (season tiebreak order, commissioner overrides). Used by the Standings
// Race chart.
import { weeklyTable, standingsFromTable } from "./seasonStandings.js";

// Returns { cum, rank } where cum[w][i] is team i's total League Points after
// week w+1 and rank[w][i] is its 1-based position, using the season tiebreak
// order (seasonStandings.js), the same as the Standings tab.
export function computeHistory({ teams, lineups, scoresByPlayer, overrides, throughWeek }) {
  const weeks = Array.from({ length: throughWeek }, (_, i) => i + 1);
  const table = weeklyTable({ teams, lineups, scoresByPlayer, overrides, weeks });
  const cum = [];
  const rank = [];
  for (let w = 1; w <= throughWeek; w++) {
    const standings = standingsFromTable(teams, table.slice(0, w));
    cum.push(teams.map((t) => standings.find((s) => s.id === t.id).leaguePoints));
    const r = new Array(teams.length);
    standings.forEach((s, pos) => (r[s.index] = pos + 1));
    rank.push(r);
  }
  return { cum, rank };
}

// Short label for the end of a line: drops a leading "The " and cuts long
// names at a word boundary. The full name is always in the legend.
export function shortName(name, max = 15) {
  let n = String(name || "").replace(/^The\s+/i, "").trim();
  if (n.length <= max) return n;
  const words = n.split(/\s+/);
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > max - 1) break;
    out = next;
  }
  if (!out) out = n.slice(0, max - 1);
  return `${out}…`;
}
