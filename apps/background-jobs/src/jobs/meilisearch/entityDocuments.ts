import type { AgentMemoryScopeKind, Prisma } from "@reintersect/database";
import type { EntitiesIndexDocument } from "@reintersect/effect/types";
import { MEMORY_SALIENCE_RANK } from "@reintersect/agent-memory/schema";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Order, pipe, Record } from "effect";
import { REINDEX_PAGE_SIZE } from "./reindexPage";

const ENTITY_ID_SEPARATOR = String.fromCharCode(31);
const ENTITY_ID_PARTS = 3;
const ENTITY_GLOSS_MAX_CHARS = 400;
const ENTITY_NEIGHBOUR_LIMIT = 40;
const ENTITY_SCOPE_KINDS = ["member", "circle", "workspace", "repository"] as const;

export interface EntityDocumentKey {
  readonly organizationId: string;
  readonly scopeKey: string;
  readonly normalizedName: string;
}

export const entityDocumentId = ({ organizationId, scopeKey, normalizedName }: EntityDocumentKey) =>
  Buffer.from([organizationId, scopeKey, normalizedName].join(ENTITY_ID_SEPARATOR)).toString(
    "base64url",
  );

export const decodeEntityDocumentId = (id: string) => {
  const parts = Buffer.from(id, "base64url").toString("utf8").split(ENTITY_ID_SEPARATOR);

  return parts.length === ENTITY_ID_PARTS
    ? Option.some<EntityDocumentKey>({
        organizationId: parts[0] ?? "",
        scopeKey: parts[1] ?? "",
        normalizedName: parts[2] ?? "",
      })
    : Option.none<EntityDocumentKey>();
};

const ENTITY_ROW_SELECT = {
  organizationId: true,
  scopeKey: true,
  name: true,
  normalizedName: true,
  type: true,
  memberId: true,
  createdAt: true,
  memory: { select: { scopeKind: true, text: true, salience: true, updatedAt: true } },
} satisfies Prisma.AgentMemoryEntitySelect;

type EntityRow = Prisma.AgentMemoryEntityGetPayload<{ select: typeof ENTITY_ROW_SELECT }>;

const epochSeconds = (value: Date) => Math.floor(value.getTime() / 1000);

const scopeKindOf = (kind: AgentMemoryScopeKind): EntitiesIndexDocument["scopeKind"] =>
  Array.contains(ENTITY_SCOPE_KINDS, kind) ? kind : "workspace";

const byNewest = Order.mapInput(Order.reverse(Order.Date), (row: EntityRow) => row.createdAt);

const byGloss = Order.combine(
  Order.mapInput(Order.number, (row: EntityRow) => MEMORY_SALIENCE_RANK[row.memory.salience]),
  Order.mapInput(Order.reverse(Order.Date), (row: EntityRow) => row.memory.updatedAt),
);

interface EntityDocumentInput {
  readonly key: EntityDocumentKey;
  readonly rows: Array.NonEmptyReadonlyArray<EntityRow>;
  readonly aliases: ReadonlyArray<string>;
  readonly neighbours: ReadonlyArray<string>;
}

const documentOf = ({
  key,
  rows,
  aliases,
  neighbours,
}: EntityDocumentInput): EntitiesIndexDocument => {
  const newest = Array.headNonEmpty(Array.sort(rows, byNewest));
  const type = pipe(
    Array.groupBy(rows, (row) => row.type),
    Record.toEntries,
    Array.sortWith(([, group]) => group.length, Order.reverse(Order.number)),
    Array.head,
    Option.map(([value]) => value),
    Option.getOrElse(() => newest.type),
  );
  const gloss = Array.headNonEmpty(Array.sort(rows, byGloss)).memory.text;
  const memberId = pipe(
    Array.findFirst(rows, (row) => row.memberId !== null),
    Option.flatMap((row) => Option.fromNullable(row.memberId)),
    Option.getOrNull,
  );

  return {
    id: entityDocumentId(key),
    orgId: key.organizationId,
    scopeKey: key.scopeKey,
    scopeKind: scopeKindOf(newest.memory.scopeKind),
    name: newest.name,
    normalizedName: key.normalizedName,
    type,
    memberId,
    aliases,
    neighbours,
    gloss: gloss.slice(0, ENTITY_GLOSS_MAX_CHARS),
    memoryCount: rows.length,
    updatedAt: Math.max(...Array.map(rows, (row) => epochSeconds(row.memory.updatedAt))),
  };
};

export interface EntityDocumentsResult {
  readonly documents: ReadonlyArray<EntitiesIndexDocument>;
  readonly deadIds: ReadonlyArray<string>;
}

const NO_ENTITY_DOCUMENTS: EntityDocumentsResult = { documents: [], deadIds: [] };

