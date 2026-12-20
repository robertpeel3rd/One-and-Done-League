// One-off, READ-ONLY team analysis (League Stats metrics + rest-of-season
// simulation). Writes nothing. Prints markdown to the log. Avoids curly
// braces in output (GitHub masks them).
// Env: FIREBASE_SERVICE_ACCOUNT, TEAM_NAME (default Pick'em), SIMS (default 20000)
import { computeSeason, pointsForWeek } from "../src/lib/seasonStandings.js";
import { computePickQuality, pickQualityByPosition, latestRemainingProjections, LINEUP_SLOTS, STAT_POSITIONS } from "../src/lib/leagueStatsMath.js";
import { titleStatus } from "../src/lib/titleRace.js";

const FLEX_OK = new Set(["RB", "WR", "TE"]);
const f1 = (x) => (x === null || x === undefined || Number.isNaN(x) ? "-" : x.toFixed(1));
const out = [];
const p = (s = "") => out.push(s);

// Greedy plan like the app's Dry powder, but keeps who goes where.
function plan({ usedIds, posById, injuredIds, proj, weeks }) {
  const opts = [];
  for (const [pid, bw] of Object.entries(proj)) {
    if (usedIds.has(pid) || injuredIds.has(pid)) continue;
    const pos = posById.get(pid);
    if (!pos || !(pos in LINEUP_SLOTS)) continue;
    for (const w of weeks) if (bw[w] > 0) opts.push({ pid, pos, w, pts: bw[w] });
  }
  opts.sort((a, b) => b.pts - a.pts);
  const open = Object.fromEntries(weeks.map((w) => [w, { ...LINEUP_SLOTS }]));
  const taken = new Set();
  const lineup = Object.fromEntries(weeks.map((w) => [w, []]));
  for (const o of opts) {
    if (taken.has(o.pid)) continue;
    const s = open[o.w];
    let slot = s[o.pos] > 0 ? o.pos : FLEX_OK.has(o.pos) && s.FLEX > 0 ? "FLEX" : null;
    if (!slot) continue;
    s[slot] -= 1; taken.add(o.pid);
    lineup[o.w].push({ ...o, slot });
  }
  return lineup;
}

function randn() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

