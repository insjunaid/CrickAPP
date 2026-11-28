import { configSchema, eventSchema, type MatchConfig, type MatchEvent } from 'shared';
import { reduce } from './reducer';
import { deriveResult } from './result';
import {
  copy,
  failure,
  fresh,
  MatchState,
  type ReplayResult,
  type Match,
  type Failure,
} from './types';
const undoable = new Set<MatchEvent['type']>([
  'BALL',
  'NEW_OVER',
  'CHANGE_BOWLER',
  'BATTER_IN',
  'SET_STRIKER',
  'RETIRE',
  'RETURN_BATTER',
  'PENALTY',
  'END_INNINGS',
  'INNINGS_START',
  'DISMISS_WITHOUT_DELIVERY',
  'BOWL_OUT_ATTEMPT',
]);
type Ordinary = Parameters<typeof reduce>[1];
function fold(m: Match, event: Ordinary): Failure | undefined {
  const err = reduce(m, event);
  if (err)
    return {
      ...err,
      failedEventId: event.id,
      reason: 'Event ' + event.seq + ' (' + event.type + '): ' + err.reason,
    };
}
function rebuild(config: MatchConfig, events: MatchEvent[]): ReplayResult {
  let m = fresh(config),
    reopened = false;
  const active: Ordinary[] = [],
    voided = new Set<string>(),
    redo: string[] = [];
  const ids = new Map<string, MatchEvent>(),
    log: MatchEvent[] = [];
  for (const event of events) {
    const err = (code: string, reason: string) => failure(code, reason, event.id);
    if (event.matchId !== config.matchId) return err('MATCH_ID', 'Event belongs to another match');
    const prior = ids.get(event.id);
    if (prior) {
      if (JSON.stringify(prior) === JSON.stringify(event)) continue;
      return err('EVENT_ID', 'Conflicting event ID');
    }
    if (log.at(-1)?.seq === event.seq) return err('EVENT_SEQ', 'Duplicate match sequence');
    ids.set(event.id, event);
    log.push(event);
    if (event.type === 'REOPEN_MATCH') {
      if (!deriveResult(m)) return err('REOPEN', 'Only a completed match can be reopened');
      reopened = true;
      redo.length = 0;
      continue;
    }
    if (event.type !== 'UNDO' && event.type !== 'REDO' && event.type !== 'EDIT_EVENT') {
      const invalid = fold(m, event);
      if (invalid) return invalid;
      active.push(event);
      redo.length = 0;
      reopened = false;
      continue;
    }
    const target = event.payload.targetEventId;
    if (event.type === 'UNDO') {
      const latest = [...active].reverse().find((e) => undoable.has(e.type) && !voided.has(e.id));
      if (latest?.id !== target)
        return err('UNDO_ORDER', 'Undo the most recent active scoring event');
      voided.add(target);
      redo.push(target);
    } else if (event.type === 'REDO') {
      if (redo.pop() !== target) return err('REDO_ORDER', 'Redo is unavailable for this event');
      voided.delete(target);
    } else {
      if (deriveResult(m) && !reopened)
        return err('REOPEN_REQUIRED', 'Reopen the match before editing');
      const index = active.findIndex((e) => e.id === target),
        old = active[index];
      if (!old || voided.has(target) || (old.type !== 'BALL' && old.type !== 'NEW_OVER'))
        return err('EDIT_TARGET', 'Edit an active ball or over selection');
      const replacement = eventSchema.safeParse({ ...old, payload: event.payload.newPayload });
      if (!replacement.success) return err('INVALID_EDIT', replacement.error.message);
      active[index] = replacement.data as Ordinary;
      redo.length = 0;
    }
    reopened = false;
    m = fresh(config);
    for (const e of active) {
      if (voided.has(e.id)) continue;
      const problem = fold(m, e);
      if (problem) return problem;
    }
  }
  return { ok: true, state: new MatchState(m, config, log) };
}
export function replay(config: unknown, events: readonly unknown[]): ReplayResult {
  const c = configSchema.safeParse(config);
  if (!c.success) return failure('INVALID_CONFIG', c.error.message);
  const parsed: MatchEvent[] = [];
  for (const input of events) {
    const e = eventSchema.safeParse(input);
    if (!e.success)
      return failure(
        'INVALID_EVENT',
        e.error.message,
        typeof input === 'object' && input !== null && 'id' in input && typeof input.id === 'string'
          ? input.id
          : undefined,
      );
    parsed.push(e.data);
  }
  return rebuild(
    c.data,
    parsed.sort((a, b) => a.seq - b.seq),
  );
}
export function applyEvent(state: MatchState, input: unknown): ReplayResult {
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return failure('INVALID_EVENT', parsed.error.message);
  const e = parsed.data,
    old = state.events.find((p) => p.id === e.id);
  if (old)
    return JSON.stringify(old) === JSON.stringify(e)
      ? { ok: true, state }
      : failure('EVENT_ID', 'Conflicting event ID', e.id);
  if (e.matchId !== state.initialConfig.matchId)
    return failure('MATCH_ID', 'Event belongs to another match', e.id);
  if (e.seq <= (state.events.at(-1)?.seq ?? 0))
    return failure('EVENT_SEQ', 'Append events in increasing sequence', e.id);
  const log = [...state.events, e];
  if (
    e.type === 'UNDO' ||
    e.type === 'REDO' ||
    e.type === 'EDIT_EVENT' ||
    e.type === 'REOPEN_MATCH'
  )
    return rebuild(state.initialConfig, log);
  const next = copy(state.match);
  return fold(next, e) ?? { ok: true, state: new MatchState(next, state.initialConfig, log) };
}
export function validate(state: MatchState, input: unknown) {
  const outcome = applyEvent(state, input);
  return outcome.ok ? { ok: true as const } : outcome;
}
export const canApply = validate;

