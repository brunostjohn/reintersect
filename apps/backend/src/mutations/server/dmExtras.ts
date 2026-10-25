import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { MAX_MENTION_RECIPIENTS, Notifications } from "@reintersect/background-jobs";
import { BadRequestError, NotAllowedError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  CancelFollowUpArgsSchema,
  DismissDmAgreedArgsSchema,
  DropPromiseArgsSchema,
  dmClientMutators,
  dmPairOf,
  followUpClientMutators,
  MarkPromiseDoneArgsSchema,
  promiseClientMutators,
  ReopenPromiseArgsSchema,
  RequestMoveArgsSchema,
  ResolveMoveArgsSchema,
  SetFollowUpArgsSchema,
} from "@reintersect/zero/mutations";
import { ServerDbTransaction } from "@reintersect/zero/server";
import { Array, Effect, pipe, Schema } from "effect";
import { syncIntegrationBlockHost } from "#apps/blocks/hostSync";
import { requireCircleChat } from "#circleChat/availability";
import { circleChatEnabled } from "#circleChat/flag";
import { withCircleChatHooks } from "#circleChat/hooks";
import { scheduleCircleChatStructuring } from "#circleChat/scheduling";
import { recordDismissedAgreed, recordPromiseEvent } from "#dmExtras/history";
import { scheduleCommentSync, schedulePostSync } from "#meilisearchSync";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { cloneMovedVoiceMemos } from "#voiceMemos/clone";
import { defineServerEffectMutator } from "#zero/effect/server";
import { associateUploads } from "#zero/helpers/files";

const NOTIFICATION_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

const MARK_PROMISE_CHECK_UNDONE_SQL = `
  UPDATE "MemberPromiseCheck"
  SET "undoneAt" = (now() AT TIME ZONE 'UTC'), "undoneById" = $2
  WHERE "promiseId" = $1 AND "undoneAt" IS NULL
`;

const requireDmExtras = Effect.fn("dmExtras.requireFlag")(function* (ctx: SessionCtx) {
  const enabled = yield* circleChatEnabled({ orgId: ctx.orgId, userId: ctx.userId });

  if (!enabled) {
    return yield* new NotAllowedException({ message: "This isn't on for this workspace yet" });
  }
});

interface MovedComment {
  readonly commentId: string;
  readonly authorId: string;
  readonly content: unknown;
  readonly mentionedOutsideMemberIds: ReadonlyArray<string>;
}

const isUploadRefusal = (cause: unknown) =>
  Schema.is(BadRequestError)(cause) || Schema.is(NotAllowedError)(cause);

const copyMovedUploads = Effect.fn("dm.resolveMove.copyUploads")(function* (
  moved: ReadonlyArray<MovedComment>,
) {
  yield* Effect.forEach(
    moved,
    ({ commentId, authorId, content }) =>
      associateUploads(authorId, "Comment", commentId, content as JSONContent).pipe(
        Effect.catchIf(isUploadRefusal, (cause) =>
          Effect.logWarning("Left a moved message's file in the DM only", { commentId, cause }),
        ),
      ),
    { discard: true },
  );
});

const movedMentions = (moved: ReadonlyArray<MovedComment>, moverIds: ReadonlyArray<string>) =>
  pipe(
    moved,
    Array.flatMap(({ commentId, authorId, mentionedOutsideMemberIds }) =>
      Array.map(mentionedOutsideMemberIds, (memberId) => ({ memberId, commentId, authorId })),
    ),
    Array.filter(({ memberId }) => !Array.contains(moverIds, memberId)),
    Array.dedupeWith((left, right) => left.memberId === right.memberId),
    Array.take(MAX_MENTION_RECIPIENTS),
  );

export const promiseServerMutators = {
  markDone: defineServerEffectMutator(
    MarkPromiseDoneArgsSchema,
    Effect.fn("promise.markDone.server")(function* ({ args: { id, via, ...restArgs }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* requireDmExtras(ctx);
      yield* recordPromiseEvent({
        promiseId: id,
        kind: "done",
        actorId: ctx.memberId,
        via,
        toStatus: "done",
        fromStatuses: ["open"],
      });

      const { changed, source } = yield* promiseClientMutators.markDone.effect({
        args: { id, via, ...restArgs },
        ctx,
      });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("promise_done", { promise_id: id, source, via }),
      ).pipe(Effect.when(() => changed));
    }),
  ),
  drop: defineServerEffectMutator(
    DropPromiseArgsSchema,
    Effect.fn("promise.drop.server")(function* ({ args, ctx }) {
      yield* requireDmExtras(ctx);
      yield* recordPromiseEvent({
        promiseId: args.id,
        kind: "dropped",
        actorId: ctx.memberId,
        via: null,
        toStatus: "dropped",
        fromStatuses: ["open"],
      });

      yield* promiseClientMutators.drop.effect({ args, ctx });
    }),
  ),
  reopen: defineServerEffectMutator(
    ReopenPromiseArgsSchema,
    Effect.fn("promise.reopen.server")(function* ({ args, ctx }) {
      const db = yield* ServerDbTransaction;
      const analytics = yield* AnalyticsService;

      yield* requireDmExtras(ctx);
      yield* recordPromiseEvent({
        promiseId: args.id,
        kind: "reopened",
        actorId: ctx.memberId,
        via: null,
        toStatus: "open",
        fromStatuses: ["done", "dropped"],
      });

      const { changed, source, closedBy } = yield* promiseClientMutators.reopen.effect({
        args,
        ctx,
      });

      if (!changed) return;

      yield* db.query(MARK_PROMISE_CHECK_UNDONE_SQL, [args.id, ctx.memberId]);
      yield* defer(
        analytics.sessionFromCtx(ctx).capture("promise_reopened", {
          promise_id: args.id,
          source,
          closed_by: closedBy,
        }),
      );
    }),
  ),
};

