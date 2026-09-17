import type { Prisma } from "@reintersect/database";
import type { MemoriesIndexDocument } from "@reintersect/effect/types";
import { kindLabel, memoryStatus } from "@reintersect/agent-memory/schema";
import { MEMORY_NO_EXPIRY_EPOCH_SECONDS } from "@reintersect/agent-memory/search";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { entityDocumentId } from "./entityDocuments";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

export const MEMORY_SEARCH_SELECT = {
  createdAt: true,
  entities: { select: { normalizedName: true } },
  forgottenAt: true,
  id: true,
  kind: true,
  lastUsedAt: true,
  memberId: true,
  organizationId: true,
  repositoryId: true,
  retiredAt: true,
  salience: true,
  scopeKey: true,
  scopeKind: true,
  supersededAt: true,
  teamId: true,
  text: true,
  updatedAt: true,
  useCount: true,
  validUntil: true,
} as const;

export type SearchMemory = Prisma.AgentMemoryGetPayload<{ select: typeof MEMORY_SEARCH_SELECT }>;

const epochSeconds = (value: Date) => Math.floor(value.getTime() / 1000);

export const buildMemoryDocument = (memory: SearchMemory): MemoriesIndexDocument => ({
  id: memory.id,
  orgId: memory.organizationId,
  scopeKey: memory.scopeKey,
  scopeKind: memory.scopeKind,
  memberId: memory.memberId,
  teamId: memory.teamId,
  repositoryId: memory.repositoryId,
  kind: memory.kind,
  kindLabel: kindLabel(memory.kind),
  salience: memory.salience,
  status: memoryStatus(memory),
  text: memory.text,
  entities: Array.map(memory.entities, ({ normalizedName }) => normalizedName),
  entityIds: Array.map(memory.entities, ({ normalizedName }) =>
    entityDocumentId({
      organizationId: memory.organizationId,
      scopeKey: memory.scopeKey,
      normalizedName,
    }),
  ),
  validUntil: Option.match(Option.fromNullable(memory.validUntil), {
    onNone: () => MEMORY_NO_EXPIRY_EPOCH_SECONDS,
    onSome: epochSeconds,
  }),
  createdAt: epochSeconds(memory.createdAt),
  lastUsedAt: Option.match(Option.fromNullable(memory.lastUsedAt), {
    onNone: () => epochSeconds(memory.createdAt),
    onSome: epochSeconds,
  }),
  useCount: memory.useCount,
  updatedAt: epochSeconds(memory.updatedAt),
});

export const loadMemoryDocument = Effect.fn("meilisearch.loadMemoryDocument")(function* (
  memoryId: string,
) {
  const db = yield* PrismaService;

  const memory = yield* db.agentMemory
    .findUnique({ select: MEMORY_SEARCH_SELECT, where: { id: memoryId } })
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(
    Option.filter(memory, ({ retiredAt }) => retiredAt === null),
    buildMemoryDocument,
  );
});

export const loadMemoryDocumentsPage = Effect.fn("meilisearch.loadMemoryDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const memories = yield* db.agentMemory.findMany({
    orderBy: { id: "asc" },
    select: MEMORY_SEARCH_SELECT,
    take: REINDEX_PAGE_SIZE,
    where: { ...getReindexWhere(cursor), retiredAt: null },
  });

  return {
    documents: Array.map(memories, buildMemoryDocument),
    nextCursor: getNextReindexCursor(memories),
    skipped: [],
  };
});

export const loadLiveMemoryDocumentIds = Effect.fn("meilisearch.loadLiveMemoryDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const memories = yield* db.agentMemory.findMany({
      select: { id: true },
      where: { id: { in: Array.fromIterable(documentIds) }, retiredAt: null },
    });
    return Array.map(memories, ({ id }) => id);
  },
);
