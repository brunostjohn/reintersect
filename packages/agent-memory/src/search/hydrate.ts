import type { MemoryScope, MemoryScopeKind, MemorySubject } from "#schema/index";
import type { IndexedMemoryHit, RetrievedMemory } from "./types";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentConversationAccessibleBy,
  agentMemoryAccessibleInPairs,
  PrismaService,
  teamAccessibleBy,
} from "@reintersect/database";
import { Effect, Array as EffectArray, HashMap, HashSet, Option, pipe } from "effect";
import { pairScopesOf } from "#schema/index";
import { MEMORY_ROW_SELECT, memoryRowScope, memoryTag } from "#store/rows";
import {
  MEMORY_CROSS_SCOPE_JACCARD,
  MEMORY_HOP_MAX_SHARE,
  MEMORY_HYDRATION_OVER_FETCH,
  MEMORY_PROVENANCE_PREVIEW,
} from "./constants";
import {
  MEMORY_APP_SOURCE_SELECT,
  MEMORY_STORY_SOURCE_SELECT,
  memorySourceLabel,
  memorySourceLinkKind,
  memorySourcePermalink,
} from "./permalink";
import { rerankMemoryHits } from "./ranking";
import { memoryTokens, tokenJaccard } from "./similarity";

export interface HydrateMemoryHitsOptions {
  readonly excludeKept: boolean;
  readonly hits: ReadonlyArray<IndexedMemoryHit>;
  readonly hopOnlyIds: HashSet.HashSet<string>;
  readonly limit: number;
  readonly nowMillis: number;
  readonly queryEntities: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

const MEMORY_PROVENANCE_PREVIEW_SELECT = {
  sourceKind: true,
  codingSession: { select: { host: true, repositoryFullName: true } },
  externalRef: true,
  externalUrl: true,
  ...MEMORY_APP_SOURCE_SELECT,
  ...MEMORY_STORY_SOURCE_SELECT,
  connectorResource: { select: { state: true, syncedAt: true, title: true, url: true } },
  conversation: { select: { id: true, title: true } },
  post: { select: { id: true, teamId: true, team: { select: { slug: true } } } },
  reply: { select: { id: true, repliesToId: true, team: { select: { slug: true } } } },
  callTranscriptVersion: true,
  callSegmentSeq: true,
  callSegmentStartMs: true,
  call: {
    select: {
      id: true,
      title: true,
      post: { select: { id: true, aiGeneratedTitle: true, team: { select: { slug: true } } } },
    },
  },
} as const;

const memoryProvenancePreviewArgs = (subject: MemorySubject) => ({
  take: MEMORY_PROVENANCE_PREVIEW,
  orderBy: { createdAt: "desc" as const },
  where: {
    OR: [
      { conversationId: null, postId: null, callId: null },
      { conversation: agentConversationAccessibleBy(subject) },
      { post: { team: teamAccessibleBy(subject) } },
      { call: { team: teamAccessibleBy(subject) } },
    ],
  },
  select: MEMORY_PROVENANCE_PREVIEW_SELECT,
});

const SCOPE_REACH = {
  member: 0,
  pair: 0,
  repository: 1,
  circle: 2,
  workspace: 3,
} as const satisfies Record<MemoryScopeKind, number>;

const sameFact = (left: RetrievedMemory, right: RetrievedMemory) =>
  tokenJaccard(memoryTokens(left.text), memoryTokens(right.text)) >= MEMORY_CROSS_SCOPE_JACCARD;

export const preferSharedCopies = (memories: ReadonlyArray<RetrievedMemory>) =>
  EffectArray.reduce(memories, EffectArray.empty<RetrievedMemory>(), (kept, memory) =>
    Option.match(
      EffectArray.findFirstIndex(kept, (entry) => sameFact(entry, memory)),
      {
        onNone: () => EffectArray.append(kept, memory),
        onSome: (at) =>
          pipe(
            EffectArray.get(kept, at),
            Option.map((twin) => SCOPE_REACH[memory.scope.kind] > SCOPE_REACH[twin.scope.kind]),
            Option.getOrElse(() => false),
          )
            ? EffectArray.replace(kept, at, memory)
            : kept,
      },
    ),
  );

interface HopCutState {
  readonly hopTaken: number;
  readonly kept: ReadonlyArray<RetrievedMemory>;
}

const cutWithHopShare = (memories: ReadonlyArray<RetrievedMemory>, limit: number) => {
  const hopAllowance = Math.max(1, Math.floor(limit * MEMORY_HOP_MAX_SHARE));

  return EffectArray.reduce(
    memories,
    { hopTaken: 0, kept: EffectArray.empty<RetrievedMemory>() } satisfies HopCutState,
    (state: HopCutState, memory) => {
      if (state.kept.length >= limit) return state;
      if (memory.hop === 1 && state.hopTaken >= hopAllowance) return state;

      return {
        hopTaken: state.hopTaken + (memory.hop === 1 ? 1 : 0),
        kept: [...state.kept, memory],
      };
    },
  ).kept;
};

export const hydrateMemoryHits = Effect.fn("agentMemory.hydrateHits")(function* ({
  excludeKept,
  hits,
  hopOnlyIds,
  limit,
  nowMillis,
  queryEntities,
  scopes,
  subject,
}: HydrateMemoryHitsOptions) {
  const db = yield* PrismaService;

  const ranked = pipe(
    rerankMemoryHits({ hits, nowMillis, queryEntities }),
    EffectArray.take(limit * MEMORY_HYDRATION_OVER_FETCH),
  );

  if (ranked.length === 0) return EffectArray.empty<RetrievedMemory>();

  const rows = yield* db.agentMemory.findMany({
    where: {
      id: { in: ranked.map(({ hit }) => hit.id) },
      ...AGENT_MEMORY_CURRENT_WHERE,
      ...(excludeKept ? { keptAt: null } : {}),
      AND: [
        agentMemoryAccessibleInPairs(subject, pairScopesOf(scopes)),
        { OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMillis) } }] },
      ],
    },
    select: { ...MEMORY_ROW_SELECT, provenance: memoryProvenancePreviewArgs(subject) },
  });
  const rowsById = HashMap.fromIterable(rows.map((row) => [row.id, row] as const));

  return pipe(
    ranked,
    EffectArray.filterMap(({ hit, score }) =>
      pipe(
        HashMap.get(rowsById, hit.id),
        Option.flatMap((row) =>
          pipe(
            memoryRowScope(row),
            Option.map(
              (scope): RetrievedMemory => ({
                id: row.id,
                text: row.text,
                kind: row.kind,
                salience: row.salience,
                entities: hit.entities,
                scope,
                aboutMemberId: row.aboutMemberId,
                createdAt: row.createdAt,
                validUntil: row.validUntil,
                dueAt: row.dueAt,
                tag: memoryTag(row.tag),
                score,
                hop: HashSet.has(hopOnlyIds, row.id) ? 1 : 0,
                sources: row.provenance.map((link) => ({
                  kind: memorySourceLinkKind(link.sourceKind),
                  permalink: Option.getOrNull(memorySourcePermalink(link)),
                  label: memorySourceLabel(link),
                })),
              }),
            ),
          ),
        ),
      ),
    ),
    preferSharedCopies,
    (memories) => cutWithHopShare(memories, limit),
  );
});
