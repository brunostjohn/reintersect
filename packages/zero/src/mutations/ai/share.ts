import type { WithMemberId, WithOrgId } from "#helpers/types";
import type { AutoShareChoice } from "./schemas.ts";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NoActionsOnYourselfException, NotAllowedException } from "#effect/errors";
import {
  accessibleAgentConversationById,
  hasAccessToTeam,
  isUnconnectedCircle,
  publicWorkspaceCircle,
} from "#helpers/index";
import { ownedConversationGuard } from "./helpers.ts";

const DEFAULT_SHARE_PERMISSION = "readWrite" as const;

interface WorkspaceAutoShareOptions {
  readonly conversationId: string;
  readonly choice: AutoShareChoice | undefined;
  readonly ctx: WithMemberId & WithOrgId;
  readonly now: number;
}

export const applyWorkspaceAutoShare = Effect.fn("ai.applyWorkspaceAutoShare")(function* ({
  conversationId,
  choice,
  ctx,
  now,
}: WorkspaceAutoShareOptions) {
  const tx = yield* TransactionService;

  if (choice === undefined) return Option.none();

  const circle = yield* tx
    .run(
      publicWorkspaceCircle(builder.team)
        .where("orgId", "=", ctx.orgId)
        .whereExists("agentChatAutoShareOrgs", (org) => org.where("id", "=", ctx.orgId))
        .one(),
    )
    .pipe(Effect.map((row) => Option.fromNullable(row).pipe(Option.filter(isUnconnectedCircle))));

  yield* Option.match(circle, {
    onNone: () => Effect.void,
    onSome: ({ id: teamId }) =>
      Match.value(choice).pipe(
        Match.tag("share", ({ shareId }) =>
          tx.mutate.sharedCircleToMemberAgentConversation.insert({
            id: shareId,
            teamId,
            conversationId,
            permission: DEFAULT_SHARE_PERMISSION,
            grantedById: ctx.memberId,
            createdAt: now,
            updatedAt: now,
          }),
        ),
        Match.tag("keepPrivate", () => Effect.void),
        Match.exhaustive,
      ),
  });

  return Option.map(circle, ({ id }) => ({ circleId: id, shared: choice._tag === "share" }));
});

export const aiShareClientMutators = {
  addMemberShare: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      conversationId: Cuid2Schema,
      memberId: Schema.String,
    }),
    Effect.fn("ai.addMemberShare.client")(function* ({
      args: { id, conversationId, memberId: granteeMemberId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* ownedConversationGuard({ conversationId, memberId });

      if (granteeMemberId === memberId) {
        return yield* new NoActionsOnYourselfException({
          message: "You already have access to this conversation.",
        });
      }

      yield* tx
        .run(
          builder.member
            .where("id", "=", granteeMemberId)
            .where("organizationId", "=", orgId)
            .where("deactivated", "=", false)
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(
            () =>
              new NotAllowedException({
                message: "This member is not part of this workspace.",
              }),
          ),
        );

      const existing = yield* tx.run(
        builder.sharedMemberToMemberAgentConversation
          .where("conversationId", "=", conversationId)
          .where("memberId", "=", granteeMemberId)
          .one(),
      );

      if (existing) return;

      yield* tx.mutate.sharedMemberToMemberAgentConversation.insert({
        id,
        memberId: granteeMemberId,
        conversationId,
        permission: DEFAULT_SHARE_PERMISSION,
        grantedById: memberId,
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),
  addCircleShare: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      conversationId: Cuid2Schema,
      teamId: Schema.String,
    }),
    Effect.fn("ai.addCircleShare.client")(function* ({
      args: { id, conversationId, teamId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* ownedConversationGuard({ conversationId, memberId });

      yield* tx
        .run(hasAccessToTeam({ memberId }, teamId)(builder.team).where("orgId", "=", orgId).one())
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(
            () =>
              new NotAllowedException({
                message: "You can only share with circles you belong to in this workspace.",
              }),
          ),
        );

      const existing = yield* tx.run(
        builder.sharedCircleToMemberAgentConversation
          .where("conversationId", "=", conversationId)
          .where("teamId", "=", teamId)
          .one(),
      );

      if (existing) return;

      yield* tx.mutate.sharedCircleToMemberAgentConversation.insert({
        id,
        teamId,
        conversationId,
        permission: DEFAULT_SHARE_PERMISSION,
        grantedById: memberId,
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),
  removeMemberShare: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      memberId: Schema.String,
    }),
    Effect.fn("ai.removeMemberShare.client")(function* ({
      args: { conversationId, memberId: granteeMemberId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* ownedConversationGuard({ conversationId, memberId });

      const grant = yield* tx
        .run(
          builder.sharedMemberToMemberAgentConversation
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", granteeMemberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(grant, ({ id }) =>
        tx.mutate.sharedMemberToMemberAgentConversation.delete({ id }),
      );
    }),
  ),
  removeCircleShare: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      teamId: Schema.String,
    }),
    Effect.fn("ai.removeCircleShare.client")(function* ({
      args: { conversationId, teamId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* ownedConversationGuard({ conversationId, memberId });

      const grant = yield* tx
        .run(
          builder.sharedCircleToMemberAgentConversation
            .where("conversationId", "=", conversationId)
            .where("teamId", "=", teamId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(grant, ({ id }) =>
        tx.mutate.sharedCircleToMemberAgentConversation.delete({ id }),
      );
    }),
  ),
  leaveSharedConversation: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
    }),
    Effect.fn("ai.leaveSharedConversation.client")(function* ({
      args: { conversationId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const conversation = yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (conversation.memberId === memberId) {
        return yield* new NotAllowedException({
          message: "The owner can't leave their own conversation.",
        });
      }

      const grant = yield* tx
        .run(
          builder.sharedMemberToMemberAgentConversation
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(grant, ({ id }) =>
        tx.mutate.sharedMemberToMemberAgentConversation.delete({ id }),
      );

      const participant = yield* tx
        .run(
          builder.memberAgentConversationParticipant
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(participant, ({ id }) =>
        tx.mutate.memberAgentConversationParticipant.delete({ id }),
      );
    }),
  ),
};
