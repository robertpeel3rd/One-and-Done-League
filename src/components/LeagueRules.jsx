import { useState } from "react";
import { signOutUser } from "../lib/firebase";
import { useLeagueData } from "../lib/leagueDataContext";
import { Icon } from "./Icon";

// League Rules (the old About tab). A short summary that's always visible,
// then collapsible sections, one open at a time. The values mirror the code:
// League Points in src/lib/ranking.js, the season tiebreak order in
// src/lib/seasonStandings.js, scoring in scripts/syncLiveScores.js.
const BUY_IN = 20;
const ROSTER = ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DST"];

const SCORING = {
  Offense: [
    ["Passing", [["Passing yard", "0.04"], ["Passing TD", "4"], ["Interception thrown", "-1"]]],
    ["Rushing", [["Rushing yard", "0.1"], ["Rushing TD", "6"]]],
    ["Receiving", [["Reception", "1"], ["Receiving yard", "0.1"], ["Receiving TD", "6"]]],
    ["Other offense", [["Fumble lost", "-2"], ["2-point conversion", "2"]]],
  ],
  Kicker: [
    ["Field goals", [["FG 0-39 yards", "3"], ["FG 40-49 yards", "4"], ["FG 50+ yards", "5"], ["Missed FG", "-1"]]],
    ["Extra points", [["Extra point", "1"], ["Missed extra point", "-1"]]],
  ],
  Defense: [
    ["Defense / special teams", [["Sack", "1"], ["Interception", "2"], ["Fumble recovery", "2"], ["Defensive or return TD", "6"], ["Safety", "2"], ["Blocked kick", "2"]]],
    ["Points allowed", [["0", "10"], ["1-6", "7"], ["7-13", "4"], ["14-20", "1"], ["21-27", "0"], ["28-34", "-1"], ["35+", "-4"]]],
  ],
};

