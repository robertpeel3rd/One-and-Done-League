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
      r: 2.6 + Math.random() * 2.4,
      a: 6 + Math.random() * 10,
      p: Math.random() * 6,
    }));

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
        const y = ((f.y * h + f.v * t) % (h + 20)) - 10;
        const x = f.x * w + f.a * Math.sin(t * 0.9 + f.p);
        ctx.beginPath();
        ctx.arc(x, y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        if (!dark.matches) {
          // On the light page a plain white flake would vanish, so it gets a
          // soft blue outline. On the dark page it is simply white.
          ctx.strokeStyle = "#6fa6dc";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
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
