import { PrismaService } from "@reintersect/database";
import { Clock, Effect } from "effect";
import { SweepExpiredCodingSandboxesDefinition } from "#jobDefinitions/sweepExpiredCodingSandboxes";
import { implementJob } from "#lib/jobs/index";
import { CODING_SANDBOX_IMAGE } from "#services/codingSandboxImage";
import { teardownCodingSandbox } from "#services/codingSandboxTeardown";

const SWEEP_BATCH_SIZE = 50;

export const SweepExpiredCodingSandboxes = implementJob(SweepExpiredCodingSandboxesDefinition, {
  run: Effect.fn("jobs.sweepExpiredCodingSandboxes")(function* () {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const image = yield* CODING_SANDBOX_IMAGE;
    const due = yield* db.memberAgentConversationCodingSandbox.findMany({
      where: {
        state: { not: "Expired" },
        OR: [
          { expiresAt: { lt: now } },
          { conversation: { deletedAt: { not: null } } },
          { imageRef: { not: image }, state: { in: ["Stopped", "Stopping"] } },
        ],
      },
      select: { conversationId: true },
      orderBy: { expiresAt: "asc" },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      due,
      ({ conversationId }) =>
        teardownCodingSandbox(conversationId).pipe(
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Failed to tear down an expired coding sandbox", cause).pipe(
              Effect.annotateLogs({ conversationId }),
            ),
          ),
          Effect.ignore,
        ),
      { concurrency: 2, discard: true },
    );
  }),
});
