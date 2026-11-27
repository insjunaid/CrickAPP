import fc from 'fast-check';
import { it, expect } from 'vitest';
import { nextPrompts, replay } from '../src';
import { Game, config, y, A, B, wicket } from './helpers';
it('valid random streams conserve batter and bowler totals, respect quota, and round-trip undo/redo', () => {
  fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 6 })), {
        minLength: 1,
        maxLength: 45,
      }),
      fc.integer({ min: 1, max: 8 }),
      fc.boolean(),
      fc.boolean(),
      (actions, bpo, rebowl, single) => {
        const g = new Game(
          config(
            {
              ballsPerOver: bpo,
              wideRebowl: rebowl,
              singleBatting: single,
              allowConsecutiveOvers: true,
              maxOversPerBowler: null,
            },
            3,
          ),
        );
        const ids: string[] = [];
        for (const [action, runs] of actions) {
          if (g.i.end) break;
          if (nextPrompts(g.state).includes('NEED_NEW_BATTER')) {
            const id = g.i.battingSquad.find((id) => !g.i.batting.some((p) => p.id === id))!;
            ids.push(
              g.add('BATTER_IN', { batterId: id, end: g.i.striker ? 'NON_STRIKER' : 'STRIKER' }),
            );
          }
          if (g.i.needsBowler) ids.push(g.add('NEW_OVER', { bowlerId: y }));
          if (action === 0) ids.push(g.add('PENALTY', { toTeamId: runs % 2 ? A : B, runs: 5 }));
          else
            ids.push(
              g.ball(
                action === 1
                  ? { delivery: 'WIDE', wideRunsRan: runs }
                  : action === 2
                    ? { delivery: 'NO_BALL', batRuns: runs }
                    : action === 3
                      ? { byes: runs }
                      : action === 4
                        ? { legByes: runs }
                        : action === 5
                          ? {
                              wicket: wicket('RUN_OUT', g.i.striker!, {
                                fielderId: y,
                                end: 'STRIKER',
                              }),
                            }
                          : { batRuns: runs, isBoundary: runs === 4 || runs === 6 },
              ),
            );
          const i = g.i;
          expect(i.runs).toBe(
            i.batting.reduce((n, p) => n + p.runs, 0) +
              Object.values(i.extras).reduce((a, b) => a + b),
          );
          expect(i.runs).toBe(
            i.bowling.reduce((n, p) => n + p.conceded, 0) + i.extras.b + i.extras.lb + i.extras.pen,
          );
          expect(i.balls).toBeLessThanOrEqual(i.quota);
        }
        const original = g.state.match;
        const n = actions[0]![1] + 1;
        const tail = ids.slice(-n);
        for (const id of [...tail].reverse()) g.undo(id);
        for (const id of tail) g.redo(id);
        expect(g.state.match).toEqual(original);
        const restored = replay(g.config, g.log);
        expect(restored.ok && restored.state.match).toEqual(original);
      },
    ),
    { numRuns: 120, seed: 20261127 },
  );
});
