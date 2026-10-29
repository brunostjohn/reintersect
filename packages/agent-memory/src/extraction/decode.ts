import type { MemoryWrite } from "#schema/operations";
import type { MemorySalience } from "#schema/salience";
import type { MemoryScopeKind } from "#schema/scope";
import type {
  MemoryExtractionIdentities,
  MemoryExtractionSource,
  MemorySourceMode,
} from "#source/types";
import type { MemoryBatchCandidate } from "./batch";
import type { MemoryValidationIssue } from "./invariants";
import type { MemoryResolutionContext } from "./resolve";
import type { MemoryExtractionWire, MemoryWire } from "./schemas";
import type { DecodedMemoryExtraction, MemoryExtractionHandleRegistry } from "./types";
import { Array, Option, pipe } from "effect";
import { DUE_MEMORY_KINDS, EXPIRING_MEMORY_KINDS } from "#schema/kind";
import { memoryContentHash, normalizeMemoryText } from "#store/contentHash";
import { EXTRACTION_PROMPT_VERSION } from "#versions";
import { memoryBatchIssues } from "./batch";
import { decodeMemoryClarifications } from "./clarifications";
import { resolveMemoryGraph } from "./entities";
import { scopeHandleKey } from "./handles";
import {
  attributionIssues,
  dropsMemory,
  dueOnIssues,
  endsSubjectRoleStanding,
  isRepairableIssue,
  kindScopeIssues,
  memoryTagSurvives,
  memoryValidationIssue,
  supersedeIssues,
  tagIssues,
  textIssues,
  toolEvidenceIssues,
  validUntilIssues,
} from "./invariants";
import { remapPrivateSourceMemory } from "./privateSource";
import {
  createMemoryResolutionContext,
  resolveAboutMember,
  resolveMemoryEvidence,
  resolveMemoryScope,
} from "./resolve";
import { capCoreSalience, resolveSalience } from "./salience";
import { resolveSupersedeTarget } from "./supersede";

const newestObservedAt = (provenance: MemoryWrite["provenance"], fallback: Date) =>
  pipe(
    provenance,
    Array.map(({ observedAt }) => observedAt.getTime()),
    Array.match({
      onEmpty: () => fallback,
      onNonEmpty: (times) => new Date(Math.max(...times)),
    }),
  );

interface MemoryCandidate {
  readonly index: number;
  readonly scopeKey: string;
  readonly scopeKind: MemoryScopeKind;
  readonly contentHash: string;
  readonly write: MemoryWrite;
  readonly supersedesId: string | null;
}