export const loadEntityDocuments = Effect.fn("meilisearch.loadEntityDocuments")(function* (
  keys: ReadonlyArray<EntityDocumentKey>,
) {
  const db = yield* PrismaService;

  if (keys.length === 0) return NO_ENTITY_DOCUMENTS;

  const rows = yield* db.agentMemoryEntity.findMany({
    where: {
      OR: Array.map(keys, ({ organizationId, scopeKey, normalizedName }) => ({
        organizationId,
        scopeKey,
        normalizedName,
      })),
      memory: AGENT_MEMORY_CURRENT_WHERE,
    },
    select: ENTITY_ROW_SELECT,
  });
  const aliasRows = yield* db.agentMemoryEntityAlias.findMany({
    where: {
      OR: Array.map(keys, ({ organizationId, scopeKey, normalizedName }) => ({
        organizationId,
        scopeKey,
        canonicalNormalized: normalizedName,
      })),
    },
    select: {
      organizationId: true,
      scopeKey: true,
      canonicalNormalized: true,
      aliasNormalized: true,
    },
    orderBy: { createdAt: "asc" },
  });
  const grouped = HashMap.fromIterable(
    Record.toEntries(
      Array.groupBy(rows, (row) =>
        entityDocumentId({
          organizationId: row.organizationId,
          scopeKey: row.scopeKey,
          normalizedName: row.normalizedName,
        }),
      ),
    ),
  );
  const relationRows = yield* db.agentMemoryRelation.findMany({
    where: {
      supersededAt: null,
      forgottenAt: null,
      OR: Array.map(keys, ({ organizationId, scopeKey, normalizedName }) => ({
        organizationId,
        scopeKey,
        OR: [{ subjectNormalized: normalizedName }, { objectNormalized: normalizedName }],
      })),
    },
    select: {
      organizationId: true,
      scopeKey: true,
      subjectNormalized: true,
      objectNormalized: true,
    },
    orderBy: { createdAt: "desc" },
  });
  const neighbourPairs = Array.flatMap(relationRows, (row) => [
    {
      id: entityDocumentId({
        organizationId: row.organizationId,
        scopeKey: row.scopeKey,
        normalizedName: row.subjectNormalized,
      }),
      neighbour: row.objectNormalized,
    },
    {
      id: entityDocumentId({
        organizationId: row.organizationId,
        scopeKey: row.scopeKey,
        normalizedName: row.objectNormalized,
      }),
      neighbour: row.subjectNormalized,
    },
  ]);
  const neighboursById = Array.groupBy(neighbourPairs, ({ id }) => id);
  const neighboursOf = (id: string, self: string) =>
    pipe(
      Array.map(neighboursById[id] ?? [], ({ neighbour }) => neighbour),
      Array.filter((neighbour) => neighbour !== self),
      Array.dedupe,
      Array.take(ENTITY_NEIGHBOUR_LIMIT),
    );
  const aliasesById = Array.groupBy(aliasRows, (row) =>
    entityDocumentId({
      organizationId: row.organizationId,
      scopeKey: row.scopeKey,
      normalizedName: row.canonicalNormalized,
    }),
  );
  const aliasesOf = (id: string) =>
    Array.dedupe(Array.map(aliasesById[id] ?? [], ({ aliasNormalized }) => aliasNormalized));

  return {
    documents: Array.filterMap(keys, (key) => {
      const id = entityDocumentId(key);

      return Option.map(HashMap.get(grouped, id), (group) =>
        documentOf({
          key,
          rows: group,
          aliases: aliasesOf(id),
          neighbours: neighboursOf(id, key.normalizedName),
        }),
      );
    }),
    deadIds: Array.filterMap(keys, (key) => {
      const id = entityDocumentId(key);

      return HashMap.has(grouped, id) ? Option.none() : Option.some(id);
    }),
  } satisfies EntityDocumentsResult;
});

export const loadEntityKeysForMemory = Effect.fn("meilisearch.loadEntityKeysForMemory")(function* (
  memoryId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemoryEntity.findMany({
    where: { memoryId },
    select: { organizationId: true, scopeKey: true, normalizedName: true },
  });

  return Array.dedupeWith(
    rows,
    (left, right) => entityDocumentId(left) === entityDocumentId(right),
  );
});

const pageOffset = (cursor: Option.Option<string>) =>
  Option.getOrElse(Option.map(cursor, Number), () => 0);

export const loadEntityDocumentsPage = Effect.fn("meilisearch.loadEntityDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const offset = pageOffset(cursor);
  const keys = yield* db.agentMemoryEntity.groupBy({
    by: ["organizationId", "scopeKey", "normalizedName"],
    where: { memory: AGENT_MEMORY_CURRENT_WHERE },
    orderBy: [{ organizationId: "asc" }, { scopeKey: "asc" }, { normalizedName: "asc" }],
    skip: offset,
    take: REINDEX_PAGE_SIZE,
  });
  const { documents } = yield* loadEntityDocuments(keys);

  return {
    documents,
    nextCursor:
      keys.length === REINDEX_PAGE_SIZE ? Option.some(String(offset + keys.length)) : Option.none(),
    skipped: [],
  };
});

export const loadLiveEntityDocumentIds = Effect.fn("meilisearch.loadLiveEntityDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const keys = Array.filterMap(documentIds, decodeEntityDocumentId);
    const { documents } = yield* loadEntityDocuments(keys);

    return Array.map(documents, ({ id }) => id);
  },
);
