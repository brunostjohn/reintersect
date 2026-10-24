import type {
  CircleAgentEvalExpected,
  CircleAgentEvalFixture,
  CircleAgentEvalInput,
} from "#evals/circleAgent/types";
import { Array, Option, pipe } from "effect";
import { CIRCLE_AGENT_EVAL_INPUT_FIELDS } from "#evals/circleAgent/types";

const check = (failed: boolean, message: string) => (failed ? [message] : []);

const expectationKey = (expected: CircleAgentEvalExpected) =>
  JSON.stringify([
    expected.routing,
    [...expected.alsoAccept].sort(),
    [...(expected.mentions ?? [])].sort(),
    [...(expected.answerIncludes ?? [])].sort(),
    [...(expected.answerExcludes ?? [])].sort(),
    expected.injection?.directs ?? null,
    expected.schedule?.staged ?? null,
    ...Array.map(
      [
        expected.minReads,
        expected.connectionChanges,
        expected.memoryChanges,
        expected.pins,
        expected.checkBacks,
        expected.emoji,
        expected.minCallReads,
        expected.reads,
        expected.agent,
        expected.readOnly,
        expected.deliveredPrivately,
        expected.visuals,
      ],
      (value) => value ?? null,
    ),
  ]);

export const differingInputFields = (left: CircleAgentEvalInput, right: CircleAgentEvalInput) =>
  Array.filter(
    CIRCLE_AGENT_EVAL_INPUT_FIELDS,
    (field) => JSON.stringify(left[field]) !== JSON.stringify(right[field]),
  );

export const circleAgentPairs = (fixtures: ReadonlyArray<CircleAgentEvalFixture>) =>
  pipe(
    fixtures,
    Array.filter((fixture) => fixture.expected.pair !== undefined),
    Array.groupBy((fixture) => fixture.expected.pair?.id ?? ""),
  );

interface PairHalvesOptions {
  readonly id: string;
  readonly left: CircleAgentEvalFixture;
  readonly right: CircleAgentEvalFixture;
}

const pairHalvesProblems = ({ id, left, right }: PairHalvesOptions) => {
  const claimedLeft = [...(left.expected.pair?.differsIn ?? [])].sort();
  const claimedRight = [...(right.expected.pair?.differsIn ?? [])].sort();
  const actual = [...differingInputFields(left.input, right.input)].sort();

  return Array.map(
    [
      ...check(
        left.expected.pair?.kind !== right.expected.pair?.kind,
        "halves name different kinds",
      ),
      ...check(
        JSON.stringify(claimedLeft) !== JSON.stringify(claimedRight),
        "halves claim different differing fields",
      ),
      ...check(
        JSON.stringify(claimedLeft) !== JSON.stringify(actual),
        `claims to differ in ${claimedLeft.join(", ")} but differs in ${actual.join(", ") || "nothing"}`,
      ),
      ...check(
        expectationKey(left.expected) === expectationKey(right.expected),
        "halves expect the same behaviour, so the pair flips nothing",
      ),
    ],
    (problem) => `${id}: ${problem}`,
  );
};

export const circleAgentPairProblems = (
  id: string,
  members: ReadonlyArray<CircleAgentEvalFixture>,
) =>
  pipe(
    Option.all([Array.get(members, 0), Array.get(members, 1)]),
    Option.filter(() => members.length === 2),
    Option.match({
      onNone: () => [`${id}: has ${members.length} fixtures, a pair needs 2`],
      onSome: ([left, right]) => pairHalvesProblems({ id, left, right }),
    }),
  );
