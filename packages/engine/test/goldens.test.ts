import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { replay, scorecard, result, awards, analysis, commentary } from '../src';
const folder = new URL('./fixtures/', import.meta.url);
it.each(readdirSync(folder))('golden scorebook %s', (file) => {
  const fixture = JSON.parse(readFileSync(new URL(file, folder), 'utf8'));
  const r = replay(fixture.config, fixture.events);
  if (!r.ok) throw Error(JSON.stringify(r));
  expect(scorecard(r.state)).toEqual(fixture.expectedScorecard);
  expect(result(r.state)).toMatchObject(fixture.expectedResult);
  expect(awards(r.state).winners.POTM).toBeTruthy();
  expect(analysis(r.state)).toHaveLength(fixture.expectedScorecard.length);
  expect(commentary(r.state).length).toBeGreaterThan(0);
});
