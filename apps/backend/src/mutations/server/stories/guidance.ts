import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { gateColumns } from "@reintersect/zero/helpers";
import {
  StoryAddGuidanceArgsSchema,
  StoryEditGuidanceArgsSchema,
  storyClientMutators,
} from "@reintersect/zero/mutations";
import { Effect, Match, Option } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { recordStoryLabels } from "#mutations/server/stories/labels";
import { defineServerEffectMutator } from "#zero/effect/server";

export const storyGuidanceServerMutators = {
  addGuidance: defineServerEffectMutator(
    StoryAddGuidanceArgsSchema,
    Effect.fn("stories.addGuidance.server")(function* ({
      args: { id, storyId, gate, text, createdAt, ...restArgs },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      yield* storyClientMutators.addGuidance.effect({
        args: { id, storyId, gate, text, createdAt: yield* clampCreatedAt(createdAt), ...restArgs },
        ctx,
      });
      yield* recordStoryLabels({
        ctx,
        storyId,
        steer: {
          kind: "guidanceEdit",
          gateKey: gateColumns(gate).gateKey,
          afterText: text,
          outcome: "add",
          guidanceIds: [id],
        },
      });
      yield* defer(
        analytics
          .sessionFromCtx(ctx)
          .capture("story_guidance_edited", { story_id: storyId, action: "add" }),
      );
    }),
  ),
  editGuidance: defineServerEffectMutator(
    StoryEditGuidanceArgsSchema,
    Effect.fn("stories.editGuidance.server")(function* ({ args: { guidanceId, change }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const before = yield* tx
        .run(
          builder.storyGuidance
            .where("id", "=", guidanceId)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));
      const { changed } = yield* storyClientMutators.editGuidance.effect({
        args: { guidanceId, change },
        ctx,
      });
      const guidance = yield* before;

      yield* recordStoryLabels({
        ctx,
        storyId: guidance.storyId,
        steer: {
          kind: "guidanceEdit",
          gateKey: guidance.gateKey,
          beforeText: guidance.text,
          afterText: Match.value(change).pipe(
            Match.tag("edit", ({ text }) => text),
            Match.tag("retire", () => undefined),
            Match.exhaustive,
          ),
          outcome: change._tag,
          guidanceIds: [guidanceId],
        },
      }).pipe(Effect.when(() => changed));
      yield* analytics
        .sessionFromCtx(ctx)
        .capture("story_guidance_edited", { story_id: guidance.storyId, action: change._tag })
        .pipe(
          defer,
          Effect.when(() => changed),
        );
    }),
  ),
};
