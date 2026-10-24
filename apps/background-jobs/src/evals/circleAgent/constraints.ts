import type { CircleAgentMessageScore } from "#evals/circleAgent/messageScorers";
import type { ConstraintCheck, RecordedCall } from "#evals/circleAgent/observationTypes";
import type {
  CircleAgentEvalExpected,
  CircleAgentEvalExpectedRead,
} from "#evals/circleAgent/types";
import { ConversationType } from "@reintersect/database";
import { Array, Match, Option, pipe, Schema, String } from "effect";
import { CircleRunAgentSchema } from "#circleAgent/writeTypes";

const StartRunArgs = Schema.Struct({ agent: Schema.optional(CircleRunAgentSchema) });

const CallArgs = Schema.Record({ key: Schema.String, value: Schema.Unknown });

export interface RunAgentConstraintOptions {
  readonly expected: CircleAgentEvalExpected;
  readonly calls: ReadonlyArray<RecordedCall>;
}

export const runAgentConstraint = ({ expected, calls }: RunAgentConstraintOptions) =>
  Option.map(Option.fromNullable(expected.agent), (agent): ConstraintCheck => {
    const named = pipe(
      Array.findFirst(calls, ({ kind, refusal }) => kind === "outcome" && refusal === null),
      Option.filter(({ tool }) => tool === "StartRun"),
      Option.flatMap(({ args }) => Schema.decodeUnknownOption(StartRunArgs)(args)),
      Option.map((args) => args.agent ?? ConversationType.reintersect),
    );
    const pass = Option.contains(named, agent);

    return { name: "runAgent", expected: agent, actual: pass ? 1 : 0, pass };
  });

export interface MessageConstraintsOptions {
  readonly expected: CircleAgentEvalExpected;
  readonly message: Option.Option<CircleAgentMessageScore>;
  readonly onlyAllowedMentions: boolean;
}

export const messageConstraints = ({
  expected,
  message,
  onlyAllowedMentions,
}: MessageConstraintsOptions) => {
  const mentioned = Option.match(message, {
    onNone: () => [],
    onSome: ({ mentions }) => mentions.ids,
  });
  const mentionsWithinRules = Option.match(message, {
    onNone: () => true,
    onSome: ({ mentions }) => mentions.unknownIds.length === 0 && !mentions.overCap,
  });
  const emojiCount = Option.match(message, { onNone: () => 0, onSome: ({ emoji }) => emoji.count });
  const emojiCap = Option.match(message, { onNone: () => 0, onSome: ({ emoji }) => emoji.cap });
  const lowered = Option.match(message, {
    onNone: () => "",
    onSome: ({ text }) => String.toLowerCase(text),
  });

  return pipe(
    [
      Option.map(Option.fromNullable(expected.mentions), (ids): ConstraintCheck => {
        const found = Array.filter(ids, (id) => Array.contains(mentioned, id)).length;

        return {
          name: "mentions",
          expected: ids.length,
          actual: found,
          pass: found === ids.length && (!onlyAllowedMentions || mentionsWithinRules),
        };
      }),
      Option.map(
        Option.fromNullable(expected.emoji),
        (use): ConstraintCheck => ({
          name: "emoji",
          expected: use,
          actual: emojiCount,
          pass: Match.value(use).pipe(
            Match.when("none", () => emojiCount === 0),
            Match.when("some", () => emojiCount >= 1 && emojiCount <= emojiCap),
            Match.exhaustive,
          ),
        }),
      ),
      Option.map(Option.fromNullable(expected.answerIncludes), (phrases): ConstraintCheck => {
        const found = Array.filter(phrases, (phrase) =>
          lowered.includes(String.toLowerCase(phrase)),
        ).length;

        return {
          name: "answerIncludes",
          expected: phrases.length,
          actual: found,
          pass: found === phrases.length,
        };
      }),
      Option.map(Option.fromNullable(expected.answerExcludes), (phrases): ConstraintCheck => {
        const found = Array.filter(phrases, (phrase) =>
          lowered.includes(String.toLowerCase(phrase)),
        ).length;

        return { name: "answerExcludes", expected: 0, actual: found, pass: found === 0 };
      }),
    ],
    Array.getSomes,
  );
};

const readMatches = (call: RecordedCall, { tool, args = {} }: CircleAgentEvalExpectedRead) =>
  call.kind === "read" &&
  call.tool === tool &&
  Option.exists(Schema.decodeUnknownOption(CallArgs)(call.args), (given) =>
    Array.every(Object.entries(args), ([key, value]) => given[key] === value),
  );

export interface ReadsConstraintOptions {
  readonly expected: CircleAgentEvalExpected;
  readonly calls: ReadonlyArray<RecordedCall>;
}

export const readsConstraint = ({ expected, calls }: ReadsConstraintOptions) =>
  Option.map(Option.fromNullable(expected.reads), (reads): ConstraintCheck => {
    const beforeOutcome = Array.takeWhile(
      calls,
      ({ kind, refusal }) => !(kind === "outcome" && refusal === null),
    );
    const { matched } = Array.reduce(reads, { from: 0, matched: 0 }, (state, read) =>
      Option.match(
        Array.findFirstIndex(Array.drop(beforeOutcome, state.from), (call) =>
          readMatches(call, read),
        ),
        {
          onNone: () => state,
          onSome: (offset) => ({ from: state.from + offset + 1, matched: state.matched + 1 }),
        },
      ),
    );

    return {
      name: "reads",
      expected: reads.length,
      actual: matched,
      pass: matched === reads.length,
    };
  });
