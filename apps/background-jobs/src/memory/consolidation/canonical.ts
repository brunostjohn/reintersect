import type { MemoryWrite } from "@reintersect/agent-memory";
import type { MemoryConsolidationGroup } from "@reintersect/agent-memory/prompts";
import type {
  ConsolidationCandidate,
  ConsolidationCandidateGroup,
} from "#memory/consolidation/types";
import { consolidatedSalience } from "@reintersect/agent-memory";
import { CONSOLIDATION_PROMPT_VERSION } from "@reintersect/agent-memory/prompts";
import { Array, Option, pipe } from "effect";

export interface CanonicalMemoryOptions {
  readonly canonicalText: string;
  readonly group: ConsolidationCandidateGroup;
  readonly now: Date;
}

const day = (value: Date) => value.toISOString().slice(0, 10);

const latestValidUntil = (memories: ReadonlyArray<ConsolidationCandidate>) =>
  pipe(
    memories,
    Array.filterMap(({ validUntil }) => Option.fromNullable(validUntil)),
    Array.reduce(Option.none<Date>(), (latest, validUntil) =>
      Option.match(latest, {
        onNone: () => Option.some(validUntil),
        onSome: (current) => Option.some(validUntil > current ? validUntil : current),
      }),
    ),
    Option.getOrNull,
  );

const commonAboutMemberId = (memories: ReadonlyArray<ConsolidationCandidate>) =>
  pipe(
    memories,
    Array.map(({ aboutMemberId }) => aboutMemberId),
    Array.dedupe,
    Array.match({
      onEmpty: () => null,
      onNonEmpty: (ids) => (ids.length === 1 ? Array.headNonEmpty(ids) : null),
    }),
  );

export const consolidationPromptGroup = ({
  groupId,
  memories,
}: ConsolidationCandidateGroup): MemoryConsolidationGroup => ({
  groupId,
  memories: memories.map(({ createdAt, id, text }) => ({
    id,
    text,
    recordedOn: day(createdAt),
  })),
});

export const canonicalMemory = ({
  canonicalText,
  group,
  now,
}: CanonicalMemoryOptions): MemoryWrite => ({
  scope: group.scope,
  kind: Array.headNonEmpty(group.memories).kind,
  text: canonicalText,
  salience: consolidatedSalience({ members: group.memories, nowMillis: now.getTime() }),
  aboutMemberId: commonAboutMemberId(group.memories),
  validUntil: latestValidUntil(group.memories),
  dueAt: null,
  tag: null,
  entities: [],
  relations: [],
  provenance: [],
  extractionVersion: CONSOLIDATION_PROMPT_VERSION,
  recordedAt: now,
});
