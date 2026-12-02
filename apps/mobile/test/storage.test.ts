/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import { zipSync, strToU8, unzipSync } from 'fflate';
import { v7 } from 'uuid';
import { migrate, type Connection } from '../src/db/storage';
import { SquadRepository } from '../src/db/squad';
import { startMatch, appendCommands, loadMatch } from '../src/db/matches';
import { scorecard, result, career, ICC_STANDARD, defaultPoints, tieCriteria } from 'engine';
import {
  createTournament,
  scheduleReplay,
  tournamentView,
  tournamentStats,
  availableFixtures,
  editFixture,
  withdraw,
} from '../src/db/tournaments';
import { playerRows } from '../src/db/career';
import { rebuild } from '../src/db/cache';
import { snapshot, snapshotJson, encodeJson, encode, decode, restore } from '../src/backup/archive';
import type { MatchConfig, MatchEvent } from 'shared';
const digest = async (s: string) => createHash('sha256').update(s).digest('hex');
const clean: (() => void)[] = [];
afterEach(() => {
  while (clean.length) clean.pop()!();
});
function open(file = ':memory:') {
  const native = new DatabaseSync(file);
  let closed = false;
  const close = () => {
    if (!closed) {
      native.close();
      closed = true;
    }
  };
  clean.push(close);
  const db: Connection = {
    exec: (q) => native.exec(q),
    run: (q, ...p) => {
      native.prepare(q).run(...p);
    },
    all: <T>(q: string, ...p: (string | number | null)[]) => native.prepare(q).all(...p) as T[],
    transaction<T>(fn: () => T) {
      native.exec('begin immediate');
      try {
        const r = fn();
        native.exec('commit');
        return r;
      } catch (e) {
        native.exec('rollback');
        throw e;
      }
    },
  };
  migrate(db);
  const repo = new SquadRepository(db, v7(), () => v7());
  return { db, repo, close };
}
it('eight-team offline cup matches every reference workbook row and advances the recorded semifinal winners', () => {
  const { repo } = open(),
    ids: string[] = [];
  for (let n = 1; n <= 8; n++) {
    const players = repo.quickAdd('Opener ' + n + ',Partner ' + n);
    ids.push(repo.saveTeam({ name: 'Team ' + n, short_name: 'T' + n, color: '#19755B' }, players));
  }
  const id = createTournament(repo, {
    name: 'Reference cup',
    format: 'GROUPS_KO',
    ids: [0, 4, 1, 5, 2, 6, 3, 7].map((i) => ids[i]!),
    double: false,
    overs: 1,
    rules: ICC_STANDARD,
    points: defaultPoints,
    order: tieCriteria,
    start: null,
    end: null,
    venueNames: ['Oval'],
  });
  const sheets = unzipSync(readFileSync(new URL('./fixtures/reference-cup.xlsx', import.meta.url)));
  function numbers(sheet: number, row: number, cols: string) {
    const xml = new TextDecoder().decode(sheets['xl/worksheets/sheet' + sheet + '.xml']);
    return [...cols].map((c) => {
      const cell = xml.match(new RegExp('<x:c r="' + c + row + '"[^>]*>([\\s\\S]*?)</x:c>'))?.[1];
      if (!cell) throw Error('Missing ' + c + row);
      return Number(cell.match(/<x:v>(.*?)<\/x:v>/)![1]);
    });
  }
  function play(
    first: number,
    second: number,
    firstRuns: number,
    secondRuns: number,
    firstBalls: number,
    secondBalls: number,
    bpo: number,
    allOut: boolean,
    abandoned = false,
  ) {
    const a = ids[first - 1]!,
      b = ids[second - 1]!,
      fixture = availableFixtures(repo).find(
        (g) => [g.team_a_id, g.team_b_id].includes(a) && [g.team_a_id, g.team_b_id].includes(b),
      )!;
    expect(fixture).toBeDefined();
    const cfg: MatchConfig = {
      matchId: v7(),
      fixtureId: fixture.id,
      tournamentId: id,
      format: 'LIMITED_OVERS',
      rules: { ...ICC_STANDARD, ballsPerOver: bpo, tieBreaker: 'TIE' },
      oversPerInnings: 1,
      teams: [fixture.team_a_id, fixture.team_b_id].map((teamId) => ({
        teamId,
        squad: repo.members(teamId).map((playerId) => ({ playerId })),
      })) as MatchConfig['teams'],
      venueType: 'GROUND',
      ballType: 'LEATHER',
      commonPlayers: [],
    };
    const openers = (t: string, o: string) => ({
      battingTeamId: t,
      strikerId: repo.members(t)[0]!,
      nonStrikerId: repo.members(t)[1]!,
      bowlerId: repo.members(o)[0]!,
      isSuperOver: false,
    });
    let state = startMatch(
      repo,
      cfg,
      'Reference cup',
      { winnerTeamId: a, decision: 'BAT' },
      openers(a, b),
    );
    if (abandoned) {
      appendCommands(repo, state, [{ type: 'MATCH_END', payload: { kind: 'ABANDONED' } }]);
      return;
    }
    function bat(runs: number, balls: number, out: boolean) {
      let left = runs;
      for (let n = 0; n < balls; n++) {
        const remaining = balls - n - 1,
          batRuns = Math.max(0, left - 6 * Math.max(0, remaining - Number(out)));
        left -= batRuns;
        const striker = state.match.innings.at(-1)!.striker!;
        state = appendCommands(repo, state, [
          {
            type: 'BALL',
            payload: {
              delivery: 'LEGAL',
              batRuns,
              isBoundary: [4, 6].includes(batRuns),
              byes: 0,
              legByes: 0,
              wideRunsRan: 0,
              ...(out && !remaining ? { wicket: { kind: 'BOWLED', outBatterId: striker } } : {}),
            },
          },
        ]);
      }
    }
    bat(firstRuns, firstBalls, false);
    state = appendCommands(repo, state, [{ type: 'INNINGS_START', payload: openers(b, a) }]);
    bat(secondRuns, secondBalls, allOut);
    expect(result(state)).toBeTruthy();
  }
  for (let r = 5; r <= 16; r++) {
    const [a, b, x, y, bx, by, , , bpo, , out, w] = numbers(2, r, 'ABCDEFGHIJKL') as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    play(a, b, x, y, bx, by, bpo, !!out, w === -1);
  }
  const cup = tournamentView(repo, id);
  cup.table.forEach((t, i) => {
    const expected = numbers(1, 5 + i, 'ABCDEFGHIJKL');
    expect([
      ids.indexOf(t.id) + 1,
      t.played,
      t.wins,
      t.losses,
      t.ties,
      t.nr,
      t.points,
      t.runsFor,
      t.oversFor,
      t.runsAgainst,
      t.oversAgainst,
    ]).toEqual(expected.slice(0, 11));
    expect(t.nrr).toBeCloseTo(expected[11]!, 10);
  });
  expect(cup.schedule.filter((g) => g.round === 'Semi-final').map((g) => [g.a, g.b])).toEqual([
    [ids[2], ids[5]],
    [ids[4], ids[1]],
  ]);
  play(3, 6, 8, 8, 6, 6, 6, false);
  const drawn = tournamentView(repo, id).schedule.find((g) => g.round === 'Semi-final' && g.score)!;
  expect(drawn.winner).toBeNull();
  scheduleReplay(repo, id, drawn.fixture.id);
  expect(tournamentView(repo, id).history[0]?.match_id).toBe(drawn.fixture.match_id);
  play(3, 6, 8, 6, 6, 6, 6, false);
  play(5, 2, 10, 8, 6, 6, 6, false);
  play(3, 5, 12, 10, 6, 6, 6, false);
  const done = tournamentView(repo, id);
  expect(done).toMatchObject({ champion: ids[2], done: true });
  expect(tournamentStats(repo, id, done.totals).winners['Player of the tournament']).toBeTruthy();
  const manual = createTournament(repo, {
    name: 'Manual',
    format: 'CUSTOM',
    ids: ids.slice(0, 3),
    double: false,
    overs: 4,
    rules: ICC_STANDARD,
    points: defaultPoints,
    order: tieCriteria,
    start: null,
    end: null,
    venueNames: [],
  });
  editFixture(repo, manual, null, ids[0]!, ids[1]!, 123, null);
  withdraw(repo, manual, ids[0]!);
  expect(tournamentView(repo, manual).table[0]).toMatchObject({ id: ids[1], points: 2 });
}, 30000);
function seeded() {
  const local = open(),
    { db, repo } = local;
  const fixture: { config: MatchConfig; events: MatchEvent[]; names: Record<string, string> } =
    JSON.parse(
      readFileSync(
        new URL('../../../packages/engine/test/fixtures/gully-six-overs.json', import.meta.url),
        'utf8',
      ),
    );
  const cfg = fixture.config;
  const ids = new Set(cfg.teams.flatMap((t) => t.squad.map((p) => p.playerId)));
  for (const id of ids)
    db.run(
      'insert into players(id,name,avatar_color,created_at,updated_at,device_id,version) values(?,?,?,1,1,?,1)',
      id,
      fixture.names[id]!,
      '#465D74',
      repo.device,
    );
  db.run(
    'insert into matches(id,title,config_json,created_at,updated_at,version,device_id) values(?,?,?,1,1,1,?)',
    cfg.matchId,
    'Gully final',
    JSON.stringify(cfg),
    repo.device,
  );
  for (const e of fixture.events)
    db.run(
      'insert into match_events values(?,?,?,?,?,?,?)',
      e.id,
      e.matchId,
      e.seq,
      e.type,
      JSON.stringify(e.payload),
      e.createdAt,
      e.deviceId,
    );
  rebuild(db);
  return { ...local, cfg };
}
it('round-trips a guest backup larger than a compression block', async () => {
  const { repo, db } = open();
  const name = 'Boundary '.repeat(10000);
  repo.quickAdd(name);
  const backup = snapshot(db, repo.device, '0.1.0', 1);
  const restored = await decode(await encode(backup, digest), digest);
  expect(restored.tables.players).toEqual(backup.tables.players);
});
it('50 persisted scorebooks rebuild the common player career from the event logs', () => {
  const { db, cfg, repo } = seeded(),
    events = loadMatch(repo, cfg.matchId).events;
  for (let day = 1; day < 50; day++) {
    const matchId = v7();
    db.run(
      'insert into matches(id,title,config_json,created_at,updated_at,version,device_id) values(?,?,?,?,?,1,?)',
      matchId,
      'Gully final',
      JSON.stringify({ ...cfg, matchId }),
      day * 86400000,
      day * 86400000,
      repo.device,
    );
    for (const e of events)
      db.run(
        'insert into match_events values(?,?,?,?,?,?,?)',
        v7(),
        matchId,
        e.seq,
        e.type,
        JSON.stringify(e.payload),
        e.createdAt,
        e.deviceId,
      );
  }
  db.transaction(() => rebuild(db));
  const id = cfg.commonPlayers[0]!.playerId;
  expect(career(playerRows(db, {}, id))).toMatchObject({
    matches: 50,
    innings: 100,
    runs: 900,
    balls: 1800,
    sr: 50,
  });
  expect(career(playerRows(db, { teamId: cfg.teams[0].teamId }, id))).toMatchObject({
    matches: 50,
    innings: 50,
    runs: 600,
    balls: 900,
  });
}, 30000);
it('players, photos, teams and memberships survive closing and reopening a WAL database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pitchpro-squad-'));
  clean.push(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'squad.db');
  const first = open(path);
  const [p] = first.repo.quickAdd('Ravi, Adan');
  first.repo.savePlayer(
    { name: 'Ravi', nickname: 'R', photo_uri: 'data:image/jpeg;base64,YQ==' },
    p,
  );
  const team = first.repo.saveTeam({ name: 'Tigers', short_name: 'TIG', color: '#123456' }, [p!]);
  first.close();
  const next = open(path);
  expect(next.db.all('PRAGMA journal_mode')).toEqual([{ journal_mode: 'wal' }]);
  expect(next.repo.listPlayers()).toHaveLength(2);
  expect(next.repo.listTeams()[0]?.id).toBe(team);
  expect(next.repo.members(team)).toEqual([p]);
  expect(next.repo.listPlayers().find((r) => r.id === p)?.photo_uri).toContain('YQ==');
});
it('EC-050 merge combines match stats and roster references and undoes within seven days', () => {
  const { repo, db, cfg } = seeded();
  const [p, q] = cfg.teams[0].squad.map((s) => s.playerId);
  const team = repo.saveTeam({ name: 'A side', short_name: 'ASD', color: '#123456' }, [p!, q!]);
  const totals = () =>
    db.all<{ id: string; r: number }>(
      'select player_id id,sum(runs) r from performances group by player_id order by player_id',
    );
  const before = totals(),
    events = db.all('select * from match_events');
  repo.merge(p!, [q!]);
  expect(repo.members(team)).toEqual([p]);
  expect(totals().find((x) => x.id === p)?.r).toBe(
    before.filter((x) => x.id === p || x.id === q).reduce((a, b) => a + b.r, 0),
  );
  expect(totals().some((x) => x.id === q)).toBe(false);
  expect(db.all('select * from match_events')).toEqual(events);
  repo.undoMerge(q!);
  expect(totals()).toEqual(before);
  repo.merge(p!, [q!]);
  const later = new SquadRepository(db, repo.device, v7, () => Date.now() + 8 * 86400000);
  expect(() => later.undoMerge(q!)).toThrow('seven-day');
});
it('SQLite snapshot JSON round-trips every table and preserves Unicode across compression blocks', async () => {
  const { repo, db } = seeded();
  const connection: Connection = {
    ...db,
    firstAsync: async <T>(q: string, ...v: (string | number | null)[]) =>
      db.all<T>(q, ...v)[0] ?? null,
  };
  const json = await snapshotJson(connection, repo.device, '0.1.0', 1);
  expect(JSON.parse(json)).toEqual(snapshot(db, repo.device, '0.1.0', 1));
  const text = 'a'.repeat(32767) + '🏏';
  const archive = unzipSync(await encodeJson(text, digest));
  expect(new TextDecoder().decode(archive['backup.json'])).toBe(text);
});
it('EC-081 exported file restores identical match events and derived stats into a fresh install', async () => {
  const source = seeded(),
    target = open();
  const backup = await decode(
    await encode(snapshot(source.db, source.repo.device, '0.1.0', 1), digest),
    digest,
  );
  restore(target.db, backup, 'Replace', 'REPLACE');
  for (const t of ['players', 'match_events', 'performances', 'team_match_results'])
    expect(target.db.all('select * from ' + t)).toEqual(source.db.all('select * from ' + t));
});
it('EC-082 importing twice is idempotent and preserves newer local edits', () => {
  const src = seeded(),
    dest = open(),
    data = snapshot(src.db, src.repo.device, '0.1.0', 1);
  restore(dest.db, data, 'Merge');
  const p = dest.repo.listPlayers()[0]!;
  dest.repo.savePlayer({ name: 'Updated' }, p.id);
  restore(dest.db, data, 'Merge');
  expect(dest.db.all('select * from match_events')).toEqual(
    src.db.all('select * from match_events'),
  );
  expect(dest.repo.listPlayers().find((n) => n.id === p.id)?.name).toBe('Updated');
});
it('EC-083 damaged archive and checksum mismatch are rejected before restore', async () => {
  const { repo, db } = seeded(),
    before = snapshot(db, repo.device, '0.1.0', 1);
  const files = unzipSync(await encode(before, digest));
  files['backup.json'] = strToU8(JSON.stringify({ ...before, exportedAt: 2 }));
  await expect(decode(zipSync(files), digest)).rejects.toThrow('checksum');
  await expect(decode(new Uint8Array([3, 4]), digest)).rejects.toThrow();
  expect(snapshot(db, repo.device, '0.1.0', 1)).toEqual(before);
});
it('EC-084 migrates older player rows and rejects a newer backup', async () => {
  const { repo, db } = open();
  repo.quickAdd('A');
  const old = snapshot(db, repo.device, '0.1.0', 1);
  old.schemaVersion = 1;
  delete old.tables.players![0]!.nickname;
  const parsed = await decode(await encode(old, digest), digest);
  expect(parsed.tables.players![0]!.nickname).toBeNull();
  restore(db, parsed, 'Replace', 'REPLACE');
  old.schemaVersion = 3;
  await expect(decode(await encode(old, digest), digest)).rejects.toThrow('Update');
});
it('a replace with a conflicting event rolls back local records and caches', () => {
  const { repo, db } = seeded(),
    backup = snapshot(db, repo.device, '0.1.0', 1);
  expect(() => restore(db, backup, 'Replace')).toThrow('Type REPLACE');
  backup.tables.match_events![1]!.seq = backup.tables.match_events![0]!.seq!;
  const before = db.all('select * from performances');
  expect(() => restore(db, backup, 'Replace', 'REPLACE')).toThrow();
  expect(db.all('select * from performances')).toEqual(before);
});
it('archived players leave roster pickers and archived teams can be restored', () => {
  const { repo } = open(),
    [a, b] = repo.quickAdd('Ravi,Adan');
  const team = repo.saveTeam({ name: 'Lions', short_name: 'LIO', color: '#123456' }, [a!, b!]);
  repo.archive('players', a!);
  expect(repo.members(team)).toEqual([b]);
  repo.archive('players', a!, true);
  expect(repo.members(team)).toContain(a);
  repo.archive('teams', team);
  expect(repo.listTeams()).toEqual([]);
  repo.archive('teams', team, true);
  expect(repo.listTeams()).toHaveLength(1);
});
it('EC-076 reopening a migrated database preserves the event log and replayable scores', () => {
  const { db, repo } = seeded(),
    before = snapshot(db, repo.device, '0.1.0', 1),
    figures = db.all('select * from performances');
  migrate(db);
  rebuild(db);
  expect(snapshot(db, repo.device, '0.1.0', 1)).toEqual(before);
  expect(db.all('select * from performances')).toEqual(figures);
});
it('a backup from a newer app prompts for an update before restoring', async () => {
  const { db, repo } = open();
  const bytes = await encode(snapshot(db, repo.device, '0.2.0', 1), digest);
  await expect(decode(bytes, digest, '0.1.0')).rejects.toThrow('Update the app');
});

