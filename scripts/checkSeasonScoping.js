// Guards the season scoping (src/lib/season.js). Any file that reads the
// lineups, League Point overrides or live scores collections directly must
// use the season helpers, otherwise last season's records could leak into
// the current one. Run automatically before every build.
import fs from "node:fs";
import path from "node:path";

const SRC = new URL("../src", import.meta.url).pathname;
const READS = /collection\(\s*db\s*,\s*"(lineups|leaguePointOverrides|liveScores)"\s*\)/;
const OK = /docSeason|scopeToSeason|leftovers/;
// Files that only DELETE by team (the Remove a team tool) and the reset panel
// are allowed to touch the collections without filtering.
const ALLOW = new Set(["NewSeasonPanel.jsx"]);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const bad = walk(SRC)
  .filter((f) => /\.(jsx?|mjs)$/.test(f))
  .filter((f) => !ALLOW.has(path.basename(f)))
  .filter((f) => {
    const text = fs.readFileSync(f, "utf8");
    return READS.test(text) && !OK.test(text);
  });

if (bad.length) {
  console.error("\nSeason scoping check FAILED. These files read lineups/overrides/liveScores directly without the season helpers (docSeason / scopeToSeason):");
  bad.forEach((f) => console.error("  - " + path.relative(process.cwd(), f)));
  console.error("See src/lib/season.js for why this matters.\n");
  process.exit(1);
}
console.log("Season scoping check passed.");
