// Christmas week is Dec 20 to Dec 26, by Eastern time (the league's time),
// no matter where the phone is.
const EASTERN = "America/New_York";

export function easternDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: EASTERN,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

export function isChristmasWeek(date = new Date()) {
  const { month, day } = easternDate(date);
  return month === 12 && day >= 20 && day <= 26;
}

export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}
