import { useState } from "react";
import { useSeasonArchives } from "../lib/useSeasonArchives";
import { championOf, titleCount } from "../lib/champions";
import { ChampionBanner, Trophies } from "./Champion";
import { Icon } from "./Icon";

export function LeagueHistory() {
  const archives = useSeasonArchives().filter((a) => championOf(a));
  const [open, setOpen] = useState(null);
  const [openWeek, setOpenWeek] = useState(null);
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
        <WeeklySection archive={archive} openWeek={openWeek} setOpenWeek={setOpenWeek} />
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

const f1 = (n) => (Math.round(n * 10) / 10).toFixed(1);

// Weekly winners, tap a week for that week's full ranking, plus season stats.
// Everything comes from the archive, so it stays available after the live
// data moves on to the next season.
function WeeklySection({ archive, openWeek, setOpenWeek }) {
  const nameOf = (id) => (archive.standings.find((r) => r.teamId === id) || {}).name || "Removed team";
  const weeks = archive.weeklyRankings || [];
  return (
    <>
      <h3 style={{ margin: "20px 0 8px", fontSize: 16 }}>Weekly winners</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {weeks.map((w) => {
          const rows = Object.entries(w.teams).sort((a, b) => a[1].place - b[1].place);
          const winners = rows.filter(([, r]) => r.first);
          const isOpen = openWeek === w.week;
          return (
            <div key={w.week}>
              <button className="history-week" onClick={() => setOpenWeek(isOpen ? null : w.week)}>
                <span style={{ width: 52, color: "var(--text-secondary)", fontSize: 13, textAlign: "left" }}>Week {w.week}</span>
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  {winners.length ? winners.map(([id]) => nameOf(id)).join(" & ") : "No scores"}
                </span>
                <span style={{ fontWeight: 600 }}>{winners.length ? f1(winners[0][1].pts) : ""}</span>
                <Icon name={isOpen ? "chevron-up" : "chevron-down"} style={{ fontSize: 13 }} />
              </button>
              {isOpen && (
                <div className="history-week-detail">
                  {rows.map(([id, r]) => (
                    <div key={id} style={{ display: "flex", gap: 8, fontSize: 13, padding: "3px 0" }}>
                      <span style={{ width: 18, color: "var(--text-secondary)" }}>{r.place}</span>
                      <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>{nameOf(id)}</span>
                      <span>{f1(r.pts)}</span>
                      <span style={{ width: 34, textAlign: "right", color: "var(--text-secondary)" }}>{r.lp} LP</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <h3 style={{ margin: "20px 0 8px", fontSize: 16 }}>Season stats</h3>
      <div style={{ overflowX: "auto" }}>
        <table className="history-stats">
          <thead>
            <tr>
              <th style={{ textAlign: "left" }}>Team</th>
              <th>1sts</th>
              <th>Wk pts</th>
              <th>TD</th>
              <th>Yds</th>
            </tr>
          </thead>
          <tbody>
            {archive.standings.map((r) => (
              <tr key={r.teamId}>
                <td style={{ textAlign: "left" }}>{r.name}</td>
                <td>{r.firstPlaces}</td>
                <td>{f1(r.weeklyPoints)}</td>
                <td>{r.td}</td>
                <td>{r.yd}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
