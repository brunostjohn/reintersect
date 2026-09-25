import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, NotificationKeys } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { isActiveTeamMemberBySession, type SessionCtx } from "#helpers/index";
import { findLockedAccessibleTeamById } from "#mutations/lockedEntities";
import { lockTeamMemberRow } from "#mutations/locking";
import {
  deleteNotificationsByDeleteKey,
  markNotificationsReadByReadKey,
} from "#mutations/notifications";

const APP_STREAM_NAME_MAX_LENGTH = 80;
const APP_STREAM_AVATAR_URL_MAX_LENGTH = 2048;
const APP_STREAM_AVATAR_TOOLKIT_SLUG_MAX_LENGTH = 100;
export const APP_STREAM_MARK_SEEN_MAX_STREAMS = 50;

export const AppStreamNameSchema = Schema.Trim.pipe(
  Schema.minLength(1),
  Schema.maxLength(APP_STREAM_NAME_MAX_LENGTH),
);

export const AppStreamAvatarUrlSchema = Schema.String.pipe(
  Schema.startsWith("https://"),
  Schema.maxLength(APP_STREAM_AVATAR_URL_MAX_LENGTH),
);

export const AppStreamAvatarToolkitSlugSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(APP_STREAM_AVATAR_TOOLKIT_SLUG_MAX_LENGTH),
);

