import { z } from 'zod';
import {
  awards,
  boards,
  career,
  decided,
  defaultMinimums,
  defaultPoints,
  fixtureStatus,
  formats,
  generateFixtures,
  isKnockout,
  leaderboard,
  resolveBracket,
  standings,
  tieCriteria,
  tournamentScore,
  winner,
  type Board,
  type Entry,
  type Game,
  type TournamentFormat,
} from 'engine';
import { rulesSchema, type MatchRules } from 'shared';
import type { fixtures, tournaments } from './schema';
import type { SquadRepository } from './squad';
import { loadMatch } from './matches';
import { aliasMap } from './cache';
import { playerRows } from './career';

const policySchema = z.object({
  win: z.int(),
  tie: z.int(),
  nr: z.int(),
  loss: z.int(),
  advance: z.int().positive().default(2),
  withdrawal: z.enum(['Walkover', 'Void']).default('Walkover'),
  venues: z.array(z.uuidv7()).default([]),
});
export type Policy = z.input<typeof policySchema>;
type Fixture = typeof fixtures.$inferSelect;
type Tournament = typeof tournaments.$inferSelect;
export const listTournaments = (r: SquadRepository) =>
  r.db.all<Tournament>(
    'select * from tournaments where deleted_at is null order by created_at desc,id',
  );
