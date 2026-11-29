import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { applyEvent, replay, awards } from 'engine';
import { v7 } from 'uuid';
import { reportFor, scorecardHtml } from '../src/analysis/report';
it('exports complete replayed figures and escapes names in PDF markup', () => {
  const fixture = JSON.parse(
    readFileSync(
      new URL('../../../packages/engine/test/fixtures/gully-six-overs.json', import.meta.url),
      'utf8',
    ),
  );
  const loaded = replay(fixture.config, fixture.events);
  if (!loaded.ok) throw Error(loaded.reason);
  const team = loaded.state.match.config.teams[0].teamId,
    report = reportFor(loaded.state, { ...fixture.names, [team]: '<Reds & Co>' });
  expect(report.innings.map((i) => i.score)).toEqual(['24/0 (6.0)', '12/0 (6.0)']);
  const html = scorecardHtml(report);
  expect(html).toContain('&lt;Reds &amp; Co&gt;');
  expect(html).not.toContain('<Reds');
  expect(html).toContain('Fall of wickets');
  const pair = loaded.state.match.innings[1]!.partnerships[0]!,
    event = {
      ...loaded.state.events.at(-1)!,
      seq: loaded.state.events.at(-1)!.seq + 1,
      id: v7(),
      type: 'AWARD_OVERRIDE',
      payload: {
        award: 'BEST_PARTNERSHIP',
        playerId: pair.batters[0],
        partnership: { innings: 1, stand: 0 },
      },
    };
  const changed = applyEvent(loaded.state, event);
  if (!changed.ok) throw Error(changed.reason);
  expect(awards(changed.state).winners.BEST_PARTNERSHIP).toEqual(pair.batters);
  expect(replay(fixture.config, changed.state.events)).toMatchObject({ ok: true });
  expect(
    applyEvent(loaded.state, {
      ...event,
      payload: { ...event.payload, partnership: { innings: 1, stand: 99 } },
    }).ok,
  ).toBe(false);
});
