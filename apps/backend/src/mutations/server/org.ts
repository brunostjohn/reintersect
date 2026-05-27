import { PrismaService } from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService, RedisClientService, Stripe } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { orgClientMutators } from "@/mutations/client/org";
import { builder } from "@/zero/builder";
import { NoActionsOnYourselfException } from "@/zero/effect/errors";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { hasName } from "@/zero/helpers";

export const orgServerMutators = {
  removeMember: defineServerEffectMutator(
    Schema.Struct({
      memberId: Schema.String,
    }),
    Effect.fn("org.removeMember.server")(function* ({
      args: { memberId: removedMemberId },
      ctx: { memberId, orgId, ...restCtx },
    }) {
      const analytics = yield* AnalyticsService;
      const tx = yield* TransactionService;
      const stripe = yield* Stripe;
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;
      const session = analytics.sessionFromCtx({ memberId, orgId, ...restCtx });

      if (removedMemberId === memberId) {
        return yield* Effect.fail(
          new NoActionsOnYourselfException({ message: "Cannot remove yourself" }),
        );
      }

      yield* tx
        .run(
          builder.organization
            .where("id", "=", orgId)
            .whereExists("members", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
                .whereExists("user", hasName)
                .where("id", "!=", removedMemberId),
            )
            .whereExists("members", (q) =>
              q
                .where("id", "=", removedMemberId)
                .where("deactivated", "=", false)
                .whereExists("user", hasName),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const subscription = yield* tx
        .run(
          builder.subscription
            .where(({ and, cmp }) =>
              and(cmp("referenceId", "=", orgId), cmp("status", "IN", ["active", "past_due"])),
            )
            .orderBy("createdAt", "desc")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const subId = yield* Option.fromNullable(subscription.stripeSubscriptionId);

      yield* orgClientMutators.removeMember.effect({
        args: { memberId: removedMemberId },
        ctx: { memberId, orgId, ...restCtx },
      });

      yield* redis.delete(`reintersect::{meilisearchTokens}::${memberId}`);

      const {
        items: {
          data: [subItem],
        },
      } = yield* stripe.subscriptions.retrieve(subId);

      const membersCount = yield* db.member.count({
        where: {
          organizationId: orgId,
          deactivated: false,
        },
      });

      yield* stripe.subscriptionItems.update(subItem.id, {
        quantity: membersCount,
      });

      yield* defer(
        session.capture("workspace_member_removed", {
          target_member_id: removedMemberId,
        }),
      );
    }),
  ),
  setMemberRole: defineServerEffectMutator(
    Schema.Struct({
      memberId: Schema.String,
      role: Schema.String,
    }),
    Effect.fn("org.setMemberRole.server")(function* ({ args: { memberId, role }, ctx }) {
      const analytics = yield* AnalyticsService;
      const session = analytics.sessionFromCtx(ctx);

      yield* orgClientMutators.setMemberRole.effect({ args: { memberId, role }, ctx });

      yield* defer(
        session.capture("workspace_member_role_updated", {
          role,
          target_member_id: memberId,
        }),
      );
    }),
  ),
};
