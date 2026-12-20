import { useMemo, useState } from "react";
import { useLeagueData } from "../lib/leagueDataContext";
import { useCurrentWeek } from "../lib/useCurrentWeek";
import { TREND_POSITIONS, computePositionTrends, lastCompletedWeek } from "../lib/positionTrends";
import { computeDryPowder, computePickQuality, pickQualityByPosition, STAT_POSITIONS } from "../lib/leagueStatsMath";
import { useOwnerFirstNames } from "../lib/useOwnerFirstNames";
import { Icon } from "./Icon";
import { Loading } from "./Loading";
import { LoadError } from "./LoadError";

// League Stats: league-wide charts. First chart: points per start by
// position, 3-week rolling average, completed weeks only.
const DASH = { QB: "", RB: "2 4", WR: "10 4", TE: "8 3 2 3", K: "1 4", DST: "12 3 2 3 2 3" };
const W = 340, H = 210, L = 30, R = 10, T = 10, B = 24;

const fmt = (v) => (v === null || v === undefined ? "–" : v.toFixed(1));

function niceRange(values) {
  const vs = values.filter((v) => v !== null);
  if (vs.length === 0) return [0, 10];
  const lo = Math.max(0, Math.floor((Math.min(...vs) - 1) / 2) * 2);
  const hi = Math.ceil((Math.max(...vs) + 1) / 2) * 2;
  return [lo, hi === lo ? lo + 2 : hi];
}

