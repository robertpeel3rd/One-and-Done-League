import { useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useLeagueData } from "../lib/leagueDataContext";
import { needsConfirmation } from "../lib/season";
import { invalidateSettings } from "../lib/settingsCache";

// After the commissioner starts a new season, every owner confirms they are
// returning. Unconfirmed teams still play (nothing is blocked); they just
// carry a "not confirmed" tag until the owner taps the button.
export function ConfirmReturn({ team }) {
  const { settings, teams, refresh } = useLeagueData();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const mine = teams.find((t) => t.id === team.id) || team;
  if (!needsConfirmation(settings, mine)) return null;

  async function confirm() {
    setSaving(true);
    setFailed(false);
    try {
      await updateDoc(doc(db, "teams", team.id), { confirmedSeason: String(settings.confirmRequiredSeason) });
      invalidateSettings();
      await refresh();
    } catch (err) {
      console.error("Confirm failed:", err);
      setFailed(true);
    }
    setSaving(false);
  }

  return (
    <div className="confirm-card">
      <b>Welcome back for {settings.confirmRequiredSeason}!</b>
      <div style={{ margin: "4px 0 10px", fontSize: 14 }}>
        Confirm you're returning to keep your team <b style={{ fontSize: 14 }}>{mine.name}</b>.
      </div>
      <button className="btn-compact" onClick={confirm} disabled={saving} style={{ background: "#1a62ad", color: "#fff", border: "none", fontWeight: 600 }}>
        {saving ? "Saving..." : "I'm in"}
      </button>
      {failed && <div style={{ fontSize: 12, marginTop: 8 }}>Couldn't save. Check your connection and try again.</div>}
    </div>
  );
}
