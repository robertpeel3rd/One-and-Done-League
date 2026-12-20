import { useMemo, useState } from "react";
import { useLeagueData } from "../lib/leagueDataContext";
import { useCurrentWeek } from "../lib/useCurrentWeek";
import { TREND_POSITIONS, computePositionTrends, lastCompletedWeek } from "../lib/positionTrends";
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

export function LeagueStats({ myTeamId }) {
  const { lineups, players, scoresByPlayer, loading } = useLeagueData();
  const { week, seasonType, loading: weekLoading, error, retry } = useCurrentWeek();
  const [view, setView] = useState("All");
  const [sel, setSel] = useState(null);

  const lastWeek = lastCompletedWeek(week, seasonType);
  const data = useMemo(
    () => computePositionTrends({ lineups, players, scoresByPlayer, lastWeek, myTeamId }),
    [lineups, players, scoresByPlayer, lastWeek, myTeamId]
  );

  if (error) return <LoadError message="Couldn't load the current NFL week." onRetry={retry} />;
  if (loading || weekLoading) return <Loading />;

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
    <div style={{ maxWidth: 480, textAlign: "left" }}>
      <h2 style={{ fontSize: 20, margin: 0, fontWeight: 600 }}>League Stats</h2>
      <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "2px 0 14px" }}>
        {lastWeek >= 1 ? `Completed weeks through Week ${lastWeek}` : "No completed weeks yet"}
      </p>

      <h3 style={{ fontSize: 15, margin: 0, fontWeight: 600 }}>Points per start by position</h3>
      <p style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: "2px 0 0" }}>
        3-week rolling average{all ? ", all teams" : ""}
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
