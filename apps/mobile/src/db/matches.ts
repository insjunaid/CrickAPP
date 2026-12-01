import { applyEvent, replay, result, type MatchState } from 'engine';
import { configSchema, type MatchConfig, type MatchEvent, type EventOf } from 'shared';
import type { SquadRepository } from './squad';
import type { match_events } from './schema';
import { tournamentView } from './tournaments';
import { rebuild } from './cache';
import { setting } from './storage';

export type Command = {
  [K in MatchEvent['type']]: Pick<EventOf<K>, 'type' | 'payload'>;
}[MatchEvent['type']];
export function loadMatch(repo: SquadRepository, id: string) {
  const row = repo.db.all<{ config_json: string }>(
    'select config_json from matches where id=? and deleted_at is null',
    id,
  )[0];
  if (!row) throw Error('Match unavailable.');
  const events = repo.db
    .all<typeof match_events.$inferSelect>(
      'select * from match_events where match_id=? order by seq',
      id,
    )
    .map((e) => ({
      id: e.id,
      matchId: id,
      seq: e.seq,
      type: e.type,
      payload: JSON.parse(e.payload_json),
      createdAt: e.created_at,
      deviceId: e.device_id,
    }));
  const restored = replay(JSON.parse(row.config_json), events);
  if (!restored.ok) throw Error(restored.reason);
  return restored.state;
}
function insert(repo: SquadRepository, state: MatchState, cmd: Command) {
  const event = {
    ...cmd,
    id: repo.newId(),
    matchId: state.initialConfig.matchId,
    seq: (state.events.at(-1)?.seq ?? 0) + 1,
    createdAt: repo.now(),
    deviceId: repo.device,
  };
  const next = applyEvent(state, event);
  if (!next.ok) throw Error(next.reason);
  repo.db.run(
    'insert into match_events(id,match_id,seq,type,payload_json,created_at,device_id) values(?,?,?,?,?,?,?)',
    event.id,
    event.matchId,
    event.seq,
    event.type,
    JSON.stringify(event.payload),
    event.createdAt,
    event.deviceId,
  );
  return next.state;
}
export function startMatch(
  repo: SquadRepository,
  config: MatchConfig,
  title: string,
  toss: EventOf<'TOSS'>['payload'],
  openers: EventOf<'INNINGS_START'>['payload'],
) {
  return repo.db.transaction(() => {
    const cfg = configSchema.parse(config),
      now = repo.now();
    repo.db.run(
      'insert into matches(id,title,config_json,started_at,created_at,updated_at,version,device_id) values(?,?,?,?,?,?,1,?)',
      cfg.matchId,
      title,
      JSON.stringify(cfg),
      now,
      now,
      now,
      repo.device,
    );
    if (cfg.fixtureId) {
      const linked = tournamentView(repo, cfg.tournamentId ?? '').schedule.find(
        (g) => g.fixture.id === cfg.fixtureId,
      );
      if (
        !linked ||
        linked.status !== 'Scheduled' ||
        linked.a !== cfg.teams[0].teamId ||
        linked.b !== cfg.teams[1].teamId
      )
        throw Error('This fixture is no longer available.');
      repo.db.run(
        'update fixtures set team_a_id=?,team_b_id=?,match_id=?,updated_at=?,version=version+1,device_id=? where id=?',
        linked.a,
        linked.b,
        cfg.matchId,
        now,
        repo.device,
        cfg.fixtureId,
      );
    }
    for (const team of cfg.teams)
      for (const p of team.squad) {
        const common = cfg.commonPlayers.find((c) => c.playerId === p.playerId);
        repo.db.run(
          'insert into match_squads(match_id,team_id,player_id,is_captain,is_vice_captain,is_keeper,is_common,bats_for_both,bowls_for_both,created_at,updated_at,version,device_id) values(?,?,?,?,?,?,?,?,?,?,?,1,?)',
          cfg.matchId,
          team.teamId,
          p.playerId,
          +!!p.isCaptain,
          +!!p.isViceCaptain,
          +!!p.isKeeper,
          +!!common,
          +!!common?.batsForBoth,
          +!!common?.bowlsForBoth,
          now,
          now,
          repo.device,
        );
      }
    const state = insert(repo, loadMatch(repo, cfg.matchId), { type: 'TOSS', payload: toss });
    return insert(repo, state, { type: 'INNINGS_START', payload: openers });
  });
}
export function appendCommands(repo: SquadRepository, state: MatchState, commands: Command[]) {
  return repo.db.transaction(() => {
    const id = state.initialConfig.matchId;
    if (
      setting(repo.db, 'cloudOwner') &&
      ['watch', 'fork'].includes(setting(repo.db, 'scorer/' + id) ?? '')
    )
      throw Error('Scoring moved to another phone. This copy is read-only and can be exported.');
    const last = repo.db.all<{ id: string }>(
      'select id from match_events where match_id=? order by seq desc limit 1',
      id,
    )[0];
    if (last?.id !== state.events.at(-1)?.id)
      throw Error('Match changed. Reopen it to continue scoring.');
    const next = commands.reduce((s, cmd) => insert(repo, s, cmd), state);
    const completed = !!result(next);
    repo.db.run(
      'update matches set updated_at=max(updated_at,?),completed_at=?,version=version+1,device_id=? where id=?',
      repo.now(),
      completed ? repo.now() : null,
      repo.device,
      id,
    );
    if (completed || result(state)) rebuild(repo.db, id);
    return next;
  });
}
