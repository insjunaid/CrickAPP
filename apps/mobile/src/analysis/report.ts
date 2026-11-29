import { awards, scorecard, resultText, formatOvers, type MatchState } from 'engine';
import type { AwardCode } from 'shared';
export const awardLabels: Record<AwardCode, string> = {
  POTM: 'Player of the match',
  BEST_BATTER: 'Best batter',
  BEST_BOWLER: 'Best bowler',
  MOST_SIXES: 'Most sixes',
  MOST_FOURS: 'Most fours',
  BEST_ECONOMY: 'Best economy',
  BEST_FIELDER: 'Best fielder',
  HIGHEST_SR: 'Highest strike rate',
  MOST_DOTS: 'Most dot balls',
  BEST_PARTNERSHIP: 'Best partnership',
};
export type Table = { title: string; columns: string[]; rows: string[][] };
export function reportFor(state: MatchState, names: Record<string, string>) {
  const cards = scorecard(state),
    honors = awards(state);
  const name = (id: string) => names[id] ?? 'Unknown player';
  const innings = cards.map((c, index) => {
    const heading = (c.superOver ? 'Super over · ' : '') + name(c.teamId);
    const score = c.runs + '/' + c.wickets + ' (' + c.overs + ')';
    const tables: Table[] = [
      {
        title: 'Batting',
        columns: ['Batter', 'R', 'B', '4s', '6s', 'SR'],
        rows: c.batting.map((b) => [
          name(b.id) +
            '\n' +
            b.dismissal.replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi, name),
          String(b.runs),
          String(b.balls),
          String(b.fours),
          String(b.sixes),
          b.strikeRate?.toFixed(1) ?? '—',
        ]),
      },
      {
        title: 'Bowling',
        columns: ['Bowler', 'O', 'M', 'R', 'W', 'Econ', 'Dots', 'WD', 'NB'],
        rows: c.bowling.map((b) => [
          name(b.id),
          b.overs,
          String(b.maidens),
          String(b.runs),
          String(b.wickets),
          b.economy?.toFixed(2) ?? '—',
          String(b.dots),
          String(b.wides),
          String(b.noBalls),
        ]),
      },
      {
        title: 'Extras',
        columns: ['Wide', 'No-ball', 'Bye', 'Leg bye', 'Penalty'],
        rows: [[c.extras.w, c.extras.nb, c.extras.b, c.extras.lb, c.extras.pen].map(String)],
      },
      {
        title: 'Fall of wickets',
        columns: ['Batter', 'Score', 'Over'],
        rows: c.fow.map((f) => [
          name(f.id),
          f.runs + '/' + f.wickets,
          formatOvers(f.balls, state.match.innings[index]!.bpo),
        ]),
      },
    ];
    return { heading, score, tables, didNotBat: c.didNotBat.map(name) };
  });
  return {
    title: state.match.config.teams.map((t) => name(t.teamId)).join(' vs '),
    result: resultText(state, names) ?? 'In progress',
    innings,
    honors,
  };
}
export type Report = ReturnType<typeof reportFor>;
const escape = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export function scorecardHtml(report: Report) {
  return (
    '<!doctype html><html><head><meta charset="utf-8"><style>@page{margin:16mm}body{font:13px Helvetica,Arial;color:#17202b}h1{font-size:30px}h2{margin-top:28px;border-bottom:3px solid #668400}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px;border-bottom:1px solid #ccd3d9;white-space:pre-line}tr{break-inside:avoid}thead{display:table-header-group}h2,h3{break-after:avoid}</style></head><body><b>PitchPro</b><h1>' +
    escape(report.title) +
    '</h1><p>' +
    escape(report.result) +
    '</p>' +
    report.innings
      .map(
        (i) =>
          '<h2>' +
          escape(i.heading) +
          ' · ' +
          escape(i.score) +
          '</h2>' +
          i.tables
            .map(
              (t) =>
                '<h3>' +
                t.title +
                '</h3><table><thead><tr>' +
                t.columns.map((h) => '<th>' + h + '</th>').join('') +
                '</tr></thead><tbody>' +
                t.rows
                  .map(
                    (r) => '<tr>' + r.map((v) => '<td>' + escape(v) + '</td>').join('') + '</tr>',
                  )
                  .join('') +
                '</tbody></table>',
            )
            .join('') +
          '<p>Did not bat · ' +
          (i.didNotBat.map(escape).join(', ') || '—') +
          '</p>',
      )
      .join('') +
    '</body></html>'
  );
}