async function main() {
  const { default: admin } = await import("firebase-admin");
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const db = admin.firestore();
  const read = async (c) => (await db.collection(c).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [teams, lineups, players, scoreDocs, ovDocs] = await Promise.all([read("teams"), read("lineups"), read("players"), read("liveScores"), read("leaguePointOverrides")]);
  const scores = Object.fromEntries(scoreDocs.map((d) => [d.id, d]));
  const overrides = {};
  ovDocs.forEach((d) => (overrides[`${d.teamId}_${d.week}`] = d.leaguePoints));
  const state = await (await fetch("https://api.sleeper.app/v1/state/nfl")).json();
  const cur = Number(state.week);
  const last = cur - 1;
  const teamName = process.env.TEAM_NAME || "Pick'em";
  const me = teams.find((t) => t.name === teamName);
  if (!me) throw new Error("Team not found: " + teamName);
  const pById = new Map(players.map((x) => [x.id, x]));
  const posById = new Map(players.map((x) => [x.id, x.pos]));
  const nm = (pid) => (pById.get(pid) ? `${pById.get(pid).name} (${pById.get(pid).team || "FA"})` : pid);
  const tName = (id) => teams.find((t) => t.id === id)?.name || id;

  p(`# Team analysis: ${teamName}`);
  p(`Sleeper week ${cur} (${state.season_type}); completed weeks 1-${last}. ${teams.length} teams.`);

  // ---------- Standings ----------
  const weeks = Array.from({ length: last }, (_, i) => i + 1);
  const { table, standings } = computeSeason({ teams, lineups, scoresByPlayer: scores, overrides, weeks });
  p("\n## Standings through week " + last);
  p("| # | Team | LP | 1sts | Weekly pts |"); p("|---|---|---|---|---|");
  standings.forEach((s, i) => p(`| ${i + 1} | ${s.name} | ${s.leaguePoints} | ${s.firstPlaces} | ${f1(s.weeklyPoints)} |`));
  const ts = titleStatus(standings.map((s) => ({ id: s.id, leaguePoints: s.leaguePoints })), 18 - last);
  p("Title flags (weeks left " + (18 - last) + "): " + (Object.entries(ts).map(([id, v]) => `${tName(id)}=${v}`).join(", ") || "none"));

  p("\n## " + teamName + " week by week");
  p("| Wk | Pts | Place | LP | League median | Top score | Gap to 4th |"); p("|---|---|---|---|---|---|---|");
  table.forEach((wk, i) => {
    const r = wk[me.id];
    const all = Object.values(wk).map((x) => x.pts).sort((a, b) => b - a);
    const med = (all[3] + all[4]) / 2;
    p(`| ${i + 1} | ${f1(r.pts)} | ${r.place} | ${r.lp} | ${f1(med)} | ${f1(all[0])} | ${f1(r.pts - all[3])} |`);
  });

  // ---------- Position points per start ----------
  const posStats = (teamFilter) => {
    const acc = {};
    lineups.forEach((l) => {
      if (l.week < 1 || l.week > last || !teamFilter(l.teamId)) return;
      Object.values(l.slots || {}).forEach((pid) => {
        const pos = posById.get(pid); if (!pos) return;
        const a = (acc[pos] ||= { n: 0, sum: 0, first: [0, 0], second: [0, 0] });
        const pts = pointsForWeek(scores, pid, l.week);
        a.n++; a.sum += pts;
        const half = l.week <= Math.floor(last / 2) ? a.first : a.second;
        half[0] += pts; half[1]++;
      });
    });
    return acc;
  };
  const mine = posStats((id) => id === me.id), others = posStats((id) => id !== me.id);
  p("\n## Points per start by position (vs other 7 teams)");
  p(`| Pos | Mine | Others | Diff | Mine wk1-${Math.floor(last / 2)} | Mine wk${Math.floor(last / 2) + 1}-${last} | Others 1st half | Others 2nd half |`); p("|---|---|---|---|---|---|---|---|");
  STAT_POSITIONS.forEach((pos) => {
    const m = mine[pos], o = others[pos]; if (!m || !o) return;
    p(`| ${pos} | ${f1(m.sum / m.n)} | ${f1(o.sum / o.n)} | ${f1(m.sum / m.n - o.sum / o.n)} | ${f1(m.first[0] / m.first[1])} | ${f1(m.second[0] / m.second[1])} | ${f1(o.first[0] / o.first[1])} | ${f1(o.second[0] / o.second[1])} |`);
  });

  // ---------- Pick quality ----------
  const pq = computePickQuality({ teams, lineups, players, scoresByPlayer: scores, lastWeek: last });
  p("\n## Pick quality (league)");
  p("| # | Team | Avg rank | Best pick % | Starts |"); p("|---|---|---|---|---|");
  pq.forEach((r, i) => p(`| ${i + 1} | ${r.team.name} | ${f1(r.avgRank)} | ${f1(r.bestPct)} | ${r.starts} |`));
  const meRow = pq.find((r) => r.team.id === me.id);
  p("\n## Pick quality by position: " + teamName);
  p("| Pos | Avg rank | League avg | Best pick % |"); p("|---|---|---|---|");
  pickQualityByPosition(pq, meRow).forEach((r) => p(`| ${r.pos} | ${f1(r.avgRank)} | ${f1(r.leagueAvg)} | ${f1(r.bestPct)} |`));

  // Every start with rank + best available alternative
  const myLs = lineups.filter((l) => l.teamId === me.id).sort((a, b) => a.week - b.week);
  const firstUse = new Map();
  myLs.forEach((l) => Object.values(l.slots || {}).forEach((pid) => { if (pid && !firstUse.has(pid)) firstUse.set(pid, l.week); }));
  const starts = [];
  myLs.filter((l) => l.week <= last).forEach((l) => {
    const st = Object.values(l.slots || {}).filter(Boolean); const set = new Set(st);
    st.forEach((pid) => {
      const pos = posById.get(pid); if (!pos) return;
      const mineP = pointsForWeek(scores, pid, l.week);
      let rank = 1, alt = null, altP = -1;
      players.forEach((o) => {
        if (o.pos !== pos || set.has(o.id)) return;
        const fu = firstUse.get(o.id); if (fu !== undefined && fu < l.week) return;
        const op = pointsForWeek(scores, o.id, l.week);
        if (op > mineP) rank++;
        if (op > altP) { altP = op; alt = o.id; }
      });
      starts.push({ w: l.week, pos, pid, pts: mineP, rank, alt, altP });
    });
  });
  p("\n## Every start: " + teamName);
  p("| Wk | Pos | Player | Pts | Rank avail | Best other available | Its pts |"); p("|---|---|---|---|---|---|---|");
  starts.forEach((s) => p(`| ${s.w} | ${s.pos} | ${nm(s.pid)} | ${f1(s.pts)} | ${s.rank} | ${s.rank > 1 ? nm(s.alt) : "-"} | ${s.rank > 1 ? f1(s.altP) : "-"} |`));
  p("\nBiggest misses (points left vs best available):");
  [...starts].filter((s) => s.rank > 1).sort((a, b) => (b.altP - b.pts) - (a.altP - a.pts)).slice(0, 10)
    .forEach((s) => p(`- Wk ${s.w} ${s.pos}: ${nm(s.pid)} ${f1(s.pts)} vs ${nm(s.alt)} ${f1(s.altP)} (-${f1(s.altP - s.pts)})`));
  p("\nBest hits (rank 1, highest scores):");
  [...starts].filter((s) => s.rank === 1).sort((a, b) => b.pts - a.pts).slice(0, 10).forEach((s) => p(`- Wk ${s.w} ${s.pos}: ${nm(s.pid)} ${f1(s.pts)}`));

  // ---------- Dry powder ----------
  const { proj, weeks: rem } = latestRemainingProjections(scores, cur);
  const injured = new Set(players.filter((x) => x.injuryStatus === "IR").map((x) => x.id));
  const used = new Map(teams.map((t) => [t.id, new Set()]));
  lineups.forEach((l) => used.get(l.teamId) && Object.values(l.slots || {}).forEach((pid) => pid && used.get(l.teamId).add(pid)));
  const plans = Object.fromEntries(teams.map((t) => [t.id, plan({ usedIds: used.get(t.id), posById, injuredIds: injured, proj, weeks: rem })]));
  const totals = teams.map((t) => {
    const byPos = Object.fromEntries(STAT_POSITIONS.map((x) => [x, 0])); let total = 0;
    Object.values(plans[t.id]).flat().forEach((o) => { byPos[o.pos] += o.pts; total += o.pts; });
    return { t, total, byPos };
  }).sort((a, b) => b.total - a.total);
  p(`\n## Dry powder, weeks ${rem.join(", ")} (numbers only)`);
  p("| # | Team | Total | " + STAT_POSITIONS.join(" | ") + " |"); p("|---|---|---|" + STAT_POSITIONS.map(() => "---").join("|") + "|");
  totals.forEach((r, i) => p(`| ${i + 1} | ${r.t.name} | ${f1(r.total)} | ` + STAT_POSITIONS.map((x) => f1(r.byPos[x])).join(" | ") + " |"));
  p("\n## " + teamName + " projected best remaining lineups (names, own team only)");
  rem.forEach((w) => {
    const l = plans[me.id][w].sort((a, b) => STAT_POSITIONS.indexOf(a.pos) - STAT_POSITIONS.indexOf(b.pos));
    p(`- Wk ${w} (${f1(l.reduce((s, o) => s + o.pts, 0))}): ` + l.map((o) => `${o.slot === "FLEX" ? "FLEX " : ""}${nm(o.pid)} ${f1(o.pts)}`).join("; "));
  });
  p("\nTop unused by position (season PPG among weeks played, remaining proj by week, injury):");
  STAT_POSITIONS.forEach((pos) => {
    const cand = players.filter((x) => x.pos === pos && !used.get(me.id).has(x.id) && proj[x.id]).map((x) => {
      const wp = scores[x.id]?.weeklyPoints || {}; const vals = Object.entries(wp).filter(([w]) => Number(w) <= last).map(([, v]) => v);
      const ppg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      return { x, ppg, tot: rem.reduce((s, w) => s + (proj[x.id][w] || 0), 0) };
    }).sort((a, b) => b.tot - a.tot).slice(0, 6);
    p(`- ${pos}: ` + cand.map((c) => `${nm(c.x.id)} ppg ${f1(c.ppg)} rem ${rem.map((w) => f1(proj[c.x.id][w] || 0)).join("/")}${c.x.injuryStatus ? " [" + c.x.injuryStatus + "]" : ""}`).join("; "));
  });

  // ---------- Current week ----------
  p(`\n## Week ${cur} in progress`);
  const curRows = teams.map((t) => {
    const l = lineups.find((x) => x.teamId === t.id && x.week === cur);
    let done = 0, pend = 0, list = [];
    Object.values(l?.slots || {}).filter(Boolean).forEach((pid) => {
      const pl = pById.get(pid); const d = scores[pid];
      const finished = pl?.gameCompleted === true;
      const pts = pointsForWeek(scores, pid, cur);
      const pr = d?.projectedWeek === cur ? d.projectedPoints || 0 : 0;
      if (finished) done += pts; else pend += Math.max(pr, pts);
      list.push({ pid, finished, pts, pr, inprog: pl?.gameState === "in" });
    });
    return { t, done, pend, list, filled: list.length };
  });
  p("| Team | Final so far | Proj remaining | Est total | Slots filled |"); p("|---|---|---|---|---|");
  curRows.sort((a, b) => b.done + b.pend - (a.done + a.pend)).forEach((r) => p(`| ${r.t.name} | ${f1(r.done)} | ${f1(r.pend)} | ${f1(r.done + r.pend)} | ${r.filled} |`));
  const myCur = curRows.find((r) => r.t.id === me.id);
  p("Mine: " + myCur.list.map((x) => `${nm(x.pid)} ${x.finished ? "final " + f1(x.pts) : "proj " + f1(x.pr)}`).join("; "));

  // ---------- Simulation ----------
  const SIMS = Number(process.env.SIMS || 20000), CV = 0.5;
  const H = Math.floor(teams.length / 2);
  const baseLP = Object.fromEntries(standings.map((s) => [s.id, s.leaguePoints]));
  const baseF = Object.fromEntries(standings.map((s) => [s.id, s.firstPlaces]));
  const baseW = Object.fromEntries(standings.map((s) => [s.id, s.weeklyPoints]));
  const titles = Object.fromEntries(teams.map((t) => [t.id, 0]));
  const finishSum = Object.fromEntries(teams.map((t) => [t.id, 0]));
  const myFinish = new Array(teams.length).fill(0);
  const myWeekLP = Object.fromEntries([cur, ...rem].map((w) => [w, 0]));
  const noise = (m) => Math.max(0, m + randn() * m * CV);
  for (let s = 0; s < SIMS; s++) {
    const lp = { ...baseLP }, fs = { ...baseF }, wp = { ...baseW };
    for (const w of [cur, ...rem]) {
      const sc = teams.map((t) => {
        let v;
        if (w === cur) { const r = curRows.find((x) => x.t.id === t.id); v = r.done + r.list.filter((x) => !x.finished).reduce((a, x) => a + noise(Math.max(x.pr, x.pts)), 0); }
        else v = plans[t.id][w].reduce((a, o) => a + noise(o.pts), 0);
        return { id: t.id, v };
      }).sort((a, b) => b.v - a.v);
      sc.forEach((x, i) => { wp[x.id] += x.v; if (i < H) lp[x.id] += H - i; if (i === 0) fs[x.id] += 1; if (x.id === me.id) myWeekLP[w] += i < H ? H - i : 0; });
    }
    const order = teams.map((t) => t.id).sort((a, b) => lp[b] - lp[a] || fs[b] - fs[a] || wp[b] - wp[a]);
    titles[order[0]]++;
    order.forEach((id, i) => (finishSum[id] += i + 1));
    myFinish[order.indexOf(me.id)]++;
  }
  p(`\n## Simulation (${SIMS} runs; each player's score drawn around his projection, sd = ${CV * 100}% of projection; teams assumed to play their best remaining lineups; week ${cur} uses finals plus Sleeper projections)`);
  p("| Team | Title % | Avg finish |"); p("|---|---|---|");
  teams.map((t) => ({ t, ti: titles[t.id] / SIMS * 100, af: finishSum[t.id] / SIMS })).sort((a, b) => b.ti - a.ti || a.af - b.af)
    .forEach((r) => p(`| ${r.t.name} | ${f1(r.ti)} | ${f1(r.af)} |`));
  p(teamName + " finish distribution: " + myFinish.map((c, i) => `${i + 1}: ${f1(c / SIMS * 100)}%`).join(", "));
  p(teamName + " expected League Points by week: " + Object.entries(myWeekLP).map(([w, v]) => `wk${w} ${f1(v / SIMS)}`).join(", "));

  console.log(out.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) (await import("node:fs")).appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join("\n") + "\n");
}
main().catch((e) => { console.error(e); process.exit(1); });
