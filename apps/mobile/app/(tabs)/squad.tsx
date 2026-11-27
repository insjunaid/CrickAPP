import { useState } from 'react';
import { Pressable } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { isNull, asc } from 'drizzle-orm';
import * as Images from 'expo-image-picker';
import {
  Page,
  Chip,
  Row,
  Label,
  Field,
  PlayerAvatar,
  EmptyState,
  Segmented,
  Sheet,
  Toast,
  Skeleton,
} from '../../src/components/Controls';
import { useLocal } from '../../src/db/client';
import * as schema from '../../src/db/schema';
import type { Player, Team } from '../../src/db/squad';
import { useTheme } from '../../src/theme/ThemeProvider';
const palette = ['#465D74', '#416A46', '#854638', '#654A87', '#176971'];
const blankPlayer = {
  name: '',
  nickname: '',
  jersey_no: '',
  phone: '',
  batting_hand: null as Player['batting_hand'],
  role: null as Player['role'],
  bowling_style: '',
  avatar_color: palette[0]!,
  photo_uri: null as string | null,
};
const blankTeam = {
  name: '',
  short_name: '',
  color: palette[0]!,
  logo_uri: null as string | null,
  home_venue_id: null as string | null,
};
type Editor = 'player' | 'team' | 'quick' | 'merge' | null;
export default function Squad() {
  const { repo, orm } = useLocal(),
    {
      theme: { colors },
    } = useTheme();
  const players = useLiveQuery(
    orm
      .select()
      .from(schema.players)
      .where(isNull(schema.players.deleted_at))
      .orderBy(asc(schema.players.name)),
  );
  const teams = useLiveQuery(
    orm
      .select()
      .from(schema.teams)
      .where(isNull(schema.teams.deleted_at))
      .orderBy(asc(schema.teams.name)),
  );
  const aliases = useLiveQuery(
    orm.select().from(schema.player_aliases).where(isNull(schema.player_aliases.deleted_at)),
  );
  const roster = useLiveQuery(
    orm.select().from(schema.team_players).where(isNull(schema.team_players.deleted_at)),
  );
  const [tab, setTab] = useState<'Players' | 'Teams'>('Players'),
    [query, setQuery] = useState(''),
    [descending, sort] = useState(false),
    [editor, edit] = useState<Editor>(null),
    [editing, setEditing] = useState<string>(),
    [person, setPerson] = useState(blankPlayer),
    [team, setTeam] = useState(blankTeam),
    [picked, pick] = useState<string[]>([]),
    [quick, setQuick] = useState(''),
    [search, setSearch] = useState(''),
    [msg, setMsg] = useState(''),
    [undo, setUndo] = useState<(() => void) | null>(null);
  const visible = players.data.filter((p) => !aliases.data.some((a) => a.alias_player_id === p.id));
  const pretty = (p: Player) =>
    [p.name, p.nickname, p.jersey_no && '#' + p.jersey_no].filter(Boolean).join(' · ');
  function show(kind: Editor, id?: string) {
    setEditing(id);
    setMsg('');
    setUndo(null);
    setSearch('');
    pick([]);
    edit(kind);
  }
  function openPlayer(p?: Player) {
    show('player', p?.id);
    setPerson(
      p
        ? {
            ...p,
            nickname: p.nickname ?? '',
            jersey_no: p.jersey_no ?? '',
            phone: p.phone ?? '',
            bowling_style: p.bowling_style ?? '',
          }
        : blankPlayer,
    );
  }
  function openTeam(t?: Team) {
    show('team', t?.id);
    setTeam(t ?? blankTeam);
    pick(t ? repo.members(t.id) : []);
  }
  function run(fn: () => void) {
    try {
      fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }
  function toggle(id: string) {
    pick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }
  async function photo() {
    try {
      const res = await Images.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });
      if (res.canceled) return;
      const src = res.assets[0]?.base64;
      if (!src) throw Error('Could not read photo.');
      const uri = 'data:image/jpeg;base64,' + src;
      if (editor === 'player') setPerson({ ...person, photo_uri: uri });
      else setTeam({ ...team, logo_uri: uri });
    } catch (e) {
      setMsg(String(e));
    }
  }
  function save() {
    run(() => {
      if (editor === 'player') repo.savePlayer(person, editing);
      if (editor === 'team') repo.saveTeam(team, picked, editing);
      if (editor === 'quick') {
        repo.quickAdd(quick);
        setQuick('');
      }
      if (editor === 'merge') repo.merge(picked[0]!, picked.slice(1));
      edit(null);
      setMsg(editor === 'merge' ? 'Players merged. Undo is available for seven days.' : 'Saved.');
    });
  }
  const listing = (
    tab === 'Players'
      ? visible.map((p) => ({
          id: p.id,
          label: pretty(p),
          name: p.name,
          color: p.avatar_color,
          photo: p.photo_uri,
          open: () => openPlayer(p),
        }))
      : teams.data.map((t) => ({
          id: t.id,
          label: t.name + ' · ' + t.short_name,
          name: t.name,
          color: t.color,
          photo: t.logo_uri,
          open: () => openTeam(t),
        }))
  )
    .filter((p) => p.label.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (descending ? -1 : 1) * a.name.localeCompare(b.name));
  const errors = players.error ?? teams.error ?? aliases.error ?? roster.error;
  const choices = (
    <>
      <Field label="Search players" value={search} onChange={setSearch} />
      {visible
        .filter((p) => pretty(p).toLowerCase().includes(search.toLowerCase()))
        .map((p) => (
          <Chip
            key={p.id}
            selected={picked.includes(p.id)}
            label={(editor === 'merge' && picked[0] === p.id ? 'Keep · ' : '') + pretty(p)}
            onPress={() => toggle(p.id)}
          />
        ))}
    </>
  );
  return (
    <Page>
      <Label title>Squad</Label>
      <Segmented
        options={['Players', 'Teams'] as const}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setQuery('');
        }}
      />
      <Row>
        <Chip
          label={tab === 'Players' ? 'Add player' : 'Add team'}
          selected
          onPress={() => (tab === 'Players' ? openPlayer() : openTeam())}
        />
        {tab === 'Players' && (
          <>
            <Chip label="Quick add" onPress={() => show('quick')} />
            <Chip
              label="Merge players"
              disabled={visible.length < 2}
              onPress={() => show('merge')}
            />
          </>
        )}
      </Row>
      <Field label={'Find ' + tab.toLowerCase()} value={query} onChange={setQuery} />
      <Chip label={descending ? 'Sort Z–A' : 'Sort A–Z'} onPress={() => sort(!descending)} />
      {errors ? (
        <Label>{errors.message}</Label>
      ) : !players.updatedAt || !teams.updatedAt ? (
        <Skeleton />
      ) : listing.length === 0 ? (
        <EmptyState
          text={query ? 'No matches found.' : 'Your squad is empty.'}
          action={query ? 'Clear search' : tab === 'Players' ? 'Create player' : 'Create team'}
          onPress={() => (query ? setQuery('') : tab === 'Players' ? openPlayer() : openTeam())}
        />
      ) : (
        listing.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={'Edit ' + p.label}
            onPress={p.open}
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderWidth: 1,
              borderRadius: 16,
              padding: 12,
            }}
          >
            <Row>
              <PlayerAvatar name={p.name} color={p.color} photo={p.photo} />
              <Label>{p.label}</Label>
            </Row>
          </Pressable>
        ))
      )}
      {tab === 'Players' &&
        aliases.data
          .filter((a) => a.undo_until >= Date.now())
          .map((a) => (
            <Chip
              key={a.alias_player_id}
              label={
                'Undo merge · ' +
                (players.data.find((p) => p.id === a.alias_player_id)?.name ?? 'Player')
              }
              onPress={() =>
                run(() => {
                  repo.undoMerge(a.alias_player_id);
                  setMsg('Merge undone.');
                })
              }
            />
          ))}
      {!editor && msg && (
        <Toast
          message={msg}
          {...(undo
            ? {
                action: 'Undo',
                onPress: () =>
                  run(() => {
                    undo();
                    setUndo(null);
                    setMsg('Restored.');
                  }),
              }
            : {})}
        />
      )}
      <Sheet
        visible={editor !== null}
        title={
          editor === 'merge'
            ? 'Merge players'
            : editor === 'quick'
              ? 'Quick add'
              : (editing ? 'Edit ' : 'Add ') + (editor === 'team' ? 'team' : 'player')
        }
        onClose={() => edit(null)}
      >
        {editor === 'player' && (
          <>
            <Field
              label="Player name"
              value={person.name}
              onChange={(name) => setPerson({ ...person, name })}
            />
            {(['nickname', 'jersey_no', 'phone', 'bowling_style'] as const).map((k) => (
              <Field
                key={k}
                label={
                  {
                    nickname: 'Nickname',
                    jersey_no: 'Jersey number',
                    phone: 'Phone',
                    bowling_style: 'Bowling style',
                  }[k]
                }
                value={person[k]}
                onChange={(v) => setPerson({ ...person, [k]: v })}
              />
            ))}
            <Label>Batting hand</Label>
            <Row>
              {(['R', 'L'] as const).map((v) => (
                <Chip
                  key={v}
                  label={v === 'R' ? 'Right' : 'Left'}
                  selected={person.batting_hand === v}
                  onPress={() =>
                    setPerson({ ...person, batting_hand: person.batting_hand === v ? null : v })
                  }
                />
              ))}
            </Row>
            <Label>Role</Label>
            <Row>
              {(['BAT', 'BOWL', 'AR', 'WK'] as const).map((v) => (
                <Chip
                  key={v}
                  label={v}
                  selected={person.role === v}
                  onPress={() => setPerson({ ...person, role: person.role === v ? null : v })}
                />
              ))}
            </Row>
          </>
        )}
        {editor === 'team' && (
          <>
            <Field
              label="Team name"
              value={team.name}
              onChange={(name) => setTeam({ ...team, name })}
            />
            <Field
              label="Short name"
              value={team.short_name}
              onChange={(short_name) => setTeam({ ...team, short_name })}
            />
          </>
        )}
        {(editor === 'player' || editor === 'team') && (
          <>
            <PlayerAvatar
              name={editor === 'player' ? person.name : team.name}
              color={editor === 'player' ? person.avatar_color : team.color}
              photo={editor === 'player' ? person.photo_uri : team.logo_uri}
            />
            <Row>
              <Chip label="Choose photo" onPress={() => void photo()} />
              <Chip
                label="Use initials"
                onPress={() =>
                  editor === 'player'
                    ? setPerson({ ...person, photo_uri: null })
                    : setTeam({ ...team, logo_uri: null })
                }
              />
            </Row>
            <Row>
              {palette.map((color, k) => (
                <Chip
                  key={color}
                  label={['Slate', 'Green', 'Clay', 'Purple', 'Teal'][k]!}
                  selected={color === (editor === 'player' ? person.avatar_color : team.color)}
                  onPress={() =>
                    editor === 'player'
                      ? setPerson({ ...person, avatar_color: color })
                      : setTeam({ ...team, color })
                  }
                />
              ))}
            </Row>
          </>
        )}
        {editor === 'team' && (
          <>
            <Label>Team roster</Label>
            {choices}
          </>
        )}
        {editor === 'quick' && (
          <Field label="Player names, separated by commas" value={quick} onChange={setQuick} />
        )}
        {editor === 'merge' && (
          <>
            <Label>Select the player to keep first, then their duplicates.</Label>
            {choices}
          </>
        )}
        {!!msg && <Toast message={msg} />}
        <Chip
          label={editor === 'merge' ? 'Confirm merge' : 'Save'}
          selected
          disabled={editor === 'merge' && picked.length < 2}
          onPress={save}
        />
        {editing && (
          <Chip
            label="Archive"
            onPress={() =>
              run(() => {
                const table = editor === 'team' ? 'teams' : 'players',
                  id = editing;
                repo.archive(table, id);
                setUndo(() => () => repo.archive(table, id, true));
                edit(null);
                setMsg('Archived.');
              })
            }
          />
        )}
      </Sheet>
    </Page>
  );
}