function history(state: MatchState) {
  const inactive = new Set<string>(),
    redo: string[] = [];
  for (const e of state.events) {
    if (e.type === 'UNDO') {
      inactive.add(e.payload.targetEventId);
      redo.push(e.payload.targetEventId);
    } else if (e.type === 'REDO') {
      inactive.delete(e.payload.targetEventId);
      redo.pop();
    } else redo.length = 0;
  }
  return { inactive, redo };
}
export function historyTargets(state: MatchState) {
  const { inactive, redo } = history(state);
  return {
    undo: [...state.events].reverse().find((e) => undoable.has(e.type) && !inactive.has(e.id))?.id,
    redo: redo.at(-1),
  };
}
export function laterUndoTargets(state: MatchState, target: string) {
  const { inactive } = history(state);
  const index = state.events.findIndex((e) => e.id === target);
  if (index < 0 || inactive.has(target)) return [];
  return state.events
    .slice(index + 1)
    .reverse()
    .filter((e) => undoable.has(e.type) && !inactive.has(e.id))
    .map((e) => e.id);
}
export function contextBeforeBall(state: MatchState, target: string): Match | undefined {
  const { inactive } = history(state);
  if (inactive.has(target)) return;
  const edits = new Map(
    state.events
      .filter((e) => e.type === 'EDIT_EVENT')
      .map((e) => [e.payload.targetEventId, e.payload.newPayload]),
  );
  const match = fresh(state.initialConfig);
  for (const event of state.events) {
    if (event.id === target) return event.type === 'BALL' ? match : undefined;
    if (
      inactive.has(event.id) ||
      event.type === 'UNDO' ||
      event.type === 'REDO' ||
      event.type === 'EDIT_EVENT' ||
      event.type === 'REOPEN_MATCH'
    )
      continue;
    const effective = edits.has(event.id)
      ? (eventSchema.parse({ ...event, payload: edits.get(event.id) }) as Ordinary)
      : event;
    if (fold(match, effective)) return;
  }
}
