import type { CallSummary, CallSummaryItem } from "@reintersect/calls";
import type { DebriefCircle } from "./types";
import {
  confirmQueryEntities,
  queryEntityCandidates,
  TOLD_COUNTERPART_TAG,
  WITHOUT_COUNTERPART_TAGS_WHERE,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, Order, pipe } from "effect";
import {
  CONTINUITY_KINDS,
  DEBRIEF_CONSISTENCY_LIMIT,
  DEBRIEF_CONSISTENCY_SCAN_LIMIT,
  DEBRIEF_CONTINUITY_LIMIT,
  DEBRIEF_ENTITY_LIMIT,
} from "./constants";
import {
  debriefCircleScopeKey,
  debriefMemorySelect,
  debriefMemoryWhere,
  toDebriefMemory,
} from "./memoryRows";
import { debriefContentTokens } from "./tokens";

const NEWEST_FIRST = [{ createdAt: "desc" as const }, { id: "desc" as const }];

const MEMBER_HANDLE = /^m\d+$/;

const itemText = (item: CallSummaryItem) =>
  item._tag === "figure" ? `${item.label} ${item.value}` : item.text;

const summaryEntityText = (summary: CallSummary) =>
  [
    summary.headline,
    summary.overview.text,
    ...Array.flatMap(summary.topics, ({ title, items }) => [title, ...Array.map(items, itemText)]),
    ...Array.map(summary.nextSteps, ({ text }) => text),
  ].join("\n");

export interface DebriefCallEntitiesOptions extends DebriefCircle {
  readonly summary: CallSummary;
  readonly excluded: readonly string[];
}

export const debriefCallEntities = Effect.fn("call.debrief.callEntities")(function* ({
  summary,
  excluded,
  ...circle
}: DebriefCallEntitiesOptions) {
  const db = yield* PrismaService;

  const mirrored = yield* db.agentMemoryEntity.findMany({
    where: {
      organizationId: circle.organizationId,
      scopeKey: debriefCircleScopeKey(circle),
      memberId: null,
      memory: { provenance: { some: { callId: circle.callId } } },
    },
    distinct: ["normalizedName"],
    orderBy: { normalizedName: "asc" },
    take: DEBRIEF_ENTITY_LIMIT,
    select: { normalizedName: true },
  });
  const confirmed = yield* confirmQueryEntities({
    entityIndex: false,
    names: queryEntityCandidates(summaryEntityText(summary)),
    organizationId: circle.organizationId,
    scopes: [{ kind: "circle", organizationId: circle.organizationId, teamId: circle.teamId }],
  });
  const skipped = HashSet.fromIterable(excluded);

  return pipe(
    [...Array.map(mirrored, ({ normalizedName }) => normalizedName), ...confirmed],
    Array.dedupe,
    Array.filter((name) => !HashSet.has(skipped, name)),
    Array.take(DEBRIEF_ENTITY_LIMIT),
  );
});

export interface LoadContinuityMemoriesOptions extends DebriefCircle {
  readonly entities: readonly string[];
}

export const loadContinuityMemories = Effect.fn("call.debrief.continuity")(function* ({
  entities,
  ...circle
}: LoadContinuityMemoriesOptions) {
  const db = yield* PrismaService;

  if (entities.length === 0) return [];

  const rows = yield* db.agentMemory.findMany({
    where: {
      ...debriefMemoryWhere(circle),
      ...AGENT_MEMORY_CURRENT_WHERE,
      kind: { in: [...CONTINUITY_KINDS] },
      keptAt: null,
      ...WITHOUT_COUNTERPART_TAGS_WHERE,
      entities: { some: { normalizedName: { in: [...entities] } } },
    },
    orderBy: NEWEST_FIRST,
    take: DEBRIEF_CONTINUITY_LIMIT,
    select: debriefMemorySelect(circle),
  });

  return Array.filterMap(rows, toDebriefMemory("continuity"));
});

const isMember = (handle: string | null) => handle !== null && MEMBER_HANDLE.test(handle);

const memberStatements = (summary: CallSummary) =>
  Array.flatMap(summary.topics, ({ items }) =>
    Array.filterMap(items, (item) => {
      if (item._tag === "figure" && isMember(item.statedBy)) {
        return Option.some(`${item.label} ${item.value}`);
      }

      return item._tag === "claim" && isMember(item.statedBy)
        ? Option.some(item.text)
        : Option.none();
    }),
  );

export interface LoadConsistencyMemoriesOptions extends DebriefCircle {
  readonly summary: CallSummary;
  readonly counterpartNames: readonly string[];
}

const BY_OVERLAP = Order.reverse(
  Order.mapInput(Order.number, ({ overlap }: { overlap: number }) => overlap),
);

export const loadConsistencyMemories = Effect.fn("call.debrief.consistency")(function* ({
  summary,
  counterpartNames,
  ...circle
}: LoadConsistencyMemoriesOptions) {
  const db = yield* PrismaService;

  const stated = debriefContentTokens(memberStatements(summary).join("\n"));

  if (HashSet.size(stated) === 0) return [];

  const rows = yield* db.agentMemory.findMany({
    where: {
      ...debriefMemoryWhere(circle),
      ...AGENT_MEMORY_CURRENT_WHERE,
      tag: TOLD_COUNTERPART_TAG,
      ...(counterpartNames.length === 0
        ? {}
        : { entities: { none: { normalizedName: { in: [...counterpartNames] } } } }),
    },
    orderBy: NEWEST_FIRST,
    take: DEBRIEF_CONSISTENCY_SCAN_LIMIT,
    select: debriefMemorySelect(circle),
  });

  return pipe(
    rows,
    Array.map((row) => ({
      row,
      overlap: HashSet.size(HashSet.intersection(debriefContentTokens(row.text), stated)),
    })),
    Array.filter(({ overlap }) => overlap > 0),
    Array.sort(BY_OVERLAP),
    Array.take(DEBRIEF_CONSISTENCY_LIMIT),
    Array.filterMap(({ row }) => toDebriefMemory("consistency")(row)),
  );
});
