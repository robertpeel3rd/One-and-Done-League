import { useMemo, useState } from "react";
import { Loading } from "./Loading";
import { LoadError } from "./LoadError";
import { useCurrentWeek } from "../lib/useCurrentWeek";
import { useLeagueData } from "../lib/leagueDataContext";
import { useOwnerFirstNames } from "../lib/useOwnerFirstNames";
import { computeSeason } from "../lib/seasonStandings";
import { useSeasonArchives } from "../lib/useSeasonArchives";
import { latestArchive, bannerActive, trophiesForTeam, championOf } from "../lib/champions";
import { ChampionBanner, Trophies } from "./Champion";
import { needsConfirmation } from "../lib/season";
import { Icon } from "./Icon";
import { ShareButton } from "./ShareButton";
import { buildShareImage, shareStamp } from "../lib/shareCard";

// Standings use the season tiebreak order (League Points, then Weekly
// first-place finishes, Weekly Points, touchdowns, yards); see
// src/lib/seasonStandings.js.
function sumWeeks(data, weeks) {
  return computeSeason({ ...data, weeks }).standings;
}

export function Standings({ myTeamId, onOpenRace }) {
  const { week: currentWeek, season, seasonType, loading: weekLoading, error: weekError, retry: retryWeek } = useCurrentWeek();
  const archives = useSeasonArchives();
  const ownerNames = useOwnerFirstNames();
  const [mode, setMode] = useState("current");
  const { teams, lineups, scoresByPlayer, overrides, settings, season: leagueSeasonNow, loading } = useLeagueData();

  const currentStandings = useMemo(() => {
    if (teams.length === 0 || !currentWeek) return [];
    const completedWeeks = Array.from({ length: currentWeek - 1 }, (_, i) => i + 1);
    return sumWeeks({ teams, lineups, scoresByPlayer, overrides }, completedWeeks);
  }, [teams, lineups, scoresByPlayer, currentWeek, overrides]);

  const liveStandings = useMemo(() => {
    if (teams.length === 0 || !currentWeek) return [];
    const weeksIncludingCurrent = Array.from({ length: currentWeek }, (_, i) => i + 1);
    return sumWeeks({ teams, lineups, scoresByPlayer, overrides }, weeksIncludingCurrent);
  }, [teams, lineups, scoresByPlayer, currentWeek, overrides]);

  // Once a season is archived, show its final standings (straight from the
  // archive) with the champion banner, until the commissioner starts the
  // next season or the next regular season begins.
  const finished = latestArchive(archives);
  const finalView =
    Boolean(finished) && finished.season === leagueSeasonNow && bannerActive(finished, season, seasonType);
  const finalStandings = finalView
    ? finished.standings.map((r) => ({
        id: r.teamId,
        name: r.name,
        ownerUid: r.ownerUid,
        leaguePoints: r.leaguePoints,
      }))
    : [];

  if (weekError) return <LoadError message="Couldn't load the current NFL week. Check your connection and try again." onRetry={retryWeek} />;

  if (loading || weekLoading) return <Loading>Loading standings...</Loading>;
  if (teams.length === 0) return <p>No teams yet.</p>;

  const standings = finalView ? finalStandings : mode === "current" ? currentStandings : liveStandings;

  return (
    <div style={{ maxWidth: 480 }}>
      {!finalView && (
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button className="btn-compact" onClick={() => setMode("current")} style={{ fontWeight: mode === "current" ? 700 : 400 }}>
          Current Standings
        </button>
        <button className="btn-compact" onClick={() => setMode("live")} style={{ fontWeight: mode === "live" ? 700 : 400 }}>
          Live Standings
        </button>
      </div>
      )}

      <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 0 }}>
        {finalView
          ? `Final ${finished.season} standings`
          : mode === "current"
          ? `League Points from completed weeks (through Week ${currentWeek - 1 || 0}).`
          : `League Points through completed weeks, plus what Week ${currentWeek} would add if it ended right now. Updates automatically.`}
      </p>

      {finalView && <ChampionBanner archive={finished} />}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {standings.map((t, i) => {
          const isMine = t.id === myTeamId;
          return (
            <div key={t.id} style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
              <div
                style={{
                  width: 32,
                  flexShrink: 0,
                  borderRadius: "var(--radius)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 14,
                  fontWeight: 600,
                  background: isMine ? "var(--text-accent)" : "var(--surface-1)",
                  color: isMine ? "var(--surface-2)" : "var(--text-secondary)",
                  border: isMine ? "none" : "0.5px solid var(--border-strong)",
                }}
              >
                {i + 1}
              </div>
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.5rem 0.7rem",
                  background: isMine ? "var(--bg-accent)" : "var(--surface-1)",
                  color: isMine ? "var(--text-accent)" : "inherit",
                  borderRadius: "var(--radius)",
                }}
              >
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  {t.name}
                  <Trophies count={trophiesForTeam(archives, t)} />
                  {!finalView && needsConfirmation(settings, t) && <span className="tag">not confirmed</span>}
                  {ownerNames[t.ownerUid] && (
                    <span
                      style={{
                        display: "block",
                        fontSize: 9,
                        lineHeight: 1.1,
                        opacity: 0.75,
                        color: isMine ? "var(--text-accent)" : "var(--text-secondary)",
                      }}
                    >
                      {ownerNames[t.ownerUid]}
                    </span>
                  )}
                </span>
                <span
                  style={{
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    marginLeft: 8,
                  }}
                >
                  <span
                    style={{
                      minWidth: 30,
                      textAlign: "right",
                      fontSize: 26,
                      lineHeight: 1,
                      fontWeight: 500,
                    }}
                  >
                    {t.leaguePoints}
                  </span>
                  <span
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      fontSize: 11,
                      fontWeight: 400,
                      lineHeight: "10.5px",
                      textAlign: "left",
                      color: isMine ? "var(--text-accent)" : "var(--text-secondary)",
                    }}
                  >
                    <span>League</span>
                    <span>Points</span>
                  </span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 12 }}>
        {onOpenRace ? (
          <button
            className="btn-compact"
            onClick={onOpenRace}
            style={{
              borderRadius: 999,
              fontWeight: 600,
              color: "var(--text-accent)",
              borderColor: "var(--text-accent)",
            }}
          >
            <Icon name="player-play" /> Standings Race
          </button>
        ) : (
          <span />
        )}
        <ShareButton
          title="One & Done League Standings"
          filename={`one-and-done-standings-${mode === "current" ? "week-" + (currentWeek - 1) : "live"}.png`}
          makeImage={() =>
            buildShareImage({
              title: finalView ? "Final Standings" : "Standings",
              banner: finalView ? { label: `${finished.season} CHAMPION`, name: championOf(finished).name } : null,
              subtitle:
                finalView
                  ? `Final ${finished.season} League Points`
                  : mode === "current"
                  ? currentWeek > 1
                    ? `League Points through Week ${currentWeek - 1}`
                    : "No completed weeks yet"
                  : `Live League Points · Week ${currentWeek} in progress`,
              rows: standings.map((t, i) => ({
                rank: i + 1,
                name: t.name,
                owner: ownerNames[t.ownerUid] || "",
                value: t.leaguePoints,
                trophies: trophiesForTeam(archives, t),
              })),
              kind: "points",
              host: window.location.host,
              when: shareStamp(),
            })
          }
        />
      </div>
    </div>
  );
}
