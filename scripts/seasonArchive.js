// Season archive. Runs on a schedule (daily in January, see
// .github/workflows/season-archive.yml) and by hand.
//
// What it does, in order:
//   1. Checks that Week 18 is final (every Week 18 game finished on ESPN).
//      If not, it says so and stops; nothing is written.
//   2. Reads the league data and computes the final results with the same
//      code the app uses (src/lib/seasonStandings.js).
//   3. Checks the record counts. If anything looks wrong it stops WITHOUT
//      writing and the run fails, so you get an email.
//   4. First run: saves the archive marked "provisional". About 2 days later
//      (stat corrections settle) it recomputes and marks it "final".
//   5. Writes ONLY to seasonArchives/{season}. It never changes live data.
//   6. Also writes season-archive-{season}.json, which the workflow attaches
//      to the run as a downloadable backup.
//
// Env vars:
//   FIREBASE_SERVICE_ACCOUNT  (required)
//   DRY_RUN=true   compute and print only; ignores the Week 18 check, writes nothing
//   FORCE=true     rewrite even if the archive is already final
//   SEASON         override the season year (default: Sleeper's current season)

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { computeSeason } from "../src/lib/seasonStandings.js";
import { scopeToSeason } from "../src/lib/season.js";

export const LAST_WEEK = 18;
const CHUNK = 150;
const SETTLE_MS = 2 * 24 * 60 * 60 * 1000;

// Pure: builds the archive from league data. Returns { summary, raw, problems, warnings }.
export function buildArchive({ season, teams, lineups, scoresByPlayer, overrides, userNames, throughWeek = LAST_WEEK }) {
  const problems = [];
  const warnings = [];
  const weeks = Array.from({ length: throughWeek }, (_, i) => i + 1);
  const teamIds = new Set(teams.map((t) => t.id));

  if (teams.length < 2) problems.push(`Only ${teams.length} team(s) found.`);

  const orphan = lineups.filter((l) => !teamIds.has(l.teamId)).length;
  if (orphan > 0) warnings.push(`${orphan} lineup(s) belong to teams that no longer exist and were ignored.`);

  const used = new Set();
  let slotsFilled = 0;
  let slotsMissingScore = 0;
  weeks.forEach((week) => {
    const wk = lineups.filter((l) => l.week === week && teamIds.has(l.teamId));
    const filled = wk.reduce((n, l) => n + Object.values(l.slots || {}).filter(Boolean).length, 0);
    if (filled === 0) problems.push(`Week ${week} has no lineup picks at all.`);
    wk.forEach((l) =>
      Object.values(l.slots || {})
        .filter(Boolean)
        .forEach((pid) => {
          used.add(pid);
          slotsFilled += 1;
          const doc = scoresByPlayer[pid];
          const hasScore = doc && ((doc.weeklyPoints && typeof doc.weeklyPoints[week] === "number") || doc.week === week);
          if (!hasScore) slotsMissingScore += 1;
        })
    );
  });
  if (slotsFilled === 0) problems.push("No lineup picks found.");
  if (slotsFilled > 0 && slotsMissingScore / slotsFilled > 0.25) {
    problems.push(`${slotsMissingScore} of ${slotsFilled} picks have no score data (over 25%).`);
  } else if (slotsMissingScore > 0) {
    warnings.push(`${slotsMissingScore} of ${slotsFilled} picks have no score entry (counted as 0).`);
  }

  const { table, standings } = computeSeason({ teams, lineups, scoresByPlayer, overrides, weeks });
  if (standings.length && standings.every((r) => r.weeklyPoints === 0)) problems.push("Every team has 0 weekly points.");

  const rows = standings.map((r, i) => ({
    place: i + 1,
    teamId: r.id,
    name: r.name || r.id,
    ownerUid: r.ownerUid || null,
    ownerName: userNames[r.ownerUid] || null,
    leaguePoints: r.leaguePoints,
    firstPlaces: r.firstPlaces,
    weeklyPoints: r.weeklyPoints,
    td: r.td,
    yd: r.yd,
    tiedWithNext: r.tiedWithNext,
    removed: false,
  }));
  const top = rows[0];
  const summary = {
    season: String(season),
    throughWeek,
    champion: top
      ? { teamId: top.teamId, name: top.name, ownerUid: top.ownerUid, ownerName: top.ownerName, leaguePoints: top.leaguePoints }
      : null,
    // If still level after every tiebreaker, the commissioner decides: set
    // `championTeamId` on this document in the Firebase console.
    championTied: Boolean(top && top.tiedWithNext),
    standings: rows,
    weeklyRankings: table.map((wk, i) => ({ week: i + 1, teams: wk })),
    tiebreakOrder: ["leaguePoints", "firstPlaces", "weeklyPoints", "td", "yd"],
    counts: { teams: teams.length, lineups: lineups.length, playersUsed: used.size, overrides: Object.keys(overrides).length },
    warnings,
  };

  const usedScores = [...used].filter((pid) => scoresByPlayer[pid]).map((pid) => ({ id: pid, ...scoresByPlayer[pid] }));
  const raw = {
    teams,
    lineups,
    overrides: Object.entries(overrides).map(([key, leaguePoints]) => ({ key, leaguePoints })),
    scores: usedScores,
  };
  return { summary, raw, problems, warnings };
}

