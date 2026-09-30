import { HandleSchema } from "@reintersect/effect/utils/handleRegistry";
import { Schema } from "effect";
import {
  MAX_ALIASES_PER_ENTITY,
  MEMORY_ENTITY_NAME_MAX_CHARS,
  MEMORY_RELATION_NAME_MAX_CHARS,
  MemoryEntityTypeSchema,
} from "#schema/entity";
import { MemoryKindSchema } from "#schema/kind";
import { ExtractedMemoryTagSchema, MEMORY_TEXT_MAX_CHARS } from "#schema/memory";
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
export const MAX_CLARIFICATIONS_PER_RUN = 2;
export const MAX_CLARIFICATION_CANDIDATES = 4;
export const CLARIFICATION_ROLE_MAX_LENGTH = 80;
export const CLARIFICATION_QUESTION_MAX_LENGTH = 200;

const wireAnnotations = { parseOptions: { onExcessProperty: "error" } } as const;

const HandleWireSchema = HandleSchema.annotations({
  jsonSchema: { type: "string", minLength: 1 },
});

const boundedWireText = (maxLength: number) =>
  Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(maxLength)).annotations({
    jsonSchema: { type: "string", minLength: 1, maxLength },
  });

export const MemoryScopeWireSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("member"), memberHandle: HandleWireSchema }),
  Schema.Struct({ kind: Schema.Literal("circle"), circleHandle: HandleWireSchema }),
  Schema.Struct({ kind: Schema.Literal("repository"), repositoryHandle: HandleWireSchema }),
  Schema.Struct({ kind: Schema.Literal("workspace") }),
).annotations({ identifier: "MemoryScopeWire", ...wireAnnotations });

export const MemorySourceWireSchema = Schema.Struct({
  messageHandle: HandleWireSchema,
  quote: Schema.NullOr(boundedWireText(MEMORY_QUOTE_MAX_LENGTH)),
}).annotations({ identifier: "MemorySourceWire", ...wireAnnotations });

const EntityNameWireSchema = boundedWireText(MEMORY_ENTITY_NAME_MAX_CHARS);

export const MemoryEntityWireSchema = Schema.Struct({
  name: EntityNameWireSchema,
  type: MemoryEntityTypeSchema,
  memberHandle: Schema.NullOr(HandleWireSchema),
  aliases: Schema.Array(EntityNameWireSchema).pipe(Schema.maxItems(MAX_ALIASES_PER_ENTITY)),
}).annotations({ identifier: "MemoryEntityWire", ...wireAnnotations });

export const MemoryRelationWireSchema = Schema.Struct({
  subject: EntityNameWireSchema,
  relation: boundedWireText(MEMORY_RELATION_NAME_MAX_CHARS),
  object: EntityNameWireSchema,
}).annotations({ identifier: "MemoryRelationWire", ...wireAnnotations });

const MemoryOperationWireSchema = Schema.Literal("add", "supersede");

export const MemoryWireSchema = Schema.Struct({
  text: boundedWireText(MEMORY_TEXT_MAX_CHARS),
  kind: MemoryKindSchema,
  salience: Schema.NullOr(MemorySalienceSchema),
  scope: MemoryScopeWireSchema,
  aboutMember: Schema.NullOr(HandleWireSchema),
  validUntil: Schema.NullOr(MemoryDateSchema),
  dueOn: Schema.propertySignature(Schema.NullOr(MemoryDateSchema)).annotations({
    description: "YYYY-MM-DD due date of a commitment or work_state, else null",
  }),
  tag: Schema.NullOr(ExtractedMemoryTagSchema),
  operation: MemoryOperationWireSchema,
  supersedes: Schema.NullOr(HandleWireSchema),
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

export const MemoryClarificationKindSchema = Schema.Literal("role_handover");

export const MemoryClarificationWireSchema = Schema.Struct({
  kind: MemoryClarificationKindSchema,
  role: boundedWireText(CLARIFICATION_ROLE_MAX_LENGTH),
  newHolder: HandleWireSchema,
  candidates: Schema.Array(HandleWireSchema).annotations({
    jsonSchema: { maxItems: MAX_CLARIFICATION_CANDIDATES },
  }),
  question: boundedWireText(CLARIFICATION_QUESTION_MAX_LENGTH),
}).annotations({ identifier: "MemoryClarificationWire", ...wireAnnotations });

export const MemoryExtractionWireSchema = Schema.Struct({
  memories: Schema.Array(MemoryWireSchema).annotations({
    jsonSchema: { maxItems: MAX_MEMORIES_PER_RUN },
  }),
  clarifications: Schema.Array(MemoryClarificationWireSchema).annotations({
    jsonSchema: { maxItems: MAX_CLARIFICATIONS_PER_RUN },
  }),
}).annotations({ identifier: "MemoryExtraction", ...wireAnnotations });

export type MemoryScopeWire = typeof MemoryScopeWireSchema.Type;
export type MemorySourceWire = typeof MemorySourceWireSchema.Type;
export type MemoryEntityWire = typeof MemoryEntityWireSchema.Type;
export type MemoryRelationWire = typeof MemoryRelationWireSchema.Type;
export type MemoryOperationWire = typeof MemoryOperationWireSchema.Type;
export type MemoryWire = typeof MemoryWireSchema.Type;
export type MemoryClarificationKind = typeof MemoryClarificationKindSchema.Type;
export type MemoryClarificationWire = typeof MemoryClarificationWireSchema.Type;
export type MemoryExtractionWire = typeof MemoryExtractionWireSchema.Type;
