import type { DefaultContext } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, HashMap, Match, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  AlreadyExistsException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "#effect/errors";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";
import { findLockedAccessibleTeamBySlug } from "#mutations/lockedEntities";
import { lockTeamMemberRow, lockTeamRow } from "#mutations/locking";
import { findTeamOwnershipSuccessor } from "#mutations/teamOwnership";

interface AssertActiveOrganizationMemberOptions {
  memberId: string;
  orgId: string;
}

export const TeamNotificationModeSchema = Schema.Literal("all", "relevant");
export type TeamNotificationMode = typeof TeamNotificationModeSchema.Type;
const TeamNotificationMutePresetSchema = Schema.Literal(
  "one_hour",
  "eight_hours",
  "one_day",
  "one_week",
  "indefinite",
);
export type TeamNotificationMutePreset = typeof TeamNotificationMutePresetSchema.Type;
type TeamNotificationTimedMutePreset = Exclude<TeamNotificationMutePreset, "indefinite">;

interface SetNotificationModeOptions {
  ctx: DefaultContext;
  notificationMode: TeamNotificationMode;
  teamSlug: string;
}

const TEAM_NOTIFICATION_MUTE_DURATIONS = {
  one_hour: Duration.hours(1),
  eight_hours: Duration.hours(8),
  one_day: Duration.days(1),
  one_week: Duration.days(7),
} as const satisfies Record<TeamNotificationTimedMutePreset, Duration.Duration>;

const assertActiveOrganizationMember = Effect.fn("teamMember.assertActiveOrganizationMember")(
  function* ({ memberId, orgId }: AssertActiveOrganizationMemberOptions) {
    const tx = yield* TransactionService;

    yield* tx
      .run(
        builder.member
          .where("id", "=", memberId)
          .where("organizationId", "=", orgId)
          .where("deactivated", "=", false)
          .one(),
      )
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.asVoid,
        Effect.catchTag("NoSuchElementException", () =>
          Effect.fail(new NotAllowedException({ message: "Cannot add this member to the team" })),
        ),
      );
  },
);

interface FindNotificationSettingsMemberOptions {
  ctx: DefaultContext;
  teamSlug: string;
}

const findNotificationSettingsMember = Effect.fn("teamMember.findNotificationSettingsMember")(
  function* ({ ctx, teamSlug }: FindNotificationSettingsMemberOptions) {
    const tx = yield* TransactionService;

    return yield* tx
      .run(
        isActiveTeamMemberBySession(ctx)(builder.teamMember)
          .whereExists("team", (query) =>
            query.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId),
          )
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
  },
);

const setNotificationMode = Effect.fn("teamMember.setNotificationMode")(function* ({
  ctx,
  notificationMode,
  teamSlug,
}: SetNotificationModeOptions) {
  const tx = yield* TransactionService;
  const teamMember = yield* findNotificationSettingsMember({ ctx, teamSlug });

  const now = yield* Clock.currentTimeMillis;

  yield* tx.mutate.teamMember.update({
    id: teamMember.id,
    notificationMode,
    subscribed: notificationMode === "all",
    updatedAt: now,
  });
});

interface SetNotificationMuteOptions extends FindNotificationSettingsMemberOptions {
  preset: TeamNotificationMutePreset | null;
}

const setNotificationMute = Effect.fn("teamMember.setNotificationMute")(function* ({
  ctx,
  preset,
  teamSlug,
}: SetNotificationMuteOptions) {
  const tx = yield* TransactionService;
  const teamMember = yield* findNotificationSettingsMember({ ctx, teamSlug });

  const now = yield* Clock.currentTimeMillis;
  const notificationMute = Match.value(preset).pipe(
    Match.when(null, () => ({ notificationsMutedAt: null, notificationsMutedUntil: null })),
    Match.when("indefinite", () => ({ notificationsMutedAt: now, notificationsMutedUntil: null })),
    Match.orElse((timedPreset) => ({
      notificationsMutedAt: now,
      notificationsMutedUntil:
        now + Duration.toMillis(TEAM_NOTIFICATION_MUTE_DURATIONS[timedPreset]),
    })),
  );

  yield* tx.mutate.teamMember.update({
    id: teamMember.id,
    ...notificationMute,
    updatedAt: now,
  });
});

