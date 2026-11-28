import { View } from 'react-native';
import { rulesSchema, type MatchRules } from 'shared';
import { Label, Chip, Row, Field } from './Controls';
import { CustomDismissals } from './CustomDismissals';
const groups = {
  'Overs and bowling': {
    ballsPerOver: 'Legal balls in each over',
    maxOversPerBowler: 'Overs per bowler (blank for unlimited)',
    allowConsecutiveOvers: 'Allow the same bowler in consecutive overs',
    allowQuotaFallback: 'Relax the quota when everyone has reached it',
    powerplayOvers: 'Powerplay overs (blank for none)',
    trialBall: 'Enable a trial ball',
  },
  'Extras and wickets': {
    wideRuns: 'Automatic runs for a wide',
    wideRebowl: 'Rebowl a wide',
    noBallRuns: 'Automatic runs for a no-ball',
    noBallRebowl: 'Rebowl a no-ball',
    freeHitOnNoBall: 'Award a free hit after a no-ball',
    byesAllowed: 'Allow byes',
    legByesAllowed: 'Allow leg byes',
    lbwAllowed: 'Allow LBW dismissals',
    penaltyRunsValue: 'Runs per penalty',
  },
  Batting: {
    singleBatting: 'Use one batter at a time',
    lastManStanding: 'Let the last batter bat alone',
    retireAtRuns: 'Suggest retirement after runs (blank for none)',
    retireAtBalls: 'Suggest retirement after balls (blank for none)',
    newBatterOnStrikeAfterCatch: 'New batter faces after a catch',
  },
  'Tie breakers': {
    superOverWickets: 'Wickets available in a super over',
    countSuperOverInCareerStats: 'Count super overs in career stats',
    bowlOutAttempts: 'Initial bowl-out attempts per side',
  },
} as const;
export function RulesEditor({
  rules,
  change,
}: {
  rules: MatchRules;
  change: (rules: MatchRules) => void;
}) {
  return (
    <>
      {Object.entries(groups).map(([title, fields]) => (
        <View key={title} style={{ gap: 8 }}>
          <Label title>{title}</Label>
          {Object.entries(fields).map(([key, label]) => {
            const value = rules[key as keyof MatchRules];
            return typeof value === 'boolean' ? (
              <Chip
                key={key}
                label={label}
                selected={value}
                onPress={() => change({ ...rules, [key]: !value })}
              />
            ) : (
              <Field
                key={key}
                label={label}
                value={value === null ? '' : String(value)}
                onChange={(v) => change({ ...rules, [key]: v.trim() === '' ? null : Number(v) })}
              />
            );
          })}
        </View>
      ))}
      <Row>
        {rulesSchema.shape.tieBreaker.options.map((v) => (
          <Chip
            key={v}
            label={v}
            selected={v === rules.tieBreaker}
            onPress={() => change({ ...rules, tieBreaker: v })}
          />
        ))}
      </Row>
      <CustomDismissals
        rules={rules.customDismissals}
        change={(customDismissals) => change({ ...rules, customDismissals })}
      />
    </>
  );
}
