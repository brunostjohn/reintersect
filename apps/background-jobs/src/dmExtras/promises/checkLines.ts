import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { Prisma } from "@reintersect/database";
import type { StructuringMessage } from "#circleChat/types";
import type { CallTimeline } from "#memory/callTurns";
import type { CallSpeaker } from "./call.ts";
import {
  PROMISE_CHECK_CONTEXT_MAX,
  PROMISE_CHECK_SINCE_MAX,
} from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Record } from "effect";
import {
  attachmentKindOf,
  STRUCTURING_MESSAGE_SELECT,
  toStructuringMessage,
} from "#circleChat/load/messages";
import { DM_MESSAGE_SELECT, dmChatMessage, pairWhere } from "#dmExtras/load";
import { pairFromMembers } from "#dmExtras/pair";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { timelineOrigin } from "#memory/callTurns";
import { loadCallMessages, speakerMembers } from "./call.ts";
import { lineKeyOf } from "./open.ts";

const DM_LINE_SELECT = {
  ...DM_MESSAGE_SELECT,
  attachments: { select: { fileName: true, mimeType: true } },
} satisfies Prisma.MemberChatMessageSelect;

type DmLineRow = Prisma.MemberChatMessageGetPayload<{ select: typeof DM_LINE_SELECT }>;

export interface ScopeLines {
  readonly upTo: ReadonlyArray<ChatMessage>;
  readonly since: ReadonlyArray<ChatMessage>;
  readonly sinceCount: number;
  readonly authors: ReadonlyArray<StructuringMessage>;
  readonly postOf: Readonly<Record<string, string | null>>;
}

export interface ScopeWindow {
  readonly at: Date;
  readonly upToCount: number;
}

export interface PairLinesOptions extends ScopeWindow {
  readonly memberAId: string;
  readonly memberBId: string;
  readonly organizationId: string;
}

export const pairLines = Effect.fn("dmExtras.promises.check.pairLines")(function* ({
  memberAId,
  memberBId,
  organizationId,
  at,
  upToCount,
}: PairLinesOptions) {
  const db = yield* PrismaService;

  const pair = pairFromMembers(memberAId, memberBId, organizationId);
  const [upTo, since, sinceCount] = yield* Effect.all([
    db.memberChatMessage.findMany({
      where: { kind: "message", ...pairWhere(pair), createdAt: { lte: at } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: upToCount,
      select: DM_LINE_SELECT,
    }),
    db.memberChatMessage.findMany({
      where: { kind: "message", ...pairWhere(pair), createdAt: { gt: at } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PROMISE_CHECK_SINCE_MAX,
      select: DM_LINE_SELECT,
    }),
    db.memberChatMessage.count({
      where: { kind: "message", ...pairWhere(pair), createdAt: { gt: at } },
    }),
  ]);
  const toLine = (row: DmLineRow): ChatMessage => ({
    ...dmChatMessage(row, pair),
    attachments: Array.map(row.attachments, ({ fileName, mimeType }) => ({
      kind: attachmentKindOf(mimeType),
      name: fileName,
    })),
  });
  const lines: ScopeLines = {
    upTo: Array.map(upTo, toLine),
    since: Array.map(since, toLine),
    sinceCount,
    authors: [],
    postOf: {},
  };

  return lines;
});

export interface ConversationLinesOptions extends ScopeWindow {
  readonly teamId: string;
  readonly postId: string | null;
  readonly includeInternal: boolean;
}

export const conversationLines = Effect.fn("dmExtras.promises.check.conversationLines")(function* ({
  teamId,
  postId,
  includeInternal,
  at,
  upToCount,
}: ConversationLinesOptions) {
  const db = yield* PrismaService;

  const readable = includeInternal ? PUBLISHED_COMMENT : { ...PUBLISHED_COMMENT, internal: false };
  const [upTo, since, sinceCount] = yield* Effect.all([
    db.teamMessageBoardPostComment.findMany({
      where: { teamId, postId, saidAt: null, ...readable, createdAt: { lte: at } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: upToCount,
      select: STRUCTURING_MESSAGE_SELECT,
    }),
    db.teamMessageBoardPostComment.findMany({
      where: { teamId, postId, saidAt: null, ...readable, createdAt: { gt: at } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PROMISE_CHECK_SINCE_MAX,
      select: STRUCTURING_MESSAGE_SELECT,
    }),
    db.teamMessageBoardPostComment.count({
      where: { teamId, postId, saidAt: null, ...readable, createdAt: { gt: at } },
    }),
  ]);
  const before = Array.map(upTo, toStructuringMessage);
  const later = Array.map(since, toStructuringMessage);
  const lines: ScopeLines = {
    upTo: Array.map(before, ({ message }) => message),
    since: Array.map(later, ({ message }) => message),
    sinceCount,
    authors: [...before, ...later],
    postOf: Record.fromEntries(
      Array.map(later, ({ message, postId: filedIn }) => [message.id, filedIn] as const),
    ),
  };

  return lines;
});

interface PromisedOnCall extends CallTimeline {
  readonly transcriptVersion: number;
  readonly participants: ReadonlyArray<CallSpeaker>;
}

export interface CallLinesOptions {
  readonly callId: string | null;
  readonly call: PromisedOnCall | null;
  readonly sourceKey: string;
}

export const callLines = Effect.fn("dmExtras.promises.check.callLines")(function* ({
  callId,
  call,
  sourceKey,
}: CallLinesOptions) {
  if (callId === null || call === null) return Array.empty<ChatMessage>();

  const { messages } = yield* loadCallMessages({
    callId,
    transcriptVersion: call.transcriptVersion,
    speakers: speakerMembers(call.participants),
    originMs: timelineOrigin(call),
  });
  const turnId = lineKeyOf(sourceKey).slice("call:".length);

  return Option.match(
    Array.findFirstIndex(messages, ({ id }) => id === turnId),
    {
      onNone: () => Array.empty<ChatMessage>(),
      onSome: (index) =>
        Array.takeRight(Array.take(messages, index + 1), PROMISE_CHECK_CONTEXT_MAX + 1),
    },
  );
});
