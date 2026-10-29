import type { Prisma } from "@reintersect/database";
import type {
  MemoryKind,
  MemoryProvenanceInput,
  MemoryProvenanceRow,
  MemoryRecordedRow,
  MemoryRetractionReason,
  MemoryRow,
  MemorySalience,
  MemoryScope,
  MemorySource,
  MemoryTag,
  MemoryWrite,
} from "#schema/index";
import { createId } from "@paralleldrive/cuid2";
import { Match, Option, pipe, Schema } from "effect";
import { MemoryTagSchema, parseScopeKey, scopeKey, sourceKey } from "#schema/index";

export const MEMORY_ROW_SELECT = {
  id: true,
  organizationId: true,
  scopeKey: true,
  repositoryFullName: true,
  kind: true,
  text: true,
  salience: true,
  contentHash: true,
  aboutMemberId: true,
  validUntil: true,
  dueAt: true,
  keptAt: true,
  tag: true,
  lastUsedAt: true,
  useCount: true,
  extractionVersion: true,
  supersededAt: true,
  supersededById: true,
  forgottenAt: true,
  forgottenByMemberId: true,
  retiredAt: true,
  retractedReason: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AgentMemorySelect;

export const MEMORY_PROVENANCE_SELECT = {
  id: true,
  memoryId: true,
  sourceKind: true,
  sourceKey: true,
  authorMemberId: true,
  conversationId: true,
  userMessageId: true,
  assistantMessageId: true,
  eventId: true,
  codingCommandId: true,
  codingSessionId: true,
  postId: true,
  replyId: true,
  decisionId: true,
  externalRef: true,
  externalUrl: true,
  callId: true,
  callTranscriptVersion: true,
  callSegmentSeq: true,
  callSegmentStartMs: true,
  fileUploadId: true,
  memberChatMessageId: true,
  quote: true,
  observedAt: true,
  createdAt: true,
} satisfies Prisma.AgentMemoryProvenanceSelect;

export const MEMORY_SCOPE_COLUMN_SELECT = {
  organizationId: true,
  scopeKind: true,
  scopeKey: true,
  memberId: true,
  teamId: true,
  repositoryId: true,
  repositoryFullName: true,
} satisfies Prisma.AgentMemorySelect;

export interface MemoryScopeColumns {
  readonly organizationId: string;
  readonly scopeKind: MemoryScope["kind"];
  readonly scopeKey: string;
  readonly memberId: string | null;
  readonly teamId: string | null;
  readonly repositoryId: string | null;
  readonly repositoryFullName: string | null;
}

export const memoryScopeColumns = (scope: MemoryScope): MemoryScopeColumns => ({
  organizationId: scope.organizationId,
  scopeKind: scope.kind,
  scopeKey: scopeKey(scope),
  memberId: scope.kind === "member" ? scope.memberId : null,
  teamId: scope.kind === "circle" ? scope.teamId : null,
  repositoryId: scope.kind === "repository" ? scope.repositoryId : null,
  repositoryFullName: scope.kind === "repository" ? scope.repositoryFullName : null,
});

export const memoryPairColumns = (scope: MemoryScope) => ({
  pairMemberAId: scope.kind === "pair" ? scope.memberAId : null,
  pairMemberBId: scope.kind === "pair" ? scope.memberBId : null,
});

export interface MemorySourceColumns {
  readonly conversationId: string | null;
  readonly userMessageId: string | null;
  readonly assistantMessageId: string | null;
  readonly eventId: string | null;
  readonly codingCommandId: string | null;
  readonly codingSessionId: string | null;
  readonly postId: string | null;
  readonly replyId: string | null;
  readonly decisionId: string | null;
  readonly externalRef: string | null;
  readonly externalUrl: string | null;
  readonly externalTitle: string | null;
  readonly connectorResourceId: string | null;
  readonly callId: string | null;
  readonly callTranscriptVersion: number | null;
  readonly callSegmentSeq: number | null;
  readonly callSegmentStartMs: number | null;
  readonly fileUploadId: string | null;
  readonly memberChatMessageId: string | null;
  readonly appInstallId: string | null;
  readonly storyId: string | null;
  readonly storySteerId: string | null;
}

const EMPTY_SOURCE_COLUMNS = {
  conversationId: null,
  userMessageId: null,
  assistantMessageId: null,
  eventId: null,
  codingCommandId: null,
  codingSessionId: null,
  postId: null,
  replyId: null,
  decisionId: null,
  externalRef: null,
  externalUrl: null,
  externalTitle: null,
  connectorResourceId: null,
  callId: null,
  callTranscriptVersion: null,
  callSegmentSeq: null,
  callSegmentStartMs: null,
  fileUploadId: null,
  memberChatMessageId: null,
  appInstallId: null,
  storyId: null,
  storySteerId: null,
} satisfies Omit<MemorySourceColumns, "sourceKind" | "sourceKey">;

const memorySourceColumns = Match.type<MemorySource>().pipe(
  Match.discriminatorsExhaustive("sourceKind")({
    agentConversation: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      conversationId: source.conversationId,
      userMessageId: source.userMessageId ?? null,
      assistantMessageId: source.assistantMessageId ?? null,
      eventId: source.eventId ?? null,
    }),
    codingCommand: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      conversationId: source.conversationId,
      codingCommandId: source.codingCommandId,
    }),
    codingSession: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      codingSessionId: source.codingSessionId,
    }),
    post: (source) => ({ ...EMPTY_SOURCE_COLUMNS, postId: source.postId }),
    reply: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      postId: source.postId,
      replyId: source.replyId,
    }),
    decision: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      postId: source.postId,
      decisionId: source.decisionId,
    }),
    call: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      postId: source.postId,
      callId: source.callId,
      callTranscriptVersion: source.transcriptVersion,
      callSegmentSeq: source.segment?.seq ?? null,
      callSegmentStartMs: source.segment?.startMs ?? null,
    }),
    manual: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      conversationId: source.conversationId ?? null,
    }),
    connector: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      eventId: source.eventId,
      externalRef: source.externalRef,
      externalUrl: source.externalUrl,
      connectorResourceId: source.connectorResourceId ?? null,
    }),
    fileUpload: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      fileUploadId: source.fileUploadId,
      postId: source.postId ?? null,
      replyId: source.replyId ?? null,
      conversationId: source.conversationId ?? null,
    }),
    directMessage: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      memberChatMessageId: source.memberChatMessageId,
    }),
    app: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      appInstallId: source.appInstallId,
      externalUrl: source.externalUrl ?? null,
      externalTitle: source.externalTitle ?? null,
    }),
    storyEdit: (source) => ({
      ...EMPTY_SOURCE_COLUMNS,
      storyId: source.storyId,
      storySteerId: source.storySteerId,
      externalUrl: source.passageUrl ?? null,
    }),
  }),
);

