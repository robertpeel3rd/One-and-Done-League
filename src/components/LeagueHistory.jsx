import { useState } from "react";
import { useSeasonArchives } from "../lib/useSeasonArchives";
import { championOf, titleCount } from "../lib/champions";
import { ChampionBanner, Trophies } from "./Champion";
import { Icon } from "./Icon";

export function LeagueHistory() {
  const archives = useSeasonArchives().filter((a) => championOf(a));
  const [open, setOpen] = useState(null);
  const archive = archives.find((a) => a.season === open);

  if (archive) {
    return (
      <div style={{ maxWidth: 480, textAlign: "left" }}>
        <button className="btn-compact" onClick={() => setOpen(null)} style={{ marginBottom: 12 }}>
          <Icon name="arrow-left" /> League History
        </button>
        <h2 style={{ margin: "0 0 4px", fontSize: 22 }}>{archive.season} season</h2>
        <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 0 }}>Final standings</p>
        <ChampionBanner archive={archive} />
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {archive.standings.map((r, i) => (
            <div key={r.teamId} style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
              <div className="rank-box">{i + 1}</div>
              <div className="history-row">
                <span style={{ flex: 1, minWidth: 0 }}>
                  {r.name}
                  {r.removed && <span style={{ fontSize: 11, color: "var(--text-secondary)" }}> (removed)</span>}
                  {r.ownerName && <span className="history-owner">{r.ownerName}</span>}
                </span>
                <span style={{ fontSize: 22, fontWeight: 500 }}>{r.leaguePoints}</span>
              </div>
            </div>
          ))}
        </div>
        {archive.championTied && (
          <p style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            Level on every tiebreaker; the commissioner decided the champion.
          </p>
        )}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 480, textAlign: "left" }}>
      <h2 style={{ margin: "0 0 4px", fontSize: 22 }}>League History</h2>
      <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 0 }}>Every finished season.</p>
      {archives.length === 0 ? (
        <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>
          No finished seasons yet. The first one appears here after the 2026 season ends.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {archives.map((a) => {
            const c = championOf(a);
            return (
              <button key={a.season} className="history-season" onClick={() => setOpen(a.season)}>
                <Icon name="trophy" style={{ fontSize: 24, color: "#b7791f" }} />
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{a.season} season</span>
                  <span style={{ display: "block", fontSize: 13, color: "var(--text-secondary)" }}>
                    Champion: {c.name}
                    {c.ownerName ? ` (${c.ownerName})` : ""} · {c.leaguePoints} League Points{" "}
                    <Trophies count={titleCount(archives, c.ownerUid) > 1 ? titleCount(archives, c.ownerUid) : 0} size={12} />
                  </span>
                </span>
                <Icon name="chevron-right" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
