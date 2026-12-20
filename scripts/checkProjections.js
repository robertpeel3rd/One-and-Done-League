// One-off, READ-ONLY check: does Sleeper publish projections for FUTURE
// weeks (not just the current one)? Writes nothing anywhere.
const SEASON = process.env.SEASON || "2026";

async function main() {
  const state = await (await fetch("https://api.sleeper.app/v1/state/nfl")).json();
  console.log(`Sleeper state: season ${state.season}, week ${state.week}, type ${state.season_type}`);
  const start = Number(state.week) || 1;
  for (let week = start; week <= 18; week++) {
    const res = await fetch(`https://api.sleeper.app/projections/nfl/${SEASON}/${week}?season_type=regular`);
    if (!res.ok) { console.log(`Week ${week}: HTTP ${res.status}`); continue; }
    const data = await res.json();
    const rows = (Array.isArray(data) ? data : []).filter((e) => typeof e?.stats?.pts_ppr === "number");
    const positive = rows.filter((e) => e.stats.pts_ppr > 0);
    const top = positive.sort((a, b) => b.stats.pts_ppr - a.stats.pts_ppr).slice(0, 5)
      .map((e) => `${e.player?.first_name || ""} ${e.player?.last_name || e.player_id} (${e.player?.position || "?"}) ${e.stats.pts_ppr.toFixed(1)}`);
    const byPos = {};
    positive.forEach((e) => { const p = e.player?.position || "?"; byPos[p] = (byPos[p] || 0) + 1; });
    console.log(`Week ${week}: ${data.length} entries, ${positive.length} with points > 0 | by position ${JSON.stringify(byPos).replace(/[{}"]/g, "")}`);
    console.log(`   top: ${top.join("; ")}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
