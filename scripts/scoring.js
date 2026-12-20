// League scoring rules, shared by the live score sync and the remaining-
// week projections sync so both score exactly the same way.

// Standard defense/special teams points-allowed scoring tiers.
export function getPointsAllowedScore(ptsAllowed) {
  if (ptsAllowed === 0) return 10;
  if (ptsAllowed <= 6) return 7;
  if (ptsAllowed <= 13) return 4;
  if (ptsAllowed <= 20) return 1;
  if (ptsAllowed <= 27) return 0;
  if (ptsAllowed <= 34) return -1;
  return -4; // 35+
}

export function calcFantasyPoints(stats) {
  let pts = 0;

  pts += (Number(stats.pass_yd) || 0) * 0.04;
  pts += (Number(stats.pass_td) || 0) * 4;
  pts -= (Number(stats.pass_int) || 0) * 1;

  pts += (Number(stats.rush_yd) || 0) * 0.1;
  pts += (Number(stats.rush_td) || 0) * 6;

  pts += (Number(stats.rec) || 0) * 1;
  pts += (Number(stats.rec_yd) || 0) * 0.1;
  pts += (Number(stats.rec_td) || 0) * 6;

  pts -= (Number(stats.fum_lost) || 0) * 2;

  pts += (Number(stats.pass_2pt) || 0) * 2;
  pts += (Number(stats.rush_2pt) || 0) * 2;
  pts += (Number(stats.rec_2pt) || 0) * 2;

  // Confirmed against real 2025 data (Sleeper player id 12961, week 6):
  // fgm_50_59 and fgm_50p are NOT separate additive categories — fgm_50p is
  // the umbrella "50+ yards" bucket, and fgm_50_59 is a narrower breakdown
  // WITHIN that same bucket describing the same kick. Summing both double-
  // counts every 50-59 yard field goal. Use fgm_50p alone.
  const fgm40_49 = Number(stats.fgm_40_49) || 0;
  const fgm50p = Number(stats.fgm_50p) || 0;
  const fgmTotal = Number(stats.fgm) || 0;
  const fgm0_39 = Math.max(0, fgmTotal - fgm40_49 - fgm50p);

  pts += fgm0_39 * 3;
  pts += fgm40_49 * 4;
  pts += fgm50p * 5;
  pts += (Number(stats.xpm) || 0) * 1;
  pts -= (Number(stats.fgmiss) || 0) * 1;
  pts -= (Number(stats.xpmiss) || 0) * 1;

  pts += (Number(stats.sack) || 0) * 1;
  pts += (Number(stats.int) || 0) * 2;
  pts += (Number(stats.fum_rec) || 0) * 2;
  pts += (Number(stats.def_td) || 0) * 6;
  pts += (Number(stats.safe) || 0) * 2;
  pts += (Number(stats.blk_kick) || 0) * 2;

  // DST points allowed (only applies to team defense entries, which carry
  // pts_allow; skip for individual players who won't have this field).
  if (stats.pts_allow !== undefined) {
    pts += getPointsAllowedScore(Number(stats.pts_allow));
  }

  return Math.round(pts * 100) / 100;
}
