import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { ConnectViewItemNotFoundError } from "@reintersect/effect/errors";
import { Array, Effect, Exit, Layer, Option } from "effect";
import { createServerTestLayer, seedAppConversation, seedAppStream } from "#__test__/index";
import { loadViewConversations } from "./viewIndex";
import { minutesAfterBase, seedConnection, seedPost, seedReply } from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const NO_RESOURCES = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
};

const titles = (items: ReadonlyArray<{ readonly title: string }>) =>
  Array.map(items, ({ title }) => title);

const cursorOf = (cursor: string | null) =>
  Effect.fromNullable(cursor).pipe(Effect.orDieWith(() => "expected a cursor"));

const seedFiveConversations = Effect.gen(function* () {
  const link = yield* seedConnection;

  yield* Effect.forEach(Array.range(1, 5), (index) =>
    seedPost({
      teamId: link.teamId,
      authorId: index % 2 === 0 ? FABIA_MEMBER_ID : BRUNO_MEMBER_ID,
      title: `Conversation ${index}`,
      createdAt: minutesAfterBase(index * 10),
    }),
  );

  return link;
});

describe("connect read-only view index", () => {
  it.effect("pages older from the head and newer back to it", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedFiveConversations;

      const page = (request: ViewWindowRequest) =>
        loadViewConversations({ connectionId, key, request, limit: 2 });

      const head = yield* page(ViewWindowRequest.Head());

      expect(titles(head.items)).toStrictEqual(["Conversation 5", "Conversation 4"]);
      expect(head.newerCursor).toBeNull();
      expect(head.anchorId).toBeNull();
      expect(head.resources).toStrictEqual(NO_RESOURCES);

      const middle = yield* page(
        ViewWindowRequest.From({ cursor: yield* cursorOf(head.olderCursor), direction: "forward" }),
      );

      expect(titles(middle.items)).toStrictEqual(["Conversation 3", "Conversation 2"]);

      const tail = yield* page(
        ViewWindowRequest.From({
          cursor: yield* cursorOf(middle.olderCursor),
          direction: "forward",
        }),
      );

      expect(titles(tail.items)).toStrictEqual(["Conversation 1"]);
      expect(tail.olderCursor).toBeNull();

      const backUp = yield* page(
        ViewWindowRequest.From({
          cursor: yield* cursorOf(tail.newerCursor),
          direction: "backward",
        }),
      );

      expect(titles(backUp.items)).toStrictEqual(["Conversation 3", "Conversation 2"]);
      expect(backUp.olderCursor).toBe(middle.olderCursor);
      expect(backUp.newerCursor).toBe(middle.newerCursor);

      const top = yield* page(
        ViewWindowRequest.From({
          cursor: yield* cursorOf(backUp.newerCursor),
          direction: "backward",
        }),
      );

      expect(titles(top.items)).toStrictEqual(["Conversation 5", "Conversation 4"]);
      expect(top.newerCursor).toBeNull();
      expect(top.olderCursor).toBe(head.olderCursor);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("orders by latest visible activity and keeps later pages stable", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const oldest = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Oldest",
        createdAt: minutesAfterBase(0),
      });

      yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Middle",
        createdAt: minutesAfterBase(10),
      });
      yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Newest",
        createdAt: minutesAfterBase(20),
      });
      yield* seedReply({
        postId: oldest.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(30),
        text: "Bumped",
      });
      yield* seedReply({
        postId: oldest.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(50),
        text: "Only for us",
        internal: true,
      });

      const first = yield* loadViewConversations({
        connectionId,
        key,
        request: ViewWindowRequest.Head(),
        limit: 2,
      });

      expect(titles(first.items)).toStrictEqual(["Oldest", "Newest"]);
      expect(first.items[0]?.replyCount).toBe(1);

      const cursor = yield* cursorOf(first.olderCursor);
      const older = ViewWindowRequest.From({ cursor, direction: "forward" });
      const second = yield* loadViewConversations({ connectionId, key, request: older, limit: 2 });

      expect(titles(second.items)).toStrictEqual(["Middle"]);
      expect(second.olderCursor).toBeNull();

      yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Arrived later",
        createdAt: minutesAfterBase(40),
      });

      const again = yield* loadViewConversations({ connectionId, key, request: older, limit: 2 });

      expect(titles(again.items)).toStrictEqual(["Middle"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("opens a window around a conversation in the middle, at the head and at the tail", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedFiveConversations;

      const head = yield* loadViewConversations({
        connectionId,
        key,
        request: ViewWindowRequest.Head(),
        limit: 5,
      });
      const idOf = (title: string) =>
        Array.findFirst(head.items, (item) => item.title === title).pipe(
          Option.map(({ id }) => id),
          Option.getOrThrow,
        );
      const around = (id: string) =>
        loadViewConversations({
          connectionId,
          key,
          request: ViewWindowRequest.Around({ id }),
          limit: 3,
        });

      const middleId = idOf("Conversation 3");
      const middle = yield* around(middleId);

      expect(titles(middle.items)).toStrictEqual([
        "Conversation 4",
        "Conversation 3",
        "Conversation 2",
      ]);
      expect(middle.anchorId).toBe(middleId);
      expect(middle.newerCursor).not.toBeNull();
      expect(middle.olderCursor).not.toBeNull();

      const newest = yield* around(idOf("Conversation 5"));

      expect(titles(newest.items)).toStrictEqual([
        "Conversation 5",
        "Conversation 4",
        "Conversation 3",
      ]);
      expect(newest.newerCursor).toBeNull();

      const oldest = yield* around(idOf("Conversation 1"));

      expect(titles(oldest.items)).toStrictEqual([
        "Conversation 3",
        "Conversation 2",
        "Conversation 1",
      ]);
      expect(oldest.olderCursor).toBeNull();

      const aboveMiddle = yield* loadViewConversations({
        connectionId,
        key,
        request: ViewWindowRequest.From({
          cursor: yield* cursorOf(middle.newerCursor),
          direction: "backward",
        }),
        limit: 3,
      });

      expect(titles(aboveMiddle.items)).toStrictEqual(["Conversation 5"]);
      expect(aboveMiddle.newerCursor).toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("answers an unknown or hidden anchor with ConnectViewItemNotFoundError", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedFiveConversations;

      const appStreamId = yield* seedAppStream({ teamId });
      const appPostId = yield* seedAppConversation({
        teamId,
        appStreamId,
        lastAppActivityAt: minutesAfterBase(90),
      });

      const around = (id: string) =>
        Effect.exit(
          loadViewConversations({
            connectionId,
            key,
            request: ViewWindowRequest.Around({ id }),
            limit: 3,
          }),
        );

      expect(yield* around("missing")).toStrictEqual(
        Exit.fail(new ConnectViewItemNotFoundError({ kind: "conversation" })),
      );
      expect(yield* around(appPostId)).toStrictEqual(
        Exit.fail(new ConnectViewItemNotFoundError({ kind: "conversation" })),
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});
