import { useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useLeagueData } from "../lib/leagueDataContext";
import { useSeasonArchives } from "../lib/useSeasonArchives";
import { useCurrentWeek } from "../lib/useCurrentWeek";
import { leagueSeason, nextSeason, needsConfirmation } from "../lib/season";
import { resetChecks, confirmPhrase, startNewSeason, cleanupLeftovers, leftovers } from "../lib/seasonReset";
import { invalidateSettings } from "../lib/settingsCache";

// Commissioner tab: start the next season, and see who has confirmed.
const ops = {
  async getArchive(season) {
    const snap = await getDoc(doc(db, "seasonArchives", season));
    return snap.exists() ? snap.data() : null;
  },
  async updateSettings(fields) {
    await updateDoc(doc(db, "leagueSettings", "main"), fields);
  },
  async list(name) {
    const snap = await getDocs(collection(db, name));
    return snap.docs.map((d) => ({ ref: d.ref, data: d.data() }));
  },
  async deleteRefs(refs) {
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
  },
};

export function NewSeasonPanel({ settings, teams, ownerEmails = {}, onChanged }) {
  const archives = useSeasonArchives();
  const { season: sleeperSeason, seasonType } = useCurrentWeek();
  const { refresh } = useLeagueData();
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [counts, setCounts] = useState(null); // { lineups, overrides } records from other seasons than the current one
  const [deletePhrase, setDeletePhrase] = useState("");

  const current = leagueSeason(settings);
  const next = nextSeason(current);

  useEffect(() => {
    let alive = true;
    Promise.all([ops.list("lineups"), ops.list("leaguePointOverrides")])
      .then(async ([l, o]) => {
        const old = await leftovers(ops, current);
        if (alive) setCounts({ lineups: l.length, overrides: o.length, old: old.length });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [settings, current]);

  const checks = resetChecks({ settings, archives, sleeper: { season: sleeperSeason, seasonType } });
  const allOk = checks.every((c) => c.ok);
  const phraseOk = phrase.trim().toUpperCase() === confirmPhrase(settings);
  const prev = String(Number(current) - 1);
  const required = settings && settings.confirmRequiredSeason;
  // After "Start new season" the current season is in progress until its own
  // archive exists; the start controls only come back for the NEXT season.
  const seasonInProgress = String(required || "") === current && !archives.some((a) => a.season === current);
  const showStart = !seasonInProgress;
  const deleteOk = deletePhrase.trim().toUpperCase() === `DELETE ${prev} RECORDS`;

  async function run(fn, doneText) {
    setBusy(true);
    setMessage("");
    try {
      const result = await fn();
      setMessage(doneText(result));
      setPhrase("");
      setDeletePhrase("");
      invalidateSettings();
      await onChanged();
      await refresh();
    } catch (err) {
      console.error("New season failed:", err);
      setMessage(`That didn't finish: ${err.message} It is safe to try again.`);
    }
    setBusy(false);
  }

  const confirmedCount = required ? teams.filter((t) => !needsConfirmation(settings, t)).length : 0;

  return (
    <section>
      <h3 style={{ marginBottom: 8 }}>{showStart ? `Start the ${next} season` : `${current} season`}</h3>
      {showStart && (<>
      <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 0 }}>
        Moves the league from {current} to {next}. Last season's records are hidden at once but NOT deleted; you delete
        them later, as a separate step, when {next} looks right.
      </p>

      {checks.map((c) => (
        <div key={c.key} style={{ display: "flex", gap: 8, fontSize: 14, margin: "5px 0", textAlign: "left" }}>
          <span style={{ color: c.ok ? "#1c8a4b" : "#c0392b", fontWeight: 700 }}>{c.ok ? "✓" : "✗"}</span>
          <span>
            {c.label}
            {!c.ok && c.detail && <span style={{ display: "block", fontSize: 12, color: "var(--text-secondary)" }}>{c.detail}</span>}
          </span>
        </div>
      ))}

      <div style={{ fontSize: 13, margin: "10px 0 2px", textAlign: "left" }}>
        <b>What will happen:</b>
      </div>
      <ul style={{ fontSize: 14, margin: "4px 0 10px", paddingLeft: 18, textAlign: "left" }}>
        <li>Keeps all <b>{teams.length} teams</b> (names and owners)</li>
        <li>Marks every team <b>not confirmed</b> until its owner taps "I'm in"</li>
        <li>
          Hides {counts ? counts.lineups : "…"} lineups and {counts ? counts.overrides : "…"} League Point overrides (nothing is deleted)
        </li>
        <li>Starts {next} at zero; the {current} champion keeps the trophy</li>
        <li>To undo before deleting anything: set <code>currentSeason</code> back to "{current}" in the Firebase console</li>
      </ul>

      <div style={{ fontSize: 13, textAlign: "left" }}>
        To continue, type <b>{confirmPhrase(settings)}</b>
      </div>
      <input
        value={phrase}
        onChange={(e) => setPhrase(e.target.value)}
        disabled={!allOk || busy}
        placeholder={confirmPhrase(settings)}
        style={{ width: "100%", fontSize: 16, padding: "8px 10px", margin: "6px 0 10px", boxSizing: "border-box" }}
      />
      <button
        className="btn-compact"
        disabled={!allOk || !phraseOk || busy}
        onClick={() => run(() => startNewSeason(ops, settings), (r) => `Started the ${r.next} season. Nothing was deleted.`)}
        style={{ background: "#c0392b", color: "#fff", border: "none", fontWeight: 600, opacity: !allOk || !phraseOk || busy ? 0.45 : 1 }}
      >
        {busy ? "Working..." : "Start new season"}
      </button>
      </>)}

      {seasonInProgress && counts && counts.old > 0 && (
        <div style={{ marginTop: 16, textAlign: "left" }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Delete last season's records</div>
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "0 0 6px" }}>
            {counts.old} hidden record(s) are still stored. Deleting them is permanent (the archive keeps a full copy).
            No rush: do this once the new season looks right.
          </p>
          <input
            value={deletePhrase}
            onChange={(e) => setDeletePhrase(e.target.value)}
            disabled={busy}
            placeholder={`DELETE ${prev} RECORDS`}
            style={{ width: "100%", fontSize: 16, padding: "8px 10px", margin: "0 0 8px", boxSizing: "border-box" }}
          />
          <button
            className="btn-compact"
            disabled={!deleteOk || busy}
            onClick={() => run(() => cleanupLeftovers(ops, current), (n) => `Deleted ${n} old record(s).`)}
            style={{ opacity: !deleteOk || busy ? 0.45 : 1 }}
          >
            Delete old records
          </button>
        </div>
      )}

      {message && <p style={{ fontSize: 13, marginBottom: 0 }}>{message}</p>}

      {required && current === String(required) && (
        <div style={{ marginTop: 16, textAlign: "left" }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            {required} returning teams: {confirmedCount} of {teams.length} confirmed
          </div>
          {teams.map((t) => {
            const ok = !needsConfirmation(settings, t);
            return (
              <div key={t.id} style={{ fontSize: 14, margin: "4px 0" }}>
                <span style={{ color: ok ? "#1c8a4b" : "#c0392b", fontWeight: 700 }}>{ok ? "✓" : "?"}</span> {t.name}
                {!ok && <span style={{ color: "var(--text-secondary)" }}> — not confirmed</span>}
              </div>
            );
          })}
          {confirmedCount < teams.length && (
            <button
              className="btn-compact"
              style={{ margin: "6px 0" }}
              onClick={() => {
                const addresses = teams
                  .filter((t) => needsConfirmation(settings, t))
                  .map((t) => ownerEmails[t.ownerUid])
                  .filter(Boolean)
                  .join(",");
                window.location.href = `mailto:?bcc=${addresses}&subject=${encodeURIComponent(`One and Done League ${required}: please confirm`)}`;
              }}
            >
              Email unconfirmed owners
            </button>
          )}
          <p style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            Use "Remove a team" above for anyone not returning. Unconfirmed teams are never removed automatically.
          </p>
        </div>
      )}
    </section>
  );
}
