import type { JSONContent } from "@tiptap/core";
import { deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ConnectorResourceProviderSchema,
  Cuid2Schema,
  NotificationKeys,
  UlidSchema,
} from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import {
  isActiveTeamMemberBySession,
  isAdminOrOwner,
  isTeamAdminOrOwner,
  LEGACY_POST_INSERT_DEFAULTS,
  type SessionCtx,
} from "#helpers/index";
import { promoteLockedAppConversation } from "#mutations/appConversation";
import { unfileBeforeConversationDelete } from "#mutations/circleChat/replyRows";
import { logTombstones, recordCorrection } from "#mutations/circleChat/serverHooks";
import {
  insertConversationSurface,
  removeConversationSurface,
  surfaceTitle,
} from "#mutations/circleChat/surface";
import { joinCircle } from "#mutations/circleMembership";
import { adjustTeamHeadCounters } from "#mutations/circleState";
import { ensurePostFollow } from "#mutations/comment.utils";
import { deletePollRecords, syncDocumentPolls } from "#mutations/documentPolls";
import {
  assertCircleWritable,
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
  findLockedAccessibleTeamBySlug,
  findLockedDeletablePostByTeamSlug,
} from "#mutations/lockedEntities";
import { lockPostRow } from "#mutations/locking";
import { validateMemberDocument } from "#mutations/memberDocument";
import { markNotificationsReadByReadKey } from "#mutations/notifications";
import { assertPostOwnership } from "#mutations/post.utils";
import { postDraftClientMutators } from "#mutations/postDraft";
import { markPostSubscriberRead } from "#mutations/postSubscriberRead";
import { remapReactionAnchors } from "#mutations/reactionAnchors";
import { ensurePostCounts } from "#mutations/turnState";
import {
  type PostNotificationPreferenceAction,
  PostNotificationPreferenceActionSchema,
  type PostResourceDismissalGroup,
} from "#mutations/types";

interface SetPostNotificationPreferenceOptions {
  ctx: SessionCtx;
  id: string;
  notificationPreference: PostNotificationPreferenceAction;
  postId: string;
}

interface FindPostSubscriberOptions {
  ctx: SessionCtx;
  postId: string;
}

