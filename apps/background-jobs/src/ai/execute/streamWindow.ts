import type { TurnUser } from "#ai/agentTurnContext";
import type { Audience } from "#ai/tools/audience";
import type { BriefStreamMessage } from "./briefSections";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  AGENT_MESSAGE_REPLY_SELECT,
  loadAgentMessages,
  replyMessageInput,
} from "#ai/agentMessages/index";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES } from "./budget";
import { actorLabel } from "./text";

export interface LoadStreamWindowOptions {
  readonly asOf: Date;
  readonly messageId: string;
  readonly sharedRepliesOnly: boolean;
  readonly teamId: string;
  readonly audience: Audience;
  readonly viewer: TurnUser;
}

export const loadStreamWindow = Effect.fn("ai.postBrief.streamWindow")(function* ({
  asOf,
  messageId,
  sharedRepliesOnly,
  teamId,
  audience,
  viewer,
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
          ...PUBLISHED_COMMENT,
          createdAt: { lte: asOf },
          ...(sharedRepliesOnly ? CONNECT_SHARED_REPLY_WHERE : {}),
        },
      },
    },
    orderBy: { id: "desc" },
    take: EXECUTE_BRIEF_STREAM_WINDOW_MESSAGES,
    select: { message: { select: AGENT_MESSAGE_REPLY_SELECT } },
  });
  const messages = pipe(
    entries,
    Array.filterMap(({ message }) => Option.fromNullable(message)),
    Array.reverse,
  );
  const rendered = yield* loadAgentMessages({
    rows: Array.map(messages, replyMessageInput),
    audience,
    viewer: Option.some(viewer),
    budget: AGENT_MESSAGE_BUDGETS.chatWindow,
    replyScope: { circleId: teamId, sharedOnly: sharedRepliesOnly },
  });

  return Array.zipWith(
    messages,
    rendered,
    (message, view): BriefStreamMessage => ({
      id: message.id,
      author: actorLabel(message.author),
      createdAt: message.saidAt ?? message.createdAt,
      header: view.header,
      body: view.body,
      conversationId: message.postId,
      replyTo: Option.map(view.replyTo, ({ id, authorName, excerpt }) => ({
        id,
        author: authorName,
        excerpt,
      })),
      surfaced: view.notes,
    }),
  );
});
