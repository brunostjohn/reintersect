import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { StoryRequestBriefArgsSchema } from "#mutations/stories/schemas";

export const storyBriefClientMutators = {
  requestBrief: defineEffectMutator(
    StoryRequestBriefArgsSchema,
    Effect.fn("stories.requestBrief.client")(function* ({ ctx }) {
      const tx = yield* TransactionService;

      const brief = yield* tx.run(
        builder.memberStoryBrief
          .where("memberId", "=", ctx.memberId)
          .where("organizationId", "=", ctx.orgId)
          .one(),
      );

      return { requested: brief === undefined };
    }),
  ),
};
