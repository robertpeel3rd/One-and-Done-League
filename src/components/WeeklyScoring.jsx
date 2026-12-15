import { Fragment, useEffect, useMemo, useState } from "react";
import { Loading } from "./Loading";
import { LoadError } from "./LoadError";
import { useCurrentWeek } from "../lib/useCurrentWeek";
import { useLeagueData } from "../lib/leagueDataContext";
import { useOwnerFirstNames } from "../lib/useOwnerFirstNames";
import { LivePill } from "./Pills";
import { UpdatedAt } from "./UpdatedAt";
import { ShareButton } from "./ShareButton";
import { buildShareImage, shareStamp } from "../lib/shareCard";
import { Icon } from "./Icon";
import { rankTeams } from "../lib/ranking";
import { useSeasonArchives } from "../lib/useSeasonArchives";
import { trophiesForTeam } from "../lib/champions";
import { Trophies } from "./Champion";

const SLOTS = ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DST"];

export function WeeklyScoring({ myTeamId }) {
  const { week: currentWeek, loading: weekLoading, error: weekError, retry: retryWeek } = useCurrentWeek();
  const ownerNames = useOwnerFirstNames();
  const archives = useSeasonArchives();
  const [selectedWeek, setSelectedWeek] = useState(null);
  const { teams, players, lineups, scoresByPlayer, loading } = useLeagueData();
  const [expandedTeamId, setExpandedTeamId] = useState(null);

  useEffect(() => {
    if (currentWeek && selectedWeek === null) {
      setSelectedWeek(currentWeek);
    }
  }, [currentWeek, selectedWeek]);

  const playerById = useMemo(() => {
    const map = {};
    players.forEach((p) => (map[p.id] = p));
    return map;
  }, [players]);

  // Reads a specific week's score for a player, using the weeklyPoints map
  // (which preserves history across weeks) rather than the single top-level
  // `points` field, which only ever reflects whichever week was most
  // recently synced. Falls back to `.points` only for the live current
  // week, in case that week's weeklyPoints entry hasn't been written yet.
  function pointsForWeek(playerId, week) {
    const doc = scoresByPlayer[playerId];
    if (!doc) return 0;
    if (doc.weeklyPoints && typeof doc.weeklyPoints[week] === "number") {
      return doc.weeklyPoints[week];
    }
    // Only trust the single .points field if it was actually computed FOR
    // this specific week (doc.week === week) -- not just because "week"
    // happens to equal the app's notion of currentWeek. Confirmed bug
    // (Sept 2026): before any real stats exist for a new week, .points
    // still holds whatever week it was last genuinely synced for, so
    // checking "week === currentWeek" alone served stale prior-week
    // scores mislabeled as the new week's numbers.
    if (doc.week === week) return doc.points || 0;
    return 0;
  }

  const teamRows = useMemo(() => {
    if (teams.length === 0 || !selectedWeek) return [];
    const ranked = rankTeams({ teams, lineups, scoresByPlayer, week: selectedWeek, getPoints: pointsForWeek });
    const teamById = {};
    teams.forEach((t) => (teamById[t.id] = t));
    return ranked.map((r) => {
      const t = teamById[r.id];
      const lineup = lineups.find((l) => l.teamId === t.id && l.week === selectedWeek);
      const slots = lineup?.slots || {};
      const slotEntries = SLOTS.map((pos, idx) => {
        const playerId = slots[idx];
        const player = playerId ? playerById[playerId] : null;
        const pts = playerId ? pointsForWeek(playerId, selectedWeek) : 0;
        return { pos, player, pts };
      });
      const total = Math.round(slotEntries.reduce((sum, s) => sum + s.pts, 0) * 10) / 10;
      return { team: t, slotEntries, total, tiebreakerWin: r.tiebreakerWin };
    });
  }, [teams, lineups, scoresByPlayer, playerById, selectedWeek, currentWeek]);

  if (weekError) return <LoadError message="Couldn't load the current NFL week. Check your connection and try again." onRetry={retryWeek} />;

  if (loading || weekLoading || selectedWeek === null) return <Loading>Loading weekly scoring...</Loading>;
  if (teams.length === 0) return <p>No teams yet.</p>;

  const cutoff = Math.floor(teams.length / 2);
  const weekOptions = Array.from({ length: currentWeek }, (_, i) => i + 1);

  return (
    <div style={{ maxWidth: 480 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>Week</span>
        <select className="select-compact" value={selectedWeek} onChange={(e) => { setSelectedWeek(Number(e.target.value)); setExpandedTeamId(null); }}>
          {weekOptions.map((w) => (
            <option key={w} value={w}>{w}</option>
          ))}
        </select>
      </div>

      <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 0 }}>
        Weekly Points for Week {selectedWeek}
        {selectedWeek === currentWeek ? ", updated automatically." : "."}
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {teamRows.map(({ team, slotEntries, total, tiebreakerWin }, i) => {
          const isMine = team.id === myTeamId;
          const isExpanded = expandedTeamId === team.id;
          return (
            <Fragment key={team.id}>
            {i === cutoff && cutoff > 0 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginLeft: 40,
                  color: "var(--text-muted)",
                  fontSize: 10,
                  letterSpacing: 0.4,
                }}
              >
                <span style={{ flex: 1, borderTop: "1px dashed var(--border-strong)" }} />
                <span style={{ whiteSpace: "nowrap" }}>↑ IN THE POINTS · OUT OF THE POINTS ↓</span>
                <span style={{ flex: 1, borderTop: "1px dashed var(--border-strong)" }} />
              </div>
            )}
            <div style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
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
                  borderRadius: "var(--radius)",
                  overflow: "hidden",
                  border: isExpanded ? "0.5px solid var(--border-strong)" : "none",
                }}
              >
                <button
                  onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0.6rem 0.9rem",
                    background: isMine ? "var(--bg-accent)" : "var(--surface-1)",
                    color: isMine ? "var(--text-accent)" : "inherit",
                    border: "none",
                    borderRadius: isExpanded ? 0 : "var(--radius)",
                    textAlign: "left",
                  }}
                >
                  <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    {team.name}
                    <Trophies count={trophiesForTeam(archives, team)} />
                    <Icon
                      name={isExpanded ? "chevron-up" : "chevron-down"}
                      style={{ fontSize: 13, marginLeft: 6, verticalAlign: -1 }}
                    />
                    {ownerNames[team.ownerUid] && (
                      <span
                        style={{
                          display: "block",
                          fontSize: 9,
                          lineHeight: 1.1,
                          opacity: 0.75,
                          color: isMine ? "var(--text-accent)" : "var(--text-secondary)",
                        }}
                      >
                        {ownerNames[team.ownerUid]}
                      </span>
                    )}
                  </span>
                  <span style={{ flexShrink: 0, textAlign: "right", fontWeight: 700, marginLeft: 8 }}>
                    {tiebreakerWin && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 400,
                          color: "var(--text-secondary)",
                          marginLeft: 6,
                          marginRight: 6,
                          letterSpacing: 0.3,
                        }}
                      >
                        TIEBREAKER
                      </span>
                    )}
                    {total}
                  </span>
                </button>

                {isExpanded &&
                  slotEntries.map((s, idx) => {
                    // gameState/gameCompleted on the player doc only ever
                    // reflect the CURRENT week's schedule (syncRoster only
                    // fetches this week's games) — so only apply the
                    // Live/finished treatment when viewing the live current
                    // week, not a past week's box score.
                    const isCurrentWeekView = selectedWeek === currentWeek;
                    const isLive = isCurrentWeekView && s.player?.gameState === "in";
                    const isFinished = isCurrentWeekView && s.player?.gameCompleted === true;
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: "0.4rem 0.9rem",
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 13,
                          borderTop: "0.5px solid var(--border)",
                          color: isFinished ? "var(--text-muted)" : "var(--text-secondary)",
                          fontStyle: isFinished ? "italic" : "normal",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ fontWeight: 600, color: isFinished ? "var(--text-muted)" : "var(--text-primary)" }}>{s.pos}</span>
                          {s.player ? `${s.player.name} (${s.player.team})` : "—"}
                          {isLive && <LivePill />}
                        </span>
                        <span>{s.pts}</span>
                      </div>
                    );
                  })}
              </div>
            </div>
            </Fragment>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 12 }}>
        {selectedWeek === currentWeek ? <UpdatedAt style={{ margin: 0 }} /> : <span />}
        <ShareButton
          title="One & Done League Weekly Scoring"
          filename={`one-and-done-weekly-week-${selectedWeek}.png`}
          makeImage={() =>
            buildShareImage({
              title: "Weekly Scoring",
              subtitle: `Weekly Points · Week ${selectedWeek}`,
              rows: teamRows.map(({ team, total, tiebreakerWin }, i) => ({
                rank: i + 1,
                name: team.name,
                owner: ownerNames[team.ownerUid] || "",
                value: total,
                tag: tiebreakerWin ? "TIEBREAKER" : "",
                trophies: trophiesForTeam(archives, team),
              })),
              kind: "score",
              dividerAfter: cutoff > 0 ? cutoff : null,
              host: window.location.host,
              when: shareStamp(),
            })
          }
        />
      </div>
    </div>
  );
}
