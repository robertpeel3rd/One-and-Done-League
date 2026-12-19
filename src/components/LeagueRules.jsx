import { useState } from "react";
import { signOutUser } from "../lib/firebase";
import { Icon } from "./Icon";

// League Rules (the old About tab). Collapsible sections, one open at a
// time. The values here mirror the code: League Points in src/lib/ranking.js,
// the season tiebreak order in src/lib/seasonStandings.js, scoring in
// scripts/syncLiveScores.js.
const P = { margin: "8px 0 0" };

export function LeagueRules({ user }) {
  const [openKey, setOpenKey] = useState("League Points");

  const sections = [
    {
      key: "Format",
      body: (
        <p style={P}>
          No head-to-head matchups. Every week, all teams are ranked by their Weekly Points (the fantasy points from their lineup). The League Points earned from those weekly rankings add up across the season, and the team with the most League Points after Week 18 is the champion.
        </p>
      ),
    },
    {
      key: "League Points",
      body: (
        <>
          <p style={P}>
            Each week, the top half of teams earn League Points: 1st earns half the number of teams, 2nd one less, and so on down to 1. The bottom half earns 0.
          </p>
          <table className="pts">
            <thead>
              <tr><th>8 teams</th><th>1st</th><th>2nd</th><th>3rd</th><th>4th</th><th>5th-8th</th></tr>
            </thead>
            <tbody>
              <tr><td>League Points</td><td>4</td><td>3</td><td>2</td><td>1</td><td>0</td></tr>
            </tbody>
          </table>
          <p style={P}>
            Teams that are still tied after the weekly tiebreakers split the points they share, rounded down. For example, two teams tied for 1st split 4 + 3 and get 3 each.
          </p>
        </>
      ),
    },
    {
      key: "Weekly tiebreakers",
      body: (
        <>
          <p style={P}>If teams tie on Weekly Points, the tie is broken by:</p>
          <ol>
            <li>Total touchdowns in the lineup</li>
            <li>Total yards (passing, rushing and receiving)</li>
            <li>Total field goals made</li>
          </ol>
          <p style={P}>Teams that are still identical split the League Points.</p>
        </>
      ),
    },
    {
      key: "Final standings tiebreakers",
      body: (
        <>
          <p style={P}>The season champion is the team with the most League Points after Week 18. If teams are tied, the order is:</p>
          <ol>
            <li>Most League Points</li>
            <li>Most weekly first-place finishes (a tie for first counts for each team)</li>
            <li>Most total Weekly Points</li>
            <li>Most season touchdowns</li>
            <li>Most season yards</li>
          </ol>
          <p style={P}>If teams are still tied after that, the commissioner decides.</p>
        </>
      ),
    },
    {
      key: "Roster",
      body: (
        <p style={P}>
          Each week, a team's lineup has 9 slots: QB, RB, RB, WR, WR, TE, FLEX (RB/WR/TE), K, DST.
        </p>
      ),
    },
    {
      key: "The one-time rule",
      body: (
        <p style={P}>
          A player can only be used once per team for the entire season. Once you start a player in your lineup, your team cannot select that player again in any future week.
        </p>
      ),
    },
    {
      key: "Lineup locks",
      body: (
        <p style={P}>
          A player becomes locked in your lineup at the moment their NFL game kicks off. Locked players cannot be swapped or removed. Players can be freely changed at any time before their game starts.
        </p>
      ),
    },
    {
      key: "Scoring",
      body: (
        <>
          <p style={P}>
            Standard PPR (point-per-reception) scoring is used for passing, rushing, and receiving statistics. Kickers and Defense/Special Teams are scored using the values below.
          </p>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginTop: 8 }}>
          <tbody>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
              <td style={{ padding: 8, fontWeight: 500, color: "var(--text-secondary)" }}>Category</td>
              <td style={{ padding: 8, fontWeight: 500, color: "var(--text-secondary)" }}>Stat</td>
              <td style={{ padding: 8, fontWeight: 500, color: "var(--text-secondary)", textAlign: "right" }}>Points</td>
            </tr>

            <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
              <td rowSpan={3} style={{ padding: 8, verticalAlign: "middle", fontWeight: 500 }}>Passing</td>
              <td style={{ padding: 8 }}>Yard</td><td style={{ padding: 8, textAlign: "right" }}>0.04</td>
            </tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Touchdown</td><td style={{ padding: 8, textAlign: "right" }}>4</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Interception</td><td style={{ padding: 8, textAlign: "right" }}>-1</td></tr>

            <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
              <td rowSpan={2} style={{ padding: 8, verticalAlign: "middle", fontWeight: 500 }}>Rushing</td>
              <td style={{ padding: 8 }}>Yard</td><td style={{ padding: 8, textAlign: "right" }}>0.1</td>
            </tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Touchdown</td><td style={{ padding: 8, textAlign: "right" }}>6</td></tr>

            <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
              <td rowSpan={3} style={{ padding: 8, verticalAlign: "middle", fontWeight: 500 }}>Receiving</td>
              <td style={{ padding: 8 }}>Reception</td><td style={{ padding: 8, textAlign: "right" }}>1</td>
            </tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Yard</td><td style={{ padding: 8, textAlign: "right" }}>0.1</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Touchdown</td><td style={{ padding: 8, textAlign: "right" }}>6</td></tr>

            <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
              <td style={{ padding: 8, fontWeight: 500 }}>Fumbles</td>
              <td style={{ padding: 8 }}>Fumble lost</td><td style={{ padding: 8, textAlign: "right" }}>-2</td>
            </tr>

            <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
              <td style={{ padding: 8, fontWeight: 500 }}>2-Point Conversion</td>
              <td style={{ padding: 8 }}>Any type</td><td style={{ padding: 8, textAlign: "right" }}>2</td>
            </tr>

            <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
              <td rowSpan={6} style={{ padding: 8, verticalAlign: "middle", fontWeight: 500 }}>Kicking</td>
              <td style={{ padding: 8 }}>Field goal, 0-39 yards</td><td style={{ padding: 8, textAlign: "right" }}>3</td>
            </tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Field goal, 40-49 yards</td><td style={{ padding: 8, textAlign: "right" }}>4</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Field goal, 50+ yards</td><td style={{ padding: 8, textAlign: "right" }}>5</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Missed field goal</td><td style={{ padding: 8, textAlign: "right" }}>-1</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Extra point</td><td style={{ padding: 8, textAlign: "right" }}>1</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Missed extra point</td><td style={{ padding: 8, textAlign: "right" }}>-1</td></tr>

            <tr style={{ borderBottom: "0.5px solid var(--border)" }}>
              <td rowSpan={13} style={{ padding: 8, verticalAlign: "middle", fontWeight: 500 }}>Defense/Special Teams</td>
              <td style={{ padding: 8 }}>Sack</td><td style={{ padding: 8, textAlign: "right" }}>1</td>
            </tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Interception</td><td style={{ padding: 8, textAlign: "right" }}>2</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Fumble recovery</td><td style={{ padding: 8, textAlign: "right" }}>2</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Defensive/special teams touchdown</td><td style={{ padding: 8, textAlign: "right" }}>6</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Safety</td><td style={{ padding: 8, textAlign: "right" }}>2</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Blocked kick</td><td style={{ padding: 8, textAlign: "right" }}>2</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Points allowed: 0</td><td style={{ padding: 8, textAlign: "right" }}>10</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Points allowed: 1-6</td><td style={{ padding: 8, textAlign: "right" }}>7</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Points allowed: 7-13</td><td style={{ padding: 8, textAlign: "right" }}>4</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Points allowed: 14-20</td><td style={{ padding: 8, textAlign: "right" }}>1</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Points allowed: 21-27</td><td style={{ padding: 8, textAlign: "right" }}>0</td></tr>
            <tr style={{ borderBottom: "0.5px solid var(--border)" }}><td style={{ padding: 8 }}>Points allowed: 28-34</td><td style={{ padding: 8, textAlign: "right" }}>-1</td></tr>
            <tr><td style={{ padding: 8 }}>Points allowed: 35+</td><td style={{ padding: 8, textAlign: "right" }}>-4</td></tr>
          </tbody>
        </table>
        </>
      ),
    },
    {
      key: "Payouts",
      body: (
        <p style={P}>
          <strong style={{ color: "var(--text-primary)" }}>$20 buy-in per team. Winner take all:</strong> the champion (first place in the final standings) wins the whole pot, which is $20 times the number of teams. There are no weekly or runner-up prizes.
        </p>
      ),
    },
    {
      key: "Team management",
      body: (
        <p style={P}>
          Each team is owned by one person, signed in with a Google account. Team rosters and lineups are tied to that account.
        </p>
      ),
    },
  ];

  return (
    <div style={{ maxWidth: 480 }}>
      <h2 style={{ fontSize: 20, margin: "0 0 12px", fontWeight: 600, textAlign: "left" }}>League Rules</h2>

      {sections.map((sec) => {
        const open = openKey === sec.key;
        return (
          <div key={sec.key} className={`rules-sec${open ? " open" : ""}`}>
            <button
              className="rules-head"
              aria-expanded={open}
              onClick={() => setOpenKey(open ? null : sec.key)}
            >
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
          <span style={{ fontSize: 14 }}>{user.displayName}</span>
          <button onClick={signOutUser}>Sign out</button>
        </div>
      )}
    </div>
  );
}
