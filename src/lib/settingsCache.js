// The league settings document is tiny but would otherwise be re-read on
// every 30-second refresh during games. Cache it for 10 minutes; anything that
// changes settings calls invalidateSettings() so the change shows at once.
import { doc, getDoc } from "firebase/firestore";
import { db } from "./firebase";

const TTL_MS = 10 * 60 * 1000;
let cache = null; // { settings, at }

export async function getSettingsCached() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.settings;
  const snap = await getDoc(doc(db, "leagueSettings", "main"));
  cache = { settings: snap.exists() ? snap.data() : null, at: Date.now() };
  return cache.settings;
}

export function invalidateSettings() {
  cache = null;
}
