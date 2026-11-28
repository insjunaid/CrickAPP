import { useState } from 'react';
import type { DeliveryKind, MatchRules } from 'shared';
import { Chip, Row, Label, Field } from './Controls';
type LocalRule = MatchRules['customDismissals'][number];
export function CustomDismissals({
  rules,
  change,
}: {
  rules: LocalRule[];
  change: (v: LocalRule[]) => void;
}) {
  const [name, setName] = useState('');
  function update(rule: LocalRule) {
    change(rules.map((r) => (r.code === rule.code ? rule : r)));
  }
  return (
    <>
      <Label>Local dismissals</Label>
      {rules.map((r) => (
        <Row key={r.code}>
          <Label>{r.label}</Label>
          {(['LEGAL', 'WIDE', 'NO_BALL'] as DeliveryKind[]).map((d) => (
            <Chip
              key={d}
              label={d}
              selected={r.allowedOn.includes(d)}
              onPress={() =>
                update({
                  ...r,
                  allowedOn: r.allowedOn.includes(d)
                    ? r.allowedOn.filter((x) => x !== d)
                    : [...r.allowedOn, d],
                })
              }
            />
          ))}
          {(['creditBowler', 'needsFielder', 'allowedOnFreeHit'] as const).map((k) => (
            <Chip
              key={k}
              label={
                {
                  creditBowler: 'Credit bowler',
                  needsFielder: 'Choose fielder',
                  allowedOnFreeHit: 'Allow on free hit',
                }[k]
              }
              selected={r[k]}
              onPress={() => update({ ...r, [k]: !r[k] })}
            />
          ))}
          <Chip
            label={'Remove ' + r.label}
            onPress={() => change(rules.filter((x) => x.code !== r.code))}
          />
        </Row>
      ))}
      <Field label="Dismissal name" value={name} onChange={setName} />
      <Chip
        label="Add local dismissal"
        disabled={!name.trim() || rules.some((r) => r.label === name.trim())}
        onPress={() => {
          change([
            ...rules,
            {
              code: 'LOCAL_' + name.trim(),
              label: name.trim(),
              allowedOn: ['LEGAL'],
              creditBowler: true,
              needsFielder: false,
              allowedOnFreeHit: false,
            },
          ]);
          setName('');
        }}
      />
    </>
  );
}
