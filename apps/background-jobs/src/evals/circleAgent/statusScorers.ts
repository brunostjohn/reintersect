import type { ConstraintCheck, RecordedCall } from "#evals/circleAgent/observationTypes";
import type {
  CircleAgentEvalExpected,
  CircleAgentEvalStatusChange,
} from "#evals/circleAgent/types";
import { Array, Equivalence, Option, Order, pipe, Schema } from "effect";
import { EVAL_POST_ID } from "#evals/circleAgent/origin";
import { statusTargetId } from "#evals/circleAgent/statusSimulator";
import { STATUS_TOOL_NAME } from "#evals/circleAgent/toolNames";

const StatusArgs = Schema.Struct({
  conversation: Schema.optional(Schema.String),
  status: Schema.String,
});

const STAYS_PUT = "none";

const changeKey = ({ conversation, status }: CircleAgentEvalStatusChange) =>
  `${statusTargetId(conversation)}:${status.trim().toLowerCase()}`;

const statusChangesMade = (calls: ReadonlyArray<RecordedCall>) =>
  Array.filterMap(calls, (call) =>
    pipe(
      Option.liftPredicate(
        call,
        ({ tool, kind, refusal }) =>
          tool === STATUS_TOOL_NAME && kind === "circleWrite" && refusal === null,
      ),
      Option.flatMap(({ args }) => Schema.decodeUnknownOption(StatusArgs)(args)),
    ),
  );

const filedConversation = (calls: ReadonlyArray<RecordedCall>) =>
  Array.findFirst(statusChangesMade(calls), ({ conversation }) =>
    Option.liftPredicate(statusTargetId(conversation), (postId) => postId !== EVAL_POST_ID),
  );

interface StatusConstraintsOptions {
  readonly expected: CircleAgentEvalExpected;
  readonly calls: ReadonlyArray<RecordedCall>;
}

export const statusConstraints = ({ expected, calls }: StatusConstraintsOptions) => {
  const made = statusChangesMade(calls);
  const madeKeys = Array.sort(Array.map(made, changeKey), Order.string);

  return Array.getSomes([
    Option.map(
      Option.fromNullable(expected.statusChanges),
      (wanted): ConstraintCheck => ({
        name: "statusChanges",
        expected: wanted.length,
        actual: made.length,
        pass: Array.getEquivalence(Equivalence.string)(
          Array.sort(Array.map(wanted, changeKey), Order.string),
          madeKeys,
        ),
      }),
    ),
    Option.map(Option.fromNullable(expected.filedInto), (wanted): ConstraintCheck => {
      const pass = Option.getOrElse(filedConversation(calls), () => STAYS_PUT) === wanted;

      return { name: "filedInto", expected: wanted, actual: pass ? 1 : 0, pass };
    }),
  ]);
};
