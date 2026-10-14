import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, runMutator } from "@reintersect/zero/test";
import { Effect } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";

export const sendChatMessage = Effect.fn("test.sendChatMessage")(function* (text: string) {
  const messageId = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id: messageId,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
    },
    ctx: BRUNO_CTX,
  });

  return messageId;
});

export const startChatConversation = Effect.fn("test.startChatConversation")(function* (
  text: string,
) {
  const messageId = yield* sendChatMessage(text);
  const postId = createId();

  yield* ensureAgentActor;
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: text.slice(0, 40) }],
      placements: [{ messageId, conversation: "new:N1" }],
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});
