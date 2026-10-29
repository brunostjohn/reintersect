import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import {
  BackgroundJobs,
  CreatePostDeleteKey,
  invalidatePublicLinks,
  invalidatePublicRecaps,
} from "@reintersect/background-jobs";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  Cuid2Schema,
  connectorResourceRefDetails,
  integrationToolkitSlug,
  isIntegrationProvider,
  isWriteBackProvider,
  UlidSchema,
} from "@reintersect/effect/schema";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { TiptapContentSchema, TiptapTitleSchema } from "@reintersect/tiptap/isomorphic/validators";
import { assertPostIdValid, slugifyPostTitle } from "@reintersect/tiptap/utils";
import { builder } from "@reintersect/zero";
import { isActiveTeamMemberBySession, teamHead } from "@reintersect/zero/helpers";
import {
  DismissPostLinkArgsSchema,
  DismissPostResourceArgsSchema,
  findLockedAccessiblePost,
  findLockedAccessibleTeamBySlug,
  findLockedDeletablePostByTeamSlug,
  lockPostMentionParticipants,
  PostNotificationPreferenceActionSchema,
  postClientMutators,
  RestorePostResourceArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option, Schema } from "effect";
import {
  scheduleBindPostLinks,
  scheduleBindPostResources,
  scheduleResourceWriteBack,
} from "#agentMemorySync";
import { announceDeletedHostBlocks, syncIntegrationBlockHost } from "#apps/blocks/hostSync";
import { scheduleAppMessageFiled } from "#apps/events/chatStructure";
import { scheduleAppConversationEvents } from "#apps/events/schedule";
import { isConnectedCircle } from "#circleAgent/connection";
import { scheduleOpeningPostTurn } from "#circleAgent/schedule";
import { circleAgentEditTrigger, circleAgentTrigger, rejectAgentBlock } from "#circleAgent/trigger";
import { refuseGuestConversationDelete } from "#circleChat/guestConversations";
import { scheduleActivation } from "#marketing/scheduling";
import { schedulePostSync } from "#meilisearchSync";
import { getMentionNotificationRecipientIds } from "#mentions";
import { captureCallQuotesPosted } from "#mutations/server/callQuoteValidation";
import { clampEventArgs } from "#mutations/server/createdAt";
import { scheduleDocumentPollEffects } from "#mutations/server/documentPolls";
import { schedulePushNotificationDismissals } from "#mutations/server/notifications";
import {
  recordPostMentionEvents,
  removePostMentionEventsBySource,
} from "#mutations/server/postMentions";
import { validateQuotes } from "#mutations/server/quoteValidation";
import {
  deferEvidencePurge,
  evidenceRefsOf,
  postCascadeEvidenceRefs,
} from "#mutations/server/stories/evidencePurge";
import { rejectInvalidTables } from "#mutations/server/tableValidation";
import { defineServerEffectMutator } from "#zero/effect/server";
import {
  associateUploads,
  deleteAssociatedUploads,
  publishDraftUploads,
  reassociateUploads,
} from "#zero/helpers/files";

interface EnsureConnectorResourceOptions {
  readonly ctx: SessionCtx;
  readonly externalRef: string;
  readonly provider: ConnectorResourceProviderValue;
  readonly title: string;
  readonly url: string | undefined;
}

const writeBackToolkitOf = (provider: ConnectorResourceProviderValue) =>
  Option.liftPredicate(provider, isIntegrationProvider).pipe(
    Option.filter(isWriteBackProvider),
    Option.map(integrationToolkitSlug),
  );

