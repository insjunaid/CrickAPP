import { useState } from 'react';
import { nextTeam, opponent, roster, type Match } from 'engine';
import type { EventOf } from 'shared';
import { Row, Label, Chip } from './Controls';
export function Openers({
  match,
  names,
  onStart,
}: {
  match: Match;
  names: Record<string, string>;
  onStart: (p: EventOf<'INNINGS_START'>['payload']) => void;
}) {
  const battingTeamId = nextTeam(match),
    bat = roster(match, battingTeamId, 'batsForBoth'),
    single = match.config.rules.singleBatting;
  const [striker, setStriker] = useState(bat[0] ?? ''),
    [partner, setPartner] = useState(bat[1] ?? '');
  const bowl = roster(match, opponent(match, battingTeamId), 'bowlsForBoth').filter(
    (id) => id !== striker && (single || id !== partner),
  );
  const [choice, setChoice] = useState(''),
    bowler = bowl.includes(choice) ? choice : bowl[0];
  const pick = (
    label: string,
    list: string[],
    selected: string | undefined,
    change: (id: string) => void,
  ) => (
    <>
      <Label>{label}</Label>
      <Row>
        {list.map((id) => (
          <Chip
            key={id}
            label={names[id] ?? id}
            selected={id === selected}
            onPress={() => change(id)}
          />
        ))}
      </Row>
    </>
  );
  return (
    <>
      <Label>{names[battingTeamId]} batting</Label>
      {pick('Striker', bat, striker, (id) => {
        setStriker(id);
        if (id === partner) setPartner(striker);
      })}
      {!single &&
        pick(
          'Non-striker',
          bat.filter((id) => id !== striker),
          partner,
          setPartner,
        )}
      {pick('Opening bowler', bowl, bowler, setChoice)}
      <Chip
        label="Start innings"
        disabled={!bowler || !striker || (!single && !partner)}
        onPress={() =>
          onStart({
            battingTeamId,
            strikerId: striker,
            nonStrikerId: single ? null : partner,
            bowlerId: bowler!,
            isSuperOver: match.innings.length >= 2 || match.config.format === 'SUPER_OVER_ONLY',
          })
        }
      />
    </>
  );
}
