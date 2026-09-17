import type {
  MemoryDedupFact,
  MemoryDedupGroup,
  MemoryExistingMemorySource,
  MemoryScope,
  MemoryScopeHandle,
} from "@reintersect/agent-memory";
import type { RenderedMemoryEntry } from "#memory/types";
import { Array, HashMap, Match, Option, pipe } from "effect";

const MEMORY_DEDUP_FACT_LIMIT = 12;

const DEDUP_FACT_MAX_CHARS = 500;
const DEDUP_FACT_KIND = "knowledge";
const EXISTING_MEMORY_LIMIT = 40;

export interface MemoryHandleMaps {
  readonly circleHandles: HashMap.HashMap<string, string>;
  readonly memberHandles: HashMap.HashMap<string, string>;
  readonly repositoryHandles: HashMap.HashMap<string, string>;
}

const scopeHandle = (
  { circleHandles, memberHandles, repositoryHandles }: MemoryHandleMaps,
  scope: MemoryScope,
): Option.Option<MemoryScopeHandle> =>
  Match.value(scope).pipe(
    Match.discriminatorsExhaustive("kind")({
      member: ({ memberId }) =>
        Option.map(HashMap.get(memberHandles, memberId), (memberHandle) => ({
          kind: "member" as const,
          memberHandle,
        })),
      circle: ({ teamId }) =>
        Option.map(HashMap.get(circleHandles, teamId), (circleHandle) => ({
          kind: "circle" as const,
          circleHandle,
        })),
      repository: ({ repositoryId }) =>
        Option.map(HashMap.get(repositoryHandles, repositoryId), (repositoryHandle) => ({
          kind: "repository" as const,
          repositoryHandle,
        })),
      workspace: () => Option.some({ kind: "workspace" as const }),
    }),
  );

export const memoryDedupFacts = (
  entries: ReadonlyArray<Pick<RenderedMemoryEntry, "context" | "role" | "text">>,
  scopes: ReadonlyArray<MemoryScope>,
) =>
  pipe(
    entries,
    Array.filter((entry) => entry.role === "person" && !entry.context),
    Array.reverse,
    Array.flatMap((entry) =>
      scopes.map(
        (scope): MemoryDedupFact => ({
          kind: DEDUP_FACT_KIND,
          scope,
          text: entry.text.slice(0, DEDUP_FACT_MAX_CHARS),
        }),
      ),
    ),
    Array.take(MEMORY_DEDUP_FACT_LIMIT),
  );

export const existingMemorySources = (
  groups: ReadonlyArray<MemoryDedupGroup>,
  handles: MemoryHandleMaps,
) => {
  const resolved = pipe(
    groups,
    Array.flatMap(({ candidates }) => candidates),
    Array.dedupeWith((left, right) => left.id === right.id),
    Array.filterMap((candidate) =>
      pipe(
        scopeHandle(handles, candidate.scope),
        Option.map((scope) => ({ candidate, scope })),
      ),
    ),
    Array.take(EXISTING_MEMORY_LIMIT),
    Array.map(({ candidate, scope }, index) => ({
      memoryId: candidate.id,
      memory: {
        handle: `e${index + 1}`,
        text: candidate.text,
        kind: candidate.kind,
        scope,
        status: candidate.status,
        recordedOn: candidate.createdAt.toISOString(),
      } satisfies MemoryExistingMemorySource,
    })),
  );

  return {
    existingMemories: resolved.map(({ memory }) => memory),
    memoryIds: resolved.map(({ memory, memoryId }) => ({ handle: memory.handle, memoryId })),
  };
};
