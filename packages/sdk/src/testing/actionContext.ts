import type { MessageActionContextLevel } from "#app/invocationTypes";
import type { TestActionContext } from "./invocationTypes";
import type { Session } from "./state";
import type { TestMessage } from "./types";
import { Array, Clock, Effect, Match } from "effect";
import { TEST_CONVERSATION_ID, TEST_CONVERSATION_TITLE } from "./defaults";
import { nextId } from "./state";

export const wireMessage = Effect.fn("ReintersectTest.wireMessage")(function* (
  session: Session,
  message: TestMessage,
) {
  const now = yield* Clock.currentTimeMillis;

  return {
    id: message.id ?? (yield* nextId(session.state, "msg_post")),
    conversationId:
      message.conversationId === undefined ? TEST_CONVERSATION_ID : message.conversationId,
    text: message.text,
    author: message.author ?? {
      id: session.actor.memberId,
      kind: "member" as const,
      memberId: session.actor.memberId,
      displayName: session.actor.name,
    },
    createdAt: new Date(now),
  };
});

type WireMessage = Effect.Effect.Success<ReturnType<typeof wireMessage>>;

const contextMessage = ({ id, text, author, createdAt }: WireMessage) => ({
  id,
  text,
  author,
  createdAt,
});

interface ContextOptions {
  readonly session: Session;
  readonly level: MessageActionContextLevel;
  readonly target: WireMessage;
  readonly context: TestActionContext;
}

export const contextData = Effect.fn("ReintersectTest.contextData")(function* ({
  session,
  level,
  target,
  context,
}: ContextOptions) {
  const messages = (list: ReadonlyArray<TestMessage> | undefined) =>
    Effect.map(
      Effect.forEach(list ?? [], (entry) => wireMessage(session, entry)),
      (wired) => Array.map(Array.isNonEmptyReadonlyArray(wired) ? wired : [target], contextMessage),
    );
  const message = contextMessage(target);

  return yield* Match.value(level).pipe(
    Match.when("message", () => Effect.succeed({ level, message })),
    Match.when("thread", () =>
      Effect.map(messages(context.thread), (thread) => ({ level, message, thread })),
    ),
    Match.when("conversation", () =>
      target.conversationId === null || context.surrounding !== undefined
        ? Effect.map(messages(context.surrounding), (surrounding) => ({
            level,
            message,
            surrounding,
          }))
        : Effect.map(messages(context.conversation?.messages), (conversationMessages) => ({
            level,
            message,
            conversation: {
              id: target.conversationId ?? TEST_CONVERSATION_ID,
              title: TEST_CONVERSATION_TITLE,
              status: null,
              agreed: null,
              participants: [target.author],
              ...context.conversation,
              messages: conversationMessages,
            },
          })),
    ),
    Match.exhaustive,
  );
});