const findPostSubscriber = Effect.fn("post.findSubscriber.client")(function* ({
  ctx,
  postId,
}: FindPostSubscriberOptions) {
  const tx = yield* TransactionService;

  const post = yield* findLockedAccessiblePost({ postId, ctx });
  const teamMember = yield* tx
    .run(
      isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", post.teamId).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const subscriber = yield* tx
    .run(
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .where("teamMemberId", "=", teamMember.id)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  return { subscriber, teamMemberId: teamMember.id };
});

const setPostNotificationPreference = Effect.fn("post.setNotificationPreference.client")(
  function* ({ ctx, id, notificationPreference, postId }: SetPostNotificationPreferenceOptions) {
    const tx = yield* TransactionService;
    const { subscriber, teamMemberId } = yield* findPostSubscriber({ ctx, postId });
    yield* Option.match(subscriber, {
      onSome: (existing) => {
        if (existing.notificationPreference === notificationPreference) return Effect.void;

        return tx.mutate.teamMessageBoardPostSubscriber.update({
          id: existing.id,
          notificationPreference,
        });
      },
      onNone: () =>
        tx.mutate.teamMessageBoardPostSubscriber.insert({
          id,
          postId,
          teamMemberId,
          notificationPreference,
          hasUnreadActivity: false,
        }),
    });
  },
);

interface ClearPostUnreadActivityOptions {
  ctx: SessionCtx;
  id: string;
  postId: string;
  throughActivityId: string;
}

const clearPostUnreadActivity = Effect.fn("post.clearUnreadActivity.client")(function* ({
  ctx,
  id,
  postId,
  throughActivityId,
}: ClearPostUnreadActivityOptions) {
  const tx = yield* TransactionService;
  const subscriberState = yield* Effect.optionFromOptional(findPostSubscriber({ ctx, postId }));
  if (Option.isNone(subscriberState)) return false;

  const feedEvent = yield* tx
    .run(builder.teamMessageBoardEvent.where("postId", "=", postId).one())
    .pipe(Effect.map(Option.fromNullable));
  if (Option.isNone(feedEvent)) return false;

  const { subscriber, teamMemberId } = subscriberState.value;
  const currentActivityId = feedEvent.value.activitySortPath;
  if (currentActivityId === null || currentActivityId > throughActivityId) return false;

  yield* Option.match(subscriber, {
    onNone: () =>
      tx.mutate.teamMessageBoardPostSubscriber.insert({
        id,
        postId,
        teamMemberId,
        notificationPreference: "default",
        hasUnreadActivity: false,
        lastSeenActivityId: currentActivityId,
      }),
    onSome: (existing) =>
      markPostSubscriberRead({ subscriber: existing, seenActivityId: currentActivityId }),
  });

  return true;
});

interface MarkPostUnreadActivityOptions {
  ctx: SessionCtx;
  id: string;
  postId: string;
}

const markPostUnreadActivity = Effect.fn("post.markUnreadActivity.client")(function* ({
  ctx,
  id,
  postId,
}: MarkPostUnreadActivityOptions) {
  const tx = yield* TransactionService;
  const { subscriber, teamMemberId } = yield* findPostSubscriber({ ctx, postId });

  yield* Option.match(subscriber, {
    onNone: () =>
      tx.mutate.teamMessageBoardPostSubscriber.insert({
        id,
        postId,
        teamMemberId,
        notificationPreference: "default",
        hasUnreadActivity: true,
      }),
    onSome: (existing) =>
      tx.mutate.teamMessageBoardPostSubscriber
        .update({ id: existing.id, hasUnreadActivity: true })
        .pipe(Effect.unless(() => existing.hasUnreadActivity)),
  });
});

const ExternalRefSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200));

const ResourceUrlSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(2000));

const ResourceTitleSchema = Schema.String.pipe(Schema.maxLength(500));

export const DismissPostResourceArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  postId: Schema.String,
  provider: ConnectorResourceProviderSchema,
  externalRef: ExternalRefSchema,
  url: Schema.optional(ResourceUrlSchema),
  title: ResourceTitleSchema,
});

export const RestorePostResourceArgsSchema = Schema.Struct({
  postId: Schema.String,
  provider: ConnectorResourceProviderSchema,
  externalRef: ExternalRefSchema,
});

export const PostLinkKindSchema = Schema.Literal("mention", "memory", "similar");

export const DismissPostLinkArgsSchema = Schema.Struct({
  fromPostId: Schema.String,
  toPostId: Schema.String,
  kind: PostLinkKindSchema,
});

const findManagedResourcePost = Effect.fn("post.findManagedResourcePost.client")(function* ({
  ctx,
  postId,
}: {
  ctx: SessionCtx;
  postId: string;
}) {
  const tx = yield* TransactionService;

  const inWorkspace = builder.teamMessageBoardPost
    .where("id", "=", postId)
    .whereExists("team", (team) => team.where("orgId", "=", ctx.orgId));
  const post = yield* tx.run(inWorkspace.one()).pipe(Effect.andThen(Option.fromNullable));

  yield* tx
    .run(
      inWorkspace
        .where(({ cmp, exists, or }) =>
          or(
            cmp("authorId", "=", ctx.memberId),
            exists("team", (team) => team.whereExists("teamMembers", isTeamAdminOrOwner(ctx))),
            exists("team", (team) =>
              team.whereExists("org", (org) => org.whereExists("members", isAdminOrOwner(ctx))),
            ),
          ),
        )
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new NotAllowedException({
            message: "You can only change the resources of conversations you manage",
          }),
        ),
      ),
    );

  yield* lockPostRow(post.id);

  return post;
});

