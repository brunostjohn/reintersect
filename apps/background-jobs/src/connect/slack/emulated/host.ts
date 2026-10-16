import type { Prisma } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { CONNECTION_ID, HOST_TEAM_ID } from "./fixtures";

export const inTransaction = <A, E, R>(
  write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>,
) =>
  Effect.flatMap(PrismaService, (db) =>
    db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap(write),
      ),
    ),
  );

export interface HostReplyOptions {
  readonly postId: string;
  readonly text: string;
}

export const replyInHost = ({ postId, text }: HostReplyOptions) =>
  Effect.flatMap(CircleTimelineWriter, (writer) =>
    Effect.flatMap(
      Effect.clockWith((clock) => clock.currentTimeMillis),
      (now) =>
        inTransaction((tx) =>
          writer.appendReply({
            tx,
            postId,
            authorActorId: BRUNO_MEMBER_ID,
            content: textDocument(text),
            createdAt: new Date(now),
          }),
        ),
    ),
  );

export interface HostConversationOptions {
  readonly title: string;
  readonly content: JSONContent;
}

export const startHostConversation = ({ title, content }: HostConversationOptions) =>
  Effect.flatMap(CircleTimelineWriter, (writer) =>
    Effect.flatMap(
      Effect.clockWith((clock) => clock.currentTimeMillis),
      (now) =>
        inTransaction((tx) =>
          writer.createConversation({
            tx,
            teamId: HOST_TEAM_ID,
            authorActorId: BRUNO_MEMBER_ID,
            title: textDocument(title),
            content,
            createdAt: new Date(now - 60_000),
          }),
        ),
    ),
  );

export const chatInHost = (content: JSONContent) =>
  Effect.flatMap(CircleTimelineWriter, (writer) =>
    Effect.flatMap(
      Effect.clockWith((clock) => clock.currentTimeMillis),
      (now) =>
        inTransaction((tx) =>
          writer.appendChatMessage({
            tx,
            teamId: HOST_TEAM_ID,
            authorActorId: BRUNO_MEMBER_ID,
            content,
            createdAt: new Date(now),
            eventId: createUlid(now),
            postId: null,
            replyToMessageId: null,
          }),
        ),
    ),
  );

export const hostPosts = Effect.flatMap(PrismaService, (db) =>
  db.teamMessageBoardPost.findMany({
    where: { teamId: HOST_TEAM_ID },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      content: true,
      author: { select: { kind: true, displayName: true, externalUserId: true } },
      comments: {
        orderBy: { createdAt: "asc" },
        select: { id: true, content: true, author: { select: { externalUserId: true } } },
      },
      reactions: { select: { emoji: true, actorId: true, createdByTeamMemberId: true } },
    },
  }),
);

export const deliveryStates = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.findMany({
    where: { connectionId: CONNECTION_ID },
    orderBy: { id: "asc" },
    select: { objectKind: true, op: true, state: true, lastErrorCode: true, targetPeerId: true },
  }),
);
