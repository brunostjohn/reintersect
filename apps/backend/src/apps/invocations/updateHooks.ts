import type { AnswerEdit } from "./updateEdits";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option } from "effect";
import {
  scheduleBindPostLinks,
  scheduleBindPostResources,
  schedulePostMemoryExtraction,
} from "#agentMemorySync";
import { scheduleChatMessageReferences } from "#circleChat/messageReferences";
import { scheduleCircleChatStructuring } from "#circleChat/scheduling";
import { scheduleDirectMessageSync } from "#dmExtras/hooks";
import { scheduleCommentSync } from "#meilisearchSync";

const filedHooks = (postId: string) =>
  Effect.all(
    [
      schedulePostMemoryExtraction(postId),
      scheduleBindPostResources(postId),
      scheduleBindPostLinks({ postId, trigger: "reply" }),
    ],
    { discard: true },
  );

interface ChatAnswerHooksOptions {
  readonly commentId: string;
  readonly teamId: string;
  readonly postId: string | null;
  readonly entryId: string;
}

const chatAnswerHooks = Effect.fn("appInvocations.chatAnswerHooks")(function* ({
  commentId,
  teamId,
  postId,
  entryId,
}: ChatAnswerHooksOptions) {
  const nowMs = yield* Clock.currentTimeMillis;
  const filed = Option.fromNullable(postId);

  yield* scheduleCircleChatStructuring({
    teamId,
    unfiledMessageIds: [],
    conversationIds: Option.toArray(filed),
    recheck: { placeRequestKey: `app-answer-${commentId}-${nowMs}`, messageIds: [commentId] },
    ...(Option.isNone(filed) ? { smalltalkRewindEntryId: entryId } : {}),
  });
  yield* Option.match(filed, {
    onNone: () => scheduleChatMessageReferences(commentId),
    onSome: filedHooks,
  });
});

const settledAnswerHooks = Effect.fn("appInvocations.settledAnswerHooks")(function* (
  commentId: string,
) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: commentId },
    select: { teamId: true, postId: true, streamEntry: { select: { id: true } } },
  });

  yield* Effect.transposeMapOption(
    Option.fromNullable(comment),
    ({ teamId, postId, streamEntry }) =>
      Option.match(
        Option.all({
          teamId: Option.fromNullable(teamId),
          entry: Option.fromNullable(streamEntry),
        }),
        {
          onSome: ({ teamId: chatTeamId, entry }) =>
            chatAnswerHooks({ commentId, teamId: chatTeamId, postId, entryId: entry.id }),
          onNone: () =>
            Effect.transposeMapOption(Option.fromNullable(postId), filedHooks).pipe(Effect.asVoid),
        },
      ),
  );
});

export interface AnnounceAnswerUpdateOptions {
  readonly resultCommentId: string | null;
  readonly edit: Option.Option<AnswerEdit>;
  readonly final: boolean;
}

export const announceAnswerUpdate = Effect.fn("appInvocations.announceUpdate")(function* ({
  resultCommentId,
  edit,
  final,
}: AnnounceAnswerUpdateOptions) {
  const quietly = (label: string) => logAndIgnoreFailure({ label, context: { resultCommentId } });

  yield* Effect.transposeMapOption(edit, (written) =>
    Match.value(written).pipe(
      Match.tag("Comment", ({ id }) => scheduleCommentSync(id)),
      Match.tag("DmMessage", ({ id }) => scheduleDirectMessageSync(id)),
      Match.orElse(() => Effect.void),
    ),
  ).pipe(quietly("Indexing an updated app answer failed"));
  yield* Effect.transposeMapOption(Option.fromNullable(resultCommentId), settledAnswerHooks).pipe(
    Effect.when(() => final),
    quietly("Scheduling the finished app answer's hooks failed"),
  );
});
