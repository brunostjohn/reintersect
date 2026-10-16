import type { DecodedAnswer } from "#app/answers";
import type { InvocationRespondPayload, InvocationUpdatePayload } from "#client/inputTypes";
import type { AppStreamEventInput } from "#streamEvents";
import type { Session } from "./state";
import { ReintersectAppInvocationAnswerSchema } from "@reintersect/api/apps";
import { Effect, Schema } from "effect";
import { wireAnswer } from "#app/answers";
import { jsonObject } from "#client/state";
import { recordAnswer } from "./answerLog";
import { invocationIdOf, TEST_APP_URL } from "./defaults";
import { nextId, recordPush } from "./state";
import { checkUpdate } from "./updateRules";
import { InvocationAnswerSchema } from "./wire";

const testAnswer = (session: Session, answer: DecodedAnswer) =>
  wireAnswer({
    answer,
    family: session.state.spec.options.family,
    block: ({ type, props }) =>
      Effect.map(jsonObject(props, "block.props"), (object) => ({ type, props: object })),
  }).pipe(
    Effect.flatMap(Schema.encode(ReintersectAppInvocationAnswerSchema)),
    Effect.flatMap(Schema.decodeUnknown(InvocationAnswerSchema)),
  );

const respond = (session: Session) => (input: InvocationRespondPayload) =>
  testAnswer(session, input.answer).pipe(
    Effect.tap((answer) =>
      recordPush(session.state, {
        operation: "invocations.respond",
        interactionToken: input.interactionToken,
        answer,
        ...(input.streaming === true ? { streaming: true as const } : {}),
      }),
    ),
    Effect.tap((answer) =>
      recordAnswer(session, { interactionToken: input.interactionToken, answer, final: false }),
    ),
    Effect.as({ invocationId: invocationIdOf(input.interactionToken) }),
  );

const update = (session: Session) =>
  Effect.fn("ReintersectTest.invocations.update")(function* (input: InvocationUpdatePayload) {
    const answer = yield* testAnswer(session, input.answer);
    const final = input.final ?? false;
    const { interactionToken } = input;

    yield* checkUpdate(session, { interactionToken, answer, final });
    yield* recordPush(session.state, {
      operation: "invocations.update",
      interactionToken,
      answer,
      final,
    });
    yield* recordAnswer(session, { interactionToken, answer, final });
    return { invocationId: invocationIdOf(interactionToken), final };
  });

const sendEvent = (session: Session) => (input: AppStreamEventInput) =>
  recordPush(session.state, {
    operation: "streams.sendEvent",
    circleId: input.circleId,
    title: input.title,
    threadKey: input.threadKey,
    content: input.content,
    markdown: input.markdown,
    persona: input.persona,
  }).pipe(
    Effect.zipRight(nextId(session.state, "conv")),
    Effect.map((conversationId) => ({
      conversationId,
      url: `${TEST_APP_URL}/conversations/${conversationId}`,
      created: true,
    })),
  );

export const fakeInvocationOperations = (session: Session) => ({
  invocations: { respond: respond(session), update: update(session) },
  streams: { sendEvent: sendEvent(session) },
});
