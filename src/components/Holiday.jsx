import { useEffect, useState } from "react";
import { isChristmasWeek, prefersReducedMotion } from "../lib/holiday";
import { Snow } from "./Snow";
import { SantaFlight } from "./SantaFlight";

// Christmas week extras (Dec 20 to 26, Eastern time): light snow behind the
// app and one Santa flyover per phone. Nothing is created outside that week,
// and phones set to Reduce Motion get neither. (The Santa hat on the logo is
// handled in Logo.jsx.)
// The snow canvas sits behind the whole app, so text on a see-through box
// would show flakes behind it. This marks every element that holds text (and
// has no colored box behind it already) with class "xs", which App.css fills
// with the page color. Only the text gets a backing, so flakes still fall
// through the gaps between blocks. It re-checks whenever the page changes.
function keepTextOffTheSnow() {
  const root = document.getElementById("root");
  if (!root || typeof MutationObserver === "undefined") return () => {};
  const isSolid = (el) => {
    const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) return false;
    const p = m[1].split(",").map(parseFloat);
    return p.length < 4 || p[3] >= 0.95;
  };
  let queued = 0;
  function tag() {
    queued = 0;
    const col = root.querySelector(".app-col");
    if (!col) return;
    const walker = document.createTreeWalker(col, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !n.nodeValue.trim()) continue;
      seen.add(el);
      if (el.closest(".app-logo")) continue;
      let covered = false;
      for (let a = el; a && a !== col; a = a.parentElement) {
        if (isSolid(a)) {
          covered = true;
          break;
        }
      }
      if (!covered) el.classList.add("xs");
    }
  }
  function queue() {
    if (!queued) queued = requestAnimationFrame(tag);
  }
  queue();
  const obs = new MutationObserver(queue);
  obs.observe(root, { childList: true, subtree: true, characterData: true });
  return () => {
    obs.disconnect();
    cancelAnimationFrame(queued);
  };
}

export function Holiday() {
  const [on] = useState(() => isChristmasWeek() && !prefersReducedMotion());
  useEffect(() => {
    if (!on) return undefined;
    document.documentElement.classList.add("xmas");
    const stopTagging = keepTextOffTheSnow();
    return () => {
      stopTagging();
      document.documentElement.classList.remove("xmas");
    };
  }, [on]);
  if (!on) return null;
  return (
    <>
      <Snow />
      <SantaFlight />
    </>
  );
}