interface DecodedMemoryItem {
  readonly candidate: MemoryCandidate | null;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

interface DecodeMemoryItemOptions {
  readonly context: MemoryResolutionContext;
  readonly item: MemoryWire;
  readonly index: number;
  readonly mode: MemorySourceMode;
  readonly now: Date;
  readonly alreadyClaimed: boolean;
}

const expiryOf = (item: MemoryWire, endedStanding: boolean) =>
  endedStanding || item.validUntil === null || !Array.contains(EXPIRING_MEMORY_KINDS, item.kind)
    ? null
    : new Date(`${item.validUntil}T00:00:00.000Z`);

const dueOf = (item: MemoryWire) =>
  item.dueOn === null || !Array.contains(DUE_MEMORY_KINDS, item.kind)
    ? null
    : new Date(`${item.dueOn}T00:00:00.000Z`);

const decodeMemoryItem = ({
  context,
  item,
  index,
  mode,
  now,
  alreadyClaimed,
}: DecodeMemoryItemOptions): DecodedMemoryItem => {
  const path = ["memories", index];
  const text = normalizeMemoryText(item.text);
  const currentDate = now.toISOString().slice(0, 10);
  const endedStanding = endsSubjectRoleStanding({
    kind: item.kind,
    text,
    validUntil: item.validUntil,
    currentDate,
  });
  const scope = resolveMemoryScope({ context, wireScope: item.scope, path });
  const about = resolveAboutMember({ context, handle: item.aboutMember, path });
  const evidence = resolveMemoryEvidence({ context, sources: item.sources, path });
  const salience = resolveSalience({ salience: item.salience, path });
  const graph = resolveMemoryGraph({
    context,
    entities: item.entities,
    relations: item.relations,
    path,
    scopeKind: item.scope.kind,
    sourceTexts: Array.map(evidence.value.messages, (message) => message.text),
    text,
  });
  const textOptions = { path, text, entities: graph.entities, relations: graph.relations };
  const supersede =
    item.operation === "supersede" && item.supersedes !== null
      ? resolveSupersedeTarget({
          context,
          handle: item.supersedes,
          wireScope: item.scope,
          aboutMemberHandle: item.aboutMember,
          path,
          alreadyClaimed,
        })
      : { value: null, issues: [] };
  const unsupported = Array.isEmptyReadonlyArray(evidence.value.provenance)
    ? [
        memoryValidationIssue({
          code: "unsupported_memory",
          path: [...path, "sources"],
          message: "A memory cites at least one new message it can be read from",
        }),
      ]
    : [];
  const resolution = [
    ...scope.issues,
    ...about.issues,
    ...evidence.issues,
    ...supersede.issues,
    ...supersedeIssues({ path, operation: item.operation, supersedes: item.supersedes }),
    ...salience.issues,
    ...graph.issues,
    ...unsupported,
  ];

  if (scope.value === null || Array.isNonEmptyReadonlyArray(unsupported)) {
    return { candidate: null, issues: [...resolution, ...textIssues(textOptions)] };
  }

  const scopeKind = scope.value.scope.kind;
  const ownerMemberScope =
    item.scope.kind === "member" && context.ownerHandles.has(item.scope.memberHandle);
  const issues = [
    ...resolution,
    ...kindScopeIssues({
      path,
      kind: item.kind,
      scopeKind,
      personalExtraction: mode.personalExtraction,
    }),
    ...attributionIssues({
      path,
      kind: item.kind,
      scopeKind,
      aboutMemberHandle: item.aboutMember,
      scopeMemberHandle: scope.value.memberHandle,
      authorHandles: Array.filterMap(evidence.value.messages, (message) =>
        Option.fromNullable(message.from),
      ),
    }),
    ...validUntilIssues({ path, kind: item.kind, text, validUntil: item.validUntil, currentDate }),
    ...dueOnIssues({ path, kind: item.kind, dueOn: item.dueOn }),
    ...tagIssues({ path, kind: item.kind, ownerMemberScope, tag: item.tag }),
    ...textIssues(textOptions),
    ...toolEvidenceIssues({
      path,
      scopeKind,
      repositoryHandle: scope.value.repositoryHandle,
      messages: evidence.value.messages,
    }),
  ];

  if (Array.some(issues, dropsMemory)) return { candidate: null, issues };

  const write: MemoryWrite = {
    scope: scope.value.scope,
    kind: item.kind,
    text,
    salience: salience.value,
    aboutMemberId:
      scope.value.scope.kind === "member" && item.kind !== "personal"
        ? scope.value.scope.memberId
        : about.value,
    validUntil: expiryOf(item, endedStanding),
    dueAt: dueOf(item),
    tag: memoryTagSurvives({ kind: item.kind, ownerMemberScope }) ? item.tag : null,
    provenance: evidence.value.provenance,
    entities: graph.entities,
    relations: graph.relations,
    extractionVersion: EXTRACTION_PROMPT_VERSION,
    recordedAt: newestObservedAt(evidence.value.provenance, now),
  };

  return {
    candidate: {
      index,
      scopeKey: scopeHandleKey(item.scope),
      scopeKind,
      contentHash: memoryContentHash(text),
      write,
      supersedesId: supersede.value,
    },
    issues,
  };
};

const dropReason = (issues: ReadonlyArray<MemoryValidationIssue>) => {
  const has = (code: MemoryValidationIssue["code"]) =>
    Array.some(issues, (issue) => issue.code === code);

  if (has("memory_contains_secret_shape")) return "secret" as const;
  if (has("blocked_by_forget")) return "blockedByForget" as const;
  if (has("duplicate_in_batch") || has("duplicate_of_existing")) return "duplicate" as const;

  return "invalid" as const;
};

const countDrops = (dropped: ReadonlyArray<ReadonlyArray<MemoryValidationIssue>>) =>
  Array.reduce(
    dropped,
    { secret: 0, invalid: 0, duplicate: 0, blockedByForget: 0 },
    (counts, issues) => {
      const reason = dropReason(issues);

      return { ...counts, [reason]: counts[reason] + 1 };
    },
  );

const existingHashKeys = (source: MemoryExtractionSource) => ({
  currentHashKeys: new Set(
    pipe(
      source.existingMemories,
      Array.filter((memory) => memory.status === "current"),
      Array.map((memory) => `${scopeHandleKey(memory.scope)}:${memoryContentHash(memory.text)}`),
    ),
  ),
  forgottenHashes: new Set(
    pipe(
      source.existingMemories,
      Array.filter((memory) => memory.status === "forgotten"),
      Array.map((memory) => memoryContentHash(memory.text)),
    ),
  ),
});

const batchCandidate = (candidate: MemoryCandidate): MemoryBatchCandidate => ({
  index: candidate.index,
  scopeKey: candidate.scopeKey,
  scopeKind: candidate.scopeKind,
  contentHash: candidate.contentHash,
  salience: candidate.write.salience,
  text: candidate.write.text,
});

interface RecordOperationOptions {
  readonly candidate: MemoryCandidate;
  readonly demotions: ReadonlyMap<number, MemorySalience>;
}

const recordOperation = ({ candidate, demotions }: RecordOperationOptions) => {
  const memory: MemoryWrite = {
    ...candidate.write,
    salience: demotions.get(candidate.index) ?? candidate.write.salience,
  };

  return candidate.supersedesId === null
    ? { operation: "add" as const, memory }
    : { operation: "supersede" as const, supersedesId: candidate.supersedesId, memory };
};

export interface DecodeMemoryExtractionOptions {
  readonly wire: MemoryExtractionWire;
  readonly source: MemoryExtractionSource;
  readonly registry: MemoryExtractionHandleRegistry;
  readonly identities: MemoryExtractionIdentities;
  readonly mode: MemorySourceMode;
  readonly now: Date;
}

export const decodeMemoryExtraction = ({
  wire,
  source,
  registry,
  identities,
  mode,
  now,
}: DecodeMemoryExtractionOptions): DecodedMemoryExtraction => {
  const context = createMemoryResolutionContext({ source, registry, identities });
  const remapped = Array.map(wire.memories, (item, index) =>
    remapPrivateSourceMemory({ context, item, path: ["memories", index] }),
  );
  const supersedeHandles = Array.map(remapped, ({ item }) =>
    Option.match(item, {
      onNone: () => null,
      onSome: (wireItem) => (wireItem.operation === "supersede" ? wireItem.supersedes : null),
    }),
  );
  const decoded = Array.map(remapped, ({ item, issues: remapIssues }, index) =>
    Option.match(item, {
      onNone: (): DecodedMemoryItem => ({ candidate: null, issues: remapIssues }),
      onSome: (wireItem): DecodedMemoryItem => {
        const entry = decodeMemoryItem({
          context,
          item: wireItem,
          index,
          mode,
          now,
          alreadyClaimed:
            wireItem.operation === "supersede" &&
            wireItem.supersedes !== null &&
            Array.contains(Array.take(supersedeHandles, index), wireItem.supersedes),
        });

        return { ...entry, issues: [...remapIssues, ...entry.issues] };
      },
    }),
  );
  const candidates = Array.filterMap(decoded, (entry) => Option.fromNullable(entry.candidate));
  const batch = memoryBatchIssues({
    candidates: Array.map(candidates, batchCandidate),
    ...existingHashKeys(source),
  });
  const batchIssuesByIndex = Array.groupBy(batch, (entry) => String(entry.index));
  const batchIssuesFor = (index: number) =>
    Array.map(batchIssuesByIndex[String(index)] ?? [], (entry) => entry.issue);
  const kept = Array.filter(candidates, (candidate) =>
    Array.isEmptyReadonlyArray(batchIssuesFor(candidate.index)),
  );
  const core = capCoreSalience(
    Array.map(kept, (candidate) => ({
      index: candidate.index,
      salience: candidate.write.salience,
    })),
  );
  const clarified = decodeMemoryClarifications({ context, items: wire.clarifications });
  const issues = [
    ...Array.flatMap(decoded, (entry) => entry.issues),
    ...Array.map(batch, (entry) => entry.issue),
    ...core.issues,
    ...clarified.issues,
  ];

  return {
    operations: Array.map(kept, (candidate) =>
      recordOperation({ candidate, demotions: core.demotions }),
    ),
    clarifications: clarified.clarifications,
    issues,
    dropped: countDrops([
      ...Array.filterMap(decoded, (entry) =>
        entry.candidate === null ? Option.some(entry.issues) : Option.none(),
      ),
      ...Array.filterMap(candidates, (candidate) =>
        pipe(batchIssuesFor(candidate.index), Option.liftPredicate(Array.isNonEmptyReadonlyArray)),
      ),
    ]),
    repairable: Array.some(issues, isRepairableIssue),
  };
};
