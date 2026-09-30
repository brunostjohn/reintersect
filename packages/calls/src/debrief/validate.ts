import type { CallSummary } from "#schema/summary";
import type {
  CallDebriefCandidate,
  CallDebriefDrop,
  CallDebriefDropReason,
  CallDebriefValidation,
} from "./types";
import type { CallDebriefAnnotationWireGeneration, CallDebriefWireGeneration } from "./wire";
import { Array, Either, HashMap, HashSet, Option, pipe, Schema } from "effect";
import {
  CALL_DEBRIEF_LIMITS,
  CALL_DEBRIEF_MEMORY_CITE_PREFIX,
  CALL_DEBRIEF_SCHEMA_VERSION,
  type CallDebrief,
  type CallDebriefAnnotation,
  CallDebriefAnnotationSchema,
  type CallDebriefCarried,
  CallDebriefLedeSchema,
  isCallDebriefEmpty,
} from "#schema/debrief";
import { segmentCiteSeq } from "./cites";
import {
  annotationDrop,
  EMPTY_ANNOTATION_FOLD,
  keepAnnotation,
  settleAnnotations,
  withDrop,
} from "./keep";
import { parseCallDebriefRef } from "./refs";

const STRAY_CITE_TOKEN =
  /\s*[[(]\s*(?:s\d+|mem_[A-Za-z0-9]+)(?:\s*[,;]\s*(?:s\d+|mem_[A-Za-z0-9]+))*\s*[\])]/g;

const BARE_MEMORY_CITE = /\bmem_[A-Za-z0-9]+\b/g;

const EM_DASH = /\s*—\s*/g;

const SENTENCE_BREAK = /(?<=[.!?])\s+/;

const JUDGMENT =
  /\b(?:seem(?:s|ed|ingly)?|apparently|appear(?:s|ed)? to|(?:clearly|obviously|visibly) (?:wants?|wanted|worried|frustrated|annoyed|unhappy|upset|excited)|(?:is|are|was|were|feels?|felt|looks?|looked|sounds?|sounded|got|became|grew) (?:so |very |quite |a bit |a little |clearly |visibly )?(?:worried|frustrated|annoyed|nervous|defensive|evasive|upset|angry|irritated|impatient|anxious|uneasy|uncomfortable|unhappy|disappointed|skeptical|sceptical|suspicious|dishonest|confused|excited|eager|hesitant|reluctant))\b/i;

interface CiteContext {
  readonly segmentSeqs: HashSet.HashSet<number>;
  readonly candidates: HashMap.HashMap<string, CallDebriefCandidate>;
}

interface ResolvedCites {
  readonly cites: readonly string[];
  readonly memories: readonly CallDebriefCandidate[];
}

interface TextLimits {
  readonly maxLength: number;
  readonly maxSentences: number;
}

