import { z } from 'zod';
export const id = z.uuidv7();
export const count = z.int().nonnegative();
export const positive = z.int().positive();
export const delivery = z.enum(['LEGAL', 'WIDE', 'NO_BALL']);
export const ordinaryDismissals = [
  'BOWLED',
  'CAUGHT',
  'LBW',
  'RUN_OUT',
  'STUMPED',
  'HIT_WICKET',
  'HIT_TWICE',
  'OBSTRUCTING',
  'TIMED_OUT',
  'RETIRED_OUT',
] as const;
const customDismissal = z.strictObject({
  code: z
    .string()
    .min(1)
    .refine((code) => !ordinaryDismissals.some((k) => k === code)),
  label: z.string().min(1),
  creditBowler: z.boolean(),
  needsFielder: z.boolean(),
  allowedOn: z.array(delivery).min(1),
  allowedOnFreeHit: z.boolean().default(false),
});
export const rulesSchema = z.strictObject({
  ballsPerOver: positive,
  maxOversPerBowler: positive.nullable(),
  allowConsecutiveOvers: z.boolean(),
  allowQuotaFallback: z.boolean().default(false),
  wideRuns: count,
  noBallRuns: count,
  wideRebowl: z.boolean(),
  noBallRebowl: z.boolean(),
  freeHitOnNoBall: z.boolean(),
  lbwAllowed: z.boolean(),
  byesAllowed: z.boolean(),
  legByesAllowed: z.boolean(),
  lastManStanding: z.boolean(),
  singleBatting: z.boolean(),
  retireAtRuns: positive.nullable(),
  retireAtBalls: positive.nullable(),
  newBatterOnStrikeAfterCatch: z.boolean(),
  penaltyRunsValue: positive,
  tieBreaker: z.enum(['TIE', 'SUPER_OVER', 'SUPER_OVER_REPEAT', 'BOWL_OUT']),
  superOverWickets: positive,
  countSuperOverInCareerStats: z.boolean(),
  customDismissals: z
    .array(customDismissal)
    .refine((list) => new Set(list.map((d) => d.code)).size === list.length),
  powerplayOvers: count.nullable(),
  trialBall: z.boolean(),
  bowlOutAttempts: positive.default(5),
});
const member = z.strictObject({
  playerId: id,
  isCaptain: z.boolean().optional(),
  isViceCaptain: z.boolean().optional(),
  isKeeper: z.boolean().optional(),
});
const team = z.strictObject({
  teamId: id,
  squad: z
    .array(member)
    .min(1)
    .refine((s) => new Set(s.map((p) => p.playerId)).size === s.length, 'Duplicate squad member'),
});
export const configSchema = z
  .strictObject({
    matchId: id,
    format: z.enum(['LIMITED_OVERS', 'SINGLE_BATTING', 'SUPER_OVER_ONLY']),
    oversPerInnings: positive,
    rules: rulesSchema,
    teams: z.tuple([team, team]),
    commonPlayers: z
      .array(
        z.strictObject({
          playerId: id,
          homeTeamId: id,
          batsForBoth: z.boolean(),
          bowlsForBoth: z.boolean(),
        }),
      )
      .default([]),
    venueType: z.enum(['STADIUM', 'GROUND', 'TURF', 'BOX', 'GULLY', 'INDOOR', 'BEACH', 'OTHER']),
    ballType: z.enum(['LEATHER', 'SEASON', 'TENNIS', 'TAPE_TENNIS', 'RUBBER', 'PLASTIC', 'OTHER']),
    tournamentId: id.optional(),
    fixtureId: id.optional(),
  })
  .superRefine((c, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (c.teams[0].teamId === c.teams[1].teamId) issue('Choose two different teams');
    if (c.format === 'SINGLE_BATTING' && !c.rules.singleBatting)
      issue('Enable single batting for this format');
    const overlap = c.teams[0].squad
      .filter((p) => c.teams[1].squad.some((q) => q.playerId === p.playerId))
      .map((p) => p.playerId);
    if (
      new Set(c.commonPlayers.map((p) => p.playerId)).size !== c.commonPlayers.length ||
      c.commonPlayers.some(
        (p) => !overlap.includes(p.playerId) || !c.teams.some((t) => t.teamId === p.homeTeamId),
      ) ||
      overlap.some((id) => !c.commonPlayers.some((p) => p.playerId === id))
    )
      issue('Mark as common player?');
    for (const t of c.teams) {
      const eligible = t.squad.filter(
        (p) =>
          !c.commonPlayers.some(
            (q) => q.playerId === p.playerId && !q.batsForBoth && q.homeTeamId !== t.teamId,
          ),
      );
      if (eligible.length < (c.rules.singleBatting ? 1 : 2))
        issue('Select enough batters or enable single batting');
    }
  });
export type MatchConfig = z.infer<typeof configSchema>;
export type MatchRules = z.infer<typeof rulesSchema>;
export type DeliveryKind = z.infer<typeof delivery>;