const findAppStream = Effect.fn("appStream.find.client")(function* (id: string) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.appStream.where("id", "=", id).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

const findLockedEditableAppStream = Effect.fn("appStream.findLockedEditable.client")(function* (
  id: string,
  ctx: SessionCtx,
) {
  const candidate = yield* findAppStream(id);

  yield* findLockedAccessibleTeamById({ teamId: candidate.teamId, ctx, access: "admin" });

  const stream = yield* findAppStream(id);

  if (stream.revokedAt !== null) {
    return yield* new NotAllowedException({ message: "The app stream is revoked" });
  }

  return stream;
});

interface FindLockedTeamMemberOptions {
  ctx: SessionCtx;
  teamId: string;
}

const findLockedTeamMember = Effect.fn("appStream.findLockedTeamMember.client")(function* ({
  ctx,
  teamId,
}: FindLockedTeamMemberOptions) {
  const tx = yield* TransactionService;

  const teamMember = yield* tx
    .run(isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", teamId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  yield* lockTeamMemberRow(teamMember.id);

  return teamMember;
});

interface SetSubscriptionOptions {
  ctx: SessionCtx;
  appStreamId: string;
  id: string;
  subscribed: boolean;
}

const setSubscription = Effect.fn("appStream.setSubscription.client")(function* ({
  ctx,
  appStreamId,
  id,
  subscribed,
}: SetSubscriptionOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const stream = yield* findAppStream(appStreamId);
  const teamMember = yield* findLockedTeamMember({ ctx, teamId: stream.teamId });
  const existing = yield* tx
    .run(
      builder.appStreamSubscription
        .where("appStreamId", "=", appStreamId)
        .where("teamMemberId", "=", teamMember.id)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(existing, {
    onNone: () =>
      tx.mutate.appStreamSubscription.insert({
        id,
        appStreamId,
        teamMemberId: teamMember.id,
        subscribed,
        lastSeenAt: subscribed ? now : null,
        createdAt: now,
        updatedAt: now,
      }),
    onSome: (subscription) =>
      tx.mutate.appStreamSubscription.update({
        id: subscription.id,
        subscribed,
        lastSeenAt: subscribed
          ? Math.max(subscription.lastSeenAt ?? now, now)
          : subscription.lastSeenAt,
        updatedAt: now,
      }),
  });

  return {
    teamId: stream.teamId,
    wasSubscribed: Option.match(existing, {
      onNone: () => true,
      onSome: (subscription) => subscription.subscribed,
    }),
  };
});

const StreamSeenSchema = Schema.Struct({ appStreamId: Schema.String, id: Cuid2Schema });

export const appStreamClientMutators = {
  update: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      name: Schema.optional(AppStreamNameSchema),
      avatarUrl: Schema.optional(Schema.NullOr(AppStreamAvatarUrlSchema)),
      avatarToolkitSlug: Schema.optional(Schema.NullOr(AppStreamAvatarToolkitSlugSchema)),
      clearAvatarKey: Schema.optional(Schema.Boolean),
    }),
    Effect.fn("appStream.update.client")(function* ({
      args: { id, name, avatarUrl, avatarToolkitSlug, clearAvatarKey },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const stream = yield* findLockedEditableAppStream(id, ctx);

      const changes = {
        name: name !== undefined && name !== stream.name,
        avatar:
          (avatarUrl !== undefined && avatarUrl !== stream.avatarUrl) ||
          (avatarToolkitSlug !== undefined && avatarToolkitSlug !== stream.avatarToolkitSlug) ||
          (clearAvatarKey === true && stream.avatarKey !== null),
      };

      yield* tx.mutate.appStream.update({
        id,
        name,
        avatarUrl,
        avatarToolkitSlug,
        avatarKey: clearAvatarKey ? null : undefined,
        updatedAt: now,
      });

      return {
        teamId: stream.teamId,
        changed: Array.filter(["name", "avatar"] as const, (setting) => changes[setting]),
      };
    }),
  ),
  setDelivery: defineEffectMutator(
    Schema.Struct({ id: Schema.String, delivery: Schema.Literal("digest", "instant") }),
    Effect.fn("appStream.setDelivery.client")(function* ({ args: { id, delivery }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const stream = yield* findLockedEditableAppStream(id, ctx);

      yield* tx.mutate.appStream.update({ id, delivery, updatedAt: now });

      return { teamId: stream.teamId, changed: stream.delivery !== delivery };
    }),
  ),
  revoke: defineEffectMutator(
    Schema.Struct({ id: Schema.String }),
    Effect.fn("appStream.revoke.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const candidate = yield* findAppStream(id);

      yield* findLockedAccessibleTeamById({ teamId: candidate.teamId, ctx, access: "admin" });

      const stream = yield* findAppStream(id);
      const revoked = stream.revokedAt === null;

      yield* tx.mutate.appStream
        .update({ id, revokedAt: now, updatedAt: now })
        .pipe(Effect.when(() => revoked));

      return { teamId: stream.teamId, revoked };
    }),
  ),
  subscribe: defineEffectMutator(
    Schema.Struct({ appStreamId: Schema.String, id: Cuid2Schema }),
    Effect.fn("appStream.subscribe.client")(function* ({ args: { appStreamId, id }, ctx }) {
      return yield* setSubscription({ ctx, appStreamId, id, subscribed: true });
    }),
  ),
  unsubscribe: defineEffectMutator(
    Schema.Struct({ appStreamId: Schema.String, id: Cuid2Schema }),
    Effect.fn("appStream.unsubscribe.client")(function* ({ args: { appStreamId, id }, ctx }) {
      const subscription = yield* setSubscription({ ctx, appStreamId, id, subscribed: false });
      const dismissedIds = yield* deleteNotificationsByDeleteKey({
        ctx,
        deleteKey: NotificationKeys.appStream(appStreamId),
      });

      return { ...subscription, dismissedIds };
    }),
  ),
  markSeen: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
      streams: Schema.Array(StreamSeenSchema).pipe(
        Schema.minItems(1),
        Schema.maxItems(APP_STREAM_MARK_SEEN_MAX_STREAMS),
      ),
      throughActivityAt: Schema.Int,
    }),
    Effect.fn("appStream.markSeen.client")(function* ({
      args: { teamId, streams, throughActivityAt },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const seenThrough = Math.min(throughActivityAt, now);
      const teamMember = yield* findLockedTeamMember({ ctx, teamId });
      const requested = pipe(
        streams,
        Array.dedupeWith((a, b) => a.appStreamId === b.appStreamId),
      );
      const knownStreams = yield* tx.run(
        builder.appStream.where("teamId", "=", teamId).where(
          "id",
          "IN",
          Array.map(requested, ({ appStreamId }) => appStreamId),
        ),
      );
      const knownStreamIds = Array.map(knownStreams, ({ id }) => id);
      const subscriptions = yield* tx.run(
        builder.appStreamSubscription
          .where("teamMemberId", "=", teamMember.id)
          .where("appStreamId", "IN", knownStreamIds),
      );
      const seenStreams = Array.filter(requested, ({ appStreamId }) =>
        knownStreamIds.includes(appStreamId),
      );

      yield* Effect.forEach(
        seenStreams,
        ({ appStreamId, id }) =>
          Option.match(
            Array.findFirst(
              subscriptions,
              (subscription) => subscription.appStreamId === appStreamId,
            ),
            {
              onNone: () =>
                tx.mutate.appStreamSubscription.insert({
                  id,
                  appStreamId,
                  teamMemberId: teamMember.id,
                  subscribed: true,
                  lastSeenAt: seenThrough,
                  createdAt: now,
                  updatedAt: now,
                }),
              onSome: (subscription) =>
                tx.mutate.appStreamSubscription
                  .update({ id: subscription.id, lastSeenAt: seenThrough, updatedAt: now })
                  .pipe(Effect.when(() => (subscription.lastSeenAt ?? 0) < seenThrough)),
            },
          ),
        { discard: true },
      );

      const readIds = yield* Effect.forEach(seenStreams, ({ appStreamId }) =>
        markNotificationsReadByReadKey({ ctx, readKey: NotificationKeys.appStream(appStreamId) }),
      );

      return Array.flatten(readIds);
    }),
  ),
};
