import type { MatchState } from './types';
import { rate } from './scorecard';

export function analysis(s: MatchState) {
  return s.match.innings.map((i) => {
    const totalOvers = i.quota / i.bpo,
      powerplay = Math.min(
        totalOvers,
        s.match.config.rules.powerplayOvers ?? Math.round(totalOvers * 0.3),
      ),
      death = Math.max(powerplay, totalOvers - Math.round(totalOvers * 0.2));
    const overs: { over: number; runs: number; wickets: number }[] = [];
    const phases = { powerplay: 0, middle: 0, death: 0 };
    let balls = 0;
    const worm = i.deliveries.map((d) => {
      balls += Number(d.legal);
      const bar = overs[d.over] ?? { over: d.over, runs: 0, wickets: 0 };
      bar.runs += d.runs;
      bar.wickets += Number(Boolean(d.payload.wicket));
      overs[d.over] = bar;
      phases[d.over < powerplay ? 'powerplay' : d.over >= death ? 'death' : 'middle'] += d.runs;
      return { balls, runs: d.score, rate: rate(d.score, balls, i.bpo) };
    });
    return {
      worm,
      manhattan: overs,
      runRate: worm.map((p) => p.rate),
      phases,
      extras: i.extras,
      partnerships: i.partnerships,
      fow: i.fow,
      wagon: i.deliveries.flatMap((d) =>
        d.payload.shot ? [{ batter: d.striker, runs: d.payload.batRuns, ...d.payload.shot }] : [],
      ),
    };
  });
}
