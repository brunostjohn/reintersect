import type { BriefStreamMessage } from "./briefSections";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { MESSAGE_ATTACHMENTS_SELECT, withMessageAttachments } from "#ai/messageAttachments";
import {
  messageExcerpt,
  REPLY_TARGET_SELECT,
  visibleReplyTarget,
} from "#ai/tools/conversationReplies";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES } from "./budget";
import { actorLabel, briefText } from "./text";

const STREAM_MESSAGE_SELECT = {
  id: true,
  postId: true,
  content: true,
  attachments: MESSAGE_ATTACHMENTS_SELECT,
  createdAt: true,
  saidAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  replyToMessage: { select: REPLY_TARGET_SELECT },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type StreamMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof STREAM_MESSAGE_SELECT;
}>;

export interface LoadStreamWindowOptions {
  readonly asOf: Date;
  readonly messageId: string;
  readonly sharedRepliesOnly: boolean;
  readonly teamId: string;
}

export const loadStreamWindow = Effect.fn("ai.postBrief.streamWindow")(function* ({
  asOf,
  messageId,
  sharedRepliesOnly,
  teamId,
}: LoadStreamWindowOptions) {
  const db = yield* PrismaService;

  const anchor = yield* db.circleStreamEntry.findFirst({
    where: { messageId, teamId },
    select: { id: true },
  });

  if (anchor === null) return Array.empty<BriefStreamMessage>();

  const entries = yield* db.circleStreamEntry.findMany({
    where: {
      teamId,
      kind: "message",
      id: { lt: anchor.id },
      message: {
        is: {
          createdAt: { lte: asOf },
          ...(sharedRepliesOnly ? CONNECT_SHARED_REPLY_WHERE : {}),
        },
      },
    },
    orderBy: { id: "desc" },
    take: EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES,
    select: { message: { select: STREAM_MESSAGE_SELECT } },
  });
  const messages = pipe(
    entries,
    Array.filterMap(({ message }) => Option.fromNullable(message)),
    Array.reverse,
  );

  return yield* Effect.forEach(messages, (message: StreamMessageRow) =>
    Effect.map(
      Effect.transposeMapOption(
        visibleReplyTarget({
          circleId: teamId,
          sharedOnly: sharedRepliesOnly,
          target: message.replyToMessage,
        }),
        (target) =>
          Effect.map(messageExcerpt(target.content), (excerpt) => ({
            id: target.id,
            author: actorLabel(target.author),
            excerpt: briefText(excerpt),
          })),
      ),
      (replyTo): BriefStreamMessage => ({
        id: message.id,
        author: actorLabel(message.author),
        createdAt: message.saidAt ?? message.createdAt,
        body: briefText(agentDocToMarkdown(withMessageAttachments(message))),
        conversationId: message.postId,
        replyTo,
      }),
    ),
  );
});
