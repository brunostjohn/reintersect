import type { InboundMessage, SlackBaseContext } from "#connect/slack/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { skipped } from "#connect/reintersect/mirror";
import { BurstFollowUp, Placement } from "#connect/slack/types";
import { withoutBurst, writeInbound } from "#connect/slack/write";
import { CONNECT_PARENT_NOT_SHARED_CODE, ConnectApplyRowTerminalError } from "#connect/types";

const CONNECTION_ID = "write-connection";
const HOST_PEER_ID = "write-host";
const SLACK_PEER_ID = "write-slack";
const HOST_TEAM_ID = "write-team";
const ROOT_TS = "1790000000.000100";
const REPLY_TS = "1790000060.000100";

const testLayer = CircleTimelineWriter.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: HOST_TEAM_ID,
      name: "Launch",
      emoji: "🚀",
      slug: HOST_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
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
        slackChannelId: "C123",
        displayName: "#launch",
      },
    ],
  });

  const root = yield* db.connectObject.create({
    data: {
      connectionId: CONNECTION_ID,
      originPeerId: SLACK_PEER_ID,
      originRowId: ROOT_TS,
      kind: "post",
    },
  });
  const reply = yield* db.connectObject.create({
    data: {
      connectionId: CONNECTION_ID,
      originPeerId: SLACK_PEER_ID,
      originRowId: REPLY_TS,
      kind: "reply",
      rootObjectId: root.id,
      parentObjectId: root.id,
    },
  });
  const delivery = yield* db.connectDelivery.create({
    data: {
      connectionId: CONNECTION_ID,
      sourcePeerId: SLACK_PEER_ID,
      targetPeerId: HOST_PEER_ID,
      objectKind: "reply",
      op: "insert",
      sourceRowId: REPLY_TS,
      sourceRootId: ROOT_TS,
    },
  });
  const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
    where: { id: SLACK_PEER_ID },
  });
  const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
    where: { id: HOST_PEER_ID },
  });
  const base: SlackBaseContext = {
    delivery,
    sourcePeer,
    targetPeer,
    connection: {
      id: CONNECTION_ID,
      hostPeerId: HOST_PEER_ID,
      createdByMemberId: null,
      linkNonce: "nonce",
    },
    originOrgName: "Acme",
    slack: {
      channelId: "C123",
      installation: {
        id: "write-installation",
        botUserId: "UBOT",
        slackTeamName: "Acme",
      },
      token: Redacted.make("xoxb-test"),
    },
  };

  return { base, rootObjectId: root.id, replyObjectId: reply.id };
});

const inbound = (ts: string, createdAt: string) => ({
  ts,
  threadTs: Option.none(),
  user: "U1",
  text: "Shipping on Thursday.",
  blocks: [],
  fileIds: [],
  createdAt: new Date(createdAt),
});

const rootMessage = inbound(ROOT_TS, "2026-09-28T11:00:00.000Z");

const replyMessage = inbound(REPLY_TS, "2026-09-28T11:01:00.000Z");

interface WritePlacedOptions {
  readonly base: SlackBaseContext;
  readonly placement: Placement;
  readonly message: InboundMessage;
}

const writePlaced = ({ base, placement, message }: WritePlacedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap((tx) =>
          writeInbound({
            context: { ...base, tx },
            placement,
            message,
            authorActorId: BRUNO_MEMBER_ID,
            converted: { body: [], plainText: message.text, hash: "hash" },
            staged: [],
          }),
        ),
      ),
    );
  });

interface PlacedObjects {
  readonly base: SlackBaseContext;
  readonly rootObjectId: string;
  readonly replyObjectId: string;
  readonly grew?: boolean;
}

const writeConversation = (
  { base, rootObjectId, grew = true }: PlacedObjects,
  title = "Shipping on Thursday.",
) =>
  writePlaced({
    base,
    placement: Placement.Conversation({
      objectId: rootObjectId,
      anchorTs: ROOT_TS,
      title,
      opened: grew,
    }),
    message: rootMessage,
  });

const writeReply = ({ base, rootObjectId, replyObjectId, grew = false }: PlacedObjects) =>
  writePlaced({
    base,
    placement: Placement.Reply({
      objectId: replyObjectId,
      rootObjectId,
      anchorTs: ROOT_TS,
      joinedBurst: grew,
    }),
    message: replyMessage,
  });

const hostPostId = (objectId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica
      .findUniqueOrThrow({
        where: { objectId_peerId: { objectId, peerId: HOST_PEER_ID } },
        select: { postId: true },
      })
      .pipe(Effect.map(({ postId }) => postId ?? "")),
  );

