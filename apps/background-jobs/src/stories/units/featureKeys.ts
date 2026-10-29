import type { AgentMemoryEntityType } from "@reintersect/database/generatedClient";
import { normalizeEntityName } from "@reintersect/agent-memory/schema";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe, Record } from "effect";
import { sortedKeys } from "./draft.ts";

export const STORY_UNIT_ENTITY_TYPES = [
  "project",
  "product",
  "system",
  "repository",
  "organisation",
] as const satisfies ReadonlyArray<AgentMemoryEntityType>;

const PROVENANCE_SELECT = {
  postId: true,
  callId: true,
  conversationId: true,
  codingSessionId: true,
  memberChatMessageId: true,
  reply: { select: { postId: true } },
  memory: {
    select: {
      entities: {
        where: { type: { in: [...STORY_UNIT_ENTITY_TYPES] } },
        select: { type: true, normalizedName: true },
      },
    },
  },
} satisfies Prisma.AgentMemoryProvenanceSelect;

const OCCURRENCE_SELECT = {
  provider: true,
  externalRef: true,
  postId: true,
  agentConversationId: true,
  directMessageId: true,
} satisfies Prisma.ReferenceOccurrenceSelect;

export type UnitProvenanceRow = Prisma.AgentMemoryProvenanceGetPayload<{
  select: typeof PROVENANCE_SELECT;
}>;

export type UnitOccurrenceRow = Prisma.ReferenceOccurrenceGetPayload<{
  select: typeof OCCURRENCE_SELECT;
}>;

export type UnitKeys = Record.ReadonlyRecord<string, ReadonlyArray<string>>;

export interface UnitEntityKeysOptions {
  readonly organizationId: string;
  readonly where: Prisma.AgentMemoryProvenanceWhereInput;
  readonly sourceOf: (row: UnitProvenanceRow) => Option.Option<string>;
}

export interface UnitResourceKeysOptions {
  readonly where: Prisma.ReferenceOccurrenceWhereInput;
  readonly sourceOf: (row: UnitOccurrenceRow) => Option.Option<string>;
}

const keysBySource = (entries: ReadonlyArray<readonly [string, string]>) =>
  pipe(
    entries,
    Array.groupBy(([sourceId]) => sourceId),
    Record.map((group) => sortedKeys(Array.map(group, ([, key]) => key))),
  );

export const unitKeysOf = (keys: UnitKeys, sourceId: string) =>
  Option.getOrElse(Record.get(keys, sourceId), () => Array.empty<string>());

export const loadUnitEntityKeys = Effect.fn("stories.units.entityKeys")(function* ({
  organizationId,
  where,
  sourceOf,
}: UnitEntityKeysOptions) {
  const db = yield* PrismaService;

  const workspace = yield* db.organization.findUnique({
    where: { id: organizationId },
    select: { name: true },
  });
  const rows = yield* db.agentMemoryProvenance.findMany({
    where: { ...where, memory: { forgottenAt: null, supersededAt: null } },
    select: PROVENANCE_SELECT,
  });

  const ownName = Option.map(
    Option.fromNullable(workspace),
    ({ name }) => `organisation:${normalizeEntityName(name)}`,
  );

  return keysBySource(
    Array.flatMap(rows, (row) =>
      Option.match(sourceOf(row), {
        onNone: () => Array.empty<readonly [string, string]>(),
        onSome: (sourceId) =>
          Array.filterMap(row.memory.entities, ({ type, normalizedName }) =>
            Option.liftPredicate(
              [sourceId, `${type}:${normalizedName}`] as const,
              ([, key]) => !Option.contains(ownName, key),
            ),
          ),
      }),
    ),
  );
});

export const loadUnitResourceKeys = Effect.fn("stories.units.resourceKeys")(function* ({
  where,
  sourceOf,
}: UnitResourceKeysOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.referenceOccurrence.findMany({ where, select: OCCURRENCE_SELECT });

  return keysBySource(
    Array.filterMap(rows, (row) =>
      Option.map(
        sourceOf(row),
        (sourceId) => [sourceId, `${row.provider}:${row.externalRef}`] as const,
      ),
    ),
  );
});
