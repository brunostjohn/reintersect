import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { teardownCodingSandbox } from "#services/codingSandboxTeardown";

const SWEEP_BATCH_SIZE = 50;

export const SweepExpiredCodingSandboxes = createJob({
  id: "sweep-expired-coding-sandboxes",
  payload: Schema.Struct({}),
  run: Effect.fn("jobs.sweepExpiredCodingSandboxes")(function* () {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const due = yield* db.memberAgentConversationCodingSandbox.findMany({
      where: {
        state: { not: "Expired" },
        OR: [{ expiresAt: { lt: now } }, { conversation: { deletedAt: { not: null } } }],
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
