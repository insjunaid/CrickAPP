import { z } from 'zod';
import { count, delivery, id, positive, rulesSchema } from './match-config';
const end = z.enum(['STRIKER', 'NON_STRIKER']);
const batterEnd = z.strictObject({ batterId: id, end });
export const ballSchema = z.strictObject({
  delivery,
  batRuns: count,
  byes: count,
  legByes: count,
  wideRunsRan: count,
  isBoundary: z.boolean(),
  completedRuns: count.optional(),
  wicket: z
    .strictObject({
      kind: z.string().min(1),
      outBatterId: id,
      fielderId: id.optional(),
      fielder2Id: id.optional(),
      isSubFielder: z.boolean().optional(),
      end: end.optional(),
      crossed: z.boolean().optional(),
    })
    .optional(),
  shot: z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
});
const award = z.enum([
  'POTM',
  'BEST_BATTER',
  'BEST_BOWLER',
  'MOST_SIXES',
  'MOST_FOURS',
  'BEST_ECONOMY',
  'BEST_FIELDER',
  'HIGHEST_SR',
  'MOST_DOTS',
  'BEST_PARTNERSHIP',
]);
const envelope = { id, matchId: id, seq: positive, createdAt: count, deviceId: id };
function event<K extends string, P extends z.ZodType>(type: K, payload: P) {
  return z.strictObject({ ...envelope, type: z.literal(type), payload });
}
const target = z.strictObject({ targetEventId: id });
export const eventSchema = z.discriminatedUnion('type', [
  event('TOSS', z.strictObject({ winnerTeamId: id, decision: z.enum(['BAT', 'BOWL']) })),
  event(
    'INNINGS_START',
    z.strictObject({
      battingTeamId: id,
      strikerId: id,
      nonStrikerId: id.nullable(),
      bowlerId: id,
      isSuperOver: z.boolean().optional(),
    }),
  ),
  event('BALL', ballSchema),
  event('NEW_OVER', z.strictObject({ bowlerId: id })),
  event(
    'CHANGE_BOWLER',
    z.strictObject({ bowlerId: id, reason: z.enum(['INJURY', 'OTHER']).optional() }),
  ),
  event('BATTER_IN', batterEnd),
  event('RETURN_BATTER', batterEnd),
  event('SET_STRIKER', z.strictObject({ strikerId: id })),
  event('RETIRE', z.strictObject({ batterId: id, kind: z.enum(['HURT', 'OUT', 'NOT_OUT_RULE']) })),
  event(
    'DISMISS_WITHOUT_DELIVERY',
    z.strictObject({ batterId: id, kind: z.literal('TIMED_OUT'), end }),
  ),
  event('PENALTY', z.strictObject({ toTeamId: id, runs: positive })),
  event('ADD_PLAYER', z.strictObject({ teamId: id, playerId: id })),
  event('SUB_FIELDER', z.strictObject({ teamId: id, playerId: id, replacing: id.optional() })),
  event(
    'CHANGE_OVERS',
    z.strictObject({ oversPerInnings: positive, revisedTarget: positive.optional() }),
  ),
  event(
    'RULES_CHANGED',
    z.strictObject({
      patch: rulesSchema
        .extend({ allowQuotaFallback: z.boolean(), bowlOutAttempts: positive })
        .partial(),
    }),
  ),
  event('END_INNINGS', z.strictObject({ reason: z.enum(['DECLARED', 'CONCEDED', 'MANUAL']) })),
  event(
    'MATCH_END',
    z.strictObject({
      kind: z.enum(['ABANDONED', 'NO_RESULT', 'CONCEDED']),
      winnerTeamId: id.optional(),
    }),
  ),
  event(
    'AWARD_OVERRIDE',
    z.strictObject({
      award,
      playerId: id,
      partnership: z.strictObject({ innings: count, stand: count }).optional(),
    }),
  ),
  event('BOWL_OUT_ATTEMPT', z.strictObject({ teamId: id, bowlerId: id, hit: z.boolean() })),
  event('UNDO', target),
  event('REDO', target),
  event(
    'EDIT_EVENT',
    z.strictObject({
      targetEventId: id,
      newPayload: z.union([ballSchema, z.strictObject({ bowlerId: id }), z.json()]),
    }),
  ),
  event('REOPEN_MATCH', z.strictObject({})),
]);
export type MatchEvent = z.infer<typeof eventSchema>;
export type EventOf<K extends MatchEvent['type']> = Extract<MatchEvent, { type: K }>;
export type BallPayload = z.infer<typeof ballSchema>;
export type AwardCode = z.infer<typeof award>;
