import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { slackThread } from "#connect/slack/threads";
import {
  CONNECT_PARENT_PENDING_CODE,
  CONNECT_PARENT_UNAVAILABLE_CODE,
  ConnectApplyRetryableError,
  ConnectApplyRowTerminalError,
} from "#connect/types";

const CONNECTION_ID = "threads-connection";
const HOST_PEER_ID = "threads-host";
const SLACK_PEER_ID = "threads-slack";
const HOST_TEAM_ID = "threads-team";
const ROOT_TS = "1790000000.000100";
const REPLY_TS = "1790000000.000200";

const testLayer = CircleTimelineWriter.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const unavailable = new ConnectApplyRowTerminalError({ code: CONNECT_PARENT_UNAVAILABLE_CODE });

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

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  yield* db.team.create({
    data: {
      id: HOST_TEAM_ID,
      name: "Launch",
      emoji: "🚀",
      slug: HOST_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
      head: { create: { createdAt: new Date() } },
    },
  });
  yield* db.teamConnection.create({
    data: {
      id: CONNECTION_ID,
      status: "active",
      hostPeerId: HOST_PEER_ID,
      secret: { create: { linkNonce: "nonce" } },
    },
  });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: HOST_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
      },
      {
        id: SLACK_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "slack",
        role: "peer",
        status: "active",
        chatChannelId: "C123",
        displayName: "#launch",
      },
    ],
  });

  return yield* inTransaction((tx) =>
    writer.createConversation({
      tx,
      teamId: HOST_TEAM_ID,
      authorActorId: BRUNO_MEMBER_ID,
      title: textDocument("Launch plan"),
      content: textDocument("Shipping on Thursday."),
      createdAt: new Date("2026-09-28T11:00:00.000Z"),
    }),
  );
});

const appendReply = (postId: string) =>
  Effect.flatMap(CircleTimelineWriter, (writer) =>
    inTransaction((tx) =>
      writer.appendReply({
        tx,
        postId,
        authorActorId: BRUNO_MEMBER_ID,
        content: textDocument("Agreed."),
        createdAt: new Date("2026-09-28T11:30:00.000Z"),
      }),
    ),
  );

interface RegisterOptions {
  readonly postId: string;
  readonly chatMessageId: string | null;
}

const registerConversation = ({ postId, chatMessageId }: RegisterOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const object = yield* db.connectObject.create({
      data: {
        connectionId: CONNECTION_ID,
        originPeerId: HOST_PEER_ID,
        originRowId: postId,
        kind: "post",
      },
    });

    yield* db.connectReplica.create({
      data: { objectId: object.id, peerId: HOST_PEER_ID, postId },
    });
    yield* db.connectReplica.create({
      data: { objectId: object.id, peerId: SLACK_PEER_ID, chatMessageId },
    });

    return object.id;
  });

interface RegisterReplyOptions {
  readonly commentId: string;
  readonly rootObjectId: string;
}

const registerReply = ({ commentId, rootObjectId }: RegisterReplyOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const object = yield* db.connectObject.create({
      data: {
        connectionId: CONNECTION_ID,
        originPeerId: HOST_PEER_ID,
        originRowId: commentId,
        kind: "reply",
        rootObjectId,
        parentObjectId: rootObjectId,
      },
    });

    yield* db.connectReplica.create({
      data: { objectId: object.id, peerId: HOST_PEER_ID, commentId },
    });
    yield* db.connectReplica.create({
      data: {
        objectId: object.id,
        peerId: SLACK_PEER_ID,
        chatMessageId: REPLY_TS,
        chatAnchorId: ROOT_TS,
      },
    });

    return object.id;
  });

const killSlackDelivery = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.updateMany({
      where: { sourceRowId: postId, targetPeerId: SLACK_PEER_ID, op: "insert" },
      data: { state: "dead", lastErrorCode: "msg_too_long" },
    }),
  );

const slackReplicaState = (objectId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica
      .findUniqueOrThrow({
        where: { objectId_peerId: { objectId, peerId: SLACK_PEER_ID } },
        select: { state: true },
      })
      .pipe(Effect.map(({ state }) => state)),
  );

const thread = (rootPostId: string, repliesToId: string | null = null) =>
  slackThread({ targetPeerId: SLACK_PEER_ID, rootPostId, repliesToId });

describe("slackThread", () => {
  it.effect("threads under the Slack copy of a mirrored conversation", () =>
    Effect.gen(function* () {
      const { postId } = yield* setup;
      const rootObjectId = yield* registerConversation({ postId, chatMessageId: ROOT_TS });

      const resolved = yield* thread(postId);

      expect(resolved).toEqual(
        Option.some({
          rootObjectId,
          parentObjectId: rootObjectId,
          anchorTs: ROOT_TS,
        }),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("treats a conversation that was never mirrored as not shared", () =>
    Effect.gen(function* () {
      const { postId } = yield* setup;

      expect(yield* thread(postId)).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the reply as unavailable when the conversation's delivery died", () =>
    Effect.gen(function* () {
      const { postId } = yield* setup;

      yield* killSlackDelivery(postId);

      const error = yield* Effect.flip(thread(postId));

      expect(error).toEqual(unavailable);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("checks the delivery of a registered conversation without a Slack copy", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId } = yield* setup;
      const objectId = yield* db.connectObject
        .create({
          data: {
            connectionId: CONNECTION_ID,
            originPeerId: HOST_PEER_ID,
            originRowId: postId,
            kind: "post",
          },
        })
        .pipe(Effect.map(({ id }) => id));

      yield* db.connectReplica.create({ data: { objectId, peerId: HOST_PEER_ID, postId } });

      const pending = yield* thread(postId);

      yield* killSlackDelivery(postId);

      const dead = yield* Effect.flip(thread(postId));

      expect(pending).toEqual(Option.none());
      expect(dead).toEqual(unavailable);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits on a conversation whose Slack copy is not posted yet and keeps it live", () =>
    Effect.gen(function* () {
      const { postId } = yield* setup;
      const objectId = yield* registerConversation({ postId, chatMessageId: null });

      const pending = yield* Effect.flip(thread(postId));
      const whilePending = yield* slackReplicaState(objectId);

      yield* killSlackDelivery(postId);

      const dead = yield* Effect.flip(thread(postId));

      expect(pending).toEqual(
        new ConnectApplyRetryableError({ code: CONNECT_PARENT_PENDING_CODE }),
      );
      expect(dead).toEqual(unavailable);
      expect(whilePending).toBe("live");
      expect(yield* slackReplicaState(objectId)).toBe("live");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("threads a nested reply under the parent reply mirrored to Slack", () =>
    Effect.gen(function* () {
      const { postId } = yield* setup;
      const rootObjectId = yield* registerConversation({ postId, chatMessageId: ROOT_TS });
      const parent = yield* appendReply(postId);
      const parentObjectId = yield* registerReply({ commentId: parent.commentId, rootObjectId });

      const resolved = yield* thread(postId, parent.commentId);

      expect(resolved).toEqual(Option.some({ rootObjectId, parentObjectId, anchorTs: ROOT_TS }));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("treats a reply under a parent reply that never reached Slack as not shared", () =>
    Effect.gen(function* () {
      const { postId } = yield* setup;

      yield* registerConversation({ postId, chatMessageId: ROOT_TS });

      const parent = yield* appendReply(postId);

      expect(yield* thread(postId, parent.commentId)).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );
});
