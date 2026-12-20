import { useEffect, useRef } from "react";

const FLAKES = 20;

// Very light snow on a canvas that sits BEHIND the whole app (z-index -1),
// so it only shows on the plain page background, never over text, charts or
// score rows. It ignores taps.
export function Snow() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    let w = 0;
    let h = 0;
    let raf = 0;
    let prev = 0;
    let t = 0;
    const flakes = Array.from({ length: FLAKES }, () => ({
      x: Math.random(),
      y: Math.random(),
      v: 18 + Math.random() * 22,
      r: 6 + Math.random() * 4,
      a: 6 + Math.random() * 10,
      p: Math.random() * 6,
      rot: Math.random() * Math.PI,
      spin: (0.25 + Math.random() * 0.35) * (Math.random() < 0.5 ? -1 : 1),
    }));

    // A six-armed flake with one V-shaped branch on each arm, drawn as thin
    // lines: blue on the light page (white would vanish), white on dark.
    function drawFlake(x, y, r, angle, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.1, r / 6);
      ctx.lineCap = "round";
      const b = r * 0.32;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const sin = Math.sin(a), cos = Math.cos(a);
        const pt = (px, py) => [px * cos - py * sin, px * sin + py * cos];
        const [ex, ey] = pt(0, -r);
        const [mx, my] = pt(0, -r * 0.5);
        const [lx, ly] = pt(-b * 0.8, -r * 0.5 - b * 0.6);
        const [rx, ry] = pt(b * 0.8, -r * 0.5 - b * 0.6);
        ctx.moveTo(0, 0);
        ctx.lineTo(ex, ey);
        ctx.moveTo(mx, my);
        ctx.lineTo(lx, ly);
        ctx.moveTo(mx, my);
        ctx.lineTo(rx, ry);
      }
      ctx.stroke();
      ctx.restore();
    }

    function resize() {
      const dpr = window.devicePixelRatio || 1;
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    function frame(ts) {
      if (!prev) prev = ts;
      t += Math.min(0.1, (ts - prev) / 1000);
      prev = ts;
      ctx.clearRect(0, 0, w, h);
      flakes.forEach((f) => {
        const y = ((f.y * h + f.v * t) % (h + 30)) - 15;
        const x = f.x * w + f.a * Math.sin(t * 0.9 + f.p);
        drawFlake(x, y, f.r, f.rot + f.spin * t, dark.matches ? "#ffffff" : "#6fa6dc");
      });
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: "fixed", left: 0, top: 0, width: "100vw", height: "100vh", zIndex: -1, pointerEvents: "none" }}
    />
  );
}