function ScoringTabs() {
  const [group, setGroup] = useState("Offense");
  return (
    <>
      <div className="score-seg" role="tablist">
        {Object.keys(SCORING).map((g) => (
          <button key={g} role="tab" aria-selected={group === g} className={group === g ? "on" : ""} onClick={() => setGroup(g)}>
            {g}
          </button>
        ))}
      </div>
      {SCORING[group].map(([heading, rows]) => (
        <div key={heading}>
          <div className="score-gh">{heading}</div>
          <div className="score-gc">
            {rows.map(([stat, pts]) => {
              const neg = pts.startsWith("-");
              return (
                <div className="score-row" key={stat}>
                  <span>{stat}</span>
                  <span className={`score-v${neg ? " neg" : ""}`}>{neg ? `\u2212${pts.slice(1)}` : pts}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

export function LeagueRules({ user }) {
  const [openKey, setOpenKey] = useState(null);
  const { teams } = useLeagueData();
  const teamCount = teams?.length || 0;
  const half = Math.floor(teamCount / 2) || 4;
  const exampleTeams = teamCount >= 2 ? teamCount : 8;

  const sections = [
    {
      key: "Format",
      body: (
        <p>
          There are no head-to-head matchups. Each week, every lineup's fantasy points (its <strong>Weekly Points</strong>) are ranked against every other team. Where you finish earns League Points, and League Points add up over the season.
        </p>
      ),
    },
    {
      key: "League Points",
      body: (
        <>
          <p>Only the top half of the league scores each week. With {exampleTeams} teams:</p>
          <table className="pts">
            <thead>
              <tr>
                <th>Finish</th>
                {Array.from({ length: half }, (_, i) => <th key={i}>{["1st", "2nd", "3rd"][i] || `${i + 1}th`}</th>)}
                <th>{half + 1}th-{exampleTeams}th</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>League Points</td>
                {Array.from({ length: half }, (_, i) => <td key={i}>{half - i}</td>)}
                <td>0</td>
              </tr>
            </tbody>
          </table>
          <p>
            If teams are still level after the weekly tiebreakers, they share the points for the places they cover, rounded down. Two teams tied for 1st share {half} + {half - 1} = {2 * half - 1}, so each gets {Math.floor((2 * half - 1) / 2)}.
          </p>
        </>
      ),
    },
    {
      key: "Weekly tiebreakers",
      body: (
        <>
          <p>Same Weekly Points? The higher finish goes to the team with more:</p>
          <ol>
            <li>Touchdowns</li>
            <li>Total yards (passing, rushing and receiving)</li>
            <li>Field goals made</li>
          </ol>
          <p>Still tied? They share the League Points, as above.</p>
        </>
      ),
    },
    {
      key: "Final standings tiebreakers",
      body: (
        <>
          <p>The champion is the team with the most League Points after Week 18. If teams finish level, the higher place goes to the team with more:</p>
          <ol>
            <li>Weekly first-place finishes (a tie for 1st counts for both teams)</li>
            <li>Total Weekly Points</li>
            <li>Touchdowns over the season</li>
            <li>Yards over the season</li>
          </ol>
          <p>Still tied after all that? The commissioner decides.</p>
        </>
      ),
    },
    {
      key: "Roster",
      body: (
        <>
          <p>Your lineup has 9 spots each week:</p>
          <p className="roster-chips">
            {ROSTER.map((pos, i) => <span key={i}>{pos}</span>)}
          </p>
          <p>FLEX can be a RB, WR or TE.</p>
        </>
      ),
    },
    {
      key: "The one-time rule",
      body: (
        <p>
          Once you start a player, you can't use them again this season. Use a star early and they're gone for the rest of the year, so plan ahead. The Used Players tab shows everyone you've already used.
        </p>
      ),
    },
    {
      key: "Lineup locks",
      body: (
        <>
          <p>Each player locks when their NFL game kicks off. Until then, swap them as often as you like. Once locked, they stay in your lineup for that week.</p>
          <p>Players in later games stay open, so you can still change your Sunday night or Monday picks after the early games start.</p>
        </>
      ),
    },
    {
      key: "Scoring",
      body: (
        <>
          <p>Passing, rushing and receiving use standard PPR scoring (1 point per catch). Kickers and defenses have their own scoring.</p>
          <ScoringTabs />
        </>
      ),
    },
    {
      key: "Payouts",
      body: (
        <p>
          <strong>${BUY_IN} per team, winner take all.</strong> The champion takes the whole pot{teamCount ? ` ($${BUY_IN * teamCount} with ${teamCount} teams)` : ""}. There are no weekly or runner-up prizes.
        </p>
      ),
    },
    {
      key: "Team management",
      body: (
        <p>
          Each team belongs to one person, signed in with Google. Your lineups are tied to that account, so use the same Google account on every device.
        </p>
      ),
    },
  ];

  return (
    <div style={{ maxWidth: 480 }}>
      <h2 style={{ fontSize: 20, margin: "0 0 12px", fontWeight: 600, textAlign: "left" }}>League Rules</h2>

      <div className="rules-summary">
        <div className="rules-summary-h">How it works</div>
        <ul>
          <li>Pick a 9-player lineup every week.</li>
          <li>Every team is ranked by its points each week. The top half earn League Points.</li>
          <li>Each player can be used <strong>once</strong> all season.</li>
          <li>Most League Points after Week 18 wins the pot.</li>
        </ul>
      </div>

      {sections.map((sec) => {
        const open = openKey === sec.key;
        return (
          <div key={sec.key} className={`rules-sec${open ? " open" : ""}`}>
            <button className="rules-head" aria-expanded={open} onClick={() => setOpenKey(open ? null : sec.key)}>
              <span>{sec.key}</span>
              <Icon name={open ? "chevron-up" : "chevron-down"} style={{ color: "var(--text-muted)" }} />
            </button>
            {open && <div className="rules-body">{sec.body}</div>}
          </div>
        );
      })}

      {user && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: "1.5rem" }}>
          <img src={user.photoURL} alt="" style={{ width: 28, height: 28, borderRadius: "50%" }} />
          <span className="xs" style={{ fontSize: 14 }}>{user.displayName}</span>
          <button onClick={signOutUser}>Sign out</button>
        </div>
      )}
    </div>
  );
}