export function createTournament(
  r: SquadRepository,
  input: {
    name: string;
    format: TournamentFormat;
    ids: string[];
    double: boolean;
    overs: number;
    rules: MatchRules;
    points: Policy;
    order: readonly string[];
    start: number | null;
    end: number | null;
    venueNames: string[];
  },
) {
  const name = z.string().trim().min(1).parse(input.name),
    format = z.enum(formats).parse(input.format),
    ids = z.array(z.uuidv7()).min(2).parse(input.ids),
    p = policySchema.parse(input.points);
  const overs = z.int().positive().parse(input.overs),
    rules = rulesSchema.parse(input.rules),
    order = z.array(z.enum(tieCriteria)).parse(input.order);
  if (new Set(ids).size !== ids.length || new Set(order).size !== order.length)
    throw Error('Choose distinct teams and tie-break criteria.');
  if (input.start !== null && input.end !== null && input.end < input.start)
    throw Error('End date precedes start date.');
  if (format === 'GROUPS_KO' && (ids.length < 4 || p.advance > Math.floor(ids.length / 2)))
    throw Error('Choose at least four teams and enough teams per group.');
  return r.db.transaction(() => {
    const id = r.newId(),
      now = r.now();
    const saved = new Set(r.listTeams().map((t) => t.id));
    if (ids.some((t) => !saved.has(t))) throw Error('Choose active teams.');
    const entries = ids.map((team, i) => ({
      id: team,
      group: format === 'GROUPS_KO' ? ['A', 'B'][i % 2]! : '',
      withdrawn: false,
    }));
    for (const label of new Set(input.venueNames.map((s) => s.trim()).filter(Boolean))) {
      const old = r.db.all<{ id: string }>(
        'select id from venues where name=? collate nocase and deleted_at is null limit 1',
        label,
      )[0];
      const venue = old?.id ?? r.newId();
      if (!old)
        r.db.run(
          "insert into venues(id,name,venue_type,created_at,updated_at,device_id,version) values(?,?,'OTHER',?,?,?,1)",
          venue,
          label,
          now,
          now,
          r.device,
        );
      p.venues.push(venue);
    }
    r.db.run(
      'insert into tournaments(id,name,format,double_round_robin,default_overs,default_rules_json,points_json,tiebreak_order_json,start_date,end_date,status,created_at,updated_at,device_id,version) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)',
      id,
      name,
      format,
      +input.double,
      overs,
      JSON.stringify(rules),
      JSON.stringify(p),
      JSON.stringify(order),
      input.start,
      input.end,
      'LIVE',
      now,
      now,
      r.device,
    );
    entries.forEach((e, i) =>
      r.db.run(
        'insert into tournament_teams(tournament_id,team_id,group_name,seed,created_at,updated_at,device_id,version) values(?,?,?,?,?,?,?,1)',
        id,
        e.id,
        e.group,
        i + 1,
        now,
        now,
        r.device,
      ),
    );
    generateFixtures(format, entries, input.double, p.advance).forEach((g, i) =>
      insertFixture(r, id, i + 1, g, p.venues[0] ?? null),
    );
    return id;
  });
}
function insertFixture(
  r: SquadRepository,
  id: string,
  no: number,
  g: { round: string; group: string; a: string | null; b: string | null },
  venue: string | null,
) {
  const now = r.now();
  r.db.run(
    "insert into fixtures(id,tournament_id,round,group_name,match_no,team_a_id,team_b_id,venue_id,status,created_at,updated_at,device_id,version) values(?,?,?,?,?,?,?,?,'Scheduled',?,?,?,1)",
    r.newId(),
    id,
    g.round,
    g.group,
    no,
    g.a,
    g.b,
    venue,
    now,
    now,
    r.device,
  );
}
export function tournamentView(r: SquadRepository, id: string) {
  const t = r.db.all<Tournament>(
    'select * from tournaments where id=? and deleted_at is null',
    id,
  )[0];
  if (!t) throw Error('Tournament unavailable.');
  const format = z.enum(formats).parse(t.format),
    policy = policySchema.parse(JSON.parse(t.points_json)),
    order = z.array(z.enum(tieCriteria)).parse(JSON.parse(t.tiebreak_order_json));
  const entries: Entry[] = r.db
    .all<{ id: string; group_name: string | null; withdrawn: number }>(
      'select team_id id,group_name,withdrawn from tournament_teams where tournament_id=? and deleted_at is null order by seed,team_id',
      id,
    )
    .map((e) => ({ id: e.id, group: e.group_name ?? '', withdrawn: !!e.withdrawn }));
  const stored = r.db.all<Fixture>(
    'select * from fixtures where tournament_id=? and deleted_at is null order by match_no',
    id,
  );
  const aliases = aliasMap(r.db),
    totals = new Map<string, { points: number; fielding: number }>();
  const history = stored.filter((f) => f.status === 'Replayed');
  const active = stored.filter((f) => f.status !== 'Replayed');
  const games = stored.flatMap((f) => {
    const pair = { a: f.team_a_id, b: f.team_b_id, round: f.round, group: f.group_name ?? '' };
    const state = f.match_id ? loadMatch(r, f.match_id) : null,
      score = state ? tournamentScore(state) : null;
    if (state && score)
      for (const row of awards(state).breakdown) {
        const player = aliases.get(row.id) ?? row.id,
          v = totals.get(player) ?? { points: 0, fielding: 0 };
        v.points += row.points;
        v.fielding += row.fielding;
        totals.set(player, v);
      }
    if (f.status === 'Replayed') return [];
    return [
      {
        ...pair,
        score,
        status: score
          ? 'Complete'
          : state
            ? 'Live'
            : ['Walkover A', 'Walkover B', 'Void'].includes(f.status)
              ? f.status
              : fixtureStatus(pair, entries, policy.withdrawal, false),
      } satisfies Game,
    ];
  });
  const table = standings(entries, games, policy, order),
    resolved = resolveBracket(games, entries, format, policy.advance, table, policy.withdrawal);
  const schedule = resolved.map((g, i) => ({ ...g, fixture: active[i]!, winner: winner(g) }));
  const final = schedule.find((g) => g.round === 'Final');
  const done = schedule.length > 0 && schedule.every(decided) && (!final || !!final.winner);
  return {
    t,
    format,
    entries,
    policy,
    order,
    table,
    schedule,
    history,
    totals,
    done,
    champion: final?.winner ?? (done ? (table.find((e) => !e.withdrawn)?.id ?? null) : null),
  };
}
export function scheduleReplay(r: SquadRepository, id: string, fixture: string) {
  r.db.transaction(() => {
    const g = tournamentView(r, id).schedule.find((g) => g.fixture.id === fixture);
    if (!g || !isKnockout(g.round) || !g.score || g.winner)
      throw Error('Only an undecided knockout match can be replayed.');
    r.db.run(
      "update fixtures set status='Replayed',updated_at=?,device_id=?,version=version+1 where id=?",
      r.now(),
      r.device,
      fixture,
    );
    insertFixture(r, id, g.fixture.match_no, g, g.fixture.venue_id);
  });
}
export function tournamentStats(
  r: SquadRepository,
  id: string,
  totals: ReturnType<typeof tournamentView>['totals'],
  min = defaultMinimums,
) {
  const rows = playerRows(r.db, { tournamentId: id });
  const rankings = Object.fromEntries(boards.map((b) => [b, leaderboard(rows, b, min)])) as Record<
    Board,
    ReturnType<typeof leaderboard>
  >;
  const byPoints = (k: 'points' | 'fielding') =>
    [...totals]
      .filter(([, p]) => p[k] > 0)
      .sort((a, b) => b[1][k] - a[1][k] || a[0].localeCompare(b[0]))[0]?.[0];
  const econ = new Map<string, number>();
  for (const p of rankings.Wickets.filter((p) => p.value === rankings.Wickets[0]?.value)) {
    econ.set(p.id, career(rows.filter((r) => r.playerId === p.id)).economy ?? Infinity);
  }
  const bowler = rankings.Wickets.filter((p) => p.value > 0).sort(
    (a, b) =>
      b.value - a.value ||
      (econ.get(a.id) ?? Infinity) - (econ.get(b.id) ?? Infinity) ||
      a.id.localeCompare(b.id),
  )[0]?.id;
  return {
    rankings,
    winners: {
      'Player of the tournament': byPoints('points'),
      'Best batter': rankings.Runs.find((p) => p.value > 0)?.id,
      'Best bowler': bowler,
      'Most sixes': rankings.Sixes.find((p) => p.value > 0)?.id,
      'Best fielder': byPoints('fielding'),
      'Best keeper': rankings['Keeper dismissals'].find((p) => p.value > 0)?.id,
    },
  };
}
export function withdraw(r: SquadRepository, id: string, team: string) {
  r.db.transaction(() => {
    const v = tournamentView(r, id);
    if (v.schedule.some((g) => g.status === 'Live' && (g.a === team || g.b === team)))
      throw Error('Finish the live match before withdrawing.');
    if (!v.entries.some((e) => e.id === team && !e.withdrawn))
      throw Error('Choose an active tournament team.');
    const changed = v.entries.map((e) => ({ ...e, withdrawn: e.withdrawn || e.id === team }));
    for (const g of v.schedule.filter(
      (g) => g.status === 'Scheduled' && (g.a === team || g.b === team),
    )) {
      r.db.run(
        'update fixtures set team_a_id=?,team_b_id=?,status=?,updated_at=?,device_id=?,version=version+1 where id=?',
        g.a,
        g.b,
        fixtureStatus(g, changed, v.policy.withdrawal, false),
        r.now(),
        r.device,
        g.fixture.id,
      );
    }
    r.db.run(
      'update tournament_teams set withdrawn=1,version=version+1,updated_at=? where tournament_id=? and team_id=?',
      r.now(),
      id,
      team,
    );
  });
}
export function editFixture(
  r: SquadRepository,
  id: string,
  fixture: string | null,
  a: string,
  b: string,
  date: number | null,
  venue: string | null,
) {
  r.db.transaction(() => {
    const v = tournamentView(r, id),
      g = v.schedule.find((g) => g.fixture.id === fixture);
    if (
      (fixture && !g) ||
      g?.fixture.match_id ||
      (g && ['Walkover A', 'Walkover B', 'Void'].includes(g.status))
    )
      throw Error('Only unstarted fixtures can be edited.');
    if (!g && v.format !== 'CUSTOM') throw Error('Add fixtures in a custom tournament.');
    if (venue && !v.policy.venues.includes(venue)) throw Error('Choose a tournament venue.');
    if (!g || !isKnockout(g.round)) {
      if (
        a === b ||
        [a, b].some(
          (t) =>
            !v.entries.some(
              (e) => e.id === t && !e.withdrawn && (!g?.group || g.group === e.group),
            ),
        )
      )
        throw Error('Choose two active teams in the same group.');
    } else if (a !== (g.a ?? '') || b !== (g.b ?? ''))
      throw Error('Bracket places are earned from results.');
    if (!g) {
      insertFixture(
        r,
        id,
        (v.schedule.at(-1)?.fixture.match_no ?? 0) + 1,
        { a, b, group: '', round: 'Custom' },
        venue,
      );
    }
    const fid =
      g?.fixture.id ??
      r.db.all<{ id: string }>(
        'select id from fixtures where tournament_id=? order by match_no desc limit 1',
        id,
      )[0]!.id;
    r.db.run(
      'update fixtures set team_a_id=?,team_b_id=?,scheduled_at=?,venue_id=?,updated_at=?,version=version+1 where id=?',
      a || null,
      b || null,
      date,
      venue,
      r.now(),
      fid,
    );
  });
}
export function availableFixtures(r: SquadRepository) {
  return listTournaments(r).flatMap((t) =>
    tournamentView(r, t.id).schedule.flatMap((g) =>
      g.status === 'Scheduled' && g.a && g.b
        ? [
            {
              id: g.fixture.id,
              tournament_id: t.id,
              team_a_id: g.a,
              team_b_id: g.b,
              overs: t.default_overs,
              rules: rulesSchema.parse(JSON.parse(t.default_rules_json)),
            },
          ]
        : [],
    ),
  );
}
export { defaultPoints };
