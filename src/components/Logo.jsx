import { useEffect, useRef, useState } from "react";
import { useBusy } from "../lib/busy";
import { isChristmasWeek, prefersReducedMotion } from "../lib/holiday";

const TURN_SECONDS = 0.7; // one full spin
const FULL = Math.PI * 2;

// The football spins around its long axis: the laces slide around the ball
// and out of view, then come back, while the ball's outline never changes.
// phi = 0 is the normal resting logo (laces facing front).
function Ball({ phi }) {
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const lacesOpacity = Math.max(0, Math.min(1, (cos - 0.05) / 0.25));
  const spine = [];
  for (let u = -16; u <= 16; u += 2) {
    const rho = 15 * Math.sqrt(1 - (u / 24) * (u / 24));
    spine.push(`${40 + u},${(40 + rho * sin).toFixed(2)}`);
  }
  const stitchHalf = 5 * cos + 0.01;
  return (
    <g transform="rotate(-20 40 40)">
      <ellipse cx="40" cy="40" rx="24" ry="15" fill="none" stroke="var(--text-accent)" strokeWidth="2.5" />
      {lacesOpacity > 0 && (
        <g opacity={lacesOpacity.toFixed(2)} stroke="var(--text-accent)" strokeWidth="2" strokeLinecap="round">
          <polyline points={spine.join(" ")} fill="none" />
          {[-9, 0, 9].map((u) => {
            const rho = 15 * Math.sqrt(1 - (u / 24) * (u / 24));
            const yc = 40 + rho * sin;
            return <line key={u} x1={40 + u} x2={40 + u} y1={yc - stitchHalf} y2={yc + stitchHalf} />;
          })}
        </g>
      )}
    </g>
  );
}

// Santa hat on the upper left of the badge (Christmas week only).
function SantaHat() {
  return (
    <g transform="translate(20 9) rotate(-38)">
      <path d="M-17 2 C-14 -22 4 -36 20 -34 C14 -30 18 -14 18 2 Z" fill="#d62828" />
      <path d="M20 -34 C28 -30 30 -22 27 -16" stroke="#d62828" strokeWidth="7" fill="none" strokeLinecap="round" />
      <circle cx="28" cy="-14" r="5.5" fill="#fff" stroke="#e5e5e5" />
      <rect x="-20" y="-3" width="42" height="10" rx="5" fill="#fff" stroke="#e5e5e5" />
    </g>
  );
}

export function Logo() {
  const busy = useBusy();
  const [phi, setPhi] = useState(0);
  const [hat] = useState(() => isChristmasWeek());
  const [reduced] = useState(() => prefersReducedMotion());
  const busyRef = useRef(busy);
  const angleRef = useRef(0);
  const runningRef = useRef(false);
  const rafRef = useRef(0);

  useEffect(() => {
    busyRef.current = busy;
    if (!busy || reduced || runningRef.current) return;
    runningRef.current = true;
    let prev = 0;
    function step(ts) {
      if (!prev) prev = ts;
      const dt = Math.min(0.1, (ts - prev) / 1000);
      prev = ts;
      angleRef.current += (dt / TURN_SECONDS) * FULL;
      if (angleRef.current >= FULL) {
        // A turn always finishes before the ball rests, so the laces never
        // freeze half way around.
        angleRef.current -= FULL;
        if (!busyRef.current) {
          angleRef.current = 0;
          runningRef.current = false;
          setPhi(0);
          return;
        }
      }
      setPhi(angleRef.current);
      rafRef.current = requestAnimationFrame(step);
    }
    rafRef.current = requestAnimationFrame(step);
  }, [busy, reduced]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      runningRef.current = false;
    },
    []
  );

  return (
    <div className="app-logo" style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: "0.5rem", marginTop: hat ? 12 : 0 }}>
      <svg width="64" height="64" viewBox="0 0 80 80" style={{ overflow: "visible" }}>
        <circle cx="40" cy="40" r="37" fill="var(--bg-accent)" stroke="var(--text-accent)" strokeWidth="2" />
        <Ball phi={phi} />
        {hat && <SantaHat />}
      </svg>
      <div className="logo-text" style={{ textAlign: "center", marginTop: 2 }}>
        <div style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.2 }}>One &amp; Done</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 2 }}>
          <div style={{ width: 24, height: 2, background: "var(--text-accent)" }} />
          <span style={{ fontSize: 13, color: "var(--text-accent)", letterSpacing: 1 }}>LEAGUE</span>
          <div style={{ width: 24, height: 2, background: "var(--text-accent)" }} />
        </div>
      </div>
    </div>
  );
}
