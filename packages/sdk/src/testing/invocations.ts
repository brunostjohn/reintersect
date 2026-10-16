import type { MessageActionContextLevel } from "#app/invocationTypes";
import type {
  InvocationOutcome,
  TestCommandOptions,
  TestInvocationOptions,
  TestMessageActionOptions,
} from "./invocationTypes";
import type { Session } from "./state";
import type { TestMessage } from "./types";
import { Array, Effect, Match, Option, Schema } from "effect";
import { contextData, wireMessage } from "./actionContext";
import { openInvocation, recordFirstAnswer } from "./answerLog";
import { whileAnswerPending } from "./clock";
import { interactionTokenOf, TEST_CIRCLE_ID } from "./defaults";
import { deliveryFailed, send } from "./deliver";
import { nextId } from "./state";
import { InvocationAnswerSchema, InvocationDeferralSchema } from "./wire";

interface Delivered {
  readonly status: number;
  readonly answer: unknown;
}

interface OutcomeOptions {
  readonly session: Session;
  readonly type: string;
  readonly interactionToken: string;
  readonly delivered: Delivered;
}

const outcomeOf = ({ delivered, interactionToken, session, type }: OutcomeOptions) =>
  Match.value(delivered.status).pipe(
    Match.when(202, () =>
      Schema.decodeUnknown(InvocationDeferralSchema)(delivered.answer).pipe(
        Effect.orDie,
        Effect.map(
          ({ visibility }): InvocationOutcome => ({
            status: "deferred",
            visibility,
            interactionToken,
          }),
        ),
      ),
    ),
    Match.when(200, () =>
      Schema.decodeUnknown(InvocationAnswerSchema)(delivered.answer).pipe(
        Effect.orDie,
        Effect.tap((answer) => recordFirstAnswer(session, interactionToken, answer)),
        Effect.map(
          (answer): InvocationOutcome => ({ status: "answered", interactionToken, ...answer }),
        ),
      ),
    ),
    Match.orElse((status) => deliveryFailed(type, status, delivered.answer)),
  );

const invocationIds = Effect.fn("ReintersectTest.invocationIds")(function* (session: Session) {
  const invocationId = yield* nextId(session.state, "inv");
  const interactionToken = interactionTokenOf(invocationId);

  yield* openInvocation(session, interactionToken);
  return { invocationId, interactionToken };
});

export interface RunMessageAction {
  readonly id: string;
  readonly message: TestMessage;
  readonly options: TestMessageActionOptions;
}

export const runMessageAction = Effect.fn("ReintersectTest.runMessageAction")(function* (
  session: Session,
  run: RunMessageAction,
) {
  const target = yield* wireMessage(session, run.message);
  const ids = yield* invocationIds(session);
  const level = Option.match(
    Array.findFirst(session.state.spec.messageActions, ({ id }) => id === run.id),
    { onNone: (): MessageActionContextLevel => "message", onSome: (action) => action.context },
  );
  const context = yield* contextData({
    session,
    level,
    target,
    context: run.options.context ?? {},
  });
  const delivered = yield* whileAnswerPending(
    send({
      session,
      type: "messageAction.run",
      data: {
        id: run.id,
        message: {
          id: target.id,
          conversationId: target.conversationId,
          text: target.text,
          author: target.author,
        },
        context,
        surface: run.options.surface ?? {
          kind: "circle",
          circleId: TEST_CIRCLE_ID,
          conversationId: target.conversationId,
        },
        ...ids,
      },
    }),
  );

  return yield* outcomeOf({
    session,
    type: "messageAction.run",
    interactionToken: ids.interactionToken,
    delivered,
  });
});

export interface RunCommand {
  readonly name: string;
  readonly options: TestCommandOptions;
  readonly invocation: TestInvocationOptions;
}

export const runCommand = Effect.fn("ReintersectTest.runCommand")(function* (
  session: Session,
  run: RunCommand,
) {
  const ids = yield* invocationIds(session);
  const delivered = yield* whileAnswerPending(
    send({
      session,
      type: "command.run",
      data: {
        command: run.name,
        options: run.options,
        surface: run.invocation.surface ?? {
          kind: "circle",
          circleId: TEST_CIRCLE_ID,
          conversationId: null,
        },
        ...ids,
      },
    }),
  );

  return yield* outcomeOf({
    session,
    type: "command.run",
    interactionToken: ids.interactionToken,
    delivered,
  });
});
