import { useEffect, useMemo, useRef, useState } from "react";
import { useSeasonArchives } from "../lib/useSeasonArchives";
import { useCurrentWeek } from "../lib/useCurrentWeek";
import { useOwnerFirstNames } from "../lib/useOwnerFirstNames";
import { useLeagueData } from "../lib/leagueDataContext";
import { latestArchive, championOf, bannerActive, titleCount } from "../lib/champions";
import { buildShareImage, shareImage } from "../lib/shareCard";
import { prefersReducedMotion } from "../lib/holiday";
import { Icon } from "./Icon";

const PIECE_COLORS = ["#e24b4a", "#f2c200", "#1a62ad", "#2e9e5b", "#d6579b", "#f7861b"];

// Deterministic spread (no random numbers needed): index -> 0..1.
const frac = (i, k) => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 44 }, (_, i) => ({
        left: `${(frac(i, 1) * 100).toFixed(1)}%`,
        delay: `${(frac(i, 2) * 1.6).toFixed(2)}s`,
        dur: `${(2.6 + frac(i, 3) * 1.6).toFixed(2)}s`,
        color: PIECE_COLORS[i % PIECE_COLORS.length],
        w: 6 + Math.floor(frac(i, 4) * 6),
        h: 8 + Math.floor(frac(i, 5) * 8),
        drift: `${Math.round((frac(i, 6) - 0.5) * 120)}px`,
        spin: `${Math.round(240 + frac(i, 7) * 480)}deg`,
      })),
    []
  );
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{
            left: p.left,
            width: p.w,
            height: p.h,
            background: p.color,
            animationDelay: p.delay,
            animationDuration: p.dur,
            "--drift": p.drift,
            "--spin": p.spin,
          }}
        />
      ))}
    </div>
  );
}

// Shown once per phone per season when the season is final. The only way out
// is a button: tapping outside does nothing and Escape does not close it.
export function ChampionPopup({ myUid, myTeamId }) {
  const archives = useSeasonArchives();
  const { season, seasonType, loading } = useCurrentWeek();
  const ownerNames = useOwnerFirstNames();
  const { season: leagueSeasonNow } = useLeagueData();
  const latest = latestArchive(archives);
  const champ = championOf(latest);
  const key = latest && champ ? `oad-champion-${latest.season}-${champ.teamId}` : null;
  const [closed, setClosed] = useState(false);
  const btnRef = useRef(null);

  const seen = useMemo(() => {
    if (!key) return true;
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  }, [key]);

  const open = Boolean(key) && !seen && !closed && !loading && latest.season === leagueSeasonNow && bannerActive(latest, season, seasonType);

  useEffect(() => {
    if (open && btnRef.current) btnRef.current.focus();
  }, [open]);

  if (!open) return null;

  const mine = (champ.ownerUid && champ.ownerUid === myUid) || champ.teamId === myTeamId;
  const owner = champ.ownerName || ownerNames[champ.ownerUid] || "";

  function close() {
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* nothing to do */
    }
    setClosed(true);
  }

  async function share() {
    try {
      const blob = await buildShareImage({
        title: "Final Standings",
        subtitle: `Final ${latest.season} League Points`,
        banner: { label: `${latest.season} CHAMPION`, name: champ.name },
        rows: latest.standings.map((r, i) => ({
          rank: i + 1,
          name: r.name,
          owner: r.ownerName || "",
          value: r.leaguePoints,
          trophies: r.teamId === champ.teamId ? Math.max(1, titleCount(archives, champ.ownerUid)) : 0,
        })),
        kind: "points",
        host: window.location.host,
        when: String(latest.season),
      });
      await shareImage(blob, `one-and-done-${latest.season}-champion.png`, `${latest.season} Champion`);
    } catch {
      /* the person cancelled, or sharing isn't available */
    }
  }

  return (
    <div className="champ-overlay" role="dialog" aria-modal="true" aria-labelledby="champ-title">
      {!prefersReducedMotion() && <Confetti />}
      <div className="champ-card">
        <Icon name="trophy" style={{ fontSize: 56, color: "#b7791f" }} />
        <div className="champ-kicker">ONE AND DONE LEAGUE</div>
        <h2 id="champ-title" className="champ-title">
          {mine ? `You won the ${latest.season} championship!` : `${latest.season} Champion`}
        </h2>
        <p className="champ-sub">
          {mine
            ? `Congratulations${owner ? `, ${owner}` : ""}. Your name goes in the league history.`
            : `Congratulations to the ${latest.season} champion`}
        </p>
        <div className="champ-name">{champ.name}</div>
        {!mine && owner && <div className="champ-owner">{owner}</div>}
        <div className="champ-points">{champ.leaguePoints} League Points · Final</div>
        <div className="champ-buttons">
          <button className="btn-compact champ-share" onClick={share}>
            Share image
          </button>
          <button ref={btnRef} className="btn-compact champ-continue" onClick={close}>
            Continue to league
          </button>
        </div>
      </div>
    </div>
  );
}