export const memoryProvenanceColumns = ({
  authorMemberId,
  observedAt,
  quote,
  source,
}: MemoryProvenanceInput) => ({
  ...memorySourceColumns(source),
  sourceKind: source.sourceKind,
  sourceKey: sourceKey(source),
  authorMemberId,
  quote,
  observedAt,
});

export interface MemoryGraphRowsOptions {
  readonly memory: MemoryWrite;
  readonly memoryId: string;
  readonly organizationId: string;
  readonly scopeKey: string;
}

export const memoryGraphRows = ({
  memory,
  memoryId,
  organizationId,
  scopeKey: key,
}: MemoryGraphRowsOptions) => ({
  entities: memory.entities.map(
    (entity): Prisma.AgentMemoryEntityCreateManyInput => ({
      id: createId(),
      organizationId,
      scopeKey: key,
      memoryId,
      name: entity.name,
      normalizedName: entity.normalizedName,
      type: entity.type,
      memberId: entity.memberId,
      personId: entity.personId ?? null,
      createdAt: memory.recordedAt,
    }),
  ),
  relations: memory.relations.map(
    (relation): Prisma.AgentMemoryRelationCreateManyInput => ({
      id: createId(),
      organizationId,
      scopeKey: key,
      memoryId,
      subjectNormalized: relation.subjectNormalized,
      subjectName: relation.subjectName,
      relation: relation.relation,
      objectNormalized: relation.objectNormalized,
      objectName: relation.objectName,
      createdAt: memory.recordedAt,
    }),
  ),
  aliases: memory.entities.flatMap((entity) =>
    entity.aliases.map(
      (alias): Prisma.AgentMemoryEntityAliasCreateManyInput => ({
        id: createId(),
        organizationId,
        scopeKey: key,
        memoryId,
        alias: alias.alias,
        aliasNormalized: alias.normalized,
        canonicalName: entity.name,
        canonicalNormalized: entity.normalizedName,
        memberId: entity.memberId,
        source: "extraction",
        createdAt: memory.recordedAt,
      }),
    ),
  ),
});

