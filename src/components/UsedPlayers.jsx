import { useEffect, useMemo, useState } from "react";
import { Loading } from "./Loading";
import { LoadError } from "./LoadError";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useLeagueData } from "../lib/leagueDataContext";
import { useCurrentWeek } from "../lib/useCurrentWeek";
import { startPoints, addToTotals, positionRows } from "../lib/usedPlayerStats";

const POSITION_ORDER = ["QB", "RB", "WR", "TE", "K", "DST"];

function lastName(fullName = "") {
  const parts = fullName.trim().split(" ");
  return parts[parts.length - 1] || fullName;
}

export function UsedPlayers({ team }) {
  const { players, lineups, scoresByPlayer, loading: leagueLoading } = useLeagueData();
  const { week: currentWeek, seasonType } = useCurrentWeek();
  const [usedEntries, setUsedEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState("az");
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setLoadError(false);
      try {
        const lineupsSnap = await getDocs(
          query(collection(db, "lineups"), where("teamId", "==", team.id))
        );

        const entries = [];
        lineupsSnap.docs.forEach((d) => {
          const data = d.data();
          Object.values(data.slots || {}).forEach((playerId) => {
            if (playerId) entries.push({ playerId, week: data.week });
          });
        });
        setUsedEntries(entries);
      } catch (err) {
        console.error("Failed to load used players:", err);
        setLoadError(true);
      }
      setLoading(false);
    }
    load();
  }, [team.id, attempt]);

  const groupedByPosition = useMemo(() => {
    const usedPlayers = usedEntries
      .map((entry) => {
        const player = players.find((p) => p.id === entry.playerId);
        if (!player) return null;
        const { points } = startPoints({ playerId: player.id, week: entry.week, player, scoresByPlayer, currentWeek, seasonType });
        return { ...player, week: entry.week, points };
      })
      .filter(Boolean);

    const groups = {};
    usedPlayers.forEach((p) => {
      const pos = p.pos || "Other";
      if (!groups[pos]) groups[pos] = [];
      groups[pos].push(p);
    });

    Object.keys(groups).forEach((pos) => {
      groups[pos].sort((a, b) => {
        if (sortBy === "team") return (a.team || "").localeCompare(b.team || "");
        if (sortBy === "week") return a.week - b.week;
        if (sortBy === "points") {
          // best first; players whose game isn't final (dash) go last
          if (a.points === null && b.points === null) return a.week - b.week;
          if (a.points === null) return 1;
          if (b.points === null) return -1;
          return b.points - a.points;
        }
        return lastName(a.name).localeCompare(lastName(b.name));
      });
    });

    return groups;
  }, [usedEntries, players, scoresByPlayer, currentWeek, seasonType, sortBy]);

  // Points per start by position: this team vs. every OTHER team, pooled.
  // Finished starts only; a position with none shows a dash, never zero.
  const summaryRows = useMemo(() => {
    const playerById = new Map(players.map((p) => [p.id, p]));
    const mine = {};
    const league = {};
    Object.entries(groupedByPosition).forEach(([pos, list]) => {
      list.forEach((p) => addToTotals(mine, pos, p.points));
    });
    lineups.forEach((l) => {
      if (l.teamId === team.id) return;
      Object.values(l.slots || {}).forEach((playerId) => {
        const player = playerId && playerById.get(playerId);
        if (!player) return;
        const { points } = startPoints({ playerId, week: l.week, player, scoresByPlayer, currentWeek, seasonType });
        addToTotals(league, player.pos || "Other", points);
      });
    });
    const order = POSITION_ORDER.concat(Object.keys({ ...mine, ...league }).filter((k) => !POSITION_ORDER.includes(k)));
    return positionRows(order, mine, league);
  }, [groupedByPosition, lineups, players, scoresByPlayer, currentWeek, seasonType, team.id]);

  const orderedPositions = useMemo(() => {
    const present = Object.keys(groupedByPosition);
    return POSITION_ORDER.filter((pos) => present.includes(pos)).concat(
      present.filter((pos) => !POSITION_ORDER.includes(pos))
    );
  }, [groupedByPosition]);

  if (loadError) return <LoadError message="Couldn't load your used players. Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} />;

  if (loading || leagueLoading) return <Loading>Loading used players...</Loading>;

  if (orderedPositions.length === 0) {
    return <p style={{ color: "var(--text-muted)" }}>No players used yet this season.</p>;
  }

  return (
    <div style={{ maxWidth: 480 }}>
      <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 0 }}>
        These players have already been started this season and can't be used again.
      </p>

      {summaryRows.length > 0 && (
        <div className="up-card">
          <h4>Points per start</h4>
          <table>
            <thead>
              <tr><th>Pos</th><th>You</th><th>League</th><th>Diff</th></tr>
            </thead>
            <tbody>
              {summaryRows.map((r) => {
                const d = r.diff === null ? null : Math.round(r.diff * 10) / 10;
                return (
                  <tr key={r.pos}>
                    <td>{r.pos}</td>
                    <td>
                      {r.you === null ? "—" : r.you.toFixed(1)}
                      <small>{r.starts} {r.starts === 1 ? "start" : "starts"}</small>
                    </td>
                    <td>{r.league === null ? "—" : r.league.toFixed(1)}</td>
                    <td className={d === null || d === 0 ? "up-eq" : d > 0 ? "up-pos" : "up-neg"}>
                      {d === null ? "—" : d === 0 ? "0.0" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Sort</span>
        <div style={{ display: "flex", gap: 6 }}>
          {[
            { key: "az", label: "A-Z" },
            { key: "team", label: "Team" },
            { key: "week", label: "Week" },
            { key: "points", label: "Points" },
          ].map((opt) => (
            <button
              key={opt.key}
              onClick={() => setSortBy(opt.key)}
              style={{
                padding: "5px 10px",
                fontSize: 12,
                minHeight: 0,
                borderRadius: "var(--radius)",
                background: sortBy === opt.key ? "var(--text-primary)" : "transparent",
                color: sortBy === opt.key ? "var(--surface-2)" : "var(--text-secondary)",
                border: sortBy === opt.key ? "none" : "0.5px solid var(--border-strong)",
                fontWeight: sortBy === opt.key ? 500 : 400,
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {orderedPositions.map((pos) => (
        <div key={pos} style={{ marginBottom: 16 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--text-secondary)",
              marginBottom: 6,
              letterSpacing: 0.5,
            }}
          >
            {pos}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {groupedByPosition[pos].map((p, idx) => (
              <div
                key={`${p.id}-${idx}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "0.5rem 0.7rem",
                  background: "var(--surface-1)",
                  borderRadius: "var(--radius)",
                  fontSize: 13,
                }}
              >
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  {p.name} <span style={{ color: "var(--text-muted)" }}>({p.team})</span>
                </span>
                <span style={{ color: "var(--text-muted)", flexShrink: 0, marginLeft: 8 }}>
                  Week {p.week} ·{" "}
                  {p.points === null ? (
                    "—"
                  ) : (
                    <span style={{ color: "var(--text-primary)", fontWeight: 700 }}>{p.points.toFixed(1)} pts</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