it('commits the six-over ledger through scoring commands and resumes from disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pitchpro-match-'));
  clean.push(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'match.db');
  let local = open(path);
  const fixture: {
    config: MatchConfig;
    events: MatchEvent[];
    names: Record<string, string>;
    expectedScorecard: unknown;
    expectedResult: Record<string, unknown>;
  } = JSON.parse(
    readFileSync(
      new URL('../../../packages/engine/test/fixtures/gully-six-overs.json', import.meta.url),
      'utf8',
    ),
  );
  const cfg = fixture.config;
  for (const t of cfg.teams) {
    local.db.run(
      'insert into teams(id,name,short_name,color,created_at,updated_at,device_id,version) values(?,?,?,?,1,1,?,1)',
      t.teamId,
      fixture.names[t.teamId]!,
      'TEAM',
      '#334455',
      local.repo.device,
    );
    for (const p of t.squad)
      local.db.run(
        'insert or ignore into players(id,name,avatar_color,created_at,updated_at,device_id,version) values(?,?,?,1,1,?,1)',
        p.playerId,
        fixture.names[p.playerId]!,
        '#334455',
        local.repo.device,
      );
  }
  const [toss, opening, ...rest] = fixture.events;
  if (toss?.type !== 'TOSS' || opening?.type !== 'INNINGS_START') throw Error('Invalid ledger');
  expect(() =>
    startMatch(local.repo, cfg, 'Final', toss.payload, {
      ...opening.payload,
      bowlerId: opening.payload.strikerId,
    }),
  ).toThrow();
  expect(local.db.all('select * from matches')).toEqual([]);
  let state = startMatch(local.repo, cfg, 'Final', toss.payload, opening.payload);
  const stale = state;
  for (const [index, command] of rest.entries()) {
    state = appendCommands(local.repo, state, [command]);
    if (index === 13) {
      expect(() => appendCommands(local.repo, stale, [command])).toThrow('Match changed');
      local.close();
      local = open(path);
      const resumed = loadMatch(local.repo, cfg.matchId);
      expect(resumed.events).toEqual(state.events);
      expect(resumed.match).toEqual(state.match);
      state = resumed;
    }
  }
  expect(scorecard(state)).toEqual(fixture.expectedScorecard);
  expect(result(state)).toMatchObject(fixture.expectedResult);
  expect(local.db.all('select * from match_events')).toHaveLength(fixture.events.length);
  expect(local.db.all('select * from team_match_results')).toHaveLength(2);
  const last = state.events.at(-1);
  if (last?.type !== 'BALL') throw Error('Expected a final delivery');
  const reopen = { type: 'REOPEN_MATCH' as const, payload: {} };
  expect(() =>
    appendCommands(local.repo, state, [
      reopen,
      {
        type: 'EDIT_EVENT',
        payload: { targetEventId: last.id, newPayload: { ...last.payload, batRuns: -1 } },
      },
    ]),
  ).toThrow();
  expect(loadMatch(local.repo, cfg.matchId).events).toEqual(state.events);
  const corrected = appendCommands(local.repo, state, [
    reopen,
    {
      type: 'EDIT_EVENT',
      payload: {
        targetEventId: last.id,
        newPayload: { ...last.payload, batRuns: 4, isBoundary: true },
      },
    },
  ]);
  expect(result(corrected)).toMatchObject({ kind: 'RUNS', margin: 8 });
  expect(result(loadMatch(local.repo, cfg.matchId))).toEqual(result(corrected));
  expect(
    local.db
      .all<{ result_json: string }>('select result_json from team_match_results')
      .map((r) => JSON.parse(r.result_json).margin),
  ).toEqual([8, 8]);
});
