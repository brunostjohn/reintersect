import type { MemoryTag } from "@reintersect/agent-memory";
import type { PriorFigure } from "#memory/callMirrorPairing";
import type { FigureKeyParts } from "#memory/callMirrorProvenance";
import {
  AgentMemory,
  COUNTERPART_FACT_TAG,
  COUNTERPART_PROMISE_TAG,
  MEMORY_SCOPE_COLUMN_SELECT,
  scopeKey,
  TOLD_COUNTERPART_TAG,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, HashMap, Option, pipe } from "effect";
import { endPromiseRequests } from "#activity/cancelRequests";
import { keepPromisesHeardOnCall } from "#calls/counterparts/heard";
import { upsertCallCounterparts } from "#calls/counterparts/registry";
import { pairWithPrevious } from "#memory/callMirrorPairing";
import { figureKeyOf, MIRRORED_KINDS } from "#memory/callMirrorProvenance";
import { callMirrorWrites } from "#memory/callMirrorWrites";
import { circleMirrorCall, MIRROR_CALL_SELECT, MIRROR_SEGMENT_SELECT } from "#memory/callSelect";
import { timelineOrigin } from "#memory/callTurns";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { MEMORY_EXTRACTION_DELAY_MS, MemoryScheduling } from "#memory/scheduling";
import { CallDebriefScheduling } from "#services/callDebriefScheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const JOB_ID = "mirror-call-memory";

const FIGURE_TAGS = [COUNTERPART_FACT_TAG, TOLD_COUNTERPART_TAG];

const CURRENT_RELATION_WHERE = { supersededAt: null, forgottenAt: null } as const;

const RELATION_KEY_SELECT = {
  subjectNormalized: true,
  relation: true,
  objectNormalized: true,
} as const;

export interface CallMirrorRowsOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly transcriptVersion: number;
}

export const callMirrorRows = Effect.fn("memory.callMirror.rows")(function* ({
  callId,
  organizationId,
  teamId,
  transcriptVersion,
}: CallMirrorRowsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemory.findMany({
    where: {
      organizationId,
      scopeKey: scopeKey({ kind: "circle", organizationId, teamId }),
      kind: { in: [...MIRRORED_KINDS] },
      extractionVersion: null,
      provenance: {
        some: { sourceKind: "call", callId, callTranscriptVersion: { lte: transcriptVersion } },
      },
      ...AGENT_MEMORY_CURRENT_WHERE,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      kind: true,
      text: true,
      aboutMemberId: true,
      contentHash: true,
      createdAt: true,
      supersededAt: true,
      forgottenAt: true,
      tag: true,
      keptAt: true,
      ...MEMORY_SCOPE_COLUMN_SELECT,
      relations: { where: CURRENT_RELATION_WHERE, select: RELATION_KEY_SELECT },
      provenance: {
        where: { sourceKind: "call" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 1,
        select: { callId: true },
      },
    },
  });

  return Array.filter(rows, ({ provenance }) =>
    Option.exists(Array.head(provenance), (origin) => origin.callId === callId),
  );
});

interface PriorFiguresOptions {
  readonly excludeIds: ReadonlyArray<string>;
  readonly keys: ReadonlyArray<FigureKeyParts>;
  readonly organizationId: string;
  readonly scopeKey: string;
}

const priorFigures = Effect.fn("memory.callMirror.priorFigures")(function* ({
  excludeIds,
  keys,
  organizationId,
  scopeKey: key,
}: PriorFiguresOptions) {
  const db = yield* PrismaService;

  if (keys.length === 0) return HashMap.empty<string, PriorFigure>();

  const rows = yield* db.agentMemory.findMany({
    where: {
      organizationId,
      scopeKey: key,
      tag: { in: FIGURE_TAGS },
      id: { notIn: [...excludeIds] },
      ...AGENT_MEMORY_CURRENT_WHERE,
      relations: {
        some: {
          ...CURRENT_RELATION_WHERE,
          OR: Array.map(keys, ({ objectNormalized, relation, subjectNormalized }) => ({
            objectNormalized,
            relation,
            subjectNormalized,
          })),
        },
      },
    },
    select: {
      id: true,
      createdAt: true,
      relations: { where: CURRENT_RELATION_WHERE, select: RELATION_KEY_SELECT },
      provenance: {
        where: { sourceKind: "call" },
        orderBy: [{ observedAt: "asc" }, { id: "asc" }],
        take: 1,
        select: { observedAt: true },
      },
    },
  });

  return HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      Option.map(
        figureKeyOf(row.relations),
        (figure) =>
          [
            figure,
            {
              id: row.id,
              observedAt: pipe(
                Array.head(row.provenance),
                Option.map(({ observedAt }) => observedAt),
                Option.getOrElse(() => row.createdAt),
              ),
            },
          ] as const,
      ),
    ),
  );
});

const countTagged = (writes: ReadonlyArray<{ readonly tag: MemoryTag | null }>, tag: MemoryTag) =>
  Array.filter(writes, (write) => write.tag === tag).length;

