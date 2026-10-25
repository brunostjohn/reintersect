import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { RunSteerMessage, RunSteerTarget } from "./types";
import { modelText } from "@reintersect/chat-structuring/contract";
import { EXECUTE_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { conversationTurnStateSelect } from "@reintersect/database/turnState";
import { ExecuteSystemEventDataSchema } from "@reintersect/effect/schema";
import { mentionsReintersect } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect, HashSet, Option, pipe, Schema } from "effect";
import { personLabel } from "#ai/execute/text";
import { isRunLive } from "#circleAgent/runReport/liveness";
import { runLink, runTask } from "#circleAgent/runReport/material";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { notTranscribing } from "#circleChat/load/rows";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { RUN_STEER_MAX_MESSAGES } from "./window";

const RUN_STEER_SCAN_LIMIT = 20;

const STEER_MESSAGE_SELECT = {
  ...STRUCTURING_MESSAGE_SELECT,
  replyToMessage: { select: { author: { select: { kind: true } } } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type SteerMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof STEER_MESSAGE_SELECT;
}>;

interface RunStartMessagesOptions {
  readonly runId: string;
  readonly postId: string;
}

const runStartMessageIds = Effect.fn("circleChat.runSteer.startMessages")(function* ({
  runId,
  postId,
}: RunStartMessagesOptions) {
  const db = yield* PrismaService;

  const [event, turn] = yield* Effect.all([
    db.memberAgentConversationSystemEvent.findFirst({
      where: { conversationId: runId, kind: EXECUTE_SYSTEM_EVENT_KIND },
      orderBy: { createdAt: "asc" },
      select: { data: true },
    }),
    db.circleAgentTurn.findFirst({
      where: { runConversationId: runId, postId },
      select: { sourceReplyId: true },
    }),
  ]);
  const focus = pipe(
    Option.fromNullable(event),
    Option.flatMap(({ data }) => Schema.decodeUnknownOption(ExecuteSystemEventDataSchema)(data)),
    Option.flatMap(({ focusReplyId }) => Option.fromNullable(focusReplyId)),
  );

  return Array.getSomes([focus, Option.fromNullable(turn?.sourceReplyId)]);
});

export const loadSteerTarget = Effect.fn("circleChat.runSteer.target")(function* (runId: string) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const run = yield* db.memberAgentConversation
    .findFirst({
      where: { id: runId, purpose: "execute", parentId: null, deletedAt: null },
      select: {
        id: true,
        memberId: true,
        title: true,
        createdAt: true,
        member: { select: { user: { select: { firstName: true, lastName: true } } } },
        initiatedFromPost: {
          select: {
            id: true,
            aiGeneratedTitle: true,
            card: { select: { titleText: true } },
            team: { select: { id: true, slug: true, name: true, kind: true, orgId: true } },
          },
        },
        sharedWithCircles: { select: { teamId: true } },
        ...conversationTurnStateSelect,
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const live = Option.filter(run, (row) => isRunLive(row, nowMs));

  return yield* Effect.transposeMapOption(
    Option.flatMap(live, (row) =>
      Option.map(
        Option.filter(Option.fromNullable(row.initiatedFromPost), (post) =>
          Array.some(row.sharedWithCircles, ({ teamId }) => teamId === post.team.id),
        ),
        (post) => ({ row, post }),
      ),
    ),
    ({ row, post }) =>
      runStartMessageIds({ runId: row.id, postId: post.id }).pipe(
        Effect.map(
          (startMessageIds): RunSteerTarget => ({
            runId: row.id,
            ownerMemberId: row.memberId,
            ownerName: personLabel(row.member.user),
            task: Option.getOrElse(runTask(row.title), () => ""),
            link: runLink(row.id),
            postId: post.id,
            conversationTitle: post.card?.titleText ?? post.aiGeneratedTitle ?? "",
            circle: {
              teamId: post.team.id,
              slug: post.team.slug,
              name: post.team.name,
              kind: post.team.kind,
              organizationId: post.team.orgId,
            },
            startedAt: row.createdAt,
            startMessageIds,
          }),
        ),
      ),
  );
});

const messageFromRow = (row: SteerMessageRow) =>
  pipe(
    Option.fromNullable(row.postId),
    Option.map((postId) => ({ postId, structuring: toStructuringMessage(row) })),
    Option.flatMap(({ postId, structuring }) =>
      Option.map(
        structuring.member,
        (member): RunSteerMessage => ({
          id: row.id,
          postId,
          repliesToId: row.repliesToId,
          authorMemberId: member.memberId,
          authorUserId: member.userId,
          authorName: structuring.authorName,
          native: structuring.message.source === "native",
          text: modelText(structuring.message).trim(),
          content: row.content as JSONContent,
          createdAt: row.createdAt,
        }),
      ),
    ),
  );

const steerCandidate = (row: SteerMessageRow) =>
  pipe(
    messageFromRow(row),
    Option.filter(
      ({ native, text, content }) =>
        native &&
        text.length > 0 &&
        !mentionsReintersect(content) &&
        row.replyToMessage?.author.kind !== "agent",
    ),
  );

export interface LoadSteerCandidatesOptions {
  readonly target: RunSteerTarget;
  readonly judgedIds: HashSet.HashSet<string>;
}

export const loadSteerCandidates = Effect.fn("circleChat.runSteer.candidates")(function* ({
  target,
  judgedIds,
}: LoadSteerCandidatesOptions) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      postId: target.postId,
      createdAt: { gte: target.startedAt },
      saidAt: null,
      chatArchiveMessage: { is: null },
      author: { kind: "member" },
      id: { notIn: [...HashSet.toValues(judgedIds), ...target.startMessageIds] },
      ...notTranscribing(nowMs),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: RUN_STEER_SCAN_LIMIT,
    select: STEER_MESSAGE_SELECT,
  });

  return pipe(
    Array.filterMap(rows, steerCandidate),
    Array.take(RUN_STEER_MAX_MESSAGES),
    Array.reverse,
  );
});

export const loadSteerMessage = Effect.fn("circleChat.runSteer.message")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: messageId, ...PUBLISHED_COMMENT },
    select: STEER_MESSAGE_SELECT,
  });

  return Option.flatMap(Option.fromNullable(row), messageFromRow);
});
