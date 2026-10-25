import type { GithubMachineMemoriesParameters } from "./githubMachineMemories";
import type { BackfillOutcome, ProcessBackfillOptions } from "./types";
import { AgentMemory } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Record, Schema } from "effect";
import { refreshProfilesPromptly, scheduleMemoryFollowup } from "#memory/followups";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  botNameCounts,
  descriptionCounts,
  importCounts,
  pathCounts,
  recordMetrics,
} from "./githubMachineMemoriesMetrics";
import { readGithubEvidence } from "./githubMachineMemoriesSources";
import { githubSourceRow, memoryPath, retractedPath } from "./githubMachineMemoriesVerdicts";
import { workspaceFilter } from "./mediaDiscovery";
import { BackfillItemFailed } from "./types";

const MEMORY_PAGE_SIZE = 200;

const CheckpointSchema = Schema.Struct({
  after: Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null }),
  counts: Schema.optionalWith(Schema.Record({ key: Schema.String, value: Schema.Number }), {
    default: () => ({}),
  }),
});

interface ProcessGithubMachineMemoriesOptions extends Omit<ProcessBackfillOptions, "parameters"> {
  readonly parameters: GithubMachineMemoriesParameters;
}

interface RetractPageOptions {
  readonly organizationId: string;
  readonly memoryIds: ReadonlyArray<string>;
}

const retractPage = Effect.fn("backfills.githubMachineMemories.retract")(function* ({
  organizationId,
  memoryIds,
}: RetractPageOptions) {
  const agentMemory = yield* AgentMemory;
  const searchSync = yield* SearchSyncScheduler;

  const { retracted, touchedScopes } = yield* agentMemory.retractMemories({
    memoryIds,
    organizationId,
  });

  yield* scheduleMemoryFollowup(searchSync.scheduleMemoriesSync(retracted, { background: true }));
  yield* refreshProfilesPromptly(touchedScopes);

  return retracted.length;
});

const failRecord = (code: string) => () => Effect.fail(new BackfillItemFailed({ code }));

export const retractGithubMachineMemories = Effect.fn("backfills.githubMachineMemories.process")(
  function* (options: ProcessGithubMachineMemoriesOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("connectorResourceId", options.target.id);

    const checkpoint = yield* Schema.decodeUnknown(CheckpointSchema, {
      onExcessProperty: "error",
    })(options.checkpoint ?? {});
    const pullRequest = yield* db.connectorResource
      .findFirst({
        where: {
          AND: [{ id: options.target.id }, { organizationId: workspaceFilter(options.scope) }],
        },
        select: { organizationId: true, externalRef: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(pullRequest)) {
      return { status: "skipped", reason: "missing_or_out_of_scope" } satisfies BackfillOutcome;
    }

    const { organizationId, externalRef } = pullRequest.value;
    const memories = yield* db.agentMemory.findMany({
      where: {
        ...AGENT_MEMORY_CURRENT_WHERE,
        organizationId,
        createdAt: { lte: options.cutoff },
        id: checkpoint.after === null ? undefined : { gt: checkpoint.after },
        provenance: { some: { sourceKind: "connector", externalRef } },
      },
      select: {
        id: true,
        text: true,
        createdAt: true,
        provenance: {
          select: {
            sourceKind: true,
            externalRef: true,
            eventId: true,
            quote: true,
            authorMemberId: true,
          },
        },
      },
      orderBy: { id: "asc" },
      take: MEMORY_PAGE_SIZE,
    });
    const candidates = Array.filterMap(memories, (memory) =>
      Option.map(
        Option.all(
          Array.map(memory.provenance, (row) => githubSourceRow({ ...row, memoryId: memory.id })),
        ),
        (sources) => ({ id: memory.id, text: memory.text, createdAt: memory.createdAt, sources }),
      ),
    );
    const [needsGithub, memberAuthored] = Array.partition(candidates, (memory) =>
      Array.some(memory.sources, (source) => source.memberAuthored),
    );
    const evidence = yield* readGithubEvidence({ organizationId, memories: needsGithub }).pipe(
      Effect.catchTags({
        GithubBudgetReservedError: failRecord("github_budget_reserved"),
        GithubRateLimitedError: failRecord("github_rate_limited"),
      }),
      Effect.asSome,
      Effect.catchTag("GithubCredentialUnavailableError", () => Effect.succeedNone),
    );

    if (Option.isNone(evidence)) {
      return { status: "skipped", reason: "github_unavailable" } satisfies BackfillOutcome;
    }

    const { verdicts, pullRequests, ...requested } = evidence.value;
    const judged = Array.map(candidates, (memory) => ({
      id: memory.id,
      path: memoryPath({ memory, verdicts, pullRequests }),
    }));
    const retractable = Array.map(
      Array.filter(judged, (memory) => retractedPath(memory.path)),
      (memory) => memory.id,
    );
    const retracted = yield* Effect.if(
      options.parameters.dryRun || !Array.isNonEmptyReadonlyArray(retractable),
      {
        onTrue: () => Effect.succeed(0),
        onFalse: () => retractPage({ organizationId, memoryIds: retractable }),
      },
    );
    const memberShortCircuited = Array.dedupe(
      Array.flatMap(memberAuthored, (memory) =>
        Array.filterMap(memory.sources, (source) =>
          source.memberAuthored ? Option.some(source.key) : Option.none(),
        ),
      ),
    ).length;
    const counts = Record.union(
      checkpoint.counts,
      {
        scanned: memories.length,
        ineligible: memories.length - candidates.length,
        retractable: retractable.length,
        retracted,
        kept: memories.length - retractable.length,
        memberShortCircuited,
        ...requested,
        ...pathCounts(Array.map(judged, (memory) => memory.path)),
        ...importCounts(candidates, verdicts),
        ...descriptionCounts(candidates, verdicts),
        ...botNameCounts(verdicts),
      },
      (left, right) => left + right,
    );
    const last = Array.last(memories);

    if (memories.length === MEMORY_PAGE_SIZE && Option.isSome(last)) {
      return {
        status: "pending",
        checkpoint: { after: last.value.id, counts },
      } satisfies BackfillOutcome;
    }

    const metrics = recordMetrics({
      ...counts,
      cachedPullRequest: Number(
        (counts.pullRequestsListed ?? 0) === 0 && (counts.pullRequestsCached ?? 0) > 0,
      ),
    });

    yield* Effect.logInfo("Checked a pull request's machine-written memories", {
      connectorResourceId: options.target.id,
      dryRun: options.parameters.dryRun,
      organizationId,
      ...metrics,
    });

    return { status: "succeeded", metrics } satisfies BackfillOutcome;
  },
);