const cleanText = (text: string) =>
  text
    .replace(STRAY_CITE_TOKEN, "")
    .replace(BARE_MEMORY_CITE, "")
    .replace(EM_DASH, ", ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

const sentenceCount = (text: string) =>
  Array.filter(text.split(SENTENCE_BREAK), (part) => part.trim().length > 0).length;

const textIssue = (text: string, { maxLength, maxSentences }: TextLimits) =>
  Array.findFirst(
    [
      { reason: "empty_text" as const, failed: text.length === 0 },
      { reason: "too_long" as const, failed: text.length > maxLength },
      { reason: "too_many_sentences" as const, failed: sentenceCount(text) > maxSentences },
      { reason: "judgment" as const, failed: JUDGMENT.test(text) },
    ],
    ({ failed }) => failed,
  ).pipe(Option.map(({ reason }) => reason));

const checkText = (
  raw: string,
  limits: TextLimits,
): Either.Either<string, CallDebriefDropReason> => {
  const text = cleanText(raw);

  return Option.match(textIssue(text, limits), {
    onNone: () => Either.right(text),
    onSome: Either.left,
  });
};

const resolveCite = (cite: string, context: CiteContext) =>
  Option.orElse(
    pipe(
      segmentCiteSeq(cite),
      Option.filter((seq) => HashSet.has(context.segmentSeqs, seq)),
      Option.map(() => ({ cite, memory: Option.none<CallDebriefCandidate>() })),
    ),
    () =>
      Option.map(HashMap.get(context.candidates, cite), (candidate) => ({
        cite: `${CALL_DEBRIEF_MEMORY_CITE_PREFIX}${candidate.memoryId}`,
        memory: Option.some(candidate),
      })),
  );

interface ResolveCitesOptions {
  readonly raw: readonly string[];
  readonly context: CiteContext;
  readonly maxItems: number;
}

const resolveCites = ({
  raw,
  context,
  maxItems,
}: ResolveCitesOptions): Either.Either<ResolvedCites, CallDebriefDropReason> => {
  const cites = Array.dedupe(Array.map(raw, (cite) => cite.trim()));

  if (cites.length === 0) return Either.left("missing_cite");

  const resolved = Array.map(cites, (cite) => resolveCite(cite, context));

  if (!Array.every(resolved, Option.isSome)) return Either.left("unknown_cite");

  const found = Array.getSomes(resolved);
  const [segments, memories] = Array.partition(found, ({ memory }) => Option.isSome(memory));

  if (memories.length === 0) return Either.left("no_memory_cite");

  return Either.right({
    cites: Array.take(
      Array.map([...memories, ...segments], ({ cite }) => cite),
      maxItems,
    ),
    memories: Array.getSomes(Array.map(memories, ({ memory }) => memory)),
  });
};

const decodeLine = <A, I>(schema: Schema.Schema<A, I>, value: unknown) =>
  Either.mapLeft(Schema.decodeUnknownEither(schema)(value), (): CallDebriefDropReason => "invalid");

interface ValidateOptions {
  readonly context: CiteContext;
  readonly summary: CallSummary;
  readonly consistencyEnabled: boolean;
}

const validateLede = (
  lede: NonNullable<CallDebriefWireGeneration["lede"]>,
  { context }: ValidateOptions,
) =>
  Either.flatMap(
    checkText(lede.text, {
      maxLength: CALL_DEBRIEF_LIMITS.ledeText,
      maxSentences: CALL_DEBRIEF_LIMITS.ledeSentences,
    }),
    (text) =>
      Either.flatMap(
        resolveCites({ raw: lede.cites, context, maxItems: CALL_DEBRIEF_LIMITS.ledeCites }),
        ({ cites }) => decodeLine(CallDebriefLedeSchema, { text, cites }),
      ),
  );

interface SupportsKindOptions {
  readonly kind: CallDebriefAnnotationWireGeneration["kind"];
  readonly memories: readonly CallDebriefCandidate[];
  readonly consistencyEnabled: boolean;
}

const supportsKind = ({ kind, memories, consistencyEnabled }: SupportsKindOptions) =>
  kind !== "consistency" ||
  (consistencyEnabled && Array.some(memories, ({ group }) => group === "consistency"));

const validateAnnotation = (
  wire: CallDebriefAnnotationWireGeneration,
  { context, summary, consistencyEnabled }: ValidateOptions,
): Either.Either<CallDebriefAnnotation, CallDebriefDropReason> =>
  Option.match(parseCallDebriefRef(wire.ref, summary), {
    onNone: () => Either.left("invalid_target"),
    onSome: (target) =>
      Either.flatMap(
        checkText(wire.text, {
          maxLength: CALL_DEBRIEF_LIMITS.annotationText,
          maxSentences: Number.POSITIVE_INFINITY,
        }),
        (text) =>
          Either.flatMap(
            resolveCites({
              raw: wire.cites,
              context,
              maxItems: CALL_DEBRIEF_LIMITS.annotationCites,
            }),
            ({ cites, memories }) =>
              supportsKind({ kind: wire.kind, memories, consistencyEnabled })
                ? decodeLine(CallDebriefAnnotationSchema, { target, kind: wire.kind, text, cites })
                : Either.left("consistency_unsupported"),
          ),
      ),
  });

export interface ValidateCallDebriefOptions {
  readonly wire: CallDebriefWireGeneration;
  readonly summary: CallSummary;
  readonly segmentSeqs: readonly number[];
  readonly candidates: readonly CallDebriefCandidate[];
  readonly consistencyEnabled: boolean;
  readonly carried: readonly CallDebriefCarried[];
}

export const validateCallDebrief = ({
  wire,
  summary,
  segmentSeqs,
  candidates,
  consistencyEnabled,
  carried,
}: ValidateCallDebriefOptions): CallDebriefValidation => {
  const options: ValidateOptions = {
    context: {
      segmentSeqs: HashSet.fromIterable(segmentSeqs),
      candidates: HashMap.fromIterable(
        Array.map(candidates, (candidate) => [candidate.alias, candidate] as const),
      ),
    },
    summary,
    consistencyEnabled,
  };
  const lede = Option.map(Option.fromNullable(wire.lede), (value) => validateLede(value, options));
  const annotations = settleAnnotations(
    Array.reduce(wire.annotations, EMPTY_ANNOTATION_FOLD, (fold, line, index) =>
      Either.match(validateAnnotation(line, options), {
        onLeft: (reason) => withDrop(fold, annotationDrop(index, reason)),
        onRight: (annotation) => keepAnnotation(fold, { index, annotation }),
      }),
    ),
  );
  const ledeDrops = Option.match(Option.flatMap(lede, Either.getLeft), {
    onNone: (): readonly CallDebriefDrop[] => [],
    onSome: (reason): readonly CallDebriefDrop[] => [{ line: "lede", index: 0, reason }],
  });
  const debrief: CallDebrief = {
    schemaVersion: CALL_DEBRIEF_SCHEMA_VERSION,
    lede: Option.getOrNull(Option.flatMap(lede, Either.getRight)),
    annotations: annotations.annotations,
    carried,
  };

  return {
    debrief: Option.liftPredicate(debrief, (value) => !isCallDebriefEmpty(value)),
    drops: [...ledeDrops, ...annotations.drops],
  };
};