const ensureConnectorResource = Effect.fn("post.dismissResource.ensureResource")(function* ({
  ctx,
  externalRef,
  provider,
  title,
  url,
}: EnsureConnectorResourceOptions) {
  const tx = yield* TransactionService;

  const existing = yield* tx
    .run(
      builder.connectorResource
        .where("organizationId", "=", ctx.orgId)
        .where("externalRef", "=", externalRef)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
  const address = Option.fromNullable(url);

  if (Option.isSome(existing) || Option.isNone(address)) return;

  const now = yield* Clock.currentTimeMillis;

  yield* tx.mutate.connectorResource.insert({
    id: createId(),
    organizationId: ctx.orgId,
    provider,
    externalRef,
    url: address.value,
    title,
    description: "",
    details: connectorResourceRefDetails({ externalRef, provider, url: address.value }),
    syncedAt: null,
    resolveAttemptedAt: null,
    resolveAttempts: 0,
    restricted: provider === "Integration",
    createdAt: now,
    updatedAt: now,
  });
});

const publicPostCallIds = Effect.fn("post.publicCallIds")(function* (postId: string) {
  const tx = yield* TransactionService;

  const calls = yield* tx.run(
    builder.call.where("postId", "=", postId).where(({ cmp, exists, or }) =>
      or(
        cmp("status", "=", "ended"),
        exists("invites", (invites) => invites.where("tokenHash", "IS NOT", null)),
      ),
    ),
  );

  return Array.map(calls, ({ id }) => id);
});

export const postServerMutators = {
  clearUnreadActivity: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
      throughActivityId: UlidSchema,
    }),
    Effect.fn("post.clearUnreadActivity.server")(function* ({ args, ctx }) {
      const ids = yield* postClientMutators.clearUnreadActivity.effect({ args, ctx });

      yield* schedulePushNotificationDismissals({ ids, userId: ctx.userId });
    }),
  ),
  markUnreadActivity: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
    }),
    Effect.fn("post.markUnreadActivity.server")(function* ({ args, ctx }) {
      yield* postClientMutators.markUnreadActivity.effect({ args, ctx });
    }),
  ),
  setNotificationPreference: defineServerEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      id: Cuid2Schema,
      notificationPreference: PostNotificationPreferenceActionSchema,
    }),
    Effect.fn("post.setNotificationPreference.server")(function* ({ args, ctx }) {
      yield* postClientMutators.setNotificationPreference.effect({ args, ctx });
    }),
  ),
  create: defineServerEffectMutator(
    Schema.Struct({
      title: TiptapTitleSchema,
      content: TiptapContentSchema,
      teamSlug: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
      eventId: UlidSchema,
      draftId: Schema.optional(Cuid2Schema),
    }),
    Effect.fn("post.create.server")(function* ({
      args: {
        title,
        content: submittedContent,
        teamSlug,
        id,
        createdAt: rawCreatedAt,
        eventId: rawEventId,
        draftId,
      },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;
      const activity = yield* RecentActivity;

      yield* rejectAgentBlock(submittedContent);
      yield* rejectInvalidTables(submittedContent);

      const postTitle = yield* slugifyPostTitle(title);

      yield* assertPostIdValid(id, postTitle);

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx: { memberId, userId, orgId },
        access: "member",
      });

      const quotes = yield* validateQuotes({
        content: submittedContent,
        ctx: { memberId, userId, orgId },
      });
      const { content } = quotes;

      const { latestActivityId } = teamHead(team);
      const { createdAt, eventId } = yield* clampEventArgs({
        eventId: rawEventId,
        createdAt: rawCreatedAt,
        floorMs: latestActivityId === null ? undefined : decodeUlidTime(latestActivityId),
      });

      const consumedDraft = yield* Option.match(Option.fromNullable(draftId), {
        onNone: () => Effect.succeed(Option.none<{ id: string }>()),
        onSome: (ownedDraftId) =>
          tx
            .run(
              builder.postDraft
                .where("id", "=", ownedDraftId)
                .where("memberId", "=", memberId)
                .one(),
            )
            .pipe(Effect.map(Option.fromNullable)),
      });

      yield* postClientMutators.create.effect({
        args: { title, content, teamSlug, id, createdAt, eventId, draftId },
        ctx: { memberId, userId, orgId },
      });

      yield* syncIntegrationBlockHost({ kind: "post", id }, { memberId, userId, orgId });

      yield* scheduleDocumentPollEffects({ content, postId: id, ctx: { memberId, userId, orgId } });

      yield* lockPostMentionParticipants({
        sourcePostId: id,
        content,
        ctx: { memberId, userId, orgId },
      });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", team.id)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
        id: createId(),
        postId: id,
        teamMemberId: teamMember.id,
        notificationPreference: "following",
        hasUnreadActivity: false,
      });

      yield* Option.match(consumedDraft, {
        onNone: () => associateUploads(memberId, "Post", id, content),
        onSome: (draft) =>
          publishDraftUploads({ memberId, draftId: draft.id, postId: id, content }),
      });

      yield* recordPostMentionEvents({
        sourcePostId: id,
        content,
        ctx: { memberId, userId, orgId },
      });

      const session = analytics.sessionFromCtx({ memberId, userId, orgId }, { circleId: team.id });
      const mentionedMemberIds = getMentionNotificationRecipientIds(content);
      const firstPostAt = yield* Clock.currentTimeMillis;
      const sharedAcrossConnection = yield* isConnectedCircle(team.id);
      const trigger = circleAgentTrigger({
        kind: "post",
        authorKind: "member",
        content,
        sharedAcrossConnection,
      });

      yield* defer(
        session.capture("message_board_post_created", {
          post_id: id,
          from_draft: Option.isSome(consumedDraft),
          quote_count: quotes.count,
          table_count: getMatchingNodes(content, "table").length,
          ...Option.match(trigger, {
            onNone: () => ({}),
            onSome: ({ mode }) => ({ circle_agent_trigger: mode }),
          }),
          $set_once: { first_post_at: new Date(firstPostAt) },
        }),
        captureCallQuotesPosted({
          session,
          messageId: id,
          destination: "conversation",
          participantKind: "member",
          callQuotes: quotes.callQuotes,
        }),
      );

      yield* defer(
        schedulePostSync(id),
        schedule("create-ai-summary-and-notify", {
          payload: {
            teamId: team.id,
            postId: id,
            userId,
            orgId,
            mentionedMemberIds,
          },
          idempotencyKey: id,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        }),
      );

      yield* defer(scheduleBindPostResources(id));
      yield* defer(scheduleBindPostLinks({ postId: id, trigger: "post" }));
      yield* defer(scheduleActivation("posted", userId));
      yield* defer(activity.record(memberId, { kind: "postCreated", postId: id }));
      yield* scheduleAppConversationEvents({ kind: "post", id, orgId });
      yield* scheduleOpeningPostTurn({
        trigger,
        member: { memberId, orgId, userId },
        postId: id,
      }).pipe(defer);
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      teamSlug: Schema.String,
    }),
    Effect.fn("post.delete.server")(function* ({
      args: { postId, teamSlug },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      const { post, team } = yield* findLockedDeletablePostByTeamSlug({
        postId,
        teamSlug,
        ctx: { memberId, userId, orgId },
      });

      yield* refuseGuestConversationDelete({ teamId: team.id, postId });

      const comments = yield* tx.run(
        builder.teamMessageBoardPostComment
          .where("postId", "=", postId)
          .where(({ exists, not }) => not(exists("streamEntry"))),
      );
      const commentIds = comments.map((c) => c.id);
      const chatMessages = yield* tx.run(
        builder.teamMessageBoardPostComment
          .where("postId", "=", postId)
          .where(({ exists }) => exists("streamEntry")),
      );

      yield* removePostMentionEventsBySource(postId);

      const publicCallIds = yield* publicPostCallIds(postId);
      const publicLinks = yield* tx.run(builder.publicLink.where("postId", "=", postId));
      const cascadeRefs = yield* postCascadeEvidenceRefs(postId);

      yield* announceDeletedHostBlocks({ kind: "post", id: postId });
      yield* postClientMutators.delete.effect({
        args: { postId, teamSlug },
        ctx: { memberId, userId, orgId },
      });

      yield* scheduleAppMessageFiled({
        teamId: team.id,
        orgId,
        correctionId: `delete-${postId}`,
        refiled: chatMessages.map(({ id }) => ({
          messageId: id,
          fromPostId: postId,
          toPostId: null,
        })),
      });
      yield* deleteAssociatedUploads("Post", postId);
      yield* deleteAssociatedUploads("Comment", commentIds).pipe(
        Effect.when(() => commentIds.length > 0),
      );

      const session = analytics.sessionFromCtx({ memberId, userId, orgId }, { circleId: team.id });
      yield* defer(
        session.capture("message_board_post_deleted", {
          post_id: postId,
          deleted_by: post.authorId === memberId ? "author" : "circle_admin",
        }),
      );

      yield* defer(
        schedule("remove-notifications", {
          payload: { deleteKey: CreatePostDeleteKey(postId) },
          idempotencyKey: postId,
        }),
      );

      yield* schedulePostSync(postId).pipe(defer);
      yield* defer(invalidatePublicRecaps({ callIds: publicCallIds }));
      yield* defer(invalidatePublicLinks({ links: publicLinks }));
      yield* deferEvidencePurge({
        organizationId: orgId,
        refs: [
          ...evidenceRefsOf("conversation", [postId]),
          ...evidenceRefsOf("chatMessage", commentIds),
          ...cascadeRefs,
        ],
      });
    }),
  ),
  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      title: TiptapTitleSchema,
      content: TiptapContentSchema,
      confirmedRemovedPollIds: Schema.optional(Schema.Array(Schema.String)),
    }),
    Effect.fn("post.edit.server")(function* ({
      args: { id, title, content: submittedContent, confirmedRemovedPollIds },
      ctx: { memberId, ...restCtx },
    }) {
      const activity = yield* RecentActivity;

      yield* rejectAgentBlock(submittedContent);
      yield* rejectInvalidTables(submittedContent);

      yield* lockPostMentionParticipants({
        sourcePostId: id,
        content: submittedContent,
        ctx: { memberId, ...restCtx },
      });

      const stored = yield* findLockedAccessiblePost({ postId: id, ctx: { memberId, ...restCtx } });

      const { content } = yield* validateQuotes({
        content: submittedContent,
        ctx: { memberId, ...restCtx },
        storedContent: stored.content as JSONContent,
      });

      yield* postClientMutators.edit.effect({
        args: { id, title, content, confirmedRemovedPollIds },
        ctx: { memberId, ...restCtx },
      });

      yield* syncIntegrationBlockHost({ kind: "post", id }, { memberId, ...restCtx });

      yield* scheduleDocumentPollEffects({
        content,
        storedContent: stored.content as JSONContent,
        postId: id,
        ctx: { memberId, ...restCtx },
      });

      yield* recordPostMentionEvents({
        sourcePostId: id,
        content,
        ctx: { memberId, ...restCtx },
      });

      yield* reassociateUploads(memberId, "Post", id, content);

      const sharedAcrossConnection = yield* isConnectedCircle(stored.teamId);
      const trigger = circleAgentEditTrigger({
        source: { kind: "post", authorKind: "member", content, sharedAcrossConnection },
        previousContent: stored.content as JSONContent,
      });

      yield* defer(schedulePostSync(id));
      yield* defer(scheduleBindPostResources(id));
      yield* defer(scheduleBindPostLinks({ postId: id, trigger: "post" }));
      yield* defer(activity.record(memberId, { kind: "postEdited", postId: id }));
      yield* scheduleOpeningPostTurn({
        trigger,
        member: { memberId, orgId: restCtx.orgId, userId: restCtx.userId },
        postId: id,
      }).pipe(defer);
      yield* publicPostCallIds(id).pipe(
        Effect.flatMap((callIds) => defer(invalidatePublicRecaps({ callIds }))),
        Effect.when(() => JSON.stringify(stored.title) !== JSON.stringify(title)),
      );
    }),
  ),
  dismissResource: defineServerEffectMutator(
    DismissPostResourceArgsSchema,
    Effect.fn("post.dismissResource.server")(function* ({
      args: { postId, provider, ...restArgs },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      yield* ensureConnectorResource({
        ctx,
        externalRef: restArgs.externalRef,
        provider,
        title: restArgs.title,
        url: restArgs.url,
      });

      const { group, teamId } = yield* postClientMutators.dismissResource.effect({
        args: { postId, provider, ...restArgs },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        session.capture("post_resource_dismissed", {
          post_id: postId,
          provider,
          group,
        }),
      );
      yield* Option.match(writeBackToolkitOf(provider), {
        onNone: () => Effect.void,
        onSome: (toolkit) =>
          scheduleResourceWriteBack({
            externalRef: restArgs.externalRef,
            organizationId: ctx.orgId,
            provider: toolkit,
          }).pipe(defer),
      });
    }),
  ),
  restoreResource: defineServerEffectMutator(
    RestorePostResourceArgsSchema,
    Effect.fn("post.restoreResource.server")(function* ({ args, ctx }) {
      yield* postClientMutators.restoreResource.effect({ args, ctx });

      yield* Option.match(writeBackToolkitOf(args.provider), {
        onNone: () => Effect.void,
        onSome: (toolkit) =>
          scheduleResourceWriteBack({
            externalRef: args.externalRef,
            organizationId: ctx.orgId,
            provider: toolkit,
          }).pipe(defer),
      });
    }),
  ),
  dismissLink: defineServerEffectMutator(
    DismissPostLinkArgsSchema,
    Effect.fn("post.dismissLink.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const { kind, teamId } = yield* postClientMutators.dismissLink.effect({ args, ctx });
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        session.capture("post_link_dismissed", {
          post_id: args.fromPostId,
          linked_post_id: args.toPostId,
          kind,
        }),
      );
    }),
  ),
};