function linePath(vals, x, y) {
  let d = "";
  let pen = false;
  vals.forEach((v, i) => {
    if (v === null) { pen = false; return; }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}

function PositionTrends({ myTeamId }) {
  const { lineups, players, scoresByPlayer } = useLeagueData();
  const { week, seasonType } = useCurrentWeek();
  const [view, setView] = useState("All");
  const [sel, setSel] = useState(null);

  const lastWeek = lastCompletedWeek(week, seasonType);
  const data = useMemo(
    () => computePositionTrends({ lineups, players, scoresByPlayer, lastWeek, myTeamId }),
    [lineups, players, scoresByPlayer, lastWeek, myTeamId]
  );

  const n = data.weeks.length;
  const idx = sel === null || sel >= n ? n - 1 : sel;
  const all = view === "All";
  const series = all
    ? TREND_POSITIONS.map((p) => ({ key: p, cls: `pt-${p}`, dash: DASH[p], vals: data.league[p], dots: false }))
    : [
        { key: "League", cls: `pt-${view}`, dash: "", vals: data.league[view], dots: true },
        { key: "My team", cls: "pt-mine", dash: "", vals: data.mine[view], dots: true },
      ];
  const ref = all ? null : data.season[view];
  const [lo, hi] = niceRange(series.flatMap((s) => s.vals).concat(ref === null ? [] : [ref]));
  const x = (i) => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const step = hi - lo > 12 ? 4 : 2;
  const ticks = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);

  const pick = (e) => {
    if (n === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * (n - 1));
    setSel(Math.max(0, Math.min(n - 1, i)));
  };

  const selWeek = n ? data.weeks[idx] : null;
  const latest = n ? data.league[view === "All" ? "QB" : view][idx] : null;

  return (
    <div>
      <p style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: 0 }}>
        Points per start, 3-week rolling average{all ? ", all teams" : ""}
      </p>

      <div className="pt-seg" role="group" aria-label="Position">
        {["All", ...TREND_POSITIONS].map((p) => (
          <button key={p} className={view === p ? "on" : ""} aria-pressed={view === p} onClick={() => setView(p)}>
            {p}
          </button>
        ))}
      </div>

      {n === 0 ? (
        <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          The chart starts once three weeks are complete.
        </p>
      ) : (
        <>
          {!all && (
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "2px 0 2px" }}>
              <span style={{ fontSize: 22, fontWeight: 700 }}>{fmt(latest)}</span>
              <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                League · Wk {Math.max(1, selWeek - 2)}–{selWeek}
                {ref !== null && latest !== null && ` · ${latest - ref >= 0 ? "+" : "−"}${Math.abs(latest - ref).toFixed(1)} vs season`}
              </span>
            </div>
          )}

          <div className="pt-legend">
            {series.map((s) => (
              <span key={s.key}>
                <svg width="18" height="6" aria-hidden="true"><line className={s.cls} x1="0" y1="3" x2="18" y2="3" strokeWidth="2" strokeDasharray={s.dash} /></svg>
                {s.key} {fmt(s.vals[idx])}
              </span>
            ))}
            {ref !== null && (
              <span>
                <svg width="18" height="6" aria-hidden="true"><line className="pt-ref" x1="0" y1="3" x2="18" y2="3" strokeWidth="1.5" strokeDasharray="6 4" /></svg>
                League season avg {fmt(ref)}
              </span>
            )}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 2 }}>Week {selWeek} · tap the chart to pick a week</div>

          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={`Points per start, 3-week rolling average, weeks ${data.weeks[0]} to ${data.weeks[n - 1]}`}
            onPointerDown={pick}
            onPointerMove={(e) => e.buttons && pick(e)}
            style={{ touchAction: "pan-y", display: "block" }}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line className="pt-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
                <text className="pt-axis" x={L - 5} y={y(v) + 3} textAnchor="end">{v}</text>
              </g>
            ))}
            {data.weeks.map((w, i) =>
              n <= 8 || i % 2 === (n - 1) % 2 ? (
                <text key={w} className="pt-axis" x={x(i)} y={H - 8} textAnchor="middle">{w}</text>
              ) : null
            )}
            <line className="pt-sel" x1={x(idx)} x2={x(idx)} y1={T} y2={H - B} />
            {ref !== null && <line className="pt-ref" x1={L} x2={W - R} y1={y(ref)} y2={y(ref)} strokeWidth="1.5" strokeDasharray="6 4" />}
            {series.map((s) => (
              <g key={s.key}>
                <path className={s.cls} d={linePath(s.vals, x, y)} fill="none" strokeWidth="2" strokeDasharray={s.dash} strokeLinejoin="round" strokeLinecap="round" />
                {s.dots &&
                  s.vals.map((v, i) =>
                    v === null ? null : <circle key={i} className={`${s.cls} pt-dot`} cx={x(i)} cy={y(v)} r={i === idx ? 4 : 3} />
                  )}
              </g>
            ))}
          </svg>
          <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "6px 0 0" }}>
            Each point averages that week and the two before it.
            {!all && " My team: your own starts at this position; gaps mean no starts in those three weeks."}
          </p>
        </>
      )}
    </div>
  );
}

function HowItWorks({ children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="ls-how" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Hide how it works" : "How it works"}
      </button>
      {open && <div className="ls-info">{children}</div>}
    </>
  );
}

function TeamName({ team, ownerNames }) {
  return (
    <span className="ls-team">
      <b>{team.name}</b>
      {ownerNames[team.ownerUid] && <small>{ownerNames[team.ownerUid]}</small>}
    </span>
  );
}

