import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES } from "#ai/execute/budget";
import { MESSAGE_ATTACHMENTS_SELECT, withMessageAttachments } from "#ai/messageAttachments";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { imageAssetIds } from "./requestImages";

interface ImageMessage {
  readonly content: Prisma.JsonValue;
  readonly attachments: ReadonlyArray<{
    readonly id: string;
    readonly fileName: string;
    readonly mimeType: string;
  }>;
}

export const messageImageIds = (messages: ReadonlyArray<ImageMessage>) =>
  Array.flatMap(messages, ({ content, attachments }) =>
    imageAssetIds(withMessageAttachments({ content: content as JSONContent, attachments })),
  );

export interface LoadWindowImageIdsOptions {
  readonly teamId: string;
  readonly beforeMessageId: string;
  readonly asOf: Date;
  readonly sharedRepliesOnly: boolean;
}

export const loadWindowImageIds = Effect.fn("circleAgent.windowImageIds")(function* ({
  teamId,
  beforeMessageId,
  asOf,
  sharedRepliesOnly,
}: LoadWindowImageIdsOptions) {
  const db = yield* PrismaService;

  const anchor = yield* db.circleStreamEntry.findFirst({
    where: { messageId: beforeMessageId, teamId },
    select: { id: true },
  });

  if (anchor === null) return Array.empty<string>();

  const entries = yield* db.circleStreamEntry.findMany({
    where: {
      teamId,
      kind: "message",
      id: { lt: anchor.id },
      message: {
        is: {
          ...PUBLISHED_COMMENT,
          createdAt: { lte: asOf },
          ...(sharedRepliesOnly ? CONNECT_SHARED_REPLY_WHERE : {}),
        },
      },
    },
    orderBy: { id: "desc" },
    take: EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES,
    select: {
      message: { select: { content: true, attachments: MESSAGE_ATTACHMENTS_SELECT } },
    },
  });

  return pipe(
    entries,
    Array.filterMap(({ message }) => Option.fromNullable(message)),
    Array.reverse,
    messageImageIds,
  );
});
