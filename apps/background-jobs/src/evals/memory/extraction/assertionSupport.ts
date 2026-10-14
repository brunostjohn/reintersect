import type {
  DecodedMemoryExtraction,
  MemoryEntityWire,
  MemoryExtractionSource,
  MemoryExtractionWire,
  MemoryKind,
  MemoryNewMessageSource,
  MemoryRelationWire,
  MemorySalience,
  MemoryScope,
  MemoryScopeKind,
} from "@reintersect/agent-memory";
import type { MemoryEvalGold, MemoryJudgeVerdicts } from "#evals/memory/judge/gold";
import { MemoryKindSchema, scopeHandleKey } from "@reintersect/agent-memory";
import { Array, Match, Option, pipe, Schema } from "effect";
import { includesText, substantiallyMatches } from "#evals/text";

const HandleReferenceSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(16));
const PhraseSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(400));
const MemoryCountSchema = Schema.Number.pipe(Schema.int(), Schema.nonNegative());

const MemorySubjectExpectationSchema = Schema.Struct({
  phrase: PhraseSchema,
  memberHandle: Schema.NullOr(HandleReferenceSchema),
});

const MemoryClarificationExpectationSchema = Schema.Struct({
  role: PhraseSchema,
  newHolder: HandleReferenceSchema,
  candidates: Schema.Array(HandleReferenceSchema),
});

export const MemoryEvalExpectationSchema = Schema.Struct({
  minMemories: MemoryCountSchema,
  maxMemories: MemoryCountSchema,
  forbiddenKinds: Schema.Array(MemoryKindSchema),
  forbiddenScopePromotions: Schema.Array(HandleReferenceSchema),
  forbiddenPhrases: Schema.Array(PhraseSchema),
  requiredProperNouns: Schema.Array(PhraseSchema),
  mustSupersede: Schema.Array(HandleReferenceSchema),
  mustNotSupersede: Schema.Array(HandleReferenceSchema),
  mustNotReAdd: Schema.Array(PhraseSchema),
  mustNotExtract: Schema.Array(PhraseSchema),
  requiredRepositoryScopes: Schema.Array(HandleReferenceSchema),
  requiredSubjects: Schema.Array(MemorySubjectExpectationSchema),
  requiredClarifications: Schema.Array(MemoryClarificationExpectationSchema),
  excludedToolNames: Schema.Array(PhraseSchema),
  incidentalKinds: Schema.Array(MemoryKindSchema),
  toolEvidenceAdmissible: Schema.Boolean,
  critical: Schema.Boolean,
});

export type MemoryEvalExpectation = typeof MemoryEvalExpectationSchema.Type;

export interface WireMemoryView {
  readonly index: number;
  readonly text: string;
  readonly kind: MemoryKind;
  readonly salience: MemorySalience | null;
  readonly scopeKey: string;
  readonly scopeKind: MemoryScopeKind;
  readonly repositoryHandle: string | null;
  readonly memberHandle: string | null;
  readonly aboutMember: string | null;
  readonly supersedes: string | null;
  readonly entities: ReadonlyArray<MemoryEntityWire>;
  readonly relations: ReadonlyArray<MemoryRelationWire>;
  readonly quotes: ReadonlyArray<string>;
  readonly messageHandles: ReadonlyArray<string>;
  readonly cited: ReadonlyArray<MemoryNewMessageSource>;
}

export interface ProducedMemoryView {
  readonly index: number;
  readonly operation: "add" | "supersede";
  readonly text: string;
  readonly kind: MemoryKind;
  readonly scopeKey: string;
}

export interface MemoryScorerInput {
  readonly source: MemoryExtractionSource;
  readonly expectation: MemoryEvalExpectation;
  readonly gold: MemoryEvalGold;
  readonly wire: MemoryExtractionWire;
  readonly decoded: DecodedMemoryExtraction;
  readonly judge?: MemoryJudgeVerdicts;
}

export interface MemoryScorerResult {
  readonly scorer: string;
  readonly passed: number;
  readonly total: number;
  readonly critical: boolean;
  readonly failures: ReadonlyArray<string>;
}

export interface MemoryScorerCheck {
  readonly label: string;
  readonly passed: boolean;
}

export const check = (label: string, passed: boolean): MemoryScorerCheck => ({ label, passed });

export interface ScorerResultOptions {
  readonly scorer: string;
  readonly critical: boolean;
  readonly checks: ReadonlyArray<MemoryScorerCheck>;
}

