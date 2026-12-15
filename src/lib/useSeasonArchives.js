import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "./firebase";

// Finished seasons, saved by the season archive workflow. Each document is a
// small summary (champion, final standings, weekly rankings); the big raw
// backup lives in a subcollection that the app never reads.
// Fetched at most once every 30 minutes and shared by every screen. If the
// read fails (for example the Firestore rule isn't published yet) the app
// simply behaves as if there are no archives.
const CACHE_MS = 30 * 60 * 1000;
let cache = null; // { list, at }
let inflight = null;
const listeners = new Set();

function load() {
  if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache.list);
  if (!inflight) {
    inflight = getDocs(collection(db, "seasonArchives"))
      .then((snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((a) => a.champion && Array.isArray(a.standings))
          .sort((a, b) => String(b.season).localeCompare(String(a.season)));
        cache = { list, at: Date.now() };
        return list;
      })
      .catch(() => {
        cache = { list: cache ? cache.list : [], at: Date.now() - CACHE_MS + 60 * 1000 };
        return cache.list;
      })
      .finally(() => {
        inflight = null;
        listeners.forEach((fn) => fn());
      });
  }
  return inflight;
}

export function useSeasonArchives() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    load();
    return () => listeners.delete(fn);
  }, []);
  return cache ? cache.list : [];
}
