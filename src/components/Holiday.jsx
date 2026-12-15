import { useEffect, useState } from "react";
import { isChristmasWeek, prefersReducedMotion } from "../lib/holiday";
import { Snow } from "./Snow";
import { SantaFlight } from "./SantaFlight";

// Christmas week extras (Dec 20 to 26, Eastern time): light snow behind the
// app and one Santa flyover per phone. Nothing is created outside that week,
// and phones set to Reduce Motion get neither. (The Santa hat on the logo is
// handled in Logo.jsx.)
export function Holiday() {
  const [on] = useState(() => isChristmasWeek() && !prefersReducedMotion());
  useEffect(() => {
    if (!on) return undefined;
    document.documentElement.classList.add("xmas");
    return () => document.documentElement.classList.remove("xmas");
  }, [on]);
  if (!on) return null;
  return (
    <>
      <Snow />
      <SantaFlight />
    </>
  );
}
