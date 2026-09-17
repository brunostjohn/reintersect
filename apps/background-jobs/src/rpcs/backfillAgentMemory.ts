import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { MemorySchedulerLive } from "#memory/scheduler";
import { MemoryScheduling } from "#memory/scheduling";
import { makeRpc } from "#retoolRpc/make";

const BackfillSchedulingLive = MemorySchedulerLive.pipe(Layer.provide(BackgroundJobs.Default));

export const BackfillAgentMemoryRpc = makeRpc({
  name: "BackfillAgentMemory",
  payload: Schema.Struct({
    organizationId: Schema.propertySignature(Schema.String).annotations({
      title: "organizationId",
      description: "The workspace to backfill agent memory for",
    }),
    includePosts: Schema.propertySignature(Schema.Boolean).annotations({
      title: "includePosts",
      description: "Whether circle conversations run too, which also needs the extraction flag",
    }),
    dryRun: Schema.propertySignature(Schema.Boolean).annotations({
      title: "dryRun",
      description: "Whether to report the counts without queueing any work",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("backfillAgentMemory")(function* ({ dryRun, includePosts, organizationId }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ dryRun, includePosts, organizationId });

    const organization = yield* db.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true },
    });

    if (!organization) {
      return { success: false, message: "No workspace found for this id.", counts: null };
    }

    const counts = {
      conversations: yield* db.memberAgentConversation.count({
        where: { organizationId, deletedAt: null, messageCount: { gt: 1 } },
      }),
      decisions: yield* db.teamMessageBoardPost.count({
        where: { team: { orgId: organizationId }, currentDecisionId: { not: null } },
      }),
      posts: yield* db.teamMessageBoardPost.count({ where: { team: { orgId: organizationId } } }),
    };

    if (dryRun) {
      return { success: true, message: "Dry run, nothing was queued.", counts, runId: null };
    }

    const runId = createId();

    yield* MemoryScheduling.pipe(
      Effect.flatMap((memoryScheduling) =>
        memoryScheduling.scheduleBackfill({ includePosts, organizationId, runId }),
      ),
      Effect.provide(BackfillSchedulingLive),
    );

    return {
      success: true,
      message: `Queued the agent memory backfill for ${organization.name}.`,
      counts,
      runId,
    };
  }),
});
