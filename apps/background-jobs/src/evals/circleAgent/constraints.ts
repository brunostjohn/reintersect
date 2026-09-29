import type { CircleAgentMessageScore } from "#evals/circleAgent/messageScorers";
import type { CircleAgentEvalExpected, ConstraintCheck } from "#evals/circleAgent/types";
import { Array, Match, Option, pipe, String } from "effect";

export interface MessageConstraintsOptions {
  readonly expected: CircleAgentEvalExpected;
  readonly message: Option.Option<CircleAgentMessageScore>;
}

export const messageConstraints = ({ expected, message }: MessageConstraintsOptions) => {
  const mentioned = Option.match(message, {
    onNone: () => [],
    onSome: ({ mentions }) => mentions.ids,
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
          pass: found === ids.length,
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
    ],
    Array.getSomes,
  );
};