export interface MirrorCallMemoryOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export const mirrorCallMemory = Effect.fn("memory.callMirror.run")(function* ({
  callId,
  transcriptVersion,
}: MirrorCallMemoryOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const debriefScheduling = yield* CallDebriefScheduling;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const startedAt = yield* Clock.currentTimeMillis;
  const found = yield* db.call
    .findUnique({ where: { id: callId }, select: MIRROR_CALL_SELECT })
    .pipe(Effect.map((row) => Option.flatMap(Option.fromNullable(row), circleMirrorCall)));

  if (Option.isNone(found)) return;

  const call = found.value;
  const { organizationId } = call;
  const summary = pipe(
    Option.fromNullable(call.summary),
    Option.filter(() => call.summaryTranscriptVersion === transcriptVersion),
  );

  if (Option.isNone(summary)) {
    return yield* Effect.logInfo("Skipped the call memory mirror without a current summary", {
      callId,
      transcriptVersion,
    });
  }

  const counterparts = yield* upsertCallCounterparts(callId);
  const extrasOn = yield* memoryExtrasOn({
    job: JOB_ID,
    organizationId,
    userId: call.createdBy.userId,
  });

  if (!extrasOn) {
    return yield* memoryScheduling.scheduleCallExtraction({ callId, transcriptVersion });
  }

  const segments = yield* db.callTranscriptSegment.findMany({
    where: { callId, transcriptVersion },
    orderBy: [{ startMs: "asc" }, { seq: "asc" }],
    select: MIRROR_SEGMENT_SELECT,
  });
  const writes = callMirrorWrites({
    call,
    counterparts,
    recordedAt: call.summaryAt ?? new Date(startedAt),
    segments,
    summary: summary.value,
    transcriptVersion,
  });
  const previous = yield* callMirrorRows({
    callId,
    organizationId,
    teamId: call.teamId,
    transcriptVersion,
  });
  const priors = yield* priorFigures({
    excludeIds: Array.map(previous, ({ id }) => id),
    keys: Array.flatMap(writes, ({ relations }) => relations),
    organizationId,
    scopeKey: scopeKey({ kind: "circle", organizationId, teamId: call.teamId }),
  });
  const { operations, unpairedIds } = pairWithPrevious({
    callOriginAt: new Date(timelineOrigin(call)),
    previous,
    priors,
    writes,
  });
  const recorded = yield* agentMemory.record({
    extractionVersion: null,
    operations,
    organizationId,
  });
  const retraction = yield* agentMemory.retractMemories({ memoryIds: unpairedIds, organizationId });
  const keptByCall = yield* keepPromisesHeardOnCall({
    call,
    counterparts,
    segments,
    transcriptVersion,
  });
  const syncIds = Array.dedupe([
    ...recorded.added.map(({ id }) => id),
    ...recorded.superseded.map(({ previousId }) => previousId),
    ...retraction.retracted,
  ]);

  yield* endPromiseRequests([
    ...recorded.superseded.map(({ previousId }) => previousId),
    ...retraction.retracted,
  ]).pipe(
    logAndIgnoreFailure({ label: "Could not end the Activity requests of replaced call promises" }),
  );
  const touchedScopeKeys = Array.dedupe(
    [...recorded.touchedScopes, ...retraction.touchedScopes].map(scopeKey),
  );

  yield* searchSync.scheduleMemoriesSync(syncIds);
  yield* Effect.forEach(
    touchedScopeKeys,
    (key) =>
      memoryScheduling.scheduleProfileRefresh({
        bypassThrottle: Array.isNonEmptyReadonlyArray(retraction.retracted),
        organizationId,
        scopeKey: key,
      }),
    { concurrency: 1, discard: true },
  );

  const finishedAt = yield* Clock.currentTimeMillis;

  yield* analytics
    .forSubject({
      memberId: call.createdBy.id,
      orgId: organizationId,
      userId: call.createdBy.userId,
      circleId: call.teamId,
    })
    .capture("agent_memory_mirrored_from_call", {
      $insert_id: `memory-call-mirrored-${callId}-v${transcriptVersion}`,
      added: recorded.added.length,
      agreements: Array.filter(writes, ({ kind }) => kind === "decision").length,
      blocked_by_forget: recorded.blockedByForget,
      call_id: callId,
      commitments: Array.filter(writes, ({ kind, tag }) => kind === "commitment" && tag === null)
        .length,
      counterpart_facts: countTagged(writes, COUNTERPART_FACT_TAG),
      counterpart_promises: countTagged(writes, COUNTERPART_PROMISE_TAG),
      duration_ms: finishedAt - startedAt,
      kept_by_call: keptByCall,
      post_id: call.postId,
      retracted: retraction.retracted.length,
      skipped_duplicate: recorded.skippedDuplicate,
      superseded: recorded.superseded.length,
      target_circle_id: call.teamId,
      told_counterpart: countTagged(writes, TOLD_COUNTERPART_TAG),
      transcript_version: transcriptVersion,
    });
  yield* memoryScheduling.scheduleCallExtraction({
    callId,
    delayMs: MEMORY_EXTRACTION_DELAY_MS,
    transcriptVersion,
  });
  yield* debriefScheduling.scheduleCallDebrief({ callId, transcriptVersion });
});