const notShared = withoutBurst(skipped(CONNECT_PARENT_NOT_SHARED_CODE));

describe("writeInbound replies", () => {
  it.effect("skips a reply whose conversation never reached this circle", () =>
    Effect.gen(function* () {
      const context = yield* setup;

      const result = yield* writeReply(context);

      expect(result).toEqual(notShared);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails a reply as unavailable when its conversation's delivery died", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const context = yield* setup;

      yield* db.connectDelivery.create({
        data: {
          connectionId: CONNECTION_ID,
          sourcePeerId: SLACK_PEER_ID,
          targetPeerId: HOST_PEER_ID,
          objectKind: "post",
          op: "insert",
          sourceRowId: ROOT_TS,
          sourceRootId: ROOT_TS,
          state: "dead",
          lastErrorCode: "invalid_title",
        },
      });

      const error = yield* Effect.flip(writeReply(context));

      expect(error).toEqual(new ConnectApplyRowTerminalError({ code: "parent_unavailable" }));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks a locally deleted conversation removed and skips the reply", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const context = yield* setup;
      const replica = yield* db.connectReplica.create({
        data: { objectId: context.rootObjectId, peerId: HOST_PEER_ID },
      });

      const result = yield* writeReply(context);
      const after = yield* db.connectReplica.findUniqueOrThrow({
        where: { id: replica.id },
        select: { state: true },
      });

      expect(result).toEqual(notShared);
      expect(after.state).toBe("removedLocally");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("hands the title follow-up back only for the reply that grew the burst", () =>
    Effect.gen(function* () {
      const context = yield* setup;

      yield* writeConversation(context);

      const first = yield* writeReply({ ...context, grew: true });
      const retried = yield* writeReply(context);
      const joined = BurstFollowUp.Joined({ anchorObjectId: context.rootObjectId });

      expect(first.burst).toEqual(Option.some(joined));
      expect(retried).toEqual(withoutBurst(skipped("already_applied")));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("still hands the title follow-up back when the burst grew on an unshared copy", () =>
    Effect.gen(function* () {
      const context = yield* setup;

      const result = yield* writeReply({ ...context, grew: true });

      expect(result).toEqual({
        mirror: skipped(CONNECT_PARENT_NOT_SHARED_CODE),
        burst: Option.some(BurstFollowUp.Joined({ anchorObjectId: context.rootObjectId })),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("hands no follow-up back for a thread reply", () =>
    Effect.gen(function* () {
      const context = yield* setup;

      yield* writeConversation(context);

      const first = yield* writeReply(context);

      expect(first.burst).toEqual(Option.none());
      expect(yield* writeReply(context)).toEqual(withoutBurst(skipped("already_applied")));
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("writeInbound conversations", () => {
  it.effect("hands the opened follow-up back when a retried conversation was already written", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const context = yield* setup;
      const first = yield* writeConversation(context);
      const retried = yield* writeConversation({ ...context, grew: false });
      const opened = {
        anchorObjectId: context.rootObjectId,
        anchorTs: ROOT_TS,
        acknowledge: true,
      };

      expect(first.burst).toEqual(Option.some(BurstFollowUp.Opened({ ...opened, retitle: true })));
      expect(retried).toEqual({
        mirror: skipped("already_applied"),
        burst: Option.some(BurstFollowUp.Opened({ ...opened, retitle: false })),
      });
      expect(yield* db.teamMessageBoardPost.count({ where: { teamId: HOST_TEAM_ID } })).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules the title but adds no eyes reaction for a peer that is not the host", () =>
    Effect.gen(function* () {
      const context = yield* setup;
      const guest = {
        ...context,
        base: {
          ...context.base,
          connection: { ...context.base.connection, hostPeerId: "write-elsewhere" },
        },
      };

      const first = yield* writeConversation(guest);

      expect(first.burst).toEqual(
        Option.some(
          BurstFollowUp.Opened({
            anchorObjectId: context.rootObjectId,
            anchorTs: ROOT_TS,
            acknowledge: false,
            retitle: true,
          }),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("titles a new copy with the title the placement carries", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const context = yield* setup;

      yield* writeConversation(context, "shipping thursday, docs ready");

      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: yield* hostPostId(context.rootObjectId) },
        select: { title: true },
      });

      expect(post.title).toEqual(textDocument("shipping thursday, docs ready"));
    }).pipe(Effect.provide(testLayer)),
  );
});
