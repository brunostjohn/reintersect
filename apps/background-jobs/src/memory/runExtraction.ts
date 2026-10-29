import type {
  DecodedMemoryClarification,
  MemoryExtractionSource,
  MemoryKind,
  MemoryRecordOperation,
  MemorySalience,
  MemoryScope,
  MemoryScopeKind,
  MemoryValidationIssue,
} from "@reintersect/agent-memory";
import type {
  AgentMemoryExtractionTrigger,
  AgentMemorySourceKind,
} from "@reintersect/effect/services";
import type {
  MemoryConversationOwner,
  MemoryModelRoute,
  MemorySubscriptionFallbackReason,
} from "#memory/types";
import { AgentMemory, EXTRACTION_PROMPT_VERSION, scopeKey } from "@reintersect/agent-memory";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { endPromiseRequests } from "#activity/cancelRequests";
import { recordExtractionContradictions } from "#memory/contradictions";
import { attemptMemoryExtraction } from "#memory/extractionGeneration";
import { scheduleMemoryFollowup } from "#memory/followups";
import { gateMemoryExtraction } from "#memory/gate";
import { mirrorScopeOperations } from "#memory/mirrorScopes";
import { applyNearDuplicates } from "#memory/nearDuplicates";
import { type Rescope, rescopeOperations } from "#memory/rescopeOperations";
import { OPENROUTER_ROUTE } from "#memory/route";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

type Operations = ReadonlyArray<MemoryRecordOperation>;

const kindCount = (operations: Operations, kind: MemoryKind) =>
  Array.filter(operations, ({ memory }) => memory.kind === kind).length;

const scopeCount = (operations: Operations, kind: MemoryScopeKind) =>
  Array.filter(operations, ({ memory }) => memory.scope.kind === kind).length;

const salienceCount = (operations: Operations, salience: MemorySalience) =>
  Array.filter(operations, ({ memory }) => memory.salience === salience).length;

const entityCount = (operations: Operations) =>
  Array.reduce(operations, 0, (total, { memory }) => total + memory.entities.length);

const relationCount = (operations: Operations) =>
  Array.reduce(operations, 0, (total, { memory }) => total + memory.relations.length);

const dueOnCount = (operations: Operations) =>
  Array.filter(operations, ({ memory }) => memory.dueAt !== null).length;

const answerStyleCount = (operations: Operations) =>
  Array.filter(operations, ({ memory }) => memory.tag === "answer_style").length;

const coreSalienceCapCount = (issues: ReadonlyArray<MemoryValidationIssue>) =>
  Array.filter(issues, ({ code }) => code === "core_salience_cap").length;

const GATED_EXTRACTION = {
  added: 0,
  blockedByForget: 0,
  clarifications: Array.empty<DecodedMemoryClarification>(),
  droppedInvalid: 0,
  droppedSecret: 0,
  memoryIds: Array.empty<string>(),
  skippedDuplicate: 0,
  superseded: 0,
};

export interface MemoryExtractionAnalyticsContext {
  readonly codingConversation: boolean;
  readonly conversationId?: string;
  readonly insertId: string;
  readonly postId?: string;
  readonly sourceKind: AgentMemorySourceKind;
  readonly toolEvidenceChars: number;
  readonly toolEvidenceParts: number;
  readonly trigger: AgentMemoryExtractionTrigger;
  readonly windowTruncated: boolean;
}

export interface RunMemoryExtractionOptions<E, R> {
  readonly advanceCursor: Effect.Effect<void, E, R>;
  readonly analytics: MemoryExtractionAnalyticsContext;
  readonly mirror?: { readonly from: MemoryScope; readonly to: ReadonlyArray<MemoryScope> };
  readonly rescope?: Rescope;
  readonly now: Date;
  readonly organizationId: string;
  readonly owner: Option.Option<MemoryConversationOwner>;
  readonly route?: MemoryModelRoute;
  readonly routeFallbackReason?: MemorySubscriptionFallbackReason;
  readonly scopeKeys?: ReadonlyArray<string>;
  readonly scopeKinds?: ReadonlyArray<MemoryScopeKind>;
  readonly source: MemoryExtractionSource;
}

