// One-off, READ-ONLY report: points per start by position, per week, across
// every team in the league (finished weeks only). Writes nothing to Firestore.
// Prints a table plus one machine-readable line starting with
// POSITION_TRENDS_JSON: for charting.
//
// Run from the "Position trends report" GitHub Action (manual).
// Required env var: FIREBASE_SERVICE_ACCOUNT
// Optional env var: THROUGH_WEEK (default = the week before the latest lineup week)

const POSITIONS = ["QB", "RB", "WR", "TE", "K", "DST"];

function pointsForWeek(scoreDoc, week) {
  if (!scoreDoc) return 0;
  if (scoreDoc.weeklyPoints && typeof scoreDoc.weeklyPoints[week] === "number") return scoreDoc.weeklyPoints[week];
  if (scoreDoc.week === week) return scoreDoc.points || 0;
  return 0;
}

export function computeTrends({ teams, lineups, players, scores, throughWeek }) {
  const teamIds = new Set(teams.map((t) => t.id));
  const pos = {};
  players.forEach((p) => (pos[p.id] = p.pos));
  const latest = Math.max(0, ...lineups.map((l) => l.week));
  const lastWeek = throughWeek ?? latest - 1;
  const weeks = Array.from({ length: lastWeek }, (_, i) => i + 1);
  const cells = {}; // pos -> week -> {sum, n}
  POSITIONS.forEach((p) => (cells[p] = {}));
  lineups.forEach((l) => {
    if (!teamIds.has(l.teamId) || l.week < 1 || l.week > lastWeek) return;
    Object.values(l.slots || {}).forEach((pid) => {
      const p = pid && pos[pid];
      if (!p || !cells[p]) return;
      const c = (cells[p][l.week] ||= { sum: 0, n: 0 });
      c.sum += pointsForWeek(scores[pid], l.week);
      c.n += 1;
    });
  });
  return { weeks, cells };
}

function render({ weeks, cells }) {
  const head = "| Week | " + POSITIONS.join(" | ") + " |\n|---|" + POSITIONS.map(() => "---").join("|") + "|";
  const rows = weeks.map((w) => `| ${w} | ` + POSITIONS.map((p) => {
    const c = cells[p][w];
    return c && c.n ? `${(c.sum / c.n).toFixed(2)} (${c.n})` : "–";
  }).join(" | ") + " |");
  return "## Points per start by position (whole league)\nAverage (number of starts) per week.\n\n" + head + "\n" + rows.join("\n");
}

async function main() {
  const { default: admin } = await import("firebase-admin");
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const db = admin.firestore();
  const read = async (c) => (await db.collection(c).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [teams, lineups, players, scoreDocs] = await Promise.all([read("teams"), read("lineups"), read("players"), read("liveScores")]);
  const scores = {};
  scoreDocs.forEach((d) => (scores[d.id] = d));
  const throughWeek = process.env.THROUGH_WEEK ? Number(process.env.THROUGH_WEEK) : undefined;
  const result = computeTrends({ teams, lineups, players, scores, throughWeek });
  const md = render(result);
  console.log(md);
  console.log("POSITION_TRENDS_JSON:" + JSON.stringify(result));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const fs = await import("node:fs");
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
  }
}

import { fileURLToPath } from "node:url";
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
