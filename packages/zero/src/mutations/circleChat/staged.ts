import { clampSortPath, decodeUlidTime, deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { type SessionCtx, teamHead } from "#helpers/index";
import { lockWritableCircle } from "#mutations/circleChat/access";
import {
  chatSendFloorMs,
  lockChatSendTarget,
  placeChatMessage,
} from "#mutations/circleChat/delivery";
import {
  DropStagedChatMessageArgsSchema,
  MarkStagedChatMessageFailedArgsSchema,
  PublishStagedChatMessageArgsSchema,
} from "#mutations/circleChat/schemas";
import { joinCircle } from "#mutations/circleMembership";
import { lockTeamRow } from "#mutations/locking";
import { validateMemberDocument } from "#mutations/memberDocument";
import { markedStagedUploads, requireQueueHead } from "#mutations/stagedMessages";

interface StagedChatMessageOptions {
  readonly messageId: string;
  readonly ctx: SessionCtx;
}

const stagedChatMessageQuery = ({ messageId, ctx }: StagedChatMessageOptions) =>
  builder.teamMessageBoardPostComment
    .where("id", "=", messageId)
    .where("authorId", "=", ctx.memberId)
    .where("uploadStaged", "=", true)
    .one();

export const findStagedChatMessage = Effect.fn("circleChat.findStagedChatMessage.client")(
  function* (options: StagedChatMessageOptions) {
    const tx = yield* TransactionService;

    const message = yield* tx
      .run(stagedChatMessageQuery(options))
      .pipe(Effect.andThen(Option.fromNullable));
    const teamId = yield* Option.fromNullable(message.teamId);

    return { ...message, teamId };
  },
);

interface ChatQueueHeadOptions {
  readonly messageId: string;
  readonly teamId: string;
  readonly postId: string | undefined;
  readonly ctx: SessionCtx;
}

export const requireChatQueueHead = Effect.fn("circleChat.requireChatQueueHead.client")(function* ({
  messageId,
  teamId,
  postId,
  ctx,
}: ChatQueueHeadOptions) {
  const tx = yield* TransactionService;

  const head = yield* tx.run(stagedChatMessageQuery({ messageId, ctx }));

  yield* requireQueueHead(
    head !== undefined && head.teamId === teamId && head.postId === (postId ?? null),
  );
});

export const circleChatStagedMutators = {
  publishStaged: defineEffectMutator(
    PublishStagedChatMessageArgsSchema,
    Effect.fn("circleChat.publishStaged.client")(function* ({ args: { messageId, content }, ctx }) {
      const now = yield* Clock.currentTimeMillis;

      const candidate = yield* findStagedChatMessage({ messageId, ctx });
      const team = yield* lockWritableCircle({ teamId: candidate.teamId, ctx, access: "member" });
      const message = yield* findStagedChatMessage({ messageId, ctx });
      const replyToMessageId = message.replyToMessageId ?? undefined;

      yield* validateMemberDocument({ type: "comments", document: content });
      yield* joinCircle({ teamId: team.id, ctx, source: "message" });

      const post = yield* lockChatSendTarget({
        teamId: team.id,
        postId: message.postId,
        replyToMessageId,
      });
      const previousHead = teamHead(team).latestStreamEntryId;
      const floorMs = yield* chatSendFloorMs({ team, postId: message.postId });
      const publishAt = Math.max(now, floorMs + 1);
      const eventId = clampSortPath({
        candidate: deterministicUlid(publishAt, messageId),
        lastSortPath: previousHead,
        nowMs: publishAt,
      });
      const createdAt = decodeUlidTime(eventId);

      yield* placeChatMessage({
        ctx,
        team,
        post,
        id: messageId,
        content,
        replyToMessageId,
        postSubscriberId: messageId,
        eventId,
        createdAt,
        previousHead,
        write: "publish",
      });

      return {
        teamId: team.id,
        postId: message.postId,
        replyToMessageId: message.replyToMessageId,
        eventId,
        createdAt,
      };
    }),
  ),
  dropStaged: defineEffectMutator(
    DropStagedChatMessageArgsSchema,
    Effect.fn("circleChat.dropStaged.client")(function* ({ args: { messageId }, ctx }) {
      const tx = yield* TransactionService;

      const candidate = yield* Effect.optionFromOptional(findStagedChatMessage({ messageId, ctx }));

      if (Option.isNone(candidate)) return { dropped: false };

      yield* lockTeamRow(candidate.value.teamId);

      const message = yield* tx.run(stagedChatMessageQuery({ messageId, ctx }));

      if (message === undefined) return { dropped: false };

      yield* tx.mutate.teamMessageBoardPostComment.delete({ id: messageId });

      return { dropped: true };
    }),
  ),
  markStagedFailed: defineEffectMutator(
    MarkStagedChatMessageFailedArgsSchema,
    Effect.fn("circleChat.markStagedFailed.client")(function* ({
      args: { messageId, failedLocalIds },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const candidate = yield* findStagedChatMessage({ messageId, ctx });

      yield* lockTeamRow(candidate.teamId);

      const message = yield* findStagedChatMessage({ messageId, ctx });
      const marked = yield* markedStagedUploads({ stored: message.stagedUploads, failedLocalIds });

      if (Option.isNone(marked)) return;

      yield* tx.mutate.teamMessageBoardPostComment.update({
        id: messageId,
        stagedUploads: marked.value,
      });
    }),
  ),
};
