import type {
  MemoryDedupCandidate,
  MemoryDedupFact,
  MemoryDedupGroup,
  MemoryExistingMemorySource,
  MemoryScope,
  MemoryScopeHandle,
} from "@reintersect/agent-memory";
import type { RenderedMemoryEntry } from "#memory/types";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";

const MEMORY_DEDUP_FACT_LIMIT = 12;

const DEDUP_FACT_MAX_CHARS = 500;
const DEDUP_FACT_KIND = "knowledge";
const EXISTING_MEMORY_LIMIT = 40;
const SUBJECT_ROLE_MEMORY_SHARE = 12;

export interface MemoryHandleMaps {
  readonly circleHandles: HashMap.HashMap<string, string>;
  readonly memberHandles: HashMap.HashMap<string, string>;
  readonly repositoryHandles: HashMap.HashMap<string, string>;
  readonly pairHandles?: HashMap.HashMap<string, string>;
}

const scopeHandle = (
  { circleHandles, memberHandles, repositoryHandles, pairHandles }: MemoryHandleMaps,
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
      pair: (pairScope) =>
        Option.map(
          Option.flatMap(Option.fromNullable(pairHandles), (handles) =>
            HashMap.get(handles, scopeKey(pairScope)),
          ),
          (circleHandle) => ({ kind: "circle" as const, circleHandle }),
        ),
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

export interface SubjectRoleFactOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

export const subjectRoleFactCandidates = Effect.fn("memory.subjectRoleFacts")(function* ({
  memberIds,
  organizationId,
  scopes,
}: SubjectRoleFactOptions) {
  const agentMemory = yield* AgentMemory;

  const shared = Array.some(scopes, ({ kind }) => kind === "circle" || kind === "workspace");

  if (!shared || Array.isEmptyReadonlyArray(memberIds)) {
    return Array.empty<MemoryDedupCandidate>();
  }

  return yield* agentMemory.findSubjectRoleFacts({
    limit: SUBJECT_ROLE_MEMORY_SHARE,
    memberIds,
    organizationId,
  });
});

const renderable = (handles: MemoryHandleMaps, candidates: ReadonlyArray<MemoryDedupCandidate>) =>
  pipe(
    candidates,
    Array.dedupeWith((left, right) => left.id === right.id),
    Array.filterMap((candidate) =>
      pipe(
        scopeHandle(handles, candidate.scope),
        Option.map((scope) => ({ candidate, scope })),
      ),
    ),
  );

export const existingMemorySources = (
  groups: ReadonlyArray<MemoryDedupGroup>,
  handles: MemoryHandleMaps,
  subjectRoleFacts: ReadonlyArray<MemoryDedupCandidate> = [],
) => {
  const dedup = renderable(
    handles,
    Array.flatMap(groups, ({ candidates }) => candidates),
  );
  const roles = Array.filter(
    renderable(handles, subjectRoleFacts),
    ({ candidate }) => !Array.some(dedup, (entry) => entry.candidate.id === candidate.id),
  );
  const roleShare = Math.min(roles.length, SUBJECT_ROLE_MEMORY_SHARE);
  const dedupTaken = Array.take(dedup, EXISTING_MEMORY_LIMIT - roleShare);
  const resolved = pipe(
    [...dedupTaken, ...Array.take(roles, EXISTING_MEMORY_LIMIT - dedupTaken.length)],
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
