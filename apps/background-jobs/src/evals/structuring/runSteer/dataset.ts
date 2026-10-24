import type { RunSteerBalance, RunSteerFixture } from "#evals/structuring/runSteer/types";
import { Array } from "effect";
import { check, duplicateIds } from "#evals/structuring/lanes/shared";

export const RUN_STEER_MIN_FIXTURES = 12;

export const RUN_STEER_SHARE_MIN = 0.4;

export const RUN_STEER_SHARE_MAX = 0.6;

export const runSteerBalance = (fixtures: ReadonlyArray<RunSteerFixture>): RunSteerBalance => ({
  fixtures: fixtures.length,
  steers: Array.filter(fixtures, ({ steers }) => steers).length,
  fromTeammates: Array.filter(fixtures, ({ message }) => !message.startedTheRun).length,
});

const fixtureIssues = (fixture: RunSteerFixture) => [
  ...check(fixture.note.trim() !== "", `${fixture.id}: no note`),
  ...check(fixture.message.text.trim() !== "", `${fixture.id}: no message text`),
  ...check(
    fixture.message.startedTheRun === (fixture.message.author === fixture.run.startedBy),
    `${fixture.id}: startedTheRun disagrees with the run's starter`,
  ),
];

const balanceIssues = ({ fixtures, steers, fromTeammates }: RunSteerBalance) => {
  const share = fixtures === 0 ? 0 : steers / fixtures;

  return [
    ...check(
      fixtures >= RUN_STEER_MIN_FIXTURES,
      `${fixtures} fixtures, at least ${RUN_STEER_MIN_FIXTURES} are needed`,
    ),
    ...check(
      share >= RUN_STEER_SHARE_MIN && share <= RUN_STEER_SHARE_MAX,
      `${steers} of ${fixtures} fixtures steer, outside ${RUN_STEER_SHARE_MIN} to ${RUN_STEER_SHARE_MAX}`,
    ),
    ...check(fromTeammates > 0, "no fixture comes from a teammate"),
  ];
};

export const runSteerDatasetIssues = (fixtures: ReadonlyArray<RunSteerFixture>) => [
  ...duplicateIds(Array.map(fixtures, ({ id }) => id)),
  ...Array.flatMap(fixtures, fixtureIssues),
  ...balanceIssues(runSteerBalance(fixtures)),
];
