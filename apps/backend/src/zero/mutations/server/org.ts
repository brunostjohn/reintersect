import { orgClientMutators } from "../client";
import { defineServerEffectMutator } from "../effect/server";
import { type } from "arktype";
import { Effect } from "effect";
import { PosthogService } from "@/services";

export const orgServerMutators = {
  removeMember: defineServerEffectMutator(
    type({
      memberId: "string",
    }),
    Effect.fn("org.removeMember.server")(function* ({ args: { memberId }, ctx }) {
      const posthog = yield* PosthogService;

      yield* orgClientMutators.removeMember.effect({
        args: { memberId },
        ctx,
      });

      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "member_deleted",
        properties: {
          deletedMemberId: memberId,
        },
        groups: {
          company: ctx.orgId,
        },
      });
    })
  ),
  setMemberRole: defineServerEffectMutator(
    type({
      memberId: "string",
      role: "string",
    }),
    Effect.fn("org.setMemberRole.server")(function* ({ args: { memberId, role }, ctx }) {
      const posthog = yield* PosthogService;

      yield* orgClientMutators.setMemberRole.effect({ args: { memberId, role }, ctx });

      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "member_role_updated",
        properties: { memberId, role },
        groups: {
          company: ctx.orgId,
        },
      });
    })
  ),
};
