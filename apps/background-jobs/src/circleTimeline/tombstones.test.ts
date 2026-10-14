import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, TestClock } from "effect";
import { recordCircleTombstones } from "#circleTimeline/tombstones";
import { CircleTimelineWriter } from "#circleTimeline/writer";

const NOW = Date.parse("2026-10-10T12:00:00.000Z");
const TEAM_ID = "circle-tombstone-team";

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const testLayer = CircleTimelineWriter.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.team.create({
    data: { id: TEAM_ID, name: "Launch", emoji: "🚀", slug: TEAM_ID, orgId: REINTERSECT_ORG_ID },
  });
});

const inTransaction = <A, E, R>(write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap(write),
      ),
    );
  });

const createConversation = (createdAt: Date, postId?: string) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId: TEAM_ID,
        authorActorId: BRUNO_MEMBER_ID,
        title: textDocument("Launch plan"),
        content: textDocument("Shipping on Thursday."),
        createdAt,
        postId,
      }),
    );
  });

interface ReplyOptions {
  readonly postId: string;
  readonly createdAt: Date;
  readonly repliesToId?: string;
  readonly chat: boolean;
}

const appendReply = ({ postId, createdAt, repliesToId, chat }: ReplyOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const writer = yield* CircleTimelineWriter;

    const reply = yield* inTransaction((tx) =>
      writer.appendReply({
        tx,
        postId,
        authorActorId: BRUNO_MEMBER_ID,
        content: textDocument("Friday works"),
        createdAt,
        repliesToId,
      }),
    );

    yield* db.circleStreamEntry
      .create({
        data: {
          id: deterministicUlid(createdAt.getTime(), reply.commentId),
          teamId: TEAM_ID,
          kind: "message",
          messageId: reply.commentId,
        },
      })
      .pipe(Effect.when(() => chat));

    return reply.commentId;
  });

const tombstones = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.structuringTombstone.findMany({
    orderBy: { entityId: "asc" },
    select: { organizationId: true, teamId: true, kind: true, entityId: true, deletedAt: true },
  });
});

interface SnapshotRowOptions {
  readonly requestKey: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly postIds: ReadonlyArray<string>;
}

const snapshotRow = ({ requestKey, messageIds, postIds }: SnapshotRowOptions) => ({
  teamId: TEAM_ID,
  requestKey,
  pass: "place",
  contractVersion: "test",
  at: new Date(NOW),
  messageIds: [...messageIds],
  postIds: [...postIds],
  input: {},
});

const tombstone = (kind: "message" | "conversation", entityId: string) => ({
  organizationId: REINTERSECT_ORG_ID,
  teamId: TEAM_ID,
  kind,
  entityId,
  deletedAt: new Date(NOW),
});

describe("CircleTimelineWriter structuring tombstones", () => {
  it.effect("tombstones a deleted chat message and its chat thread, never a legacy reply", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const { postId } = yield* createConversation(minutesAgo(30));
      const root = yield* appendReply({ postId, createdAt: minutesAgo(20), chat: true });
      const threaded = yield* appendReply({
        postId,
        createdAt: minutesAgo(15),
        repliesToId: root,
        chat: true,
      });

      yield* appendReply({ postId, createdAt: minutesAgo(10), repliesToId: root, chat: false });

      const legacy = yield* appendReply({ postId, createdAt: minutesAgo(5), chat: false });

      yield* inTransaction((tx) => writer.deleteReply({ tx, commentId: root }));
      yield* inTransaction((tx) => writer.deleteReply({ tx, commentId: legacy }));

      const written = yield* tombstones;

      expect(written).toHaveLength(2);
      expect(written).toEqual(
        expect.arrayContaining([tombstone("message", root), tombstone("message", threaded)]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones a message whose content a connected workspace retracted", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const { postId } = yield* createConversation(minutesAgo(30));
      const message = yield* appendReply({ postId, createdAt: minutesAgo(20), chat: true });

      yield* inTransaction((tx) =>
        writer.tombstoneReply({ tx, commentId: message, content: textDocument("Deleted") }),
      );

      expect(yield* tombstones).toEqual([tombstone("message", message)]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "purges the placement inputs that read a deleted message or offered a deleted conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const writer = yield* CircleTimelineWriter;

        yield* setup;

        const { postId } = yield* createConversation(minutesAgo(30));
        const message = yield* appendReply({ postId, createdAt: minutesAgo(20), chat: true });

        yield* db.placementInputSnapshot.createMany({
          data: [
            snapshotRow({ requestKey: "read-message", messageIds: [message], postIds: [] }),
            snapshotRow({ requestKey: "offered-conversation", messageIds: [], postIds: [postId] }),
            snapshotRow({ requestKey: "unrelated", messageIds: ["other"], postIds: ["other"] }),
          ],
        });
        yield* inTransaction((tx) =>
          writer.tombstoneReply({ tx, commentId: message, content: textDocument("Deleted") }),
        );
        yield* inTransaction((tx) => writer.deleteConversation({ tx, postId }));

        expect(yield* db.placementInputSnapshot.findMany({ select: { requestKey: true } })).toEqual(
          [{ requestKey: "unrelated" }],
        );
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones only the conversation, since its chat messages return to the stream", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const { postId } = yield* createConversation(minutesAgo(30));

      yield* appendReply({ postId, createdAt: minutesAgo(20), chat: true });
      yield* appendReply({ postId, createdAt: minutesAgo(10), chat: false });
      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId }));

      expect(yield* tombstones).toEqual([tombstone("conversation", postId)]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones nothing when the conversation came from chat, since that is a label", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const { postId } = yield* createConversation(minutesAgo(30));

      yield* db.teamMessageBoardPost.update({ where: { id: postId }, data: { fromChat: true } });
      yield* appendReply({ postId, createdAt: minutesAgo(20), chat: true });
      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId }));

      expect(yield* tombstones).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps one tombstone and its first deletion time when a delete runs again", () =>
    Effect.gen(function* () {
      const writer = yield* CircleTimelineWriter;

      yield* setup;

      const { postId } = yield* createConversation(minutesAgo(30));

      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId }));
      yield* TestClock.adjust("1 hour");
      yield* createConversation(minutesAgo(10), postId);
      yield* inTransaction((tx) => writer.deleteConversation({ tx, postId }));

      expect(yield* tombstones).toEqual([tombstone("conversation", postId)]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tombstones every chat message and conversation of a circle it deletes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const { postId } = yield* createConversation(minutesAgo(30));
      const message = yield* appendReply({ postId, createdAt: minutesAgo(20), chat: true });

      yield* appendReply({ postId, createdAt: minutesAgo(10), chat: false });
      yield* inTransaction(() =>
        Effect.gen(function* () {
          yield* recordCircleTombstones({ organizationId: REINTERSECT_ORG_ID, teamId: TEAM_ID });
          yield* db.team.delete({ where: { id: TEAM_ID } });
        }),
      );

      const written = yield* tombstones;

      expect(written).toHaveLength(2);
      expect(written).toEqual(
        expect.arrayContaining([tombstone("message", message), tombstone("conversation", postId)]),
      );
    }).pipe(Effect.provide(testLayer)),
  );
});
