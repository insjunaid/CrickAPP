import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { replay } from 'engine';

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
});
