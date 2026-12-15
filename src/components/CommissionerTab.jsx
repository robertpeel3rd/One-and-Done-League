import { useEffect, useState } from "react";
import { Loading } from "./Loading";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  collection,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { docSeason, leagueSeason } from "../lib/season";
import { NewSeasonPanel } from "./NewSeasonPanel";

const SLOTS = ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DST"];

export function CommissionerTab({ user }) {
  const [settings, setSettings] = useState(null);
  const [teams, setTeams] = useState([]);
  const [ownerEmails, setOwnerEmails] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedCoCommTeam, setSelectedCoCommTeam] = useState("");

  const [overrideTeamId, setOverrideTeamId] = useState("");
  const [overrideWeek, setOverrideWeek] = useState(1);
  const [overrideSlot, setOverrideSlot] = useState(0);
  const [overridePlayerId, setOverridePlayerId] = useState("");

  const [pointsTeamId, setPointsTeamId] = useState("");
  const [pointsWeek, setPointsWeek] = useState(1);
  const [pointsValue, setPointsValue] = useState("");

  const [removeTeamId, setRemoveTeamId] = useState("");
  const [removeConfirmText, setRemoveConfirmText] = useState("");
  const [removing, setRemoving] = useState(false);

  async function loadEverything() {
    setLoading(true);
    const settingsSnap = await getDoc(doc(db, "leagueSettings", "main"));
    setSettings(settingsSnap.exists() ? settingsSnap.data() : null);

    const teamsSnap = await getDocs(collection(db, "teams"));
    setTeams(teamsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));

    const usersSnap = await getDocs(collection(db, "users"));
    const emailMap = {};
    usersSnap.docs.forEach((d) => {
      emailMap[d.id] = d.data().email;
    });
    setOwnerEmails(emailMap);

    setLoading(false);
  }

  useEffect(() => {
    loadEverything();
  }, []);

  const isCommissioner = settings?.commissionerUids?.includes(user.uid);

  async function becomeCommissioner() {
    await setDoc(doc(db, "leagueSettings", "main"), {
      commissionerUids: [user.uid],
      rosterSlots: SLOTS,
    });
    await loadEverything();
  }

  function downloadEmailList() {
    const rows = [["Team", "Owner Email"]];
    teams.forEach((t) => {
      rows.push([t.name, ownerEmails[t.ownerUid] || ""]);
    });
    const csv = rows.map((row) => row.map((cell) => `"${cell}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "one-and-done-league-emails.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function emailEveryone() {
    const addresses = teams
      .map((t) => ownerEmails[t.ownerUid])
      .filter(Boolean)
      .join(",");
    const subject = encodeURIComponent("One and Done League");
    window.location.href = `mailto:?bcc=${addresses}&subject=${subject}`;
  }

  async function addCoCommissioner() {
    const team = teams.find((t) => t.id === selectedCoCommTeam);
    if (!team) return;
    await updateDoc(doc(db, "leagueSettings", "main"), {
      commissionerUids: arrayUnion(team.ownerUid),
    });
    setSelectedCoCommTeam("");
    await loadEverything();
  }

  async function removeCoCommissioner(uid) {
    if (uid === user.uid) return;
    await updateDoc(doc(db, "leagueSettings", "main"), {
      commissionerUids: arrayRemove(uid),
    });
    await loadEverything();
  }

  // Before overriding, cross-check whether this player has already been
  // used by this team in a DIFFERENT week — the same check RosterBuilder's
  // normal picker already applies for regular lineup edits. This doesn't
  // block the override (there may be legitimate reasons to do it anyway),
  // it just makes sure it's never silent if it happens to break the
  // one-and-done rule.
  async function findPriorUsage(teamId, playerId, excludeWeek) {
    const q = query(collection(db, "lineups"), where("teamId", "==", teamId));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      if (docSeason(data) !== leagueSeason(settings)) continue;
      if (data.week === excludeWeek) continue;
      const usedHere = Object.values(data.slots || {}).includes(playerId);
      if (usedHere) return data.week;
    }
    return null;
  }

  async function submitLineupOverride() {
    if (!overrideTeamId || !overridePlayerId) return;
    const priorWeek = await findPriorUsage(overrideTeamId, overridePlayerId, overrideWeek);
    if (priorWeek !== null) {
      const confirmed = window.confirm(
        `This player was already used by this team in Week ${priorWeek}. Continue with the override anyway?`
      );
      if (!confirmed) return;
    }
    const lineupId = `${overrideTeamId}_${overrideWeek}`;
    const existing = await getDoc(doc(db, "lineups", lineupId));
    // Only build on an existing lineup if it belongs to the current season;
    // a leftover record from last season must never be merged into.
    const sameSeason = existing.exists() && docSeason(existing.data()) === leagueSeason(settings);
    const currentSlots = sameSeason ? existing.data().slots || {} : {};
    await setDoc(
      doc(db, "lineups", lineupId),
      {
        teamId: overrideTeamId,
        week: overrideWeek,
        season: leagueSeason(settings),
        slots: { ...currentSlots, [overrideSlot]: overridePlayerId },
      },
      { merge: sameSeason }
    );
    setOverridePlayerId("");
    alert("Lineup override saved.");
  }

  // Deletes a team plus ALL of its weekly lineups and any League Points
  // overrides for it. The team doc itself is deleted LAST, so if anything
  // fails partway the team still exists and the removal can simply be
  // retried. Not undoable.
  async function removeTeam() {
    const team = teams.find((t) => t.id === removeTeamId);
    if (!team || removeConfirmText.trim() !== team.name) return;
    setRemoving(true);
    try {
      const [lineupSnap, overrideSnap] = await Promise.all([
        getDocs(query(collection(db, "lineups"), where("teamId", "==", team.id))),
        getDocs(query(collection(db, "leaguePointOverrides"), where("teamId", "==", team.id))),
      ]);
      const refs = [...lineupSnap.docs, ...overrideSnap.docs].map((d) => d.ref);
      for (let i = 0; i < refs.length; i += 400) {
        const batch = writeBatch(db);
        refs.slice(i, i + 400).forEach((r) => batch.delete(r));
        await batch.commit();
      }
      await deleteDoc(doc(db, "teams", team.id));
      setRemoveTeamId("");
      setRemoveConfirmText("");
      await loadEverything();
      alert(`Removed "${team.name}" and ${refs.length} related record(s).`);
    } catch (err) {
      console.error("Remove team failed:", err);
      alert("Couldn't remove the team. Nothing was lost; the team may be partly cleaned up, so try again.");
    } finally {
      setRemoving(false);
    }
  }

  async function submitPointsOverride() {
    if (!pointsTeamId || pointsValue === "") return;
    const overrideId = `${pointsTeamId}_${pointsWeek}`;
    await setDoc(doc(db, "leaguePointOverrides", overrideId), {
      teamId: pointsTeamId,
      week: pointsWeek,
      season: leagueSeason(settings),
      leaguePoints: Number(pointsValue),
    });
    setPointsValue("");
    alert("League Points override saved.");
  }

  if (loading) return <Loading>Loading commissioner tools...</Loading>;

  if (!settings) {
    return (
      <div style={{ maxWidth: 480 }}>
        <p style={{ color: "var(--text-secondary, #666)" }}>
          No commissioner has been set for this league yet.
        </p>
        <button onClick={becomeCommissioner}>Become commissioner</button>
      </div>
    );
  }

  if (!isCommissioner) {
    return (
      <p style={{ color: "var(--text-muted, #888)" }}>
        Only league commissioners can access this tab.
      </p>
    );
  }

  const currentCommissioners = teams.filter((t) =>
    settings.commissionerUids.includes(t.ownerUid)
  );

  return (
    <div style={{ maxWidth: 480, display: "flex", flexDirection: "column", gap: 24 }}>
      <section>
        <h3 style={{ marginBottom: 8 }}>League Emails</h3>
        <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 0 }}>
          Contact info for every team owner in the league.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button onClick={downloadEmailList}>Download email list (CSV)</button>
          <button
            onClick={emailEveryone}
            style={{ background: "var(--bg-accent)", color: "var(--text-accent)", fontWeight: 500 }}
          >
            Email everyone
          </button>
        </div>
        <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 8 }}>
          Opens your email app with all team owners BCC'd. Nothing is sent automatically.
        </p>
      </section>

      <section>
        <h3 style={{ marginBottom: 8 }}>Commissioners</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
          {currentCommissioners.map((t) => (
            <div
              key={t.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "0.4rem 0.6rem",
                background: "var(--surface-1, #f5f5f5)",
                borderRadius: "var(--radius, 6px)",
              }}
            >
              <span>{t.name}</span>
              {t.ownerUid !== user.uid && (
                <button onClick={() => removeCoCommissioner(t.ownerUid)}>remove</button>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <select value={selectedCoCommTeam} onChange={(e) => setSelectedCoCommTeam(e.target.value)} style={{ flex: 1 }}>
            <option value="">Select a team to add as co-commissioner</option>
            {teams
              .filter((t) => !settings.commissionerUids.includes(t.ownerUid))
              .map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
          </select>
          <button onClick={addCoCommissioner} disabled={!selectedCoCommTeam}>Add</button>
        </div>
      </section>

      <section>
        <h3 style={{ marginBottom: 8 }}>Override a team's lineup</h3>
        <p style={{ fontSize: 13, color: "var(--text-secondary, #666)", marginTop: 0 }}>
          Directly sets a player into a slot for the given team and week, bypassing the normal owner-only and kickoff-lock rules.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <select value={overrideTeamId} onChange={(e) => setOverrideTeamId(e.target.value)}>
            <option value="">Select team</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <div style={{ display: "flex", gap: 8 }}>
            <select value={overrideWeek} onChange={(e) => setOverrideWeek(Number(e.target.value))}>
              {Array.from({ length: 18 }, (_, i) => i + 1).map((w) => (
                <option key={w} value={w}>Week {w}</option>
              ))}
            </select>
            <select value={overrideSlot} onChange={(e) => setOverrideSlot(Number(e.target.value))}>
              {SLOTS.map((pos, idx) => (
                <option key={idx} value={idx}>{pos} (slot {idx + 1})</option>
              ))}
            </select>
          </div>
          <input
            placeholder="Player ID (from players collection)"
            value={overridePlayerId}
            onChange={(e) => setOverridePlayerId(e.target.value)}
          />
          <button onClick={submitLineupOverride}>Save override</button>
        </div>
      </section>

      <section>
        <h3 style={{ marginBottom: 8 }}>Override League Points</h3>
        <p style={{ fontSize: 13, color: "var(--text-secondary, #666)", marginTop: 0 }}>
          Manually sets a team's League Points for a specific week, overriding the automatic calculation.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <select value={pointsTeamId} onChange={(e) => setPointsTeamId(e.target.value)}>
            <option value="">Select team</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <div style={{ display: "flex", gap: 8 }}>
            <select value={pointsWeek} onChange={(e) => setPointsWeek(Number(e.target.value))}>
              {Array.from({ length: 18 }, (_, i) => i + 1).map((w) => (
                <option key={w} value={w}>Week {w}</option>
              ))}
            </select>
            <input
              type="number"
              placeholder="League Points"
              value={pointsValue}
              onChange={(e) => setPointsValue(e.target.value)}
              style={{ flex: 1 }}
            />
          </div>
          <button onClick={submitPointsOverride}>Save override</button>
        </div>
      </section>

      <section>
        <h3 style={{ marginBottom: 8 }}>Remove a team</h3>
        <p style={{ fontSize: 13, color: "var(--text-secondary, #666)", marginTop: 0 }}>
          Permanently deletes a team and all of its weekly lineups. This can't be undone. Standings recalculate without the team, including past weeks.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <select
            value={removeTeamId}
            onChange={(e) => {
              setRemoveTeamId(e.target.value);
              setRemoveConfirmText("");
            }}
          >
            <option value="">Select team to remove</option>
            {teams
              .filter((t) => t.ownerUid !== user.uid)
              .map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
          </select>
          {removeTeamId && (
            <>
              <input
                placeholder={`Type "${teams.find((t) => t.id === removeTeamId)?.name}" to confirm`}
                value={removeConfirmText}
                onChange={(e) => setRemoveConfirmText(e.target.value)}
              />
              <button
                onClick={removeTeam}
                disabled={removing || removeConfirmText.trim() !== teams.find((t) => t.id === removeTeamId)?.name}
                style={{ color: "var(--text-danger)", border: "1px solid var(--text-danger)" }}
              >
                {removing ? "Removing..." : "Remove team permanently"}
              </button>
            </>
          )}
        </div>
      </section>

      <NewSeasonPanel settings={settings} teams={teams} ownerEmails={ownerEmails} onChanged={loadEverything} />

      <section>
        <h3 style={{ marginBottom: 8 }}>Roster slots</h3>
        <p style={{ fontSize: 13, color: "var(--text-secondary, #666)" }}>
          Current slots: {settings.rosterSlots?.join(", ")}
        </p>
        <p style={{ fontSize: 12, color: "var(--text-muted, #888)" }}>
          Editing these here updates leagueSettings, but the Set Lineup tab still uses a fixed slot list — wiring that up is a follow-up step.
        </p>
      </section>
    </div>
  );
}
