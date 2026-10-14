import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RecentActivityTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";

const SECRET_TEXT = "The launch code is swordfish";

const send = Effect.fn("test.send")(function* (postId?: string) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(SECRET_TEXT),
      postId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const startConversation = Effect.fn("test.startConversation")(function* (messageId: string) {
  const postId = createId();

  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const recordedEntries = Effect.gen(function* () {
  const recentActivity = yield* RecentActivityTest;

  const recorded = yield* recentActivity.getRecorded;

  return recorded.map(({ memberId, entry }) => ({ memberId, entry }));
});

describe("[zero.server] circle chat recent activity", () => {
  it.effect(
    "records an unfiled send with its circle and no content",
    Effect.fn(
      function* () {
        const messageId = yield* send();

        const recorded = yield* recordedEntries;

        expect(recorded).toStrictEqual([
          {
            memberId: BRUNO_MEMBER_ID,
            entry: {
              kind: "chatMessageSent",
              messageId,
              teamId: ALL_HANDS_TEAM_ID,
              postId: null,
              at: expect.any(Number),
            },
          },
        ]);
        expect(JSON.stringify(recorded)).not.toContain(SECRET_TEXT);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "records a pane send with the conversation it was filed in",
    Effect.fn(
      function* () {
        const postId = yield* startConversation(yield* send());
        const messageId = yield* send(postId);

        const recorded = yield* recordedEntries;

        expect(recorded.at(-1)).toStrictEqual({
          memberId: BRUNO_MEMBER_ID,
          entry: {
            kind: "chatMessageSent",
            messageId,
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            at: expect.any(Number),
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "records an unfiled edit with its circle and no content",
    Effect.fn(
      function* () {
        const messageId = yield* send();

        yield* runMutator(commentServerMutators.edit, {
          args: { id: messageId, content: textDocument(`${SECRET_TEXT}, really`) },
          ctx: BRUNO_CTX,
        });

        const recorded = yield* recordedEntries;

        expect(recorded.at(-1)).toStrictEqual({
          memberId: BRUNO_MEMBER_ID,
          entry: {
            kind: "chatMessageEdited",
            messageId,
            teamId: ALL_HANDS_TEAM_ID,
            at: expect.any(Number),
          },
        });
        expect(JSON.stringify(recorded)).not.toContain(SECRET_TEXT);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
