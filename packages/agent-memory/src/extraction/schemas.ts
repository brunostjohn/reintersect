import { HandleSchema } from "@reintersect/effect/utils/handleRegistry";
import { Schema } from "effect";
import {
  MAX_ALIASES_PER_ENTITY,
  MEMORY_ENTITY_NAME_MAX_CHARS,
  MEMORY_RELATION_NAME_MAX_CHARS,
  MemoryEntityTypeSchema,
} from "#schema/entity";
import { MemoryKindSchema } from "#schema/kind";
import { MEMORY_TEXT_MAX_CHARS } from "#schema/memory";
import { MemorySalienceSchema } from "#schema/salience";
import { MemoryDateSchema } from "./literalSchemas";

export const MEMORY_QUOTE_MAX_LENGTH = 400;
export const MEMORY_TEXT_MIN_WORDS = 3;
export const MEMORY_TEXT_MAX_WORDS = 60;
export const MAX_MEMORIES_PER_RUN = 60;
export const MAX_SOURCES_PER_MEMORY = 4;
export const MAX_REPOSITORY_MEMORIES_PER_RUN = 20;
export const MAX_MEMORIES_PER_SCOPE_PER_RUN = 40;
export const MAX_WIRE_ENTITIES_PER_MEMORY = 12;
export const MAX_WIRE_RELATIONS_PER_MEMORY = 8;

const wireAnnotations = { parseOptions: { onExcessProperty: "error" } } as const;

export const MemoryScopeWireSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("member"), memberHandle: HandleSchema }),
  Schema.Struct({ kind: Schema.Literal("circle"), circleHandle: HandleSchema }),
  Schema.Struct({ kind: Schema.Literal("repository"), repositoryHandle: HandleSchema }),
  Schema.Struct({ kind: Schema.Literal("workspace") }),
).annotations({ identifier: "MemoryScopeWire", ...wireAnnotations });

export const MemorySourceWireSchema = Schema.Struct({
  messageHandle: HandleSchema,
  quote: Schema.NullOr(
    Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(MEMORY_QUOTE_MAX_LENGTH)),
  ),
}).annotations({ identifier: "MemorySourceWire", ...wireAnnotations });

const EntityNameWireSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(MEMORY_ENTITY_NAME_MAX_CHARS),
);

export const MemoryEntityWireSchema = Schema.Struct({
  name: EntityNameWireSchema,
  type: MemoryEntityTypeSchema,
  memberHandle: Schema.NullOr(HandleSchema),
  aliases: Schema.Array(EntityNameWireSchema).pipe(Schema.maxItems(MAX_ALIASES_PER_ENTITY)),
}).annotations({ identifier: "MemoryEntityWire", ...wireAnnotations });

export const MemoryRelationWireSchema = Schema.Struct({
  subject: EntityNameWireSchema,
  relation: Schema.String.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(MEMORY_RELATION_NAME_MAX_CHARS),
  ),
  object: EntityNameWireSchema,
}).annotations({ identifier: "MemoryRelationWire", ...wireAnnotations });

const MemoryOperationWireSchema = Schema.Literal("add", "supersede");

export const MemoryWireSchema = Schema.Struct({
  text: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(MEMORY_TEXT_MAX_CHARS)),
  kind: MemoryKindSchema,
  salience: Schema.NullOr(MemorySalienceSchema),
  scope: MemoryScopeWireSchema,
  aboutMember: Schema.NullOr(HandleSchema),
  validUntil: Schema.NullOr(MemoryDateSchema),
  operation: MemoryOperationWireSchema,
  supersedes: Schema.NullOr(HandleSchema),
  sources: Schema.Array(MemorySourceWireSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(MAX_SOURCES_PER_MEMORY),
  ),
  entities: Schema.Array(MemoryEntityWireSchema).pipe(
    Schema.maxItems(MAX_WIRE_ENTITIES_PER_MEMORY),
  ),
  relations: Schema.Array(MemoryRelationWireSchema).pipe(
    Schema.maxItems(MAX_WIRE_RELATIONS_PER_MEMORY),
  ),
}).annotations({ identifier: "MemoryWire", ...wireAnnotations });

export const MemoryExtractionWireSchema = Schema.Struct({
  memories: Schema.Array(MemoryWireSchema).annotations({
    jsonSchema: { maxItems: MAX_MEMORIES_PER_RUN },
  }),
}).annotations({ identifier: "MemoryExtraction", ...wireAnnotations });

export type MemoryScopeWire = typeof MemoryScopeWireSchema.Type;
export type MemorySourceWire = typeof MemorySourceWireSchema.Type;
export type MemoryEntityWire = typeof MemoryEntityWireSchema.Type;
export type MemoryRelationWire = typeof MemoryRelationWireSchema.Type;
export type MemoryOperationWire = typeof MemoryOperationWireSchema.Type;
export type MemoryWire = typeof MemoryWireSchema.Type;
export type MemoryExtractionWire = typeof MemoryExtractionWireSchema.Type;
