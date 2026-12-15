// "Start new season" logic, kept separate from the screen so it can be tested.
//
// Two separate steps, so the irreversible one can wait:
//   1. START the season: flips the league season. From that moment every
//      screen ignores last season's records (see season.js), so nothing can
//      leak. This is reversible: setting currentSeason back restores the
//      old view, as long as step 2 hasn't been run.
//   2. DELETE the old records, any time later, once the new season looks
//      right. A full copy stays in the season archive.
// Both are safe to re-run.
import { championOf } from "./champions.js";
import { docSeason, leagueSeason, nextSeason } from "./season.js";

// archives: list from useSeasonArchives. sleeper: { season, seasonType }.
export function resetChecks({ settings, archives, sleeper }) {
  const current = leagueSeason(settings);
  const archive = archives.find((a) => a.season === current);
  const final = Boolean(archive && archive.status === "final");
  const champion = final ? championOf(archive) : null;
  const midSeason = Boolean(
    sleeper && sleeper.seasonType === "regular" && Number(sleeper.season) <= Number(current)
  );
  return [
    {
      key: "archive",
      ok: final && Boolean(champion),
      label: `${current} season archive is FINAL`,
      detail: !archive
        ? "No archive saved yet."
        : !final
        ? "Archive is still provisional (it finalizes about 2 days after Week 18)."
        : !champion
        ? "The champion is tied on every tiebreaker. Set championTeamId on the archive first."
        : "",
    },
    {
      key: "backup",
      ok: Boolean(archive && archive.rawSaved === true),
      label: "Raw backup saved and verified",
      detail: "The archive script reads its raw backup back after saving; this turns on when that check passes.",
    },
    {
      key: "over",
      ok: !midSeason,
      label: `The ${current} NFL season is over`,
      detail: midSeason ? "Sleeper still reports the regular season in progress." : "",
    },
  ];
}

export const confirmPhrase = (settings) => `NEW SEASON ${nextSeason(leagueSeason(settings))}`;

// ops: { getArchive(season), updateSettings(fields), list(name) -> [{ref,data}], deleteRefs(refs) }
export async function flipSeason(ops, settings) {
  const current = leagueSeason(settings);
  const next = nextSeason(current);
  const archive = await ops.getArchive(current);
  if (!archive || archive.status !== "final" || archive.rawSaved !== true || !championOf({ standings: [], ...archive })) {
    throw new Error(`The ${current} archive is not final and verified, so the season cannot be started.`);
  }
  await ops.updateSettings({
    currentSeason: next,
    confirmRequiredSeason: next,
    resetStartedAt: new Date().toISOString(),
  });
  return next;
}

export async function leftovers(ops, season) {
  const [lineups, overrides] = await Promise.all([ops.list("lineups"), ops.list("leaguePointOverrides")]);
  return [...lineups, ...overrides].filter((d) => docSeason(d.data) !== season);
}

export async function cleanupLeftovers(ops, season) {
  const old = await leftovers(ops, season);
  await ops.deleteRefs(old.map((d) => d.ref));
  await ops.updateSettings({ cleanedAt: new Date().toISOString() });
  return old.length;
}

export async function startNewSeason(ops, settings) {
  const next = await flipSeason(ops, settings);
  return { next };
}
