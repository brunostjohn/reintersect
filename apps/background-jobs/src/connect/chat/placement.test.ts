import type { ChatPlacementInput } from "#connect/chat/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option, TestClock } from "effect";
import { vi } from "vitest";
import { adoptChatThread, placeChatMessage } from "#connect/chat/placement";
import { CONNECTION_ID, SLACK_PEER_ID, seedConnection } from "#connect/testFixtures";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const MESSAGE_TS = "1790000000.000100";
const LATER_TS = "1790000060.000100";
const THREAD_ID = "1790000030.000100";

const placeMessage = (message: Partial<ChatPlacementInput>, provisionalTitle: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.$transaction(
      placeChatMessage({
        connectionId: CONNECTION_ID,
        peerId: SLACK_PEER_ID,
        message: {
          messageId: MESSAGE_TS,
          createdAt: new Date(NOW),
          threadId: Option.none(),
          referenceId: Option.none(),
          opens: Option.none(),
          ...message,
        },
        provisionalTitle,
      }),
    ),
  );

const place = (provisionalTitle: string) => placeMessage({}, provisionalTitle);

const later = (message: Partial<ChatPlacementInput>) =>
  placeMessage(
    { messageId: LATER_TS, createdAt: new Date(NOW + 60_000), ...message },
    "Docs are ready.",
  );

const replica = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica.findUniqueOrThrow({
      where: { peerId_chatMessageId: { peerId: SLACK_PEER_ID, chatMessageId: messageId } },
      select: { objectId: true, chatAnchorId: true, chatThreadId: true, burstState: true },
    }),
  );

describe("placeChatMessage", () => {
  it.effect("locks the chat peer without conflicting with key-share foreign key checks", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* seedConnection;

      const queryRaw = vi.spyOn(db, "$queryRaw");
      const placement = yield* place("Shipping on Thursday.");
      const locks = [...queryRaw.mock.calls];

      queryRaw.mockRestore();

      expect(locks).toEqual([
        [
          expect.objectContaining({
            sql: 'SELECT "id" FROM "TeamConnectionPeer" WHERE "id" = ? FOR NO KEY UPDATE',
            values: [SLACK_PEER_ID],
          }),
        ],
      ]);
      expect(placement).toMatchObject({
        _tag: "Conversation",
        anchorId: MESSAGE_TS,
        title: "Shipping on Thursday.",
        retitle: true,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hands a later peer the current title without growing the burst again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* seedConnection;
      yield* place("Shipping on Thursday.");

      const anchor = yield* db.connectReplica.findFirstOrThrow({
        where: { peerId: SLACK_PEER_ID, chatMessageId: MESSAGE_TS },
        select: { id: true, burstState: true },
      });

      yield* db.connectReplica.update({
        where: { id: anchor.id },
        data: {
          burstState: {
            anchorId: MESSAGE_TS,
            memberIds: [MESSAGE_TS],
            openUntil: new Date(NOW + 600_000).toISOString(),
            title: "shipping thursday",
            acknowledged: true,
          },
        },
      });

      const replayed = yield* place("Shipping on Thursday.");

      expect(anchor.burstState).toEqual({
        anchorId: MESSAGE_TS,
        memberIds: [MESSAGE_TS],
        openUntil: new Date(NOW + 600_000).toISOString(),
        title: "Shipping on Thursday.",
        acknowledged: false,
      });
      expect(replayed).toMatchObject({
        _tag: "Conversation",
        title: "shipping thursday",
        retitle: false,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("places an inline reply to a mapped message in that message's conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* seedConnection;
      yield* place("Shipping on Thursday.");

      const anchor = yield* replica(MESSAGE_TS);

      yield* db.connectReplica.update({
        where: { objectId_peerId: { objectId: anchor.objectId, peerId: SLACK_PEER_ID } },
        data: {
          burstState: {
            anchorId: MESSAGE_TS,
            memberIds: [MESSAGE_TS],
            openUntil: new Date(NOW).toISOString(),
            title: "Shipping on Thursday.",
            acknowledged: false,
          },
        },
      });

      const placement = yield* later({ referenceId: Option.some(MESSAGE_TS) });

      expect(placement).toMatchObject({
        _tag: "Reply",
        rootObjectId: anchor.objectId,
        anchorId: MESSAGE_TS,
        joinedBurst: false,
      });
      expect(yield* later({ referenceId: Option.some(MESSAGE_TS) })).toEqual(placement);
      expect(yield* replica(LATER_TS)).toMatchObject({ chatThreadId: null });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("falls back to the burst rule when the referenced message is not mapped", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      yield* seedConnection;

      const placement = yield* later({ referenceId: Option.some("unmapped") });

      expect(placement).toMatchObject({ _tag: "Conversation", anchorId: LATER_TS, retitle: true });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("opens a named conversation that later messages never join", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      yield* seedConnection;

      const opened = yield* placeMessage(
        { opens: Option.some({ title: "Launch plan", threadId: THREAD_ID }) },
        "Shipping on Thursday.",
      );
      const anchor = yield* replica(MESSAGE_TS);
      const next = yield* later({});
      const inThread = yield* placeMessage(
        { messageId: "1790000090.000100", threadId: Option.some(THREAD_ID) },
        "Sounds good.",
      );

      expect(opened).toMatchObject({ _tag: "Conversation", title: "Launch plan", retitle: false });
      expect(anchor).toMatchObject({
        chatThreadId: THREAD_ID,
        burstState: { title: "Launch plan", openUntil: new Date(NOW).toISOString() },
      });
      expect(next).toMatchObject({ _tag: "Conversation", anchorId: LATER_TS, retitle: true });
      expect(inThread).toMatchObject({
        _tag: "Reply",
        rootObjectId: anchor.objectId,
        anchorId: MESSAGE_TS,
        joinedBurst: false,
      });
      expect(yield* replica("1790000090.000100")).toMatchObject({ chatThreadId: THREAD_ID });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("leaves a message in a thread nobody mapped unplaced", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      yield* seedConnection;

      const placement = yield* later({ threadId: Option.some(THREAD_ID) });

      expect(placement).toMatchObject({ _tag: "Unplaced", reason: "thread_unmapped" });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("adoptChatThread", () => {
  it.effect("records the thread people started on a mapped anchor once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* seedConnection;
      yield* place("Shipping on Thursday.");

      const adopt = db.$transaction(
        adoptChatThread({
          peerId: SLACK_PEER_ID,
          anchorMessageId: MESSAGE_TS,
          threadId: THREAD_ID,
        }),
      );

      expect(yield* adopt).toBe(true);
      expect(yield* adopt).toBe(false);
      expect(yield* replica(MESSAGE_TS)).toMatchObject({ chatThreadId: THREAD_ID });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
