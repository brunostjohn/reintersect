import type { DefaultContext } from "@reintersect/database/zero";
import { initialChatReadEntryId } from "@reintersect/database/circleChat";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, NotificationKeys, UlidSchema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  AlreadyExistsException,
  EveryoneCircleException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "#effect/errors";
import { isActiveTeamMemberBySession, teamHead } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";
import { logCircleTombstones } from "#mutations/circleChat/serverHooks";
import { advanceReadState, updateTeamMemberReadState } from "#mutations/circleState";
import { findLockedAccessibleTeamBySlug } from "#mutations/lockedEntities";
import { lockTeamMemberRow, lockTeamRow } from "#mutations/locking";
import {
  type NotificationMuteChoice,
  NotificationMuteChoiceSchema,
  resolveNotificationMute,
} from "#mutations/notificationMute";
import { markNotificationsReadByDeleteKey } from "#mutations/notifications";
import { findTeamOwnershipSuccessor } from "#mutations/teamOwnership";

interface AssertActiveOrganizationMemberOptions {
  memberId: string;
  orgId: string;
}

export const TeamNotificationModeSchema = Schema.Literal("all", "relevant");
export type TeamNotificationMode = typeof TeamNotificationModeSchema.Type;

interface SetNotificationModeOptions {
  ctx: DefaultContext;
  notificationMode: TeamNotificationMode;
  teamSlug: string;
}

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
    updatedAt: now,
  });
});

interface SetNotificationMuteOptions extends FindNotificationSettingsMemberOptions {
  choice: NotificationMuteChoice;
}

const setNotificationMute = Effect.fn("teamMember.setNotificationMute")(function* ({
  ctx,
  choice,
  teamSlug,
}: SetNotificationMuteOptions) {
  const tx = yield* TransactionService;
  const teamMember = yield* findNotificationSettingsMember({ ctx, teamSlug });
  const now = yield* Clock.currentTimeMillis;

  const notificationMute = yield* resolveNotificationMute({ choice, now });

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

      const head = teamHead(team);
      const readState = {
        lastSeenActivityId: head.latestActivityId,
        chatReadEntryId: initialChatReadEntryId({
          latestStreamEntryId: head.latestStreamEntryId,
          at: createdAt,
        }),
      };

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
            joinedAt: createdAt,
            updatedAt: createdAt,
          });
          yield* updateTeamMemberReadState({ id: member.id, ...readState });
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
        notificationMode: "all",
        chatNotificationMode: "conversations",
        joinedAt: createdAt,
      });
      yield* tx.mutate.teamMemberReadState.insert({ id, ...readState, updatedAt: createdAt });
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

      const head = teamHead(team);
      const readState = {
        lastSeenActivityId: head.latestActivityId,
        chatReadEntryId: initialChatReadEntryId({
          latestStreamEntryId: head.latestStreamEntryId,
          at: createdAt,
        }),
      };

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
              joinedAt: createdAt,
              updatedAt: createdAt,
            });
            yield* updateTeamMemberReadState({ id: existing.id, ...readState });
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
          notificationMode: "all",
          chatNotificationMode: "conversations",
          joinedAt: createdAt,
        });
        yield* tx.mutate.teamMemberReadState.insert({
          id: entry.id,
          ...readState,
          updatedAt: createdAt,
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
            .related("head")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const { latestActivityId } = teamHead(team);

      if (latestActivityId === null) return;

      yield* advanceReadState({
        teamMemberId: teamMember.id,
        lastSeenActivityId:
          throughActivityId > latestActivityId ? latestActivityId : throughActivityId,
      });
    }),
  ),
  markAllActivityRead: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
    }),
    Effect.fn("teamMember.markAllActivityRead.client")(function* ({ args: { teamId }, ctx }) {
      const tx = yield* TransactionService;

      const teamMemberQuery = isActiveTeamMemberBySession(ctx)(builder.teamMember)
        .where("teamId", "=", teamId)
        .one();
      const candidate = yield* tx.run(teamMemberQuery).pipe(Effect.andThen(Option.fromNullable));

      yield* lockTeamRow(teamId);
      yield* lockTeamMemberRow(candidate.id);

      const teamMember = yield* tx.run(teamMemberQuery).pipe(Effect.andThen(Option.fromNullable));
      const team = yield* tx
        .run(
          builder.team
            .where("id", "=", teamId)
            .whereExists("teamMembers", isActiveTeamMemberBySession(ctx))
            .related("head")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const { latestActivityId } = teamHead(team);

      const subscriptions = yield* tx.run(
        builder.teamMessageBoardPostSubscriber
          .where("teamMemberId", "=", teamMember.id)
          .where("hasUnreadActivity", "=", true),
      );
      const subscriptionUpdates = Array.map(subscriptions, (subscription) => ({
        id: subscription.id,
        hasUnreadActivity: false,
        lastSeenActivityId:
          latestActivityId === null
            ? subscription.lastSeenActivityId
            : maxActivityId(subscription.lastSeenActivityId, latestActivityId),
      }));

      if (subscriptionUpdates.length > 0) {
        yield* tx.mutate.teamMessageBoardPostSubscriber.updateMany(subscriptionUpdates);
      }

      if (latestActivityId !== null) {
        yield* advanceReadState({
          teamMemberId: teamMember.id,
          lastSeenActivityId: latestActivityId,
        });
      }

      return yield* markNotificationsReadByDeleteKey({
        ctx,
        deleteKey: NotificationKeys.team(teamId),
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
        pinPosition: null,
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

      if (team.joinPolicy === "everyone") {
        return yield* new EveryoneCircleException({
          message: "Everyone in the workspace stays in this circle",
        });
      }

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", teamId).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const now = yield* Clock.currentTimeMillis;

      if (team.visibility === "public") {
        yield* tx.mutate.teamMember.update({
          id: teamMember.id,
          joinedAt: null,
          pinPosition: null,
          updatedAt: now,
        });
        return;
      }

      if (teamMember.role === "owner") {
        const successor = yield* findTeamOwnershipSuccessor({
          departingMemberId: ctx.memberId,
          teamId,
        });

        if (Option.isNone(successor)) {
          yield* logCircleTombstones(teamId);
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
        pinPosition: null,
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
    Schema.Struct({ teamSlug: Schema.String }).pipe(Schema.extend(NotificationMuteChoiceSchema)),
    Effect.fn("teamMember.setNotificationMute.client")(function* ({
      args: { teamSlug, ...choice },
      ctx,
    }) {
      yield* setNotificationMute({ teamSlug, choice, ctx });
    }),
  ),
};