export const teamMemberClientMutators = {
  add: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      id: Schema.String,
      createdAt: Schema.Int,
    }),
    Effect.fn("teamMember.add.client")(function* ({
      args: { teamSlug, memberId: addedMemberId, id, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx,
        access: "admin",
      });

      if (team.visibility === "public") {
        return yield* new NotAllowedException({ message: "Cannot add a member to a public team" });
      }

      yield* assertActiveOrganizationMember({ memberId: addedMemberId, orgId: ctx.orgId });

      const existingMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", addedMemberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (existingMember.pipe(Option.isSome)) {
        const member = yield* existingMember;
        if (member.disabled) {
          // Re-enable a previously disabled member
          yield* tx.mutate.teamMember.update({
            id: member.id,
            disabled: false,
            role: "member",
            lastSeenActivityId: team.latestActivityId,
            updatedAt: createdAt,
          });
          return;
        }
        // Member exists and is not disabled
        return yield* new AlreadyExistsException({
          message: "Member already in team",
          entityName: "teamMember",
        });
      }

      yield* tx.mutate.teamMember.insert({
        id,
        teamId: team.id,
        memberId: addedMemberId,
        role: "member",
        createdAt,
        updatedAt: createdAt,
        disabled: false,
        notificationMode: "relevant",
        subscribed: false,
        lastSeenActivityId: team.latestActivityId,
      });
    }),
  ),
  batchAdd: defineEffectMutator(
    Schema.Struct({
      slug: Schema.String,
      members: Schema.Array(
        Schema.Struct({
          id: Cuid2Schema,
          memberId: Schema.String,
          role: Schema.Literal("admin", "member"),
        }),
      ),
      createdAt: Schema.Int,
    }),
    Effect.fn("teamMember.batchAdd.client")(function* ({
      args: { slug, members, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug: slug,
        ctx,
        access: "admin",
      });

      if (team.visibility === "public") {
        return yield* new NotAllowedException({ message: "Cannot add members to a public team" });
      }

      yield* Effect.forEach(
        members,
        ({ memberId }) => assertActiveOrganizationMember({ memberId, orgId: ctx.orgId }),
        { discard: true },
      );

      const existingMembers = yield* tx.run(builder.teamMember.where("teamId", "=", team.id));

      for (const entry of members) {
        const existing = existingMembers.find((m) => m.memberId === entry.memberId);

        if (existing) {
          if (existing.disabled) {
            yield* tx.mutate.teamMember.update({
              id: existing.id,
              disabled: false,
              role: entry.role,
              lastSeenActivityId: team.latestActivityId,
              updatedAt: createdAt,
            });
          }
          continue;
        }

        yield* tx.mutate.teamMember.insert({
          id: entry.id,
          teamId: team.id,
          memberId: entry.memberId,
          role: entry.role,
          createdAt,
          updatedAt: createdAt,
          disabled: false,
          notificationMode: "relevant",
          subscribed: false,
          lastSeenActivityId: team.latestActivityId,
        });
      }
    }),
  ),
  markActivitySeen: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
      throughActivityId: UlidSchema,
    }),
    Effect.fn("teamMember.markActivitySeen.client")(function* ({
      args: { teamId, throughActivityId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const teamMemberQuery = isActiveTeamMemberBySession(ctx)(builder.teamMember)
        .where("teamId", "=", teamId)
        .one();
      const candidate = yield* tx.run(teamMemberQuery).pipe(Effect.andThen(Option.fromNullable));

      yield* lockTeamMemberRow(candidate.id);

      const teamMember = yield* tx.run(teamMemberQuery).pipe(Effect.andThen(Option.fromNullable));
      const team = yield* tx
        .run(
          builder.team
            .where("id", "=", teamId)
            .whereExists("teamMembers", isActiveTeamMemberBySession(ctx))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (team.latestActivityId === null) return;

      const observedActivityId =
        throughActivityId > team.latestActivityId ? team.latestActivityId : throughActivityId;

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        lastSeenActivityId: maxActivityId(teamMember.lastSeenActivityId, observedActivityId),
      });
    }),
  ),
  markAllActivityRead: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
      throughActivityId: Schema.NullOr(UlidSchema),
    }),
    Effect.fn("teamMember.markAllActivityRead.client")(function* ({
      args: { teamId, throughActivityId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const teamMemberQuery = isActiveTeamMemberBySession(ctx)(builder.teamMember)
        .where("teamId", "=", teamId)
        .one();
      const candidate = yield* tx.run(teamMemberQuery).pipe(Effect.andThen(Option.fromNullable));

      yield* lockTeamMemberRow(candidate.id);

      const teamMember = yield* tx.run(teamMemberQuery).pipe(Effect.andThen(Option.fromNullable));
      const team = yield* tx
        .run(
          builder.team
            .where("id", "=", teamId)
            .whereExists("teamMembers", isActiveTeamMemberBySession(ctx))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (throughActivityId === null || team.latestActivityId === null) return;

      const subscriptions = yield* tx.run(
        builder.teamMessageBoardPostSubscriber
          .where("teamMemberId", "=", teamMember.id)
          .where("hasUnreadActivity", "=", true),
      );
      const postIds = pipe(
        subscriptions,
        Array.map(({ postId }) => postId),
      );
      const events =
        postIds.length === 0
          ? []
          : yield* tx.run(builder.teamMessageBoardEvent.where("postId", "IN", postIds));
      const eventByPostId = pipe(
        events,
        Array.map((event) => [event.postId, event] as const),
        HashMap.fromIterable,
      );
      const subscriptionUpdates = pipe(
        subscriptions,
        Array.filterMap((subscription) =>
          pipe(
            HashMap.get(eventByPostId, subscription.postId),
            Option.flatMap(({ activitySortPath }) => Option.fromNullable(activitySortPath)),
            Option.filter((activityId) => activityId <= throughActivityId),
            Option.map((activityId) => ({
              id: subscription.id,
              hasUnreadActivity: false,
              lastSeenActivityId: maxActivityId(subscription.lastSeenActivityId, activityId),
            })),
          ),
        ),
      );

      if (subscriptionUpdates.length > 0) {
        yield* tx.mutate.teamMessageBoardPostSubscriber.updateMany(subscriptionUpdates);
      }

      const observedCircleActivityId =
        team.latestActivityId !== null && throughActivityId > team.latestActivityId
          ? team.latestActivityId
          : throughActivityId;

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        lastSeenActivityId: maxActivityId(teamMember.lastSeenActivityId, observedCircleActivityId),
      });
    }),
  ),
  remove: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
    }),
    Effect.fn("teamMember.remove.client")(function* ({
      args: { teamSlug, memberId: removedMemberId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      if (removedMemberId === ctx.memberId) {
        return yield* new NoActionsOnYourselfException({
          message: "Cannot remove yourself from team",
        });
      }

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx,
        access: "admin",
      });

      if (team.visibility === "public") {
        return yield* new NotAllowedException({
          message: "Cannot remove a member from a public team",
        });
      }

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", removedMemberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.role === "owner") {
        return yield* new NotAllowedException({ message: "Cannot remove the team owner" });
      }

      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        disabled: true,
        role: "member",
        updatedAt: now,
      });
    }),
  ),
  leave: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
    }),
    Effect.fn("teamMember.leave.client")(function* ({ args: { teamId }, ctx }) {
      const tx = yield* TransactionService;

      const teamQuery = builder.team
        .where("id", "=", teamId)
        .whereExists("teamMembers", isActiveTeamMemberBySession(ctx))
        .one();
      const candidate = yield* tx.run(teamQuery).pipe(Effect.andThen(Option.fromNullable));

      yield* lockTeamRow(candidate.id);

      const team = yield* tx.run(teamQuery).pipe(Effect.andThen(Option.fromNullable));

      if (team.visibility === "public") {
        return yield* new NotAllowedException({ message: "Cannot leave a public team" });
      }

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", teamId).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const now = yield* Clock.currentTimeMillis;

      if (teamMember.role === "owner") {
        const successor = yield* findTeamOwnershipSuccessor({
          departingMemberId: ctx.memberId,
          teamId,
        });

        if (Option.isNone(successor)) {
          yield* tx.mutate.team.delete({ id: teamId });
          return;
        }

        yield* tx.mutate.teamMember.update({
          id: successor.value.id,
          role: "owner",
          updatedAt: now,
        });
      }

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        disabled: true,
        role: "member",
        updatedAt: now,
      });
    }),
  ),
  updateRole: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      role: Schema.Literal("member", "admin", "owner"),
    }),
    Effect.fn("teamMember.updateRole.client")(function* ({
      args: { teamSlug, memberId: updatedMemberId, role },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug,
        ctx,
        access: role === "owner" ? "owner" : "admin",
      });

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", updatedMemberId)
            .where("disabled", "=", false)
            .whereExists("member", (query) => query.where("deactivated", "=", false))
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (teamMember.memberId === ctx.memberId) {
        return yield* new NoActionsOnYourselfException({ message: "Cannot change your own role" });
      }
      if (teamMember.role === "owner" && role !== "owner") {
        return yield* new NotAllowedException({ message: "Cannot demote the team owner" });
      }

      const now = yield* Clock.currentTimeMillis;

      if (role === "owner") {
        const callerMember = yield* tx
          .run(
            isActiveTeamMemberBySession(ctx)(builder.teamMember)
              .where("teamId", "=", team.id)
              .one(),
          )
          .pipe(Effect.andThen(Option.fromNullable));

        yield* tx.mutate.teamMember.update({
          id: teamMember.id,
          role: "owner",
          updatedAt: now,
        });

        yield* tx.mutate.teamMember.update({
          id: callerMember.id,
          role: "admin",
          updatedAt: now,
        });

        return;
      }

      yield* tx.mutate.teamMember.update({
        id: teamMember.id,
        role,
        updatedAt: now,
      });
    }),
  ),
  setNotificationMode: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      notificationMode: TeamNotificationModeSchema,
    }),
    Effect.fn("teamMember.setNotificationMode.client")(function* ({
      args: { teamSlug, notificationMode },
      ctx,
    }) {
      yield* setNotificationMode({ teamSlug, notificationMode, ctx });
    }),
  ),
  setNotificationMute: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      preset: Schema.NullOr(TeamNotificationMutePresetSchema),
    }),
    Effect.fn("teamMember.setNotificationMute.client")(function* ({
      args: { teamSlug, preset },
      ctx,
    }) {
      yield* setNotificationMute({ teamSlug, preset, ctx });
    }),
  ),
  subscribe: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
    }),
    Effect.fn("teamMember.subscribe.client")(function* ({ args: { teamSlug }, ctx }) {
      yield* setNotificationMode({ teamSlug, notificationMode: "all", ctx });
    }),
  ),
  unsubscribe: defineEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
    }),
    Effect.fn("teamMember.unsubscribe.client")(function* ({ args: { teamSlug }, ctx }) {
      yield* setNotificationMode({ teamSlug, notificationMode: "relevant", ctx });
    }),
  ),
};
