import { useEffect, useState } from "react";
import { easternDate } from "../lib/holiday";

const KEY = "oad-santa-seen";

function seenThisYear() {
  try {
    return localStorage.getItem(KEY) === String(easternDate().year);
  } catch {
    return true; // can't remember it, so don't risk showing it every visit
  }
}

function markSeen() {
  try {
    localStorage.setItem(KEY, String(easternDate().year));
  } catch {
    /* nothing to do */
  }
}

function Deer({ x, y, nose, flip }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <line className={`deer-leg ${flip ? "deer-leg-b" : "deer-leg-a"}`} x1="-8" y1="6" x2="-12" y2="22" stroke="#6b3f17" strokeWidth="3" strokeLinecap="round" />
      <line className={`deer-leg ${flip ? "deer-leg-a" : "deer-leg-b"}`} x1="6" y1="6" x2="10" y2="22" stroke="#6b3f17" strokeWidth="3" strokeLinecap="round" />
      <line className={`deer-leg ${flip ? "deer-leg-b" : "deer-leg-a"}`} x1="-4" y1="6" x2="-2" y2="22" stroke="#8b5a2b" strokeWidth="3" strokeLinecap="round" />
      <line className={`deer-leg ${flip ? "deer-leg-a" : "deer-leg-b"}`} x1="10" y1="6" x2="16" y2="22" stroke="#8b5a2b" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="0" cy="0" rx="16" ry="9" fill="#8b5a2b" />
      <path d="M10 -4 L20 -16" stroke="#8b5a2b" strokeWidth="6" strokeLinecap="round" />
      <ellipse cx="22" cy="-17" rx="8" ry="5.5" fill="#8b5a2b" />
      <path d="M20 -22 L16 -34 M18 -28 L24 -32 M24 -22 L28 -34 M26 -29 L32 -31" stroke="#d9b26b" strokeWidth="2" strokeLinecap="round" fill="none" />
      <circle cx="29" cy="-16" r={nose ? 3.2 : 1.6} fill={nose ? "#e32b2b" : "#3a2410"} />
    </g>
  );
}

// Santa and his sleigh cross the screen once per phone during Christmas week.
// Mounted above the whole app, so the trip finishes even if the app loads (or
// changes screens) while he is flying. He never blocks taps.
export function SantaFlight() {
  const [fly, setFly] = useState(() => !seenThisYear());

  useEffect(() => {
    if (fly) markSeen();
  }, [fly]);

  if (!fly) return null;
  return (
    <div className="santa-lane" aria-hidden="true">
      <div className="santa-bob" onAnimationEnd={() => {}}>
        <div className="santa-fly" onAnimationEnd={() => setFly(false)}>
          <svg width="260" height="120" viewBox="0 0 200 92" style={{ overflow: "visible", display: "block" }}>
            <Deer x={166} y={36} nose />
            <Deer x={120} y={40} flip />
            <line x1="84" y1="44" x2="118" y2="40" stroke="#444" strokeWidth="1.5" />
            <line x1="140" y1="38" x2="150" y2="36" stroke="#444" strokeWidth="1.5" />
            <path d="M70 72 L6 72 Q-4 72 -2 62" stroke="#c9a227" strokeWidth="3.5" fill="none" strokeLinecap="round" />
            <path d="M2 40 Q2 62 22 64 L62 64 Q80 62 84 38 L72 42 Q66 52 56 52 L20 52 Q12 50 10 36 Z" fill="#c0392b" />
            <path d="M8 66 L78 66" stroke="#c9a227" strokeWidth="2.5" />
            <circle cx="22" cy="40" r="12" fill="#7a5230" />
            <path d="M16 30 L28 30" stroke="#d9b26b" strokeWidth="2" />
            <ellipse cx="46" cy="40" rx="11" ry="13" fill="#d62828" />
            <circle cx="46" cy="22" r="7" fill="#f2c9a0" />
            <ellipse cx="47" cy="28" rx="6.5" ry="5.5" fill="#fff" />
            <path d="M38 19 C40 4 52 2 60 10 C56 12 56 16 54 19 Z" fill="#d62828" />
            <rect x="38" y="16" width="17" height="5" rx="2.5" fill="#fff" />
            <circle cx="61" cy="10" r="3.5" fill="#fff" />
            <path d="M52 34 L70 42" stroke="#d62828" strokeWidth="5" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    </div>
  );
}
