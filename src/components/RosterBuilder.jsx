import { useEffect, useMemo, useRef, useState } from "react";
import { Loading } from "./Loading";
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  setDoc,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { LoadError } from "./LoadError";
import { useCurrentWeek } from "../lib/useCurrentWeek";
import { useLeagueData } from "../lib/leagueDataContext";
import { docSeason } from "../lib/season";
import { useSeasonArchives } from "../lib/useSeasonArchives";
import { InjuryDot, InjuryText } from "./Injury";
import { FitText } from "./FitText";
import { getInjuryInfo, isRuledOut } from "../lib/injury";
import { isOnBye } from "../lib/bye";
import { UsedPill } from "./Pills";
import { Icon } from "./Icon";

const SLOTS = ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DST"];
const FLEX_ELIGIBLE = ["RB", "WR", "TE"];
const SAVE_DEBOUNCE_MS = 1000;
const SAVED_DISPLAY_MS = 3000;

const SORT_OPTIONS = [
  { key: "az", label: "A-Z" },
  { key: "projected", label: "Projected Points" },
  { key: "season", label: "Season Total" },
];

// Exact styling for each global save-status-bar state, per the mocked and
// approved design (see future-improvements.md). "saved" is deliberately
// exaggerated — bigger, bold, solid background — and deliberately uses
// fixed colors rather than the theme's pale success tokens, since a SOLID
// attention-grabbing background needs light text regardless of light/dark
// mode (unlike the pale tinted backgrounds used everywhere else, which
// correctly invert with the theme).
const STATUS_BAR_CONFIG = {
  idle: {
    icon: "✓",
    text: "All changes saved",
    background: "var(--bg-success)",
    color: "var(--text-success)",
    fontSize: 13,
    fontWeight: 500,
    iconSize: 14,
    padding: "8px 12px",
    boxShadow: "none",
    opacity: 1,
  },
  pending: {
    icon: "✓",
    text: "All changes saved",
    background: "var(--bg-success)",
    color: "var(--text-success)",
    fontSize: 13,
    fontWeight: 500,
    iconSize: 14,
    padding: "8px 12px",
    boxShadow: "none",
    opacity: 0.5,
  },
  saving: {
    icon: "●",
    text: "Saving...",
    background: "var(--bg-success)",
    color: "var(--text-success)",
    fontSize: 13,
    fontWeight: 600,
    iconSize: 10,
    padding: "8px 12px",
    boxShadow: "none",
    opacity: 1,
  },
  saved: {
    icon: "✓",
    text: "Saved!",
    background: "#1e7d42",
    color: "#ffffff",
    fontSize: 15,
    fontWeight: 700,
    iconSize: 17,
    padding: "12px 14px",
    boxShadow: "0 2px 8px rgba(30,125,66,0.35)",
    opacity: 1,
  },
  error: {
    icon: "⚠",
    text: "Not Saved",
    background: "var(--bg-danger)",
    color: "var(--text-danger)",
    fontSize: 13,
    fontWeight: 600,
    iconSize: 14,
    padding: "8px 12px",
    boxShadow: "none",
    opacity: 1,
  },
};

function SaveStatusBar({ status }) {
  const cfg = STATUS_BAR_CONFIG[status] || STATUS_BAR_CONFIG.idle;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        marginBottom: 8,
        borderRadius: "var(--radius)",
        transition: "all 0.3s ease",
        background: cfg.background,
        color: cfg.color,
        fontSize: cfg.fontSize,
        fontWeight: cfg.fontWeight,
        padding: cfg.padding,
        boxShadow: cfg.boxShadow,
        opacity: cfg.opacity,
      }}
    >
      <span style={{ fontSize: cfg.iconSize }}>{cfg.icon}</span> {cfg.text}
    </div>
  );
}

function lastName(fullName = "") {
  const parts = fullName.trim().split(" ");
  return parts[parts.length - 1] || fullName;
}

function lineupDocId(teamId, week) {
  return `${teamId}_${week}`;
}

function isGameStarted(kickoffTime) {
  if (!kickoffTime) return false;
  return Date.now() >= new Date(kickoffTime).getTime();
}

