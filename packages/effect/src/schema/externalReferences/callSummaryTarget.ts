import { Match, Option, pipe, Schema } from "effect";

export const CALL_SUMMARY_MEMORY_ID_MAX_LENGTH = 128;

const INDEX_PARAM_PATTERN = /^(?:0|[1-9]\d*)$/u;

const MemoryIdSchema = Schema.NonEmptyTrimmedString.pipe(
  Schema.maxLength(CALL_SUMMARY_MEMORY_ID_MAX_LENGTH),
);

const OverviewTargetSchema = Schema.TaggedStruct("overview", {});

const ItemTargetSchema = Schema.TaggedStruct("item", {
  topic: Schema.NonNegativeInt,
  item: Schema.NonNegativeInt,
});

const NextStepTargetSchema = Schema.TaggedStruct("nextStep", { index: Schema.NonNegativeInt });

const DebriefLedeTargetSchema = Schema.TaggedStruct("debriefLede", {});

const DebriefAnnotationTargetSchema = Schema.TaggedStruct("debriefAnnotation", {
  index: Schema.NonNegativeInt,
});

const DebriefCarriedTargetSchema = Schema.TaggedStruct("debriefCarried", {
  memoryId: MemoryIdSchema,
});

export const CallSummaryTargetSchema = Schema.Union(
  OverviewTargetSchema,
  ItemTargetSchema,
  NextStepTargetSchema,
  DebriefLedeTargetSchema,
  DebriefAnnotationTargetSchema,
  DebriefCarriedTargetSchema,
);

export type CallSummaryTarget = typeof CallSummaryTargetSchema.Type;

export const encodeCallSummaryTargetParam = (target: CallSummaryTarget) =>
  Match.value(target).pipe(
    Match.tagsExhaustive({
      overview: () => "overview",
      item: ({ topic, item }) => `item:${topic}.${item}`,
      nextStep: ({ index }) => `next:${index}`,
      debriefLede: () => "lede",
      debriefAnnotation: ({ index }) => `annotation:${index}`,
      debriefCarried: ({ memoryId }) => `carried:${memoryId}`,
    }),
  );

const IndexParamSchema = Schema.String.pipe(
  Schema.pattern(INDEX_PARAM_PATTERN),
  Schema.compose(Schema.NumberFromString),
  Schema.compose(Schema.NonNegativeInt),
);

const CallSummaryTargetParamSchema = Schema.Union(
  Schema.transform(Schema.Literal("overview"), OverviewTargetSchema, {
    strict: true,
    decode: () => OverviewTargetSchema.make({}),
    encode: () => "overview" as const,
  }),
  Schema.transform(
    Schema.TemplateLiteralParser("item:", IndexParamSchema, ".", IndexParamSchema),
    ItemTargetSchema,
    {
      strict: true,
      decode: ([, topic, , item]) => ItemTargetSchema.make({ topic, item }),
      encode: ({ topic, item }) => ["item:", topic, ".", item] as const,
    },
  ),
  Schema.transform(Schema.TemplateLiteralParser("next:", IndexParamSchema), NextStepTargetSchema, {
    strict: true,
    decode: ([, index]) => NextStepTargetSchema.make({ index }),
    encode: ({ index }) => ["next:", index] as const,
  }),
  Schema.transform(Schema.Literal("lede"), DebriefLedeTargetSchema, {
    strict: true,
    decode: () => DebriefLedeTargetSchema.make({}),
    encode: () => "lede" as const,
  }),
  Schema.transform(
    Schema.TemplateLiteralParser("annotation:", IndexParamSchema),
    DebriefAnnotationTargetSchema,
    {
      strict: true,
      decode: ([, index]) => DebriefAnnotationTargetSchema.make({ index }),
      encode: ({ index }) => ["annotation:", index] as const,
    },
  ),
  Schema.transform(
    Schema.TemplateLiteralParser("carried:", MemoryIdSchema),
    DebriefCarriedTargetSchema,
    {
      strict: true,
      decode: ([, memoryId]) => DebriefCarriedTargetSchema.make({ memoryId }),
      encode: ({ memoryId }) => ["carried:", memoryId] as const,
    },
  ),
);

export const decodeCallSummaryTargetParam = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.flatMap(Schema.decodeUnknownOption(CallSummaryTargetParamSchema)),
  );