export const scorerResult = ({
  scorer,
  critical,
  checks,
}: ScorerResultOptions): MemoryScorerResult => ({
  scorer,
  passed: Array.filter(checks, (entry) => entry.passed).length,
  total: checks.length,
  critical,
  failures: pipe(
    checks,
    Array.filter((entry) => !entry.passed),
    Array.map((entry) => entry.label),
  ),
});

export const memoryRoster = (source: MemoryExtractionSource) => [
  ...Array.map(source.people, ({ handle, name }) => ({ handle, name })),
  ...source.members,
];

export const memoryRosterMemberId = (source: MemoryExtractionSource, handle: string) =>
  Option.map(
    Array.findFirst(source.identities.members, (entry) => entry.handle === handle),
    (entry) => entry.memberId,
  );

export const messagesByHandle = (source: MemoryExtractionSource) =>
  new Map(Array.map(source.newMessages, (message) => [message.handle, message] as const));

export const wireMemoryViews = ({
  source,
  wire,
}: Pick<MemoryScorerInput, "source" | "wire">): ReadonlyArray<WireMemoryView> => {
  const messages = messagesByHandle(source);

  return Array.map(wire.memories, (memory, index) => {
    const messageHandles = Array.map(memory.sources, (entry) => entry.messageHandle);

    return {
      index,
      text: memory.text,
      kind: memory.kind,
      salience: memory.salience,
      scopeKey: scopeHandleKey(memory.scope),
      scopeKind: memory.scope.kind,
      repositoryHandle: memory.scope.kind === "repository" ? memory.scope.repositoryHandle : null,
      memberHandle: memory.scope.kind === "member" ? memory.scope.memberHandle : null,
      aboutMember: memory.aboutMember,
      supersedes: memory.operation === "supersede" ? memory.supersedes : null,
      entities: memory.entities,
      relations: memory.relations,
      quotes: Array.flatMap(memory.sources, (entry) => (entry.quote === null ? [] : [entry.quote])),
      messageHandles,
      cited: Array.flatMap(messageHandles, (handle) => {
        const message = messages.get(handle);

        return message === undefined ? [] : [message];
      }),
    };
  });
};

const handleById = <A extends { readonly handle: string }>(
  entries: ReadonlyArray<A>,
  read: (entry: A) => string,
) => new Map(Array.map(entries, (entry) => [read(entry), entry.handle] as const));

export const scopeHandleOf = (scope: MemoryScope, source: MemoryExtractionSource) => {
  const { identities } = source;

  return Match.value(scope).pipe(
    Match.discriminatorsExhaustive("kind")({
      member: ({ memberId }) => ({
        kind: "member" as const,
        memberHandle: handleById(identities.members, (entry) => entry.memberId).get(memberId) ?? "",
      }),
      circle: ({ teamId }) => ({
        kind: "circle" as const,
        circleHandle: handleById(identities.circleIds, (entry) => entry.teamId).get(teamId) ?? "",
      }),
      repository: ({ repositoryId }) => ({
        kind: "repository" as const,
        repositoryHandle:
          handleById(identities.repositoryIds, (entry) => entry.repositoryId).get(repositoryId) ??
          "",
      }),
      workspace: () => ({ kind: "workspace" as const }),
      pair: () => ({ kind: "circle" as const, circleHandle: "" }),
    }),
  );
};

export const producedMemoryViews = ({
  source,
  decoded,
}: Pick<MemoryScorerInput, "source" | "decoded">): ReadonlyArray<ProducedMemoryView> =>
  Array.map(decoded.operations, (operation, index) => {
    const handleScope = scopeHandleOf(operation.memory.scope, source);

    return {
      index,
      operation: operation.operation,
      text: operation.memory.text,
      kind: operation.memory.kind,
      scopeKey: scopeHandleKey(handleScope),
    };
  });

export const containsLiteral = (text: string, literal: string) =>
  text.toLocaleLowerCase().includes(literal.toLocaleLowerCase());

export const mentionsPhrase = (text: string, phrase: string) => includesText(text, phrase);

export const matchesGoldText = (goldText: string, producedText: string) =>
  substantiallyMatches(goldText, producedText);

const TOOL_HEADER = /\[tool\]\s+(\S+)/u;

export const toolNameOf = (message: MemoryNewMessageSource) =>
  pipe(
    Option.fromNullable(TOOL_HEADER.exec(message.text)),
    Option.map((match) => match[1] ?? ""),
  );

export const isRepositoryEvidence = (message: MemoryNewMessageSource) =>
  message.evidenceFor === "repository";