const boundResource = (postId: string, externalRef: string) =>
  builder.postResource.where("postId", "=", postId).where("externalRef", "=", externalRef).one();

export const postClientMutators = {
  clearUnreadActivity: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
      throughActivityId: UlidSchema,
    }),
    Effect.fn("post.clearUnreadActivity.clientMutator")(function* ({ args, ctx }) {
      const cleared = yield* clearPostUnreadActivity({ ...args, ctx });
      if (!cleared) return [];

      return yield* markNotificationsReadByReadKey({
        ctx,
        readKey: NotificationKeys.post(args.postId),
      });
    }),
  ),
  markUnreadActivity: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
    }),
    Effect.fn("post.markUnreadActivity.clientMutator")(function* ({ args, ctx }) {
      yield* markPostUnreadActivity({ ...args, ctx });
    }),
  ),
  setNotificationPreference: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      id: Schema.String,
      notificationPreference: PostNotificationPreferenceActionSchema,
    }),
    Effect.fn("post.setNotificationPreference.clientMutator")(function* ({ args, ctx }) {
      yield* setPostNotificationPreference({ ...args, ctx });
    }),
  ),
  create: defineEffectMutator(
    Schema.Struct({
      title: Schema.Any,
      content: Schema.Any,
      teamSlug: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
      eventId: UlidSchema,
      draftId: Schema.optional(Cuid2Schema),
    }),
    Effect.fn("post.create.client")(function* ({
      args: { title, content, teamSlug, id, createdAt, eventId, draftId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx,
        access: "member",
      });

      yield* assertCircleWritable(team.id);
      yield* validateMemberDocument({ type: "title", document: title });
      yield* validateMemberDocument({ type: "posts", document: content });
      yield* joinCircle({ teamId: team.id, ctx, source: "message" });

      yield* tx.mutate.teamMessageBoardPost.insert({
        id,
        title,
        content,
        teamId: team.id,
        authorId: ctx.memberId,
        createdAt,
        updatedAt: createdAt,
        ...LEGACY_POST_INSERT_DEFAULTS,
        seeded: false,
        fromChat: false,
      });
      yield* tx.mutate.teamMessageBoardPostCounts.insert({
        id,
        commentCount: 0,
        eventCount: 0,
        appEventCount: 0,
        updatedAt: createdAt,
      });

      const publishedContent = yield* syncDocumentPolls({
        content,
        postId: id,
        memberId: ctx.memberId,
      });
      if (publishedContent !== content)
        yield* tx.mutate.teamMessageBoardPost.update({ id, content: publishedContent });

      yield* tx.mutate.teamMessageBoardEvent.insert({
        id: eventId,
        teamId: team.id,
        postId: id,
        sortPath: eventId,
        activitySortPath: eventId,
      });

      yield* tx.mutate.teamMessageBoardActivity.insert({
        id: eventId,
        createdAt,
        teamId: team.id,
        postId: id,
        actorId: ctx.memberId,
      });

      yield* adjustTeamHeadCounters({
        teamId: team.id,
        postDelta: 1,
        eventDelta: 1,
        activityId: eventId,
      });

      yield* insertConversationSurface({
        engaged: true,
        postId: id,
        teamId: team.id,
        ...surfaceTitle({ title, aiGeneratedTitle: null }),
        createdAt,
        feedEventId: eventId,
        participantMemberIds: [ctx.memberId],
      });

      yield* Option.match(Option.fromNullable(draftId), {
        onNone: () => Effect.void,
        onSome: (consumedDraftId) =>
          postDraftClientMutators.delete.effect({ args: { id: consumedDraftId }, ctx }),
      });
    }),
  ),
  delete: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      teamSlug: Schema.String,
    }),
    Effect.fn("post.delete.client")(function* ({ args: { postId, teamSlug }, ctx }) {
      const tx = yield* TransactionService;

      const { post, team } = yield* findLockedDeletablePostByTeamSlug({ postId, teamSlug, ctx });

      yield* assertCircleWritable(team.id);

      const countedInTeam =
        (post.appStreamId === null && !post.fromChat) || post.promotedAt !== null;

      yield* unfileBeforeConversationDelete({ postId, teamId: team.id, actorId: ctx.memberId });
      yield* ensurePostCounts(postId);
      yield* removeConversationSurface(postId);

      const feedEventMaybe = yield* tx
        .run(builder.teamMessageBoardEvent.where("postId", "=", postId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(feedEventMaybe, {
        onNone: () => Effect.void,
        onSome: (feedEvent) => tx.mutate.teamMessageBoardEvent.delete({ id: feedEvent.id }),
      });

      const polls = yield* tx.run(builder.poll.where("postId", "=", postId));
      yield* Effect.forEach(polls, (poll) => deletePollRecords(poll.id), { discard: true });

      yield* tx.mutate.teamMessageBoardPost.delete({
        id: postId,
      });
      yield* Effect.when(
        logTombstones({ teamId: team.id, kind: "conversation", entityIds: [postId] }),
        () => !post.fromChat,
      );

      yield* adjustTeamHeadCounters({
        teamId: team.id,
        postDelta: countedInTeam ? -1 : 0,
        eventDelta: Option.isSome(feedEventMaybe) ? -1 : 0,
      });
    }),
  ),
  edit: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      title: Schema.Any,
      content: Schema.Any,
      confirmedRemovedPollIds: Schema.optional(Schema.Array(Schema.String)),
    }),
    Effect.fn("post.edit.client")(function* ({
      args: { id, title, content, confirmedRemovedPollIds },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* findLockedAccessiblePost({ postId: id, ctx });
      const post = yield* assertPostOwnership(id, ctx);

      yield* assertCircleWritable(post.teamId);
      yield* validateMemberDocument({ type: "title", document: title });
      yield* validateMemberDocument({ type: "posts", document: content });

      const publishedContent = yield* syncDocumentPolls({
        content,
        postId: id,
        memberId: ctx.memberId,
        confirmedRemovedPollIds,
      });

      yield* tx.mutate.teamMessageBoardPost.update({
        id,
        title,
        content: publishedContent,
        editedAt: now,
        updatedAt: now,
      });

      const { titleText, titleSource } = surfaceTitle({ title, aiGeneratedTitle: null });
      const card = yield* tx.run(builder.conversationCard.where("id", "=", id).one());

      yield* tx.mutate.conversationCard
        .update({ id, titleText, titleSource, updatedAt: now })
        .pipe(Effect.when(() => card !== undefined && titleSource === "person"));
      yield* Effect.transposeMapOption(
        Option.filter(
          Option.fromNullable(card),
          (current) => titleSource === "person" && current.titleText !== titleText,
        ),
        (current) =>
          recordCorrection({
            id: deterministicUlid(now, `rename:${id}`),
            teamId: post.teamId,
            kind: "rename",
            actorId: ctx.memberId,
            fromPostId: id,
            toPostId: id,
            fromTitle: current.titleText,
            toTitle: titleText,
            cardRevision: current.revision,
          }),
      );

      const reactions = yield* tx.run(
        builder.teamMessageBoardPostReaction.where("postId", "=", id),
      );

      yield* remapReactionAnchors({
        oldContent: post.content as JSONContent,
        newContent: publishedContent,
        reactions,
        update: ({ id: reactionId, anchor }) =>
          tx.mutate.teamMessageBoardPostReaction.update({
            id: reactionId,
            anchor,
            updatedAt: now,
          }),
      });
    }),
  ),
  dismissResource: defineEffectMutator(
    DismissPostResourceArgsSchema,
    Effect.fn("post.dismissResource.client")(function* ({
      args: { id, postId, provider, externalRef },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const post = yield* findManagedResourcePost({ ctx, postId });
      const existing = yield* tx
        .run(boundResource(postId, externalRef))
        .pipe(Effect.map(Option.fromNullable));
      const now = yield* Clock.currentTimeMillis;

      yield* Option.match(existing, {
        onNone: () =>
          tx.mutate.postResource.insert({
            id,
            organizationId: ctx.orgId,
            postId,
            provider,
            externalRef,
            boundBy: "dismissed",
            dismissedAt: now,
            dismissedById: ctx.memberId,
            createdAt: now,
            updatedAt: now,
          }),
        onSome: (resource) =>
          tx.mutate.postResource.update({
            id: resource.id,
            dismissedAt: now,
            dismissedById: ctx.memberId,
            updatedAt: now,
          }),
      });

      const group: PostResourceDismissalGroup = Option.match(existing, {
        onNone: () => "related",
        onSome: (resource) => (resource.boundBy === "dismissed" ? "related" : "linked"),
      });

      return { group, teamId: post.teamId };
    }),
  ),
  restoreResource: defineEffectMutator(
    RestorePostResourceArgsSchema,
    Effect.fn("post.restoreResource.client")(function* ({ args: { postId, externalRef }, ctx }) {
      const tx = yield* TransactionService;

      yield* findManagedResourcePost({ ctx, postId });
      const existing = yield* tx
        .run(boundResource(postId, externalRef))
        .pipe(Effect.map(Option.fromNullable));
      const now = yield* Clock.currentTimeMillis;

      yield* Effect.transposeMapOption(existing, (resource) =>
        resource.boundBy === "dismissed"
          ? tx.mutate.postResource.delete({ id: resource.id })
          : tx.mutate.postResource.update({
              id: resource.id,
              dismissedAt: null,
              dismissedById: null,
              updatedAt: now,
            }),
      );
    }),
  ),
  dismissLink: defineEffectMutator(
    DismissPostLinkArgsSchema,
    Effect.fn("post.dismissLink.client")(function* ({ args: { fromPostId, kind, toPostId }, ctx }) {
      const tx = yield* TransactionService;

      const post = yield* findManagedResourcePost({ ctx, postId: fromPostId }).pipe(
        Effect.catchTags({
          NotAllowedException: () => findManagedResourcePost({ ctx, postId: toPostId }),
          NoSuchElementException: () => findManagedResourcePost({ ctx, postId: toPostId }),
        }),
      );
      const existing = yield* tx
        .run(
          builder.postLink
            .where("fromPostId", "=", fromPostId)
            .where("toPostId", "=", toPostId)
            .where("kind", "=", kind)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));
      const now = yield* Clock.currentTimeMillis;

      yield* Effect.transposeMapOption(existing, (link) =>
        tx.mutate.postLink.update({
          id: link.id,
          dismissedAt: now,
          dismissedById: ctx.memberId,
        }),
      );

      return { kind, teamId: post.teamId };
    }),
  ),
  promote: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      eventId: UlidSchema,
      createdAt: Schema.Int,
      subscriberId: Cuid2Schema,
    }),
    Effect.fn("post.promote.client")(function* ({
      args: { postId, eventId, createdAt, subscriberId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const { post, team } = yield* findLockedAccessiblePostWithTeam({ postId, ctx });

      if (post.appStreamId === null || post.promotedAt !== null) return;

      yield* promoteLockedAppConversation({
        post,
        team,
        eventId,
        createdAt,
        promotedByMemberId: ctx.memberId,
      });
      yield* tx.mutate.teamMessageBoardActivity.insert({
        id: eventId,
        createdAt,
        teamId: team.id,
        postId,
        actorId: ctx.memberId,
      });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", team.id).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* ensurePostFollow({ postId, teamMemberId: teamMember.id, subscriberId });
    }),
  ),
};