function chunks(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i += CHUNK) out.push(arr.slice(i, i + CHUNK));
  return out.length ? out : [[]];
}

async function week18Final() {
  const res = await fetch("https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=" + LAST_WEEK);
  if (!res.ok) throw new Error(`ESPN scoreboard responded ${res.status}`);
  const data = await res.json();
  const events = data.events || [];
  const done = events.filter((e) => e.status && e.status.type && e.status.type.completed === true).length;
  return { total: events.length, done, year: data.season && data.season.year, final: events.length > 0 && done === events.length };
}

async function main() {
  const dry = process.env.DRY_RUN === "true";
  const force = process.env.FORCE === "true";

  const stateRes = await fetch("https://api.sleeper.app/v1/state/nfl");
  if (!stateRes.ok) throw new Error(`Sleeper responded ${stateRes.status}`);
  const state = await stateRes.json();
  const season = String(process.env.SEASON || state.season);

  let throughWeek = LAST_WEEK;
  if (!dry) {
    const g = await week18Final();
    console.log(`Week ${LAST_WEEK}: ${g.done} of ${g.total} games finished (ESPN season ${g.year}).`);
    if (g.year && String(g.year) !== season) {
      console.log(`ESPN's season (${g.year}) is not ${season}. Nothing to do.`);
      return;
    }
    if (!g.final) {
      console.log("Week 18 is not final yet. Nothing to do.");
      return;
    }
  }

  const { default: admin } = await import("firebase-admin");
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const db = admin.firestore();
  const read = async (c) => (await db.collection(c).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

  const ref = db.collection("seasonArchives").doc(season);
  const existing = await ref.get();
  const ex = existing.exists ? existing.data() : null;
  if (!dry && ex && ex.status === "final" && !force) {
    console.log(`The ${season} archive is already final. Nothing to do.`);
    return;
  }
  if (!dry && ex && ex.status === "provisional" && !force) {
    const age = Date.now() - Date.parse(ex.provisionalAt || 0);
    if (age < SETTLE_MS) {
      console.log(`The ${season} archive is provisional (saved ${(age / 3600000).toFixed(1)} hours ago). Waiting 48 hours before finalizing.`);
      return;
    }
  }

  const [teams, lineupDocs, scoreDocs, overrideDocs, userDocs] = await Promise.all([
    read("teams"), read("lineups"), read("liveScores"), read("leaguePointOverrides"), read("users"),
  ]);
  // Only this season's records go into this season's archive.
  const overridesRaw = {};
  overrideDocs.forEach((d) => (overridesRaw[`${d.teamId}_${d.week}`] = { value: d.leaguePoints, season: d.season }));
  const scoresRaw = {};
  scoreDocs.forEach(({ id, ...rest }) => (scoresRaw[id] = rest));
  const scoped = scopeToSeason(
    { lineups: lineupDocs.map(({ id, ...rest }) => rest), overrides: overridesRaw, scoresByPlayer: scoresRaw },
    season
  );
  const { lineups, overrides, scoresByPlayer } = scoped;
  const userNames = {};
  userDocs.forEach((u) => {
    if (u.name) userNames[u.id] = String(u.name).trim().split(/\s+/)[0];
  });

  if (dry) {
    throughWeek = lineups.reduce((m, l) => Math.max(m, l.week || 0), 0) || 1;
  }

  const { summary, raw, problems, warnings } = buildArchive({ season, teams, lineups, scoresByPlayer, overrides, userNames, throughWeek });
  console.log(`Season ${season}, through week ${throughWeek}: ${teams.length} teams, ${lineups.length} lineups, ${raw.scores.length} players used.`);
  warnings.forEach((w) => console.log("Warning:", w));
  console.log("Standings (season tiebreak order):");
  summary.standings.forEach((r) =>
    console.log(`  ${r.place}. ${r.name} (${r.ownerName || "?"}) LP ${r.leaguePoints} | 1sts ${r.firstPlaces} | wk pts ${r.weeklyPoints} | TD ${r.td} | yd ${r.yd}${r.tiedWithNext ? "  <-- tied with next" : ""}`)
  );

  if (problems.length) {
    console.error("\nNOT SAVED. The record counts look wrong:");
    problems.forEach((p) => console.error(" -", p));
    process.exitCode = 1;
    return;
  }
  if (dry) {
    console.log("\nDry run: nothing was written.");
    return;
  }

  const finalizing = Boolean(ex && ex.status === "provisional") || (ex && ex.status === "final" && force);
  const status = finalizing ? "final" : "provisional";
  const now = new Date().toISOString();
  const championChanged = Boolean(ex && ex.champion && summary.champion && ex.champion.teamId !== summary.champion.teamId);

  const body = JSON.stringify(summary);
  if (body.length > 900000) throw new Error("Summary is too large for one Firestore document.");

  // Replace any earlier raw backup, then write the new one.
  const rawRef = ref.collection("raw");
  const old = await rawRef.listDocuments();
  for (const d of old) await d.delete();
  const rawDocs = [];
  Object.entries(raw).forEach(([kind, items]) =>
    chunks(items).forEach((c, n) => rawDocs.push({ id: `${kind}-${n}`, data: { kind, items: c } }))
  );
  for (const d of rawDocs) {
    if (JSON.stringify(d.data).length > 900000) throw new Error(`Raw chunk ${d.id} is too large.`);
    await rawRef.doc(d.id).set(d.data);
  }

  // Read the raw backup back and make sure every piece is there before the
  // archive is allowed to say so (the app's "Start new season" checks this).
  const readBack = await rawRef.get();
  if (readBack.size !== rawDocs.length) {
    throw new Error(`Raw backup check failed: wrote ${rawDocs.length} pieces but found ${readBack.size}.`);
  }

  await ref.set(
    {
      ...summary,
      rawSaved: true,
      rawCount: rawDocs.length,
      status,
      provisionalAt: (ex && ex.provisionalAt) || now,
      ...(status === "final" ? { finalAt: now } : {}),
      championChanged,
      updatedAt: now,
    },
    { merge: true } // keeps a championTeamId the commissioner may have set
  );
  console.log(`\nSaved ${season} archive as ${status.toUpperCase()}${championChanged ? " (the champion changed since the provisional save!)" : ""}.`);

  fs.writeFileSync(`season-archive-${season}.json`, JSON.stringify({ ...summary, status, savedAt: now, raw }, null, 2));
  console.log(`Backup file written: season-archive-${season}.json`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
