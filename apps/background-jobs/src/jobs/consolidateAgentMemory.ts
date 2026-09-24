import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { scanKeyset } from "#lib/jobs/keysetScan";
import { consolidateOrganization } from "#memory/consolidation/run";
import { logMemoryOff, memoryEnabled } from "#memory/flag";

const CONSOLIDATION_PAGE_SIZE = 500;

interface ConsolidateWorkspaceOptions {
  readonly now: Date;
  readonly organizationId: string;
}

const consolidateWorkspace = Effect.fn("jobs.consolidateAgentMemory.organization")(
  function* ({ now, organizationId }: ConsolidateWorkspaceOptions) {
    const enabled = yield* memoryEnabled({ organizationId });

    if (!enabled) {
      return yield* logMemoryOff({ job: "consolidate-agent-memory", organizationId });
    }

    yield* consolidateOrganization({ now, organizationId });
  },
  (effect, { organizationId }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Skipped a workspace during the nightly memory consolidation", {
          cause,
          organizationId,
        }),
      ),
    ),
);

const ConsolidateAgentMemoryPayload = Schema.Struct({
  organizationId: Schema.optional(Schema.String),
});

type ConsolidateAgentMemoryPayload = typeof ConsolidateAgentMemoryPayload.Type;

export const consolidateAgentMemory = Effect.fn("ConsolidateAgentMemoryJob.run")(function* ({
  organizationId: workspaceId,
}: ConsolidateAgentMemoryPayload) {
  const now = new Date(yield* Clock.currentTimeMillis);

  if (workspaceId !== undefined) {
    return yield* consolidateWorkspace({ now, organizationId: workspaceId });
  }

  const db = yield* PrismaService;
  const organizations = yield* scanKeyset({
    cursorOf: ({ organizationId }) => organizationId,
    pageSize: CONSOLIDATION_PAGE_SIZE,
    loadPage: (after: string | null) =>
      db.agentMemory.findMany({
        distinct: ["organizationId"],
        orderBy: { organizationId: "asc" },
        select: { organizationId: true },
        take: CONSOLIDATION_PAGE_SIZE,
        where: after === null ? {} : { organizationId: { gt: after } },
      }),
  });

  yield* Effect.logWarning("The nightly memory consolidation read more than one workspace page", {
    organizations: organizations.rows.length,
    pages: organizations.pages,
  }).pipe(Effect.when(() => organizations.pages > 1));
  yield* Effect.forEach(
    organizations.rows,
    ({ organizationId }) => consolidateWorkspace({ now, organizationId }),
    { discard: true },
  );
});

export const ConsolidateAgentMemory = createJob({
  id: "consolidate-agent-memory",
  payload: ConsolidateAgentMemoryPayload,
  run: consolidateAgentMemory,
  concurrency: 1,
});
