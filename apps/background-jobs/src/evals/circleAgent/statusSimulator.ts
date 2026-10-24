import type { SimulatorState } from "#evals/circleAgent/simulatorState";
import type { CircleAgentEvalConversation, CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Either, Match, Option, pipe, type Ref, Schema } from "effect";
import { resolveStatus } from "#circleAgent/conversationStatus/choices";
import {
  otherCircleMessage,
  STATUS_ELSEWHERE_NOTE,
  STATUS_HERE_NOTE,
  STATUS_LIMIT,
  STATUS_LIMIT_MESSAGE,
  STATUS_NEEDS_DECISION_MESSAGE,
  STATUS_NOT_FOUND_MESSAGE,
  unknownStatusMessage,
} from "#circleAgent/conversationStatus/messages";
import { requestedConversationId } from "#circleAgent/conversationStatus/targetId";
import { attemptCircleWrite } from "#evals/circleAgent/circleWriteSimulator";
import { EVAL_POST_ID } from "#evals/circleAgent/origin";
import { STATUS_TOOL_NAME } from "#evals/circleAgent/toolNames";

const StatusArgs = Schema.Struct({
  conversation: Schema.optional(Schema.String),
  status: Schema.String,
});

type StatusArgs = typeof StatusArgs.Type;

const CURRENT_CONVERSATION: CircleAgentEvalConversation = {
  id: EVAL_POST_ID,
  title: "This conversation",
  decided: false,
};

export const statusTargetId = (conversation: string | undefined) =>
  requestedConversationId({ conversation, current: EVAL_POST_ID });

const conversationOf = (input: CircleAgentEvalInput, postId: string) =>
  Option.orElse(
    Array.findFirst(input.conversations, ({ id }) => id === postId),
    () => Option.liftPredicate(CURRENT_CONVERSATION, () => postId === EVAL_POST_ID),
  );

const changedStatus = (input: CircleAgentEvalInput, { conversation, status }: StatusArgs) => {
  const statuses = input.customStatuses;

  return pipe(
    conversationOf(input, statusTargetId(conversation)),
    Either.fromOption(() => STATUS_NOT_FOUND_MESSAGE),
    Either.flatMap((target) =>
      Option.match(Option.fromNullable(target.circle), {
        onSome: (circleName): Either.Either<CircleAgentEvalConversation, string> =>
          Either.left(otherCircleMessage(circleName)),
        onNone: (): Either.Either<CircleAgentEvalConversation, string> => Either.right(target),
      }),
    ),
    Either.flatMap((target) =>
      pipe(
        resolveStatus({ requested: status, statuses, hasDecision: target.decided }),
        Either.mapLeft((reason) =>
          Match.value(reason).pipe(
            Match.when("needsDecision", () => STATUS_NEEDS_DECISION_MESSAGE),
            Match.when("unknown", () =>
              unknownStatusMessage({ requested: status, statuses, hasDecision: target.decided }),
            ),
            Match.exhaustive,
          ),
        ),
        Either.map((choice) => ({
          changed: true,
          conversationId: target.id,
          title: target.title,
          status: choice.label,
          note: target.id === EVAL_POST_ID ? STATUS_HERE_NOTE : STATUS_ELSEWHERE_NOTE,
        })),
      ),
    ),
  );
};

interface SimulateStatusOptions {
  readonly input: CircleAgentEvalInput;
  readonly state: Ref.Ref<SimulatorState>;
}

export const simulateStatus =
  ({ input, state }: SimulateStatusOptions) =>
  (args: unknown) => {
    const outcome = Option.match(Schema.decodeUnknownOption(StatusArgs)(args), {
      onNone: () => Either.left(STATUS_NOT_FOUND_MESSAGE),
      onSome: (decoded) => changedStatus(input, decoded),
    });

    return attemptCircleWrite(state, {
      name: STATUS_TOOL_NAME,
      ledger: [STATUS_TOOL_NAME],
      args,
      limit: STATUS_LIMIT,
      limitMessage: STATUS_LIMIT_MESSAGE,
      outcome: () => outcome,
    });
  };
