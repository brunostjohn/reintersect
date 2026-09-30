import type {
  MemoryEntityType,
  MemoryEntityWrite,
  MemoryKind,
  MemoryProvenanceInput,
  MemoryRelationWrite,
  MemorySalience,
  MemoryTag,
  MemoryWrite,
} from "@reintersect/agent-memory";
import type { CounterpartRef } from "#calls/counterparts/types";
import type { MirrorSegment } from "#memory/callSelect";
import type { MirrorContext } from "#memory/types";
import {
  MEMORY_QUOTE_MAX_LENGTH,
  normalizeEntityName,
  normalizeRelationName,
} from "@reintersect/agent-memory";
import { Array, HashMap, Option, pipe } from "effect";
import { safeText } from "#memory/callTurns";
import { mirrorMemoryText } from "#memory/mirrorText";

export const MIRRORED_KINDS = [
  "commitment",
  "decision",
  "knowledge",
] as const satisfies ReadonlyArray<MemoryKind>;

export const STATED_RELATION = "stated";

export const WAS_TOLD_RELATION = "was_told";

const SUMMARY_CITE = /^s(\d+)$/u;

const UTC_MIDNIGHT = "T00:00:00.000Z";

const FIGURE_KEY_SEPARATOR = "|";

export const dueAtOf = (due: string | null) =>
  due === null ? null : new Date(`${due}${UTC_MIDNIGHT}`);

export const citedSegment = (cites: ReadonlyArray<string>, context: MirrorContext) =>
  Array.findFirst(cites, (cite) =>
    pipe(
      Option.fromNullable(SUMMARY_CITE.exec(cite)?.[1]),
      Option.flatMap((seq) => HashMap.get(context.segmentsBySeq, Number(seq))),
    ),
  );

export const segmentQuote = (text: string) => {
  const spoken = safeText(text);

  if (spoken.length === 0) return null;

  return spoken.length <= MEMORY_QUOTE_MAX_LENGTH
    ? spoken
    : `${spoken.slice(0, MEMORY_QUOTE_MAX_LENGTH - 1).trimEnd()}…`;
};

export interface CallProvenanceOptions {
  readonly authorMemberId: string | null;
  readonly context: MirrorContext;
  readonly segment: Option.Option<MirrorSegment>;
}

export const callProvenance = ({
  authorMemberId,
  context,
  segment,
}: CallProvenanceOptions): MemoryProvenanceInput => ({
  source: {
    sourceKind: "call",
    callId: context.call.id,
    postId: context.call.postId,
    transcriptVersion: context.transcriptVersion,
    segment: Option.getOrNull(
      Option.map(segment, ({ id, seq, startMs }) => ({ id, seq, startMs })),
    ),
  },
  authorMemberId,
  observedAt: new Date(
    context.originMs +
      Option.getOrElse(
        Option.map(segment, ({ startMs }) => startMs),
        () => 0,
      ),
  ),
  quote: Option.getOrNull(
    Option.flatMap(segment, ({ text }) => Option.fromNullable(segmentQuote(text))),
  ),
});

export interface MirrorWriteOptions {
  readonly aboutMemberId: string | null;
  readonly context: MirrorContext;
  readonly dueAt: Date | null;
  readonly entities: ReadonlyArray<MemoryEntityWrite>;
  readonly kind: (typeof MIRRORED_KINDS)[number];
  readonly provenance: MemoryProvenanceInput;
  readonly relations: ReadonlyArray<MemoryRelationWrite>;
  readonly salience: MemorySalience;
  readonly tag: MemoryTag | null;
  readonly text: string;
}

export const mirrorWrite = ({
  context,
  provenance,
  text,
  ...memory
}: MirrorWriteOptions): MemoryWrite => ({
  ...memory,
  scope: context.scope,
  text: mirrorMemoryText(text),
  validUntil: null,
  provenance: [provenance],
  extractionVersion: null,
  recordedAt: context.recordedAt,
});

export const entityWrite = (name: string, type: MemoryEntityType) =>
  pipe(
    Option.liftPredicate(normalizeEntityName(name), (normalizedName) => normalizedName.length > 0),
    Option.map(
      (normalizedName): MemoryEntityWrite => ({
        name,
        normalizedName,
        type,
        memberId: null,
        aliases: [],
      }),
    ),
  );

export const companyEntity = ({ name, normalizedName }: CounterpartRef): MemoryEntityWrite => ({
  name,
  normalizedName,
  type: "organisation",
  memberId: null,
  aliases: [],
});

export const entityWrites = (entities: ReadonlyArray<Option.Option<MemoryEntityWrite>>) =>
  pipe(
    entities,
    Array.getSomes,
    Array.dedupeWith((left, right) => left.normalizedName === right.normalizedName),
  );

export interface FigureRelationOptions {
  readonly company: CounterpartRef;
  readonly label: string;
  readonly relation: typeof STATED_RELATION | typeof WAS_TOLD_RELATION;
}

export const figureRelation = ({ company, label, relation }: FigureRelationOptions) =>
  pipe(
    Option.liftPredicate(
      normalizeEntityName(label),
      (objectNormalized) => objectNormalized.length > 0,
    ),
    Option.map(
      (objectNormalized): MemoryRelationWrite => ({
        subjectName: company.name,
        subjectNormalized: company.normalizedName,
        relation: normalizeRelationName(relation),
        objectName: label,
        objectNormalized,
      }),
    ),
  );

export interface FigureKeyParts {
  readonly objectNormalized: string;
  readonly relation: string;
  readonly subjectNormalized: string;
}

export const figureKey = ({ objectNormalized, relation, subjectNormalized }: FigureKeyParts) =>
  [subjectNormalized, relation, objectNormalized].join(FIGURE_KEY_SEPARATOR);

export const figureKeyOf = (relations: ReadonlyArray<FigureKeyParts>) =>
  pipe(
    Array.findFirst(
      relations,
      ({ relation }) => relation === STATED_RELATION || relation === WAS_TOLD_RELATION,
    ),
    Option.map(figureKey),
  );