export const runMemoryExtraction = Effect.fn("memory.runExtraction")(function* <E, R>({
  advanceCursor,
  analytics,
  mirror,
  now,
  organizationId,
  owner,
  rescope,
  route = OPENROUTER_ROUTE,
  routeFallbackReason,
  scopeKeys,
  scopeKinds,
  source,
}: RunMemoryExtractionOptions<E, R>) {
  const agentMemory = yield* AgentMemory;
  const analyticsService = yield* AnalyticsService;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const gate = yield* gateMemoryExtraction({
    insertId: analytics.insertId,
    owner,
    source,
    trigger: analytics.trigger,
  });

  if (!gate.extract) {
    yield* advanceCursor;

    return GATED_EXTRACTION;
  }

  const startedAt = yield* Clock.currentTimeMillis;
  const attempt = yield* attemptMemoryExtraction({
    now,
    source,
    route,
    trigger: analytics.trigger,
  });
  const { dropped, issues } = attempt.decoded;
  const scoped = rescopeOperations(
    Array.filter(
      attempt.decoded.operations,
      ({ memory }) =>
        (scopeKinds === undefined || Array.contains(scopeKinds, memory.scope.kind)) &&
        (scopeKeys === undefined || Array.contains(scopeKeys, scopeKey(memory.scope))),
    ),
    rescope,
  );
  const operations =
    mirror === undefined
      ? scoped
      : yield* mirrorScopeOperations({ ...mirror, operations: scoped, organizationId });
  const near = yield* applyNearDuplicates({ operations, organizationId });
  const written = near.operations;
  const recorded = yield* agentMemory.record({
    extractionVersion: EXTRACTION_PROMPT_VERSION,
    operations: written,
    organizationId,
  });
  const syncIds = Array.dedupe([
    ...recorded.added.map(({ id }) => id),
    ...recorded.superseded.map(({ previousId }) => previousId),
  ]);

  yield* endPromiseRequests(recorded.superseded.map(({ previousId }) => previousId)).pipe(
    logAndIgnoreFailure({ label: "Could not end the Activity requests of superseded promises" }),
  );

  yield* recordExtractionContradictions({
    conversationId: analytics.conversationId,
    owner,
    privateConversation: source.mode.personalExtraction,
    recorded,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not store the memory contradictions from this extraction", {
        cause,
      }),
    ),
  );
  yield* advanceCursor;
  yield* searchSync.scheduleMemoriesSync(syncIds).pipe(scheduleMemoryFollowup);
  yield* Effect.forEach(
    Array.filter(recorded.touchedScopes, ({ kind }) => kind !== "pair"),
    (scope) =>
      memoryScheduling
        .scheduleProfileRefresh({ organizationId, scopeKey: scopeKey(scope) })
        .pipe(scheduleMemoryFollowup),
    { concurrency: 1, discard: true },
  );

  const finishedAt = yield* Clock.currentTimeMillis;
  const counters = {
    added: recorded.added.length,
    blockedByForget: recorded.blockedByForget + dropped.blockedByForget + near.nearForgotten,
    droppedInvalid: dropped.invalid,
    droppedSecret: dropped.secret + recorded.droppedSecret,
    skippedDuplicate: recorded.skippedDuplicate + dropped.duplicate + near.nearSkipped,
    superseded: recorded.superseded.length,
  };

  yield* pipe(
    owner,
    Option.match({
      onNone: () => Effect.void,
      onSome: ({ memberId, orgId, userId }) =>
        analyticsService.forSubject({ memberId, orgId, userId }).capture("agent_memory_extracted", {
          $insert_id: analytics.insertId,
          added: counters.added,
          billed_to: attempt.billedTo,
          blocked_by_forget: counters.blockedByForget,
          coding_conversation: analytics.codingConversation,
          conversation_id: analytics.conversationId,
          circle_scope_count: scopeCount(operations, "circle"),
          core_salience_cap: coreSalienceCapCount(issues),
          dedup_near_skipped: near.nearSkipped,
          dedup_near_superseded: near.nearSuperseded,
          dropped_invalid: counters.droppedInvalid,
          dropped_secret: counters.droppedSecret,
          due_on_count: dueOnCount(written),
          duration_ms: finishedAt - startedAt,
          entity_count: entityCount(written),
          kind_answer_style: answerStyleCount(written),
          kind_commitment: kindCount(operations, "commitment"),
          kind_decision: kindCount(operations, "decision"),
          kind_knowledge: kindCount(operations, "knowledge"),
          kind_personal: kindCount(operations, "personal"),
          kind_preference: kindCount(operations, "preference"),
          kind_profile: kindCount(operations, "profile"),
          kind_work_state: kindCount(operations, "work_state"),
          member_scope_count: scopeCount(operations, "member"),
          message_count: source.newMessages.length,
          mode: source.mode.personalExtraction ? "personal" : "work",
          model_id: attempt.model,
          model_provider: attempt.provider,
          post_id: analytics.postId,
          prompt_version: attempt.promptVersion,
          relation_count: relationCount(written),
          repair_attempted: attempt.repairAttempted,
          repository_scope_count: scopeCount(operations, "repository"),
          salience_core: salienceCount(written, "core"),
          salience_detail: salienceCount(written, "detail"),
          salience_useful: salienceCount(written, "useful"),
          skipped_duplicate: counters.skippedDuplicate,
          source_kind: analytics.sourceKind,
          subscription_fallback_reason: routeFallbackReason ?? attempt.fallbackReason,
          superseded: counters.superseded,
          tool_evidence_chars: analytics.toolEvidenceChars,
          tool_evidence_parts: analytics.toolEvidenceParts,
          trigger: analytics.trigger,
          window_truncated: analytics.windowTruncated,
          workspace_scope_count: scopeCount(operations, "workspace"),
        }),
    }),
  );

  return { ...counters, clarifications: attempt.decoded.clarifications, memoryIds: syncIds };
});
