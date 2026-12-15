// Keeps one season's live scores from bleeding into the next.
//
// liveScores docs hold a per-week map (weeklyPoints, statLine) that new weeks
// are MERGED into. When the NFL season changes, last season's weeks 2-18
// would otherwise sit next to the new season's week 1. So, the first time the
// sync sees a new season it clears the old season's score fields once.
//
// Safety rules:
//   - It never clears anything unless the OLD season's archive is FINAL (the
//     archive holds a full copy). If it isn't, the sync skips writing and
//     says so; nothing is lost and nothing is mixed.
//   - It also waits for the commissioner to START the new season in the app
//     (leagueSettings/main.currentSeason). Until then last season's scores
//     stay in place, so Weekly Scoring for past weeks keeps working.
//   - First ever run just records the current season (no clearing).
//   - Costs one small document read per sync run.

const FIELDS = ["points", "week", "season", "weeklyPoints", "statLine", "projectedPoints", "projectedWeek", "projectedSeason"];

// Returns { ok: boolean, action: string }.
export async function ensureSeason(db, admin, season) {
  const metaRef = db.collection("systemMeta").doc("liveScores");
  const snap = await metaRef.get();
  if (!snap.exists) {
    await metaRef.set({ season: String(season), setAt: new Date().toISOString() });
    return { ok: true, action: "recorded" };
  }
  const prev = String(snap.data().season);
  if (prev === String(season)) return { ok: true, action: "same" };

  const archive = await db.collection("seasonArchives").doc(prev).get();
  if (!archive.exists || archive.data().status !== "final") {
    console.warn(
      `::warning::Sleeper is now on season ${season} but the ${prev} archive is not final. Skipping score writes so seasons don't mix. Run the Season archive workflow, then this will resume by itself.`
    );
    return { ok: false, action: "blocked" };
  }

  const settingsSnap = await db.collection("leagueSettings").doc("main").get();
  const leagueSeason = String((settingsSnap.exists && settingsSnap.data().currentSeason) || "2026");
  if (leagueSeason !== String(season)) {
    console.log(`Sleeper is on ${season} but the league is still on ${leagueSeason}. Waiting for the commissioner to start the ${season} season. Skipping score writes.`);
    return { ok: false, action: "waiting" };
  }

  console.log(`New season ${season}: clearing ${prev} score fields (the ${prev} archive is final)...`);
  const ids = (await db.collection("liveScores").select().get()).docs;
  const del = {};
  FIELDS.forEach((f) => (del[f] = admin.firestore.FieldValue.delete()));
  for (let i = 0; i < ids.length; i += 400) {
    const batch = db.batch();
    ids.slice(i, i + 400).forEach((d) => batch.update(d.ref, del));
    await batch.commit();
  }
  await metaRef.set({ season: String(season), setAt: new Date().toISOString(), clearedFrom: prev });
  return { ok: true, action: "cleared" };
}