export const followUpServerMutators = {
  set: defineServerEffectMutator(
    SetFollowUpArgsSchema,
    Effect.fn("followUp.set.server")(function* ({ args: { setAt, source, ...restArgs }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* requireDmExtras(ctx);

      const { id, kind, messageKind } = yield* followUpClientMutators.set.effect({
        args: { setAt: yield* clampCreatedAt(setAt), source, ...restArgs },
        ctx,
      });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("follow_up_set", {
          follow_up_id: id,
          kind,
          message_kind: messageKind === "dm" ? "dm" : "circle_chat",
          source,
        }),
      );
    }),
  ),
  cancel: defineServerEffectMutator(
    CancelFollowUpArgsSchema,
    Effect.fn("followUp.cancel.server")(function* ({ args, ctx }) {
      yield* requireDmExtras(ctx);

      yield* followUpClientMutators.cancel.effect({ args, ctx });
    }),
  ),
};

export const dmServerMutators = {
  requestMove: defineServerEffectMutator(
    RequestMoveArgsSchema,
    Effect.fn("dm.requestMove.server")(function* ({
      args: { id, teamId, createdAt, ...restArgs },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const notify = yield* Notifications;

      yield* requireCircleChat({ teamId, ctx });

      const { messageCount } = yield* dmClientMutators.requestMove.effect({
        args: { id, teamId, createdAt: yield* clampCreatedAt(createdAt), ...restArgs },
        ctx,
      });

      yield* defer(
        notify("move-requested", {
          payload: { moveRequestId: id },
          idempotencyKey: id,
          actorId: ctx.memberId,
          ...NOTIFICATION_RETRY,
        }),
        analytics.sessionFromCtx(ctx, { circleId: teamId }).capture("dm_move_requested", {
          move_request_id: id,
          message_count: messageCount,
        }),
      );
    }),
  ),
  resolveMove: defineServerEffectMutator(
    ResolveMoveArgsSchema,
    Effect.fn("dm.resolveMove.server")(function* ({
      args: { id, approve, decidedAt, postId, ...restArgs },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const notify = yield* Notifications;

      yield* requireDmExtras(ctx);

      const resolved = yield* dmClientMutators.resolveMove
        .effect({
          args: { id, approve, decidedAt: yield* clampCreatedAt(decidedAt), postId, ...restArgs },
          ctx,
        })
        .pipe(withCircleChatHooks);

      yield* Effect.forEach(
        resolved.moved,
        ({ commentId }) => syncIntegrationBlockHost({ kind: "comment", id: commentId }, ctx),
        { discard: true },
      );
      yield* copyMovedUploads(resolved.moved);
      yield* cloneMovedVoiceMemos({
        organizationId: ctx.orgId,
        teamId: resolved.request.teamId,
        commentIds: Array.map(resolved.moved, ({ commentId }) => commentId),
      });
      yield* defer(
        analytics
          .sessionFromCtx(ctx, { circleId: resolved.request.teamId })
          .capture("dm_move_resolved", {
            move_request_id: id,
            approved: resolved.approved,
            message_count: resolved.messageCount,
          }),
      );

      if (!resolved.approved) return;

      const mentions = movedMentions(resolved.moved, [
        resolved.request.requesterMemberId,
        ctx.memberId,
      ]);

      yield* defer(
        schedulePostSync(postId),
        ...Array.map(resolved.moved, ({ commentId }) => scheduleCommentSync(commentId)),
      );
      yield* defer(
        scheduleCircleChatStructuring({
          teamId: resolved.request.teamId,
          unfiledMessageIds: [],
          conversationIds: [postId],
        }),
      );
      yield* defer(
        ...Array.map(mentions, ({ memberId, commentId, authorId }) =>
          notify("person-mentioned-in-comment", {
            payload: { commentId, mentionedMemberId: memberId },
            idempotencyKey: `comment-${commentId}-${memberId}`,
            actorId: authorId,
            ...NOTIFICATION_RETRY,
          }),
        ),
        notify("conversation-moved-from-dm", {
          payload: {
            moveRequestId: id,
            mentionedMemberIds: Array.map(mentions, ({ memberId }) => memberId),
          },
          idempotencyKey: id,
          actorId: resolved.request.requesterMemberId,
          ...NOTIFICATION_RETRY,
        }),
      );
    }),
  ),
  dismissAgreed: defineServerEffectMutator(
    DismissDmAgreedArgsSchema,
    Effect.fn("dm.dismissAgreed.server")(function* ({ args, ctx }) {
      yield* requireDmExtras(ctx);

      yield* dmClientMutators.dismissAgreed.effect({ args, ctx });
      yield* recordDismissedAgreed({
        ...dmPairOf(ctx.memberId, args.partnerMemberId),
        organizationId: ctx.orgId,
        actorId: ctx.memberId,
      });
    }),
  ),
};