export interface MemoryRowRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly scopeKey: string;
  readonly repositoryFullName: string | null;
  readonly kind: MemoryKind;
  readonly text: string;
  readonly salience: MemorySalience;
  readonly contentHash: string;
  readonly aboutMemberId: string | null;
  readonly validUntil: Date | null;
  readonly dueAt: Date | null;
  readonly keptAt: Date | null;
  readonly tag: string | null;
  readonly lastUsedAt: Date | null;
  readonly useCount: number;
  readonly extractionVersion: string | null;
  readonly supersededAt: Date | null;
  readonly supersededById: string | null;
  readonly forgottenAt: Date | null;
  readonly forgottenByMemberId: string | null;
  readonly retiredAt: Date | null;
  readonly retractedReason: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

const RETRACTION_REASON = "source_removed" satisfies MemoryRetractionReason;

const retractionReason = (value: string | null) => (value === RETRACTION_REASON ? value : null);

export const ANSWER_STYLE_TAG = "answer_style" satisfies MemoryTag;

export const CALL_NOTE_TAG = "call_note" satisfies MemoryTag;

const isMemoryTag = Schema.is(MemoryTagSchema);

export const memoryTag = (value: string | null) => (isMemoryTag(value) ? value : null);

export const WITHOUT_CALL_NOTES_WHERE = {
  OR: [{ tag: null }, { tag: { not: CALL_NOTE_TAG } }],
} satisfies Prisma.AgentMemoryWhereInput;

export const callNotesOnlyFor = (memberId: string) =>
  ({
    OR: [...WITHOUT_CALL_NOTES_WHERE.OR, { aboutMemberId: memberId }],
  }) satisfies Prisma.AgentMemoryWhereInput;

export interface MemoryScopeRowColumns {
  readonly organizationId: string;
  readonly scopeKey: string;
  readonly repositoryFullName: string | null;
}

export const memoryRowScope = (row: MemoryScopeRowColumns) =>
  pipe(
    parseScopeKey({ organizationId: row.organizationId, scopeKey: row.scopeKey }),
    Option.map(
      (scope): MemoryScope =>
        scope.kind === "repository"
          ? { ...scope, repositoryFullName: row.repositoryFullName }
          : scope,
    ),
  );

export const toMemoryRow = (row: MemoryRowRecord) =>
  pipe(
    memoryRowScope(row),
    Option.map(
      (scope): MemoryRow => ({
        id: row.id,
        organizationId: row.organizationId,
        scope,
        kind: row.kind,
        text: row.text,
        salience: row.salience,
        contentHash: row.contentHash,
        aboutMemberId: row.aboutMemberId,
        validUntil: row.validUntil,
        dueAt: row.dueAt,
        keptAt: row.keptAt,
        tag: memoryTag(row.tag),
        lastUsedAt: row.lastUsedAt,
        useCount: row.useCount,
        extractionVersion: row.extractionVersion,
        supersededById: row.supersededById,
        supersededAt: row.supersededAt,
        forgottenAt: row.forgottenAt,
        forgottenByMemberId: row.forgottenByMemberId,
        retractedReason: retractionReason(row.retractedReason),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }),
    ),
  );

export const toMemoryRecordedRow = (
  row: MemoryRowRecord & { readonly provenance: ReadonlyArray<MemoryProvenanceRow> },
) =>
  pipe(
    toMemoryRow(row),
    Option.map((memory): MemoryRecordedRow => ({ ...memory, provenance: row.provenance })),
  );