function DryPowder({ myTeamId }) {
  const { teams, lineups, players, scoresByPlayer } = useLeagueData();
  const { week, seasonType } = useCurrentWeek();
  const ownerNames = useOwnerFirstNames();
  const [openTeam, setOpenTeam] = useState(null);
  const over = seasonType === "post" || seasonType === "off";
  const data = useMemo(
    () => (over ? null : computeDryPowder({ teams, lineups, players, scoresByPlayer, currentWeek: week || 0 })),
    [over, teams, lineups, players, scoresByPlayer, week]
  );

  if (over) return <p className="ls-empty">The regular season is over, so there's no dry powder left to measure.</p>;
  if (!data || data.weeks.length === 0)
    return <p className="ls-empty">Projections for the remaining weeks aren't available yet. They update once a day.</p>;

  const span = data.weeks.length === 1 ? `Week ${data.weeks[0]}` : `Weeks ${data.weeks[0]}–${data.weeks[data.weeks.length - 1]}`;
  const max = Math.max(...data.rows.map((r) => r.total), 1);
  const sel = openTeam && data.rows.find((r) => r.team.id === openTeam);

  if (sel) {
    const place = data.rows.indexOf(sel) + 1;
    const posMax = Math.max(...STAT_POSITIONS.map((p) => Math.max(sel.byPos[p], data.posAverage[p])), 1);
    return (
      <div>
        <button className="ls-back" onClick={() => setOpenTeam(null)}>
          <Icon name="arrow-left" /> All teams
        </button>
        <div className="ls-detail-h">{sel.team.name}</div>
        <p className="ls-sub">
          {Math.round(sel.total)} projected points left · {place} of {data.rows.length} · league avg {Math.round(data.average)}
        </p>
        <p className="ls-sub" style={{ marginTop: 6 }}>By position vs league average (black tick)</p>
        {STAT_POSITIONS.map((p) => {
          const mine = sel.byPos[p], avg = data.posAverage[p], d = Math.round(mine - avg);
          return (
            <div className="ls-pos" key={p}>
              <span>{p}</span>
              <div className="ls-bar2">
                <span style={{ width: `${(mine / posMax) * 100}%` }} />
                <i style={{ left: `${(avg / posMax) * 100}%` }} />
              </div>
              <em>{Math.round(mine)}</em>
              <small className={d >= 0 ? "ls-up" : "ls-dn"}>{d >= 0 ? "+" : "\u2212"}{Math.abs(d)}</small>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      <p className="ls-sub">Projected points your unused players can still score, {span}</p>
      {data.rows.map((r, i) => (
        <button key={r.team.id} className={`ls-row ls-dp${r.team.id === myTeamId ? " me" : ""}`} onClick={() => setOpenTeam(r.team.id)}>
          <i>{i + 1}</i>
          <TeamName team={r.team} ownerNames={ownerNames} />
          <span className="ls-bar"><span style={{ width: `${(r.total / max) * 100}%` }} /></span>
          <em>{Math.round(r.total)}</em>
          <Icon name="chevron-right" className="ls-chev" />
        </button>
      ))}
      <p className="ls-foot">League average {Math.round(data.average)} · tap a team for its breakdown</p>
      <HowItWorks>
        Uses Sleeper's projections for each remaining week, scored with this league's rules. For every team, it builds the best lineup it could still field each week from players it hasn't used yet, using each player once. Players on IR are left out. Updated once a day.
      </HowItWorks>
    </div>
  );
}

function PickQuality({ myTeamId }) {
  const { teams, lineups, players, scoresByPlayer } = useLeagueData();
  const { week, seasonType } = useCurrentWeek();
  const ownerNames = useOwnerFirstNames();
  const lastWeek = lastCompletedWeek(week, seasonType);
  const rows = useMemo(
    () => computePickQuality({ teams, lineups, players, scoresByPlayer, lastWeek }),
    [teams, lineups, players, scoresByPlayer, lastWeek]
  );
  const [openTeam, setOpenTeam] = useState(null);
  if (lastWeek < 1) return <p className="ls-empty">Pick quality starts after Week 1 is complete.</p>;

  const sel = openTeam && rows.find((r) => r.team.id === openTeam);
  if (sel) {
    const place = rows.indexOf(sel) + 1;
    return (
      <div>
        <button className="ls-back" onClick={() => setOpenTeam(null)}>
          <Icon name="arrow-left" /> All teams
        </button>
        <div className="ls-detail-h">{sel.team.name}</div>
        <p className="ls-sub">
          Avg rank {sel.avgRank === null ? "\u2013" : sel.avgRank.toFixed(1)} · {place} of {rows.length} · Weeks 1–{lastWeek}
        </p>
        <div className="ls-pqp ls-pqp-head"><span>Pos</span><span>Your avg rank</span><span>League avg</span><span>vs league</span><span>Best pick</span></div>
        {pickQualityByPosition(rows, sel).map((r) => {
          const d = r.avgRank === null ? null : r.leagueAvg - r.avgRank;
          return (
            <div className="ls-pqp" key={r.pos}>
              <b>{r.pos}</b>
              <em>{r.avgRank === null ? "\u2013" : r.avgRank.toFixed(1)}</em>
              <em className="lg">{r.leagueAvg.toFixed(1)}</em>
              {d === null ? <small /> : (
                <small className={d >= 0 ? "ls-up" : "ls-dn"}>
                  {d >= 0 ? "\u25B2" : "\u25BC"} {Math.abs(d).toFixed(1)}
                </small>
              )}
              <em>{r.bestPct === null ? "\u2013" : `${Math.round(r.bestPct)}%`}</em>
            </div>
          );
        })}
        <div className="ls-info">
          Lower rank is better. Each position is compared with the league average at that position, because ranks run higher at deep positions (there are many more WRs than kickers). A green arrow means this team picked better than the league average there. FLEX starts count under the player's real position.
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="ls-sub">How each start ranked among the players that team still had available. Weeks 1–{lastWeek}.</p>
      <div className="ls-pq-head"><span /><span>Team</span><span>Avg rank</span><span>Best pick</span><span /></div>
      {rows.map((r, i) => (
        <button key={r.team.id} className={`ls-row ls-pq${r.team.id === myTeamId ? " me" : ""}`} onClick={() => setOpenTeam(r.team.id)}>
          <i>{i + 1}</i>
          <TeamName team={r.team} ownerNames={ownerNames} />
          <em>{r.avgRank === null ? "\u2013" : r.avgRank.toFixed(1)}</em>
          <em>{r.bestPct === null ? "\u2013" : `${Math.round(r.bestPct)}%`}</em>
          <Icon name="chevron-right" className="ls-chev" />
        </button>
      ))}
      <p className="ls-foot">Tap a team for its breakdown by position</p>
      <HowItWorks>
        Each start is ranked among the players that team still had available at that position that week, not counting players it used in earlier weeks or its other starters that week. Rank 1 means it picked its best available option.
        <br /><b>Avg rank</b>: average across all starts. Lower is better.
        <br /><b>Best pick</b>: share of starts that were the best available option.
      </HowItWorks>
    </div>
  );
}

const SECTIONS = [
  { key: "trends", title: "Position trends", Body: PositionTrends },
  { key: "powder", title: "Dry powder", Body: DryPowder },
  { key: "quality", title: "Pick quality", Body: PickQuality },
];

export function LeagueStats({ myTeamId }) {
  const { loading } = useLeagueData();
  const { week, seasonType, loading: weekLoading, error, retry } = useCurrentWeek();
  const [openKey, setOpenKey] = useState(null);

  if (error) return <LoadError message="Couldn't load the current NFL week." onRetry={retry} />;
  if (loading || weekLoading) return <Loading />;

  const lastWeek = lastCompletedWeek(week, seasonType);
  return (
    <div style={{ maxWidth: 480, textAlign: "left" }}>
      <h2 style={{ fontSize: 20, margin: 0, fontWeight: 600 }}>League Stats</h2>
      <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "2px 0 14px" }}>
        {lastWeek >= 1 ? `Completed weeks through Week ${lastWeek}` : "No completed weeks yet"}
      </p>
      {SECTIONS.map(({ key, title, Body }) => {
        const open = openKey === key;
        return (
          <div key={key} className={`rules-sec${open ? " open" : ""}`}>
            <button className="rules-head" aria-expanded={open} onClick={() => setOpenKey(open ? null : key)}>
              <span>{title}</span>
              <Icon name={open ? "chevron-up" : "chevron-down"} style={{ color: "var(--text-muted)" }} />
            </button>
            {open && (
              <div className="ls-body">
                <Body myTeamId={myTeamId} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
