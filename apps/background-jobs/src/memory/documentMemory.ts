import type {
  MemoryRecordOperation,
  MemoryScope,
  MemorySourceFileUpload,
} from "@reintersect/agent-memory";
import type { DocumentMemoryLocation, DocumentMemoryUploader } from "#memory/types";
import {
  AgentMemory,
  normalizeMemoryText,
  scopeKey,
  scrubSecretShapes,
  sourceKey,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Match, Option, pipe } from "effect";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

export const DOCUMENT_MEMORY_MAX_WORDS = 60;

const SENTENCE_BREAK = /(?<=[.!?]["')\]]?) /u;
const WORD_BREAK = " ";

const wordCount = (text: string) => text.split(WORD_BREAK).length;

export const documentMemoryText = (summaryText: string) => {
  const text = scrubSecretShapes(normalizeMemoryText(summaryText));

  if (text.length === 0 || wordCount(text) <= DOCUMENT_MEMORY_MAX_WORDS) return text;

  const sentences = text.split(SENTENCE_BREAK);
  const totals = Array.drop(
    Array.scan(sentences, 0, (total, sentence) => total + wordCount(sentence)),
    1,
  );
  const kept = pipe(
    Array.zip(sentences, totals),
    Array.takeWhile(([, total]) => total <= DOCUMENT_MEMORY_MAX_WORDS),
    Array.map(([sentence]) => sentence),
  );

  return Array.isNonEmptyReadonlyArray(kept)
    ? Array.join(kept, " ")
    : `${Array.join(Array.take(text.split(WORD_BREAK), DOCUMENT_MEMORY_MAX_WORDS), " ")}…`;
};

export interface DocumentMemoryTargetOptions {
  readonly location: DocumentMemoryLocation;
  readonly organizationId: string;
  readonly uploaderMemberId: string;
}

type DocumentMemoryAnchor = Pick<MemorySourceFileUpload, "conversationId" | "postId" | "replyId">;

const target = (scope: MemoryScope, anchor: DocumentMemoryAnchor) => ({ anchor, scope });

export const documentMemoryTarget = ({
  location,
  organizationId,
  uploaderMemberId,
}: DocumentMemoryTargetOptions) => {
  const circle = (teamId: string): MemoryScope => ({ kind: "circle", organizationId, teamId });
  const personal: MemoryScope = { kind: "member", organizationId, memberId: uploaderMemberId };

  return Match.value(location).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ postId, teamId }) => target(circle(teamId), { postId }),
      reply: ({ postId, replyId, teamId }) => target(circle(teamId), { postId, replyId }),
      conversation: ({ circleIds, conversationId }) =>
        target(Option.match(Array.head(circleIds), { onNone: () => personal, onSome: circle }), {
          conversationId,
        }),
      message: () => target(personal, {}),
    }),
  );
};

export interface RecordDocumentMemoryOptions {
  readonly createdAt: Date;
  readonly fileUploadId: string;
  readonly location: DocumentMemoryLocation;
  readonly organizationId: string;
  readonly revision: number;
  readonly summaryText: string;
  readonly uploader: DocumentMemoryUploader;
}

const revisionRecorded = Effect.fn("memory.documentMemory.recorded")(function* ({
  fileUploadId,
  organizationId,
  revision,
}: Pick<RecordDocumentMemoryOptions, "fileUploadId" | "organizationId" | "revision">) {
  const db = yield* PrismaService;

  const row = yield* db.agentMemoryProvenance.findFirst({
    where: {
      fileUploadId,
      memory: { organizationId },
      sourceKey: sourceKey({ sourceKind: "fileUpload", fileUploadId, revision }),
    },
    select: { id: true },
  });

  return row !== null;
});

const previousDocumentMemory = Effect.fn("memory.documentMemory.previous")(function* ({
  fileUploadId,
  scope,
}: {
  readonly fileUploadId: string;
  readonly scope: MemoryScope;
}) {
  const db = yield* PrismaService;

  const row = yield* db.agentMemory.findFirst({
    where: {
      organizationId: scope.organizationId,
      scopeKey: scopeKey(scope),
      kind: "knowledge",
      provenance: { some: { sourceKind: "fileUpload", fileUploadId } },
      ...AGENT_MEMORY_CURRENT_WHERE,
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  return Option.map(Option.fromNullable(row), ({ id }) => id);
});

export const recordDocumentMemory = Effect.fn("memory.documentMemory.record")(function* (
  options: RecordDocumentMemoryOptions,
) {
  const agentMemory = yield* AgentMemory;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const { createdAt, fileUploadId, location, organizationId, revision, uploader } = options;
  const text = documentMemoryText(options.summaryText);

  if (text.length === 0) return;

  const enabled = yield* memoryEnabled({ organizationId, userId: uploader.userId });

  if (!enabled) return yield* logMemoryOff({ job: "summarize-document", organizationId });
  if (yield* revisionRecorded({ fileUploadId, organizationId, revision })) return;

  const { anchor, scope } = documentMemoryTarget({
    location,
    organizationId,
    uploaderMemberId: uploader.memberId,
  });
  const previousId = yield* previousDocumentMemory({ fileUploadId, scope });
  const memory = {
    scope,
    kind: "knowledge" as const,
    text,
    salience: "useful" as const,
    aboutMemberId: null,
    validUntil: null,
    dueAt: null,
    tag: null,
    entities: [],
    relations: [],
    provenance: [
      {
        source: { sourceKind: "fileUpload" as const, fileUploadId, revision, ...anchor },
        authorMemberId: uploader.memberId,
        observedAt: createdAt,
        quote: null,
      },
    ],
    extractionVersion: null,
    recordedAt: new Date(yield* Clock.currentTimeMillis),
  };
  const operation = Option.match(previousId, {
    onNone: (): MemoryRecordOperation => ({ operation: "add", memory }),
    onSome: (supersedesId): MemoryRecordOperation => ({
      operation: "supersede",
      supersedesId,
      memory,
    }),
  });
  const recorded = yield* agentMemory.record({
    extractionVersion: null,
    operations: [operation],
    organizationId,
  });
  const syncIds = Array.dedupe([
    ...Array.map(recorded.added, ({ id }) => id),
    ...Array.map(recorded.superseded, ({ previousId: supersededId }) => supersededId),
  ]);

  yield* Effect.annotateCurrentSpan({
    "memory.document.added": recorded.added.length,
    "memory.document.superseded": recorded.superseded.length,
  });
  yield* Effect.forEach(syncIds, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
    concurrency: 1,
    discard: true,
  });
  yield* memoryScheduling
    .scheduleProfileRefresh({ organizationId, scopeKey: scopeKey(scope) })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(recorded.touchedScopes)));
});
