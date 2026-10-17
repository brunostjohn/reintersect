import type { JSONContent } from "@tiptap/core";
import type { ChatStagedAttachment } from "#connect/chat/types";
import type { ApplyBase } from "#connect/reintersect/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { fileLine, noticeLine, stagedLine } from "#connect/chat/standInInbound";
import { ChatBurstFollowUp, ChatPlacement } from "#connect/chat/types";
import { withoutBurst, writeEdit, writeInbound } from "#connect/chat/write";
import { skipped } from "#connect/reintersect/mirror";
import { CONNECT_PARENT_NOT_SHARED_CODE, ConnectApplyRowTerminalError } from "#connect/types";

const CONNECTION_ID = "write-connection";
const HOST_PEER_ID = "write-host";
const SLACK_PEER_ID = "write-slack";
const HOST_TEAM_ID = "write-team";
const ROOT_TS = "1790000000.000100";
const REPLY_TS = "1790000060.000100";
const ORIGIN_URL = "https://acme.slack.com/archives/C123/p1790000000000100";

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
  const base: ApplyBase = {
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
  };

  return { base, rootObjectId: root.id, replyObjectId: reply.id };
});

const rootCreatedAt = new Date("2026-09-28T11:00:00.000Z");

const replyCreatedAt = new Date("2026-09-28T11:01:00.000Z");

const editedAt = new Date("2026-09-28T11:05:00.000Z");

const uncopiedLine = fileLine(
  "plan.pdf couldn't be copied. Open it in Slack.",
  Option.some(ORIGIN_URL),
);

const standIn = noticeLine({
  sentence: "A Slack message Reintersect can't show.",
  action: "Open it in Slack.",
  href: Option.some(ORIGIN_URL),
});

const textBlock = (text: string) => paragraphNode([textNode(text)]);

interface WritePlacedOptions {
  readonly base: ApplyBase;
  readonly placement: ChatPlacement;
  readonly createdAt: Date;
  readonly staged?: ReadonlyArray<ChatStagedAttachment>;
  readonly plainText?: string;
}

const writePlaced = ({
  base,
  placement,
  createdAt,
  staged = [],
  plainText = "Shipping on Thursday.",
}: WritePlacedOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap((tx) =>
          writeInbound({
            context: { ...base, tx },
            placement,
            createdAt,
            authorActorId: BRUNO_MEMBER_ID,
            converted: { body: [], plainText, hash: "hash" },
            staged,
            standIn,
          }),
        ),
      ),
    );
  });

interface PlacedObjects {
  readonly base: ApplyBase;
  readonly rootObjectId: string;
  readonly replyObjectId: string;
  readonly grew?: boolean;
  readonly staged?: ReadonlyArray<ChatStagedAttachment>;
  readonly plainText?: string;
}

const writeConversation = (
  { base, rootObjectId, grew = true, staged }: PlacedObjects,
  title = "Shipping on Thursday.",
) =>
  writePlaced({
    base,
    placement: ChatPlacement.Conversation({
      objectId: rootObjectId,
      anchorId: ROOT_TS,
      title,
      retitle: grew,
    }),
    createdAt: rootCreatedAt,
    staged,
  });

const writeReply = ({
  base,
  rootObjectId,
  replyObjectId,
  grew = false,
  staged,
  plainText,
}: PlacedObjects) =>
  writePlaced({
    base,
    placement: ChatPlacement.Reply({
      objectId: replyObjectId,
      rootObjectId,
      anchorId: ROOT_TS,
      joinedBurst: grew,
    }),
    createdAt: replyCreatedAt,
    staged,
    plainText,
  });

const stageUpload = (id: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.fileUpload.create({
      data: {
        id,
        fileName: "plan.pdf",
        mimeType: "application/pdf",
        fileSize: 1024,
        memberId: BRUNO_MEMBER_ID,
        bucket: "aphrodite",
        objectUrl: `${REINTERSECT_ORG_ID}/files/${id}`,
        status: "Pending",
      },
    });

    return {
      node: {
        type: "file",
        attrs: { id, title: "plan.pdf", type: "application/pdf", size: 1024 },
      },
      fileUploadId: Option.some(id),
    } satisfies ChatStagedAttachment;
  });

const uploadPlacementOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.findUniqueOrThrow({
      where: { id },
      select: {
        status: true,
        uploadLocation: true,
        locationId: true,
        teamId: true,
        commentId: true,
      },
    }),
  );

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
      const joined = ChatBurstFollowUp.Joined({ anchorObjectId: context.rootObjectId });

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
        burst: Option.some(ChatBurstFollowUp.Joined({ anchorObjectId: context.rootObjectId })),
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
        anchorId: ROOT_TS,
        acknowledge: true,
      };

      expect(first.burst).toEqual(
        Option.some(ChatBurstFollowUp.Opened({ ...opened, retitle: true })),
      );
      expect(retried).toEqual({
        mirror: skipped("already_applied"),
        burst: Option.some(ChatBurstFollowUp.Opened({ ...opened, retitle: false })),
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
          ChatBurstFollowUp.Opened({
            anchorObjectId: context.rootObjectId,
            anchorId: ROOT_TS,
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

describe("writeInbound uploads", () => {
  it.effect("files a conversation's uploads under the circle", () =>
    Effect.gen(function* () {
      const context = yield* setup;
      const staged = [yield* stageUpload("writepostupload")];

      yield* writeConversation({ ...context, staged });

      expect(yield* uploadPlacementOf("writepostupload")).toEqual({
        status: "Uploaded",
        uploadLocation: "Post",
        locationId: yield* hostPostId(context.rootObjectId),
        teamId: HOST_TEAM_ID,
        commentId: null,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("files a reply's uploads under the circle and the reply", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const context = yield* setup;
      const staged = [yield* stageUpload("writereplyupload")];

      yield* writeConversation(context);
      yield* writeReply({ ...context, staged });

      const reply = yield* db.connectReplica.findUniqueOrThrow({
        where: { objectId_peerId: { objectId: context.replyObjectId, peerId: HOST_PEER_ID } },
        select: { commentId: true },
      });

      expect(reply.commentId).not.toBeNull();
      expect(yield* uploadPlacementOf("writereplyupload")).toEqual({
        status: "Uploaded",
        uploadLocation: "Comment",
        locationId: reply.commentId,
        teamId: HOST_TEAM_ID,
        commentId: reply.commentId,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});

interface EditOptions {
  readonly base: ApplyBase;
  readonly messageId: string;
  readonly body: ReadonlyArray<JSONContent>;
  readonly plainText: string;
}

const editMessage = ({ base, messageId, body, plainText }: EditOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap((tx) =>
          writeEdit({
            context: { ...base, tx },
            messageId,
            converted: { body, plainText, hash: `edited:${plainText}` },
            editedAt,
            lines: { originUrl: Option.some(ORIGIN_URL), standIn },
          }),
        ),
      ),
    );
  });

const replyContent = (objectId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const replica = yield* db.connectReplica.findUniqueOrThrow({
      where: { objectId_peerId: { objectId, peerId: HOST_PEER_ID } },
      select: { commentId: true },
    });
    const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: { id: replica.commentId ?? "" },
      select: { content: true },
    });

    return reply.content;
  });

describe("writeEdit", () => {
  it.effect("keeps a conversation's file line when its text is edited", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const context = yield* setup;

      yield* writeConversation({ ...context, staged: [stagedLine(uncopiedLine)] });
      yield* editMessage({
        base: context.base,
        messageId: ROOT_TS,
        body: [textBlock("Shipping on Friday.")],
        plainText: "Shipping on Friday.",
      });

      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: yield* hostPostId(context.rootObjectId) },
        select: { content: true },
      });

      expect(post.content).toEqual(documentNode([textBlock("Shipping on Friday."), uncopiedLine]));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a reply's copied file and its file line when its text is edited", () =>
    Effect.gen(function* () {
      const context = yield* setup;
      const upload = yield* stageUpload("writeeditupload");

      yield* writeConversation(context);
      yield* writeReply({ ...context, staged: [upload, stagedLine(uncopiedLine)] });
      yield* editMessage({
        base: context.base,
        messageId: REPLY_TS,
        body: [textBlock("Shipping on Friday.")],
        plainText: "Shipping on Friday.",
      });

      expect(yield* replyContent(context.replyObjectId)).toEqual(
        documentNode([textBlock("Shipping on Friday."), upload.node, uncopiedLine]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stands in for an edit that empties a reply, with a link to the original", () =>
    Effect.gen(function* () {
      const context = yield* setup;

      yield* writeConversation(context);
      yield* writeReply(context);
      yield* editMessage({ base: context.base, messageId: REPLY_TS, body: [], plainText: "" });

      expect(yield* replyContent(context.replyObjectId)).toEqual(documentNode([standIn]));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stands in for a reply that arrives empty, until an edit gives it words", () =>
    Effect.gen(function* () {
      const context = yield* setup;

      yield* writeConversation(context);
      yield* writeReply({ ...context, plainText: "" });

      expect(yield* replyContent(context.replyObjectId)).toEqual(documentNode([standIn]));

      yield* editMessage({
        base: context.base,
        messageId: REPLY_TS,
        body: [textBlock("Now with words.")],
        plainText: "Now with words.",
      });

      expect(yield* replyContent(context.replyObjectId)).toEqual(
        documentNode([textBlock("Now with words.")]),
      );
    }).pipe(Effect.provide(testLayer)),
  );
});
