import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { ConnectLinkInvalidError, NotFoundError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Effect, Exit, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedHostCircle } from "./testFixtures";
import { loadViewConversation } from "./view";
import { seedViewCall } from "./viewCallFixtures";
import { loadViewCircle } from "./viewCircle";
import { loadViewConversations } from "./viewIndex";
import { recordViewOpened } from "./viewOpened";
import { loadViewReplies } from "./viewReplies";
import { minutesAfterBase, seedConnection, seedPost, seedReply } from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const HEAD = ViewWindowRequest.Head();

const openedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return Array.filter(
    yield* posthog.getCapturedEvents,
    ({ event }) => event === "connect_view_opened",
  );
});

const seedSharedConversation = Effect.gen(function* () {
  const connection = yield* seedConnection;

  const post = yield* seedPost({
    teamId: connection.teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Launch plan",
    createdAt: minutesAfterBase(0),
  });

  yield* seedReply({
    postId: post.id,
    authorId: connection.externalActorId,
    createdAt: minutesAfterBase(1),
    text: "Works for us",
  });

  return { ...connection, postId: post.id };
});

describe("connect view opened beacon", () => {
  it.effect("never captures a view from the read endpoints", () =>
    Effect.gen(function* () {
      const { connectionId, key, postId } = yield* seedSharedConversation;

      yield* loadViewCircle({ connectionId, key });
      yield* loadViewConversations({ connectionId, key, request: HEAD, limit: 10 });
      yield* loadViewConversation({ connectionId, key, postId });
      yield* loadViewReplies({ connectionId, key, postId, request: HEAD, limit: 10 });

      expect(yield* openedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("captures one view per beacon under a hashed viewer id", () =>
    Effect.gen(function* () {
      const { connectionId, key, postId } = yield* seedSharedConversation;

      yield* recordViewOpened({ connectionId, key, opened: { kind: "circle" } });
      yield* recordViewOpened({ connectionId, key, opened: { kind: "conversation", postId } });

      const opened = yield* openedEvents;

      expect(opened).toMatchObject([
        { properties: { target_connection_id: connectionId, kind: "circle" } },
        { properties: { target_connection_id: connectionId, kind: "conversation" } },
      ]);
      expect(Array.map(opened, ({ distinctId }) => distinctId)).toStrictEqual([
        `connect-view:${hashSecret(key)}`,
        `connect-view:${hashSecret(key)}`,
      ]);
      expect(JSON.stringify(opened)).not.toContain(key);
      expect(JSON.stringify(opened)).not.toContain(postId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records a view opened from a Slack card", () =>
    Effect.gen(function* () {
      const { connectionId, key, postId } = yield* seedSharedConversation;

      yield* recordViewOpened({
        connectionId,
        key,
        opened: { kind: "conversation", postId, openedFrom: "slack_card" },
      });
      yield* recordViewOpened({ connectionId, key, opened: { kind: "circle" } });

      const opened = yield* openedEvents;

      expect(Array.map(opened, ({ properties }) => properties)).toMatchObject([
        { kind: "conversation", opened_from: "slack_card" },
        { kind: "circle" },
      ]);
      expect(opened[1]?.properties).not.toHaveProperty("opened_from");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a wrong key and a conversation outside the circle without capturing", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedSharedConversation;

      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(2),
      });

      const wrongKey = yield* Effect.exit(
        recordViewOpened({ connectionId, key: `${key}x`, opened: { kind: "circle" } }),
      );
      const outside = yield* Effect.exit(
        recordViewOpened({
          connectionId,
          key,
          opened: { kind: "conversation", postId: privatePost.id },
        }),
      );

      expect(wrongKey).toStrictEqual(Exit.fail(new ConnectLinkInvalidError()));
      expect(outside).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The conversation is not part of this circle" })),
      );
      expect(yield* openedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records a call view and refuses a call from another conversation", () =>
    Effect.gen(function* () {
      const { connectionId, key, postId, teamId } = yield* seedSharedConversation;

      const call = yield* seedViewCall({
        teamId,
        postId,
        status: "ended",
        createdAt: minutesAfterBase(2),
      });
      const otherPost = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Hiring plan",
        createdAt: minutesAfterBase(3),
      });

      yield* recordViewOpened({
        connectionId,
        key,
        opened: { kind: "call", postId, callId: call.id },
      });

      const elsewhere = yield* Effect.exit(
        recordViewOpened({
          connectionId,
          key,
          opened: { kind: "call", postId: otherPost.id, callId: call.id },
        }),
      );
      const opened = yield* openedEvents;

      expect(elsewhere).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The call is not part of this conversation" })),
      );
      expect(opened).toMatchObject([
        { properties: { target_connection_id: connectionId, kind: "call" } },
      ]);
      expect(JSON.stringify(opened)).not.toContain(call.id);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records the view when analytics capture fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { connectionId, key } = yield* seedSharedConversation;

      yield* posthog.failCaptures;

      expect(
        yield* Effect.exit(recordViewOpened({ connectionId, key, opened: { kind: "circle" } })),
      ).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(TestLayer)),
  );
});
