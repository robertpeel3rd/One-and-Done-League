import { Icon } from "./Icon";
import { championOf } from "../lib/champions";

// Gold trophy(s) beside a team name: one per title up to 3, then a single
// trophy with x4, x5...
export function Trophies({ count, size = 14 }) {
  if (!count) return null;
  const icons = count > 3 ? 1 : count;
  return (
    <span className="trophies" role="img" aria-label={`${count} title${count === 1 ? "" : "s"}`}>
      {Array.from({ length: icons }, (_, i) => (
        <Icon key={i} name="trophy" style={{ fontSize: size }} />
      ))}
      {count > 3 && <span className="trophies-count">×{count}</span>}
    </span>
  );
}

// Bold gold banner for a finished season (Standings and League History).
export function ChampionBanner({ archive }) {
  const c = championOf(archive);
  if (!c) return null;
  const detail = [c.ownerName, `${c.leaguePoints} League Points`].filter(Boolean).join(" · ");
  return (
    <div className="champ-banner">
      <Icon name="trophy" style={{ fontSize: 34, flexShrink: 0 }} />
      <div style={{ minWidth: 0, textAlign: "left" }}>
        <div className="champ-banner-label">{archive.season} CHAMPION</div>
        <div className="champ-banner-name">{c.name}</div>
        <div className="champ-banner-detail">{detail}</div>
      </div>
    </div>
  );
}
