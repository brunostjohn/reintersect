import type { NarrowMemoryFrom } from "@reintersect/agent-memory";
import type { Cause } from "effect";
import type { NarrowPageOptions, NarrowPageState, NarrowSourceMemoriesInput } from "./types.ts";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Record } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { refreshProfilesPromptly } from "#memory/followups";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  NARROW_SOURCE_MEMORIES_JOB,
  SOURCE_MEMORY_NARROWING_JOB_OPTIONS,
  SOURCE_MEMORY_NARROWING_PAGE_SIZE,
  SOURCE_MEMORY_NARROWING_PAGES_PER_RUN,
} from "./contract.ts";
import { decideNarrowing } from "./decide.ts";
import { sourceMemoriesPage } from "./page.ts";
import { loadSourceReaderFacts } from "./readers.ts";
import { NarrowingDecision } from "./types.ts";

const narrowPage = Effect.fn("memory.sourceNarrowing.narrowPage")(function* ({
  organizationId,
  source,
  id,
  activeMemberCount,
  state,
}: NarrowPageOptions) {
  const agentMemory = yield* AgentMemory;
  const schedule = yield* BackgroundJobs;
  const searchSync = yield* SearchSyncScheduler;

  const memories = yield* sourceMemoriesPage({ organizationId, source, id, after: state.after });
  const facts = yield* loadSourceReaderFacts({ organizationId, memories, activeMemberCount });
  const decided = Array.map(memories, (memory) => ({
    memory,
    decision: decideNarrowing({ memory, facts }),
  }));
  const narrowings = Array.filterMap(decided, ({ memory, decision }) =>
    NarrowingDecision.$is("Narrow")(decision)
      ? Option.some({
          teamId: decision.scope.teamId,
          memoryId: memory.id,
          scopeKey: memory.scopeKey,
        })
      : Option.none(),
  );
  const outcomes = yield* Effect.forEach(
    Record.toEntries(Array.groupBy(narrowings, ({ teamId }) => teamId)),
    ([teamId, rows]) =>
      agentMemory.narrowScopes({
        organizationId,
        scope: { kind: "circle", organizationId, teamId },
        memories: Array.map(
          rows,
          ({ memoryId, scopeKey }): NarrowMemoryFrom => ({ memoryId, scopeKey }),
        ),
      }),
  );
  const narrowed = Array.flatMap(outcomes, (outcome) => outcome.narrowed);
  const retired = Array.dedupe([
    ...Array.filterMap(decided, ({ memory, decision }) =>
      NarrowingDecision.$is("Retire")(decision) ? Option.some(memory.id) : Option.none(),
    ),
    ...Array.flatMap(outcomes, ({ duplicates }) => duplicates),
  ]);

  yield* schedule("retract-memories", {
    payload: { organizationId, memoryIds: retired },
    ...SOURCE_MEMORY_NARROWING_JOB_OPTIONS,
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(retired)));
  yield* Effect.forEach(narrowed, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
    concurrency: 4,
    discard: true,
  });
  yield* refreshProfilesPromptly(Array.flatMap(outcomes, ({ touchedScopes }) => touchedScopes));

  return {
    after: Option.orElse(
      Option.map(Array.last(memories), (memory) => memory.id),
      () => state.after,
    ),
    pages: state.pages + 1,
    done: memories.length < SOURCE_MEMORY_NARROWING_PAGE_SIZE,
    narrowed: state.narrowed + narrowed.length,
    retired: state.retired + retired.length,
  } satisfies NarrowPageState;
});

export const narrowSourceMemoryPages = Effect.fn("memory.sourceNarrowing.pages")(function* ({
  organizationId,
  source,
  id,
  after,
}: NarrowSourceMemoriesInput) {
  const db = yield* PrismaService;

  const activeMemberCount = yield* db.member.count({
    where: { organizationId, deactivated: false },
  });
  const start: NarrowPageState = {
    after: Option.fromNullable(after),
    pages: 0,
    done: false,
    narrowed: 0,
    retired: 0,
  };

  const finished = yield* Effect.iterate(start, {
    while: ({ done, pages }) => !done && pages < SOURCE_MEMORY_NARROWING_PAGES_PER_RUN,
    body: (state) => narrowPage({ organizationId, source, id, activeMemberCount, state }),
  });

  yield* Effect.annotateCurrentSpan({
    "memory.narrow.source": source,
    "memory.narrow.pages": finished.pages,
    "memory.narrow.narrowed": finished.narrowed,
    "memory.narrow.retired": finished.retired,
    "memory.narrow.continued": !finished.done,
  });

  return finished;
});

export const narrowSourceMemories = Effect.fn("memory.sourceNarrowing.run")(function* (
  input: NarrowSourceMemoriesInput,
) {
  const schedule = yield* BackgroundJobs;

  const finished = yield* narrowSourceMemoryPages(input);

  yield* Option.match(
    Option.filter(finished.after, () => !finished.done),
    {
      onNone: () => Effect.void,
      onSome: (cursor) =>
        schedule(NARROW_SOURCE_MEMORIES_JOB, {
          payload: {
            organizationId: input.organizationId,
            source: input.source,
            id: input.id,
            after: cursor,
          },
          ...SOURCE_MEMORY_NARROWING_JOB_OPTIONS,
        }),
    },
  );
});

export const logNarrowingFailure = (
  { organizationId, source }: NarrowSourceMemoriesInput,
  cause: Cause.Cause<unknown>,
) =>
  Effect.logError("Couldn't narrow memories after their source became more private", {
    organizationId,
    source,
    cause,
  });
