import type {
  StoryReadContentOptions,
  StoryReadFactsBundle,
  StoryReadScope,
} from "#stories/write/loopTypes";
import type { ApplyReadOptions } from "#stories/write/readRecords";
import { Array, Effect, HashMap, Option, Schema, Struct } from "effect";
import { evidenceContent } from "#stories/write/discordContent";
import { cutExcerpt } from "#stories/write/evidence/excerpt";
import { decodeRead, keyRecord, UNREADABLE_READ, withExcerpt } from "#stories/write/readRecords";

const MemoryFactRecord = Schema.Struct({
  memoryId: Schema.String,
  text: Schema.String,
  learnedIn: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
});

const MemoryRelationRecord = Schema.Struct({
  memoryId: Schema.String,
  subject: Schema.String,
  relation: Schema.String,
  object: Schema.String,
});

const MemoryRelationsRead = Schema.Struct({ relations: Schema.Array(Schema.Unknown) });

const MemoryFactsRead = Schema.Struct({ facts: Schema.Array(Schema.Unknown) });

const factRecords = (output: unknown) =>
  Option.map(decodeRead(MemoryFactsRead)(output), ({ facts }) =>
    Array.filterMap(facts, (fact) => decodeRead(MemoryFactRecord)(fact)),
  );

const relationRecords = (output: unknown) =>
  Option.match(decodeRead(MemoryRelationsRead)(output), {
    onNone: () => Array.empty<typeof MemoryRelationRecord.Type>(),
    onSome: ({ relations }) =>
      Array.filterMap(relations, (relation) => decodeRead(MemoryRelationRecord)(relation)),
  });

export const memoryRefs = (output: unknown) =>
  Array.dedupe([
    ...Array.map(
      Option.getOrElse(factRecords(output), () => []),
      ({ memoryId }) => memoryId,
    ),
    ...Array.map(relationRecords(output), ({ memoryId }) => memoryId),
  ]);

export const memoryContent = ({ output, facts }: StoryReadContentOptions) =>
  evidenceContent(
    Array.filterMap(memoryRefs(output), (memoryId) =>
      Option.flatMap(HashMap.get(facts.memories, memoryId), ({ source }) => source),
    ),
  );

interface MemoryRecordOptions<A extends object> {
  readonly bundle: StoryReadFactsBundle;
  readonly scope: StoryReadScope;
  readonly memoryId: string;
  readonly excerpt: string;
  readonly record: A;
}

const memoryRecord = <A extends object>({
  bundle,
  scope,
  memoryId,
  excerpt,
  record,
}: MemoryRecordOptions<A>) =>
  Option.match(
    Option.filter(HashMap.get(bundle.memories, memoryId), ({ scopeGate }) =>
      scope.covered(scopeGate),
    ),
    {
      onNone: () => Effect.succeed(Option.none<A>()),
      onSome: ({ source }) =>
        Effect.asSome(
          keyRecord(scope, record, Option.flatMap(source, withExcerpt(cutExcerpt(excerpt)))),
        ),
    },
  );

export const applyMemories = Effect.fn("stories.write.read.memories")(function* ({
  output,
  facts: bundle,
  scope,
}: ApplyReadOptions) {
  const decoded = decodeRead(MemoryRelationsRead)(output);

  if (Option.isNone(decoded)) return UNREADABLE_READ;

  const facts = yield* Effect.transposeMapOption(factRecords(output), (records) =>
    Effect.map(
      Effect.forEach(records, (record) =>
        memoryRecord({
          bundle,
          scope,
          memoryId: record.memoryId,
          excerpt: record.text,
          record: Struct.omit(record, "learnedIn", "url"),
        }),
      ),
      Array.getSomes,
    ),
  );
  const relations = yield* Effect.forEach(relationRecords(output), (record) =>
    memoryRecord({
      bundle,
      scope,
      memoryId: record.memoryId,
      excerpt: `${record.subject} ${record.relation} ${record.object}`,
      record,
    }),
  );

  return {
    ...decoded.value,
    relations: Array.getSomes(relations),
    ...Option.match(facts, { onNone: () => ({}), onSome: (kept) => ({ facts: kept }) }),
  };
});
