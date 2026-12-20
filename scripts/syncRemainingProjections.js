// Saves each player's projected fantasy points for every REMAINING
// regular-season week (after the current one), scored with the league's own
// rules from Sleeper's projected stat lines. Used by the Dry powder section
// on the League Stats page.
//
// Runs at most once every 20 hours: the sync workflow calls it on every
// trigger, and it checks a small meta doc first, so most runs cost one read.
//
// Writes to liveScores/{playerId} (already readable by the app):
//   remainingProj: { "16": 14.2, "17": 12.9, ... }   (replaced each run)
//   remainingProjRun: <run id, ms>
// The app only trusts docs carrying the newest run id, so a player who
// dropped out of the projections (e.g. went on IR) doesn't keep stale numbers.
//
// Required env var: FIREBASE_SERVICE_ACCOUNT
// Optional env var: FORCE=1 (ignore the once-a-day check)

import admin from "firebase-admin";
import { calcFantasyPoints } from "./scoring.js";

const LAST_REGULAR_WEEK = 18;
const MIN_HOURS_BETWEEN_RUNS = 20;
const WRITE_TIMEOUT_MS = 45000;

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms: ${label}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const FANTASY_POSITIONS = new Set(["QB", "RB", "WR", "TE", "K", "DEF"]);

export function scoreProjectionEntries(entries) {
  const out = {};
  for (const e of entries) {
    const pid = e?.player_id;
    const pos = e?.player?.position;
    if (!pid || !FANTASY_POSITIONS.has(pos) || !e.stats) continue;
    const pts = calcFantasyPoints(e.stats);
    if (pts > 0) out[pid] = pts;
  }
  return out;
}

async function main() {
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  const db = admin.firestore();

  const metaRef = db.collection("systemMeta").doc("remainingProjections");
  const meta = (await withTimeout(metaRef.get(), WRITE_TIMEOUT_MS, "meta read")).data() || {};
  const hoursSince = meta.lastRun ? (Date.now() - meta.lastRun) / 3600000 : Infinity;
  if (hoursSince < MIN_HOURS_BETWEEN_RUNS && process.env.FORCE !== "1") {
    console.log(`Remaining projections saved ${hoursSince.toFixed(1)}h ago; skipping.`);
    return;
  }

  const state = await (await fetch("https://api.sleeper.app/v1/state/nfl")).json();
  const season = state.season;
  const current = Number(state.week) || 0;
  if (state.season_type !== "regular" || current >= LAST_REGULAR_WEEK) {
    console.log(`No remaining regular-season weeks (season type ${state.season_type}, week ${current}); skipping.`);
    await metaRef.set({ lastRun: Date.now(), season, weeks: [] }, { merge: true });
    return;
  }

  const byPlayer = {};
  const weeks = [];
  for (let week = current + 1; week <= LAST_REGULAR_WEEK; week++) {
    const res = await fetch(`https://api.sleeper.app/projections/nfl/${season}/${week}?season_type=regular`);
    if (!res.ok) throw new Error(`Sleeper projections week ${week} failed: ${res.status}`);
    const data = await res.json();
    const scored = scoreProjectionEntries(Array.isArray(data) ? data : []);
    const n = Object.keys(scored).length;
    if (n < 200) throw new Error(`Week ${week}: only ${n} projected players; refusing to save partial data.`);
    weeks.push(week);
    for (const [pid, pts] of Object.entries(scored)) (byPlayer[pid] ||= {})[week] = pts;
    console.log(`Week ${week}: ${n} players projected.`);
  }

  const runId = Date.now();
  const ids = Object.keys(byPlayer);
  for (let i = 0; i < ids.length; i += 400) {
    const batch = db.batch();
    for (const pid of ids.slice(i, i + 400)) {
      batch.set(
        db.collection("liveScores").doc(pid),
        { remainingProj: byPlayer[pid], remainingProjRun: runId },
        { mergeFields: ["remainingProj", "remainingProjRun"] }
      );
    }
    await withTimeout(batch.commit(), WRITE_TIMEOUT_MS, `remaining projections batch ${i}`);
  }
  await metaRef.set({ lastRun: runId, runId, season, weeks, players: ids.length }, { merge: true });
  console.log(`Saved remaining-week projections for ${ids.length} players (weeks ${weeks.join(", ")}), run ${runId}.`);
}

import { fileURLToPath } from "node:url";
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
