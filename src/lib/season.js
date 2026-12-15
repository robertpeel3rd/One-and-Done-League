// Season scoping. Every lineup, League Point override and player score is
// tagged with the season it belongs to, and the app only ever looks at the
// league's CURRENT season (leagueSettings/main.currentSeason, changed only by
// the commissioner's "Start new season"). Records from before this feature
// have no tag and are treated as the 2026 season.
//
// This means last season's data can never leak into a new season, whether or
// not the cleanup after a reset has finished.

export const LEGACY_SEASON = "2026";

export const docSeason = (d) => String((d && d.season) || LEGACY_SEASON);

export const leagueSeason = (settings) => String((settings && settings.currentSeason) || LEGACY_SEASON);

export const nextSeason = (season) => String(Number(season) + 1);

// Keeps only the current season's lineups and overrides, and blanks any
// player score fields that belong to another season. Pure.
export function scopeToSeason({ lineups, overrides, scoresByPlayer }, season) {
  const keptLineups = lineups.filter((l) => docSeason(l) === season);
  const keptOverrides = {};
  Object.entries(overrides).forEach(([key, v]) => {
    // Overrides are stored as { value, season } by the provider (see
    // LeagueDataProvider); a bare number is a pre-tag override (2026).
    const s = v && typeof v === "object" ? docSeason(v) : LEGACY_SEASON;
    if (s === season) keptOverrides[key] = v && typeof v === "object" ? v.value : v;
  });
  const scores = {};
  Object.entries(scoresByPlayer).forEach(([id, doc]) => {
    let d = doc;
    if (d.season && String(d.season) !== season) {
      const { points, week, season: s, weeklyPoints, statLine, ...rest } = d; // eslint-disable-line no-unused-vars
      d = rest;
    }
    // A projection counts only if it was made for this season (untagged
    // projections are from 2026).
    if (d.projectedPoints != null && String(d.projectedSeason || LEGACY_SEASON) !== season) {
      const { projectedPoints, projectedWeek, projectedSeason, ...rest } = d; // eslint-disable-line no-unused-vars
      d = rest;
    }
    scores[id] = d;
  });
  return { lineups: keptLineups, overrides: keptOverrides, scoresByPlayer: scores };
}

// Has this team confirmed it is returning for the season? Only meaningful
// after a reset, which sets settings.confirmRequiredSeason.
export function needsConfirmation(settings, team) {
  const required = settings && settings.confirmRequiredSeason;
  if (!required || leagueSeason(settings) !== String(required)) return false;
  return !team || String(team.confirmedSeason || "") !== String(required);
}
