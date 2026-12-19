// Which teams are mathematically out of the title race, and which has
// clinched it. Only flags what is CERTAIN:
//  - Each week the top half of teams earn League Points (with 8 teams:
//    4/3/2/1, the rest 0), so a team can gain at most H = floor(teams / 2)
//    per week, and a team ahead gains at least 0.
//  - A team is OUT when some team ahead of it leads by MORE than
//    H x weeks left. A tie on the last day stays alive (the tiebreakers
//    can't be known in advance).
//  - A team has CLINCHED when it leads every other team by more than
//    H x weeks left (so everyone else is out).
// The current week counts as "left" until it is complete.
export const REGULAR_SEASON_WEEKS = 18;

// standings: [{ id, leaguePoints }]; returns { [teamId]: "out" | "clinched" }
export function titleStatus(standings, weeksLeft) {
  const n = standings.length;
  const status = {};
  if (n < 2 || weeksLeft < 0) return status;
  const reach = Math.floor(n / 2) * weeksLeft;
  const best = Math.max(...standings.map((s) => s.leaguePoints));
  standings.forEach((s) => {
    if (best > s.leaguePoints + reach) status[s.id] = "out";
  });
  const leaders = standings.filter((s) => s.leaguePoints === best);
  if (leaders.length === 1) {
    const others = standings.filter((s) => s !== leaders[0]);
    if (others.every((s) => best > s.leaguePoints + reach)) status[leaders[0].id] = "clinched";
  }
  return status;
}

export function weeksLeftAfter(completedWeeks) {
  return Math.max(0, REGULAR_SEASON_WEEKS - completedWeeks);
}