// Compact kickoff display: always includes the day, drops "ET" and spells
// out AM/PM as a lowercase a/p instead (e.g. "Sun 1:00p", "Thu 8:35p").
function formatKickoffCompact(kickoffTime) {
  if (!kickoffTime) return null;
  const formatted = new Date(kickoffTime).toLocaleString("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return formatted.replace(",", "").replace(" AM", "a").replace(" PM", "p");
}

function seasonTotalFor(player) {
  if (!player.weeklyPoints) return 0;
  return Object.values(player.weeklyPoints).reduce(
    (sum, v) => sum + (Number(v) || 0),
    0
  );
}

function sortPickerPool(pool, sortMode) {
  if (sortMode === "projected") {
    return [...pool].sort((a, b) => {
      // Out / IR players sink to the bottom: Sleeper keeps projecting
      // points for them, which would otherwise rank them near the top.
      const aOut = isRuledOut(a.injuryStatus);
      const bOut = isRuledOut(b.injuryStatus);
      if (aOut !== bOut) return aOut ? 1 : -1;
      const aHas = typeof a.projectedPoints === "number";
      const bHas = typeof b.projectedPoints === "number";
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (aHas && bHas && b.projectedPoints !== a.projectedPoints) {
        return b.projectedPoints - a.projectedPoints;
      }
      return lastName(a.name).localeCompare(lastName(b.name));
    });
  }
  if (sortMode === "season") {
    return [...pool].sort((a, b) => {
      const aTotal = seasonTotalFor(a);
      const bTotal = seasonTotalFor(b);
      const aHas = aTotal > 0;
      const bHas = bTotal > 0;
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (aHas && bHas && bTotal !== aTotal) return bTotal - aTotal;
      return lastName(a.name).localeCompare(lastName(b.name));
    });
  }
  return [...pool].sort((a, b) =>
    lastName(a.name).localeCompare(lastName(b.name))
  );
}

// Small lock glyph matching the app header logo's blue accent styling
// (a real line-drawn icon, not an emoji). Appears only on locked slots.
function LockIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--text-accent)"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export function RosterBuilder({ team }) {
  const { week: currentWeek, loading: weekLoading, error: weekError, retry: retryWeek } = useCurrentWeek();
  const [selectedWeek, setSelectedWeek] = useState(null);
  const [allLineups, setAllLineups] = useState([]);
  const [localSlots, setLocalSlots] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [pickerSlot, setPickerSlot] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortMode, setSortMode] = useState("az");

  // Global save status now — one value for the whole lineup, shown in the
  // status bar above the list, rather than tracked per-row. States:
  // "idle" | "pending" | "saving" | "saved" | "error".
  const [saveStatus, setSaveStatus] = useState("idle");
  const [wobbleKeys, setWobbleKeys] = useState({});

  // Refs so the debounced save (a setTimeout callback) always reads the
  // latest local edits, never a stale closure snapshot.
  const localSlotsRef = useRef(localSlots);
  const pendingChangesRef = useRef(new Set());
  const debounceTimerRef = useRef(null);
  const saveTokenRef = useRef(0);

  useEffect(() => {
    localSlotsRef.current = localSlots;
  }, [localSlots]);

  useEffect(() => {
    if (currentWeek && selectedWeek === null) {
      setSelectedWeek(currentWeek);
    }
  }, [currentWeek, selectedWeek]);

  const archives = useSeasonArchives();
  const { players: basePlayers, scoresByPlayer, season, loading: leagueLoading, refresh: refreshLeagueData } = useLeagueData();
  const players = useMemo(
    () =>
      basePlayers.map((p) => {
        const ls = scoresByPlayer[p.id];
        // Only trust a projection that was written for THIS week; an older
        // one (from a previous week's sync) would be misleading.
        const projection = ls?.projectedWeek === currentWeek ? ls.projectedPoints : undefined;
        return { ...p, projectedPoints: projection, weeklyPoints: ls?.weeklyPoints };
      }),
    [basePlayers, scoresByPlayer, currentWeek]
  );

  useEffect(() => {
    async function loadLineups() {
      setLoading(true);
      setLoadError(false);
      try {
        const q = query(collection(db, "lineups"), where("teamId", "==", team.id));
        const snap = await getDocs(q);
        setAllLineups(snap.docs.map((d) => d.data()).filter((l) => docSeason(l) === season));
      } catch (err) {
        console.error("Failed to load lineups:", err);
        setLoadError(true);
      }
      setLoading(false);
    }
    loadLineups();
  }, [team.id, loadAttempt, season]);

  useEffect(() => {
    if (selectedWeek === null) return;
    const savedLineup = allLineups.find((l) => l.week === selectedWeek);
    setLocalSlots(savedLineup?.slots || {});
    setSaveStatus("idle");
  }, [selectedWeek, allLineups]);

    // Between the archive and the commissioner starting the next season,
  // lineups are frozen so nothing can be saved into the finished season.
  const seasonDone = archives.some((a) => a.season === season);
  const isReadOnly = seasonDone || selectedWeek !== currentWeek;

  // Map of playerId -> the week this team used that player (powers the
  // "USED WK X" pill in the picker). Players in other slots of the week
  // being edited map to selectedWeek.
  const usedWeekByPlayer = useMemo(() => {
    const used = new Map();
    allLineups.forEach((l) => {
      if (l.week === selectedWeek) return;
      Object.values(l.slots || {}).forEach((pid) => pid && used.set(pid, l.week));
    });
    Object.values(localSlots).forEach((pid) => pid && used.set(pid, selectedWeek));
    return used;
  }, [allLineups, localSlots, selectedWeek]);

  function isLockedIn(slotIndex) {
    const pid = localSlots[slotIndex];
    if (!pid) return false;
    const player = players.find((p) => p.id === pid);
    return player && isGameStarted(player.kickoffTime);
  }

  function openPicker(slotIndex) {
    setPickerSlot(slotIndex);
    setSearchTerm("");
    setSortMode("az");
  }

  function closePicker() {
    setPickerSlot(null);
    setSearchTerm("");
  }

  function triggerWobble(slotIndex) {
    setWobbleKeys((prev) => ({ ...prev, [slotIndex]: (prev[slotIndex] || 0) + 1 }));
  }

  // Performs the actual Firestore write for a specific week/slots snapshot.
  // Real await + try/catch, UI only ever reflects a confirmed successful
  // write — never an optimistic assumption. This preserves the exact
  // pattern required by the historical "picks silently didn't save" bug
  // fix; see future-improvements.md for the full writeup if this is ever
  // touched again.
  async function performSave(weekToSave, slotsToSave) {
    const myToken = ++saveTokenRef.current;
    setSaveStatus("saving");
    try {
      const ref = doc(db, "lineups", lineupDocId(team.id, weekToSave));
      await setDoc(ref, { teamId: team.id, week: weekToSave, season, slots: slotsToSave });
      setAllLineups((prev) => {
        const existingIdx = prev.findIndex((l) => l.week === weekToSave);
        const updated = { teamId: team.id, week: weekToSave, season, slots: slotsToSave };
        if (existingIdx === -1) return [...prev, updated];
        const next = [...prev];
        next[existingIdx] = updated;
        return next;
      });
      // Refresh the shared league data so Weekly/Detailed Scoring and
      // Standings pick up this lineup right away (not up to a minute later).
      refreshLeagueData();
      if (saveTokenRef.current === myToken) {
        setSaveStatus("saved");
        setTimeout(() => {
          if (saveTokenRef.current === myToken) {
            setSaveStatus("idle");
          }
        }, SAVED_DISPLAY_MS);
      }
    } catch (err) {
      console.error("Lineup save failed:", err);
      if (saveTokenRef.current === myToken) {
        setSaveStatus("error");
      }
      // No manual retry — the next edit (to any slot) schedules a fresh
      // save of the entire current localSlots, which naturally retries
      // whatever failed here too.
    }
  }

  // Debounces ~1s after the last change in a burst before actually saving,
  // so picking several players quickly doesn't fire several separate
  // writes. Shows "pending" the instant a change is made (dimmed idle
  // look, not an alarming red "Not Saved") so there's never a silent gap
  // with zero feedback between an edit and the debounce firing.
  function scheduleSave(slotIndex) {
    pendingChangesRef.current.add(slotIndex);
    setSaveStatus("pending");
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const weekAtEditTime = selectedWeek;
    debounceTimerRef.current = setTimeout(() => {
      pendingChangesRef.current = new Set();
      debounceTimerRef.current = null;
      performSave(weekAtEditTime, localSlotsRef.current);
    }, SAVE_DEBOUNCE_MS);
  }

  // Immediately flushes any pending debounced save rather than letting it
  // fire later against a since-overwritten localSlots ref. Called right
  // before switching weeks, since the week-switch effect above resets
  // localSlots to the newly-selected week's saved data — without this
  // flush, a still-pending save could end up writing the WRONG week's data
  // to the OLD week's document once the debounce timer eventually fired.
  function flushPendingSave() {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (pendingChangesRef.current.size > 0) {
      pendingChangesRef.current = new Set();
      performSave(selectedWeek, localSlotsRef.current);
    }
  }

  function confirmPick(playerId) {
    if (pickerSlot === null || !playerId) return;
    const slotIndex = pickerSlot;
    setLocalSlots((prev) => ({ ...prev, [slotIndex]: playerId }));
    scheduleSave(slotIndex);
    closePicker();
  }

  function clearSlot(slotIndex) {
    if (isLockedIn(slotIndex)) return;
    setLocalSlots((prev) => {
      const next = { ...prev };
      delete next[slotIndex];
      return next;
    });
    scheduleSave(slotIndex);
  }

  const pickerPool = useMemo(() => {
    if (pickerSlot === null) return [];
    const pos = SLOTS[pickerSlot];
    const term = searchTerm.trim().toLowerCase();
    const filtered = players
      .filter((p) => p.active !== false)
      .filter((p) => (pos === "FLEX" ? FLEX_ELIGIBLE.includes(p.pos) : p.pos === pos))
      .filter((p) => !term || (p.name || "").toLowerCase().includes(term))
      .map((p) => {
        const usedElsewhereThisWeek = Object.entries(localSlots).some(
          ([idx, pid]) => pid === p.id && Number(idx) !== pickerSlot
        );
        const usedInPastWeek = usedWeekByPlayer.has(p.id) && localSlots[pickerSlot] !== p.id;
        const gameStarted = isGameStarted(p.kickoffTime);
        const locked = usedElsewhereThisWeek || usedInPastWeek || gameStarted;
        // Only "already used" gets a pill; a game-started lock is
        // deliberately left unlabeled.
        const usedWeek = usedElsewhereThisWeek || usedInPastWeek ? usedWeekByPlayer.get(p.id) : null;
        return { ...p, locked, gameStarted, usedWeek };
      });
    return sortPickerPool(filtered, sortMode);
  }, [pickerSlot, players, searchTerm, localSlots, usedWeekByPlayer, sortMode]);

  if (weekError) return <LoadError message="Couldn't load the current NFL week. Check your connection and try again." onRetry={retryWeek} />;

  if (loadError) return <LoadError message="Couldn't load your lineup. Check your connection and try again." onRetry={() => setLoadAttempt((n) => n + 1)} />;

  if (weekLoading || loading || leagueLoading || selectedWeek === null) return <Loading>Loading your lineup...</Loading>;

  // Players in this lineup who are Out/IR and whose game hasn't started yet
  // (once it starts the pick is locked, so the warning disappears).
  const outWarnings = Object.values(localSlots)
    .map((pid) => players.find((p) => p.id === pid))
    .filter((p) => p && isRuledOut(p.injuryStatus) && !isGameStarted(p.kickoffTime))
    .map((p) => ({ id: p.id, name: p.name }));

  // Same idea for a player whose team has a bye this week.
  const byeWarnings = isReadOnly
    ? []
    : Object.values(localSlots)
        .map((pid) => players.find((p) => p.id === pid))
        .filter((p) => p && isOnBye(p))
        .map((p) => ({ id: p.id, name: p.name }));

  const weekOptions = Array.from({ length: currentWeek }, (_, i) => i + 1);
  const pickerHasPlayer = pickerSlot !== null && Boolean(localSlots[pickerSlot]);

  return (
    <div style={{ maxWidth: 480 }}>
      {!isReadOnly && <SaveStatusBar status={saveStatus} />}

      {!isReadOnly &&
        outWarnings.map((w) => (
          <div
            key={w.id}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              padding: "10px 12px",
              marginBottom: 8,
              borderRadius: "var(--radius)",
              background: "var(--bg-danger)",
              color: "var(--text-danger)",
              fontSize: 13,
              lineHeight: 1.4,
            }}
          >
            <Icon name="alert-triangle" style={{ fontSize: 18, flexShrink: 0 }} />
            <div>{w.name} is ruled out this week. Swap him before kickoff.</div>
          </div>
        ))}

      {!isReadOnly &&
        byeWarnings.map((w) => (
          <div
            key={w.id}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              padding: "10px 12px",
              marginBottom: 8,
              borderRadius: "var(--radius)",
              background: "var(--bg-danger)",
              color: "var(--text-danger)",
              fontSize: 13,
              lineHeight: 1.4,
            }}
          >
            <Icon name="alert-triangle" style={{ fontSize: 18, flexShrink: 0 }} />
            <div>{w.name} has a bye this week. Swap him before kickoff.</div>
          </div>
        ))}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>Week</span>
        <select
          className="select-compact"
          value={selectedWeek}
          onChange={(e) => {
            flushPendingSave();
            setSelectedWeek(Number(e.target.value));
            closePicker();
          }}
        >
          {weekOptions.map((w) => (
            <option key={w} value={w}>{w}</option>
          ))}
        </select>
        {isReadOnly && (
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {seasonDone ? `${season} season complete — lineups open when the new season starts` : "viewing past week — read only"}
          </span>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
        {SLOTS.map((pos, idx) => {
          const isPicking = pickerSlot === idx;
          const pid = localSlots[idx];
          const player = players.find((p) => p.id === pid);
          const locked = isLockedIn(idx);

          if (isPicking) {
            return (
              <div
                key={idx}
                style={{
                  background: "var(--bg-accent)",
                  border: "1px solid var(--text-accent)",
                  borderRadius: "var(--radius)",
                  padding: "0.6rem 0.7rem",
                }}
              >
                <div style={{ fontSize: 12, color: "var(--text-accent)", fontWeight: 500, marginBottom: 6 }}>{pos}</div>
                <input
                  placeholder={`Search ${pos}s...`}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{ width: "100%", marginBottom: 8 }}
                />
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, color: "var(--text-accent)" }}>Sort</span>
                  {SORT_OPTIONS.map((opt) => {
                    const active = sortMode === opt.key;
                    return (
                      <button
                        key={opt.key}
                        onClick={() => setSortMode(opt.key)}
                        style={{
                          fontSize: 12,
                          padding: "4px 10px",
                          minHeight: 30,
                          borderRadius: 999,
                          background: active ? "var(--text-accent)" : "var(--surface-2)",
                          color: active ? "var(--surface-2)" : "var(--text-accent)",
                          border: active ? "none" : "0.5px solid var(--text-accent)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 220, overflowY: "auto", marginBottom: 8 }}>
                  {pickerPool.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => !p.locked && confirmPick(p.id)}
                      disabled={p.locked}
                      style={{
                        textAlign: "left",
                        background: "var(--surface-2)",
                        border: "none",
                        borderRadius: "var(--radius)",
                        padding: "8px 10px",
                        display: "block",
                        width: "100%",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ flex: 1, minWidth: 0, opacity: p.locked ? 0.4 : 1 }}>
                          <div style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                            {p.name}
                            <InjuryDot info={getInjuryInfo(p.injuryStatus)} />
                          </div>
                          <div style={{ color: "var(--text-accent)", opacity: 0.75, fontSize: 12, marginTop: 1 }}>
                            {p.pos} · {p.team}
                            {!p.gameStarted && p.kickoffTime && (
                              <>
                                {" "}· {formatKickoffCompact(p.kickoffTime)}
                                {p.opponent ? ` ${p.isHome ? "vs" : "@"} ${p.opponent}` : ""}
                              </>
                            )}
                            {getInjuryInfo(p.injuryStatus) && (
                              <>
                                {" "}· <InjuryText info={getInjuryInfo(p.injuryStatus)} />
                              </>
                            )}
                          </div>
                        </div>
                        {p.usedWeek != null && <UsedPill week={p.usedWeek} />}
                      </div>
                    </button>
                  ))}
                  {pickerPool.length === 0 && <p style={{ fontSize: 13, color: "var(--text-accent)" }}>No matches.</p>}
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn-compact"
                    onClick={closePicker}
                    style={{ flex: 1, color: "var(--text-accent)", border: "1px solid var(--text-accent)", background: "var(--surface-2)" }}
                  >
                    Cancel
                  </button>
                  <button
                    className="btn-compact"
                    onClick={() => {
                      clearSlot(idx);
                      closePicker();
                    }}
                    disabled={!pickerHasPlayer}
                    style={{
                      flex: 1,
                      color: pickerHasPlayer ? "var(--text-danger)" : "var(--text-muted)",
                      border: pickerHasPlayer ? "1px solid var(--text-danger)" : "1px solid var(--border)",
                      opacity: pickerHasPlayer ? 1 : 0.5,
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div
              key={`slot-${idx}-${wobbleKeys[idx] || 0}`}
              style={{
                display: "flex",
                alignItems: "stretch",
                gap: 8,
                animation: wobbleKeys[idx] ? "oadWobble 0.5s cubic-bezier(.36,.07,.19,.97)" : "none",
              }}
            >
              <div
                style={{
                  width: 40,
                  flexShrink: 0,
                  borderRadius: "var(--radius)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 600,
                  background: "var(--surface-1)",
                  color: "var(--text-secondary)",
                  border: "0.5px solid var(--border-strong)",
                }}
              >
                {pos}
              </div>
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.5rem 0.7rem",
                  background: "var(--surface-1)",
                  borderRadius: "var(--radius)",
                }}
              >
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    textAlign: "left",
                    // Rows are as tall as their two lines of text (about 48px
                    // with padding, like Weekly Scoring). Empty slots get the
                    // same text height so they match filled rows.
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    minHeight: 32,
                  }}
                >
                  {player ? (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, lineHeight: 1.15 }}>
                        <FitText text={player.name} max={17} min={12} />
                        <InjuryDot info={getInjuryInfo(player.injuryStatus)} />
                      </div>
                      <div
                        style={{
                          color: "var(--text-accent)",
                          fontSize: 10.5,
                          lineHeight: 1.15,
                          marginTop: 0,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        <span style={{ opacity: 0.75 }}>
                          {player.pos} · {player.team}
                          {isReadOnly || player.gameCompleted === true ? (
                            <> · Final</>
                          ) : (
                            !isGameStarted(player.kickoffTime) &&
                            player.kickoffTime && (
                              <>
                                {" "}· {formatKickoffCompact(player.kickoffTime)}
                                {player.opponent ? ` ${player.isHome ? "vs" : "@"} ${player.opponent}` : ""}
                              </>
                            )
                          )}
                        </span>
                        {!isReadOnly && isOnBye(player) && (
                          <>
                            <span style={{ opacity: 0.75 }}>{" "}· </span>
                            <span style={{ color: "var(--text-danger)", fontWeight: 500 }}>BYE</span>
                          </>
                        )}
                        {getInjuryInfo(player.injuryStatus) && (
                          <>
                            <span style={{ opacity: 0.75 }}>{" "}· </span>
                            <InjuryText info={getInjuryInfo(player.injuryStatus)} />
                          </>
                        )}
                      </div>
                    </>
                  ) : (
                    <span style={{ color: "var(--text-muted)" }}>empty</span>
                  )}
                </span>

                {!isReadOnly && (
                  <div style={{ width: 56, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {locked ? (
                      <button
                        onClick={() => triggerWobble(idx)}
                        aria-label="Locked — game has started"
                        style={{
                          width: 32,
                          height: 32,
                          minHeight: 32,
                          boxSizing: "border-box",
                          borderRadius: "50%",
                          border: "1.5px solid var(--text-accent)",
                          background: "var(--bg-accent)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: 0,
                        }}
                      >
                        <LockIcon />
                      </button>
                    ) : (
                      <button
                        onClick={() => openPicker(idx)}
                        style={{
                          height: 32,
                          minHeight: 32,
                          boxSizing: "border-box",
                          padding: "0 12px",
                          fontSize: 13,
                          borderRadius: "var(--radius)",
                          border: "1px solid var(--border-strong)",
                          background: "var(--surface-2)",
                          color: "var(--text-secondary)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          whiteSpace: "nowrap",
                        }}
                      >
                        Edit
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
