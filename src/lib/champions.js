// Champion helpers. A season counts only once its archive has a champion
// (and, if the season ended in a tie nobody has resolved yet, not until the
// commissioner sets `championTeamId` on the archive document).

export function championOf(archive) {
  if (!archive || !archive.champion) return null;
  if (archive.championTied && !archive.championTeamId) return null;
  if (archive.championTeamId) {
    const row = archive.standings.find((r) => r.teamId === archive.championTeamId);
    if (row) return { ...archive.champion, ...row, teamId: row.teamId, name: row.name, ownerUid: row.ownerUid };
  }
  return archive.champion;
}

// Most recent finished season with a usable champion.
export function latestArchive(archives) {
  return archives.find((a) => championOf(a)) || null;
}

// How many seasons this owner has won.
export function titleCount(archives, ownerUid) {
  if (!ownerUid) return 0;
  return archives.filter((a) => {
    const c = championOf(a);
    return c && c.ownerUid === ownerUid;
  }).length;
}

// Trophies shown beside a team name: only the defending (latest) champion.
export function trophiesForTeam(archives, team) {
  const latest = latestArchive(archives);
  if (!latest || !team) return 0;
  const c = championOf(latest);
  const sameOwner = c.ownerUid && team.ownerUid === c.ownerUid;
  const sameTeam = c.teamId && team.id === c.teamId;
  if (!sameOwner && !sameTeam) return 0;
  return Math.max(1, titleCount(archives, c.ownerUid));
}

// The banner shows from the finished season until the next regular season
// begins. Sleeper reports the new season number with season_type "regular"
// once Week 1 of the next year starts.
export function bannerActive(archive, currentSeason, seasonType) {
  if (!archive) return false;
  if (!currentSeason) return true;
  return !(Number(currentSeason) > Number(archive.season) && seasonType === "regular");
}
