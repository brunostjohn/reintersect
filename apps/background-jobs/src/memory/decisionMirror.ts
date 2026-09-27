import type {
  MemoryRecordOperation,
  MemoryRecordResult,
  MemoryScope,
} from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import {
  AgentMemory,
  normalizeMemoryText,
  scopeKey,
  scrubSecretShapes,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { scheduleMemoryFollowup } from "#memory/followups";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const DECISION_MEMORY_CHAR_CAP = 600;
const SENTENCE_BOUNDARY = /[.!?]["')\]]?(?=\s|$)/gu;
const TRAILING_TERMINATOR = /[\s.]+$/u;

const DECISION_SELECT = {
  createdAt: true,
  resolvedById: true,
  summaryText: true,
  titleText: true,
  resolvedBy: { select: { id: true, userId: true } },
  post: {
    select: {
      id: true,
      teamId: true,
      currentDecisionId: true,
      team: { select: { orgId: true } },
    },
  },
} satisfies Prisma.TeamMessageBoardPostDecisionSelect;

type MirroredDecision = Prisma.TeamMessageBoardPostDecisionGetPayload<{
  select: typeof DECISION_SELECT;
}>;

const clipAtSentence = (text: string) => {
  if (text.length <= DECISION_MEMORY_CHAR_CAP) return text;

  const head = text.slice(0, DECISION_MEMORY_CHAR_CAP);

  return pipe(
    Array.fromIterable(head.matchAll(SENTENCE_BOUNDARY)),
    Array.last,
    Option.filter((match) => match.index >= DECISION_MEMORY_CHAR_CAP / 2),
    Option.match({
      onNone: () => `${head.trimEnd()}…`,
      onSome: (match) => head.slice(0, match.index + match[0].length),
    }),
  );
};

export const decisionMemoryText = ({
  summaryText,
  titleText,
}: {
  readonly summaryText: string;
  readonly titleText: string;
}) =>
  clipAtSentence(
    scrubSecretShapes(
      normalizeMemoryText(`${titleText.replace(TRAILING_TERMINATOR, "")}. ${summaryText}`),
    ),
  );

const mirrorOperation = ({ added, superseded }: MemoryRecordResult) => {
  if (superseded.length > 0) return "superseded" as const;

  return added.length > 0 ? ("added" as const) : ("unchanged" as const);
};

const previousMirror = Effect.fn("memory.decisionMirror.previous")(function* ({
  postId,
  scope,
}: {
  readonly postId: string;
  readonly scope: MemoryScope;
}) {
  const db = yield* PrismaService;

  const row = yield* db.agentMemory.findFirst({
    where: {
      organizationId: scope.organizationId,
      scopeKey: scopeKey(scope),
      kind: "decision",
      provenance: { some: { sourceKind: "decision", postId } },
      ...AGENT_MEMORY_CURRENT_WHERE,
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  return Option.fromNullable(row);
});

interface MirrorOperationOptions {
  readonly decision: MirroredDecision;
  readonly decisionId: string;
  readonly postId: string;
  readonly previousId: Option.Option<string>;
  readonly scope: MemoryScope;
}

const mirrorRecordOperation = ({
  decision,
  decisionId,
  postId,
  previousId,
  scope,
}: MirrorOperationOptions): MemoryRecordOperation => {
  const memory = {
    scope,
    kind: "decision" as const,
    text: decisionMemoryText(decision),
    salience: "core" as const,
    aboutMemberId: null,
    validUntil: null,
    dueAt: null,
    tag: null,
    entities: [],
    relations: [],
    provenance: [
      {
        source: { sourceKind: "decision" as const, decisionId, postId },
        authorMemberId: decision.resolvedById,
        observedAt: decision.createdAt,
        quote: null,
      },
    ],
    extractionVersion: null,
    recordedAt: decision.createdAt,
  };

  return Option.match(previousId, {
    onNone: (): MemoryRecordOperation => ({ operation: "add", memory }),
    onSome: (supersedesId): MemoryRecordOperation => ({
      operation: "supersede",
      supersedesId,
      memory,
    }),
  });
};

export interface MirrorDecisionMemoryOptions {
  readonly decisionId: string;
  readonly postId: string;
}

export const mirrorDecisionMemory = Effect.fn("memory.decisionMirror.run")(function* ({
  decisionId,
  postId,
}: MirrorDecisionMemoryOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const startedAt = yield* Clock.currentTimeMillis;
  const found = yield* db.teamMessageBoardPostDecision
    .findUnique({ where: { id: decisionId }, select: DECISION_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return { status: "skipped" as const, reason: "source_removed" };

  const decision = found.value;

  if (decision.post.id !== postId || decision.post.currentDecisionId !== decisionId) {
    return { status: "skipped" as const, reason: "decision_replaced" };
  }

  const organizationId = decision.post.team.orgId;
  const enabled = yield* memoryEnabled({
    organizationId,
    userId: decision.resolvedBy?.userId,
  });

  if (!enabled) {
    yield* logMemoryOff({ job: "mirror-decision-memory", organizationId });

    return { status: "skipped" as const, reason: "feature_disabled" };
  }

  const scope: MemoryScope = { kind: "circle", organizationId, teamId: decision.post.teamId };
  const previousId = yield* previousMirror({ postId, scope }).pipe(
    Effect.map(Option.map(({ id }) => id)),
  );
  const recorded = yield* agentMemory.record({
    extractionVersion: null,
    operations: [mirrorRecordOperation({ decision, decisionId, postId, previousId, scope })],
    organizationId,
  });
  const syncIds = Array.dedupe([
    ...recorded.added.map(({ id }) => id),
    ...recorded.superseded.map(({ previousId: supersededId }) => supersededId),
  ]);

  yield* Effect.forEach(
    syncIds,
    (memoryId) => searchSync.scheduleMemorySync(memoryId).pipe(scheduleMemoryFollowup),
    {
      concurrency: 1,
      discard: true,
    },
  );
  yield* memoryScheduling
    .scheduleProfileRefresh({ organizationId, scopeKey: scopeKey(scope) })
    .pipe(
      scheduleMemoryFollowup,
      Effect.when(() => Array.isNonEmptyReadonlyArray(recorded.touchedScopes)),
    );

  const finishedAt = yield* Clock.currentTimeMillis;
  const operation = mirrorOperation(recorded);

  yield* pipe(
    Option.fromNullable(decision.resolvedBy),
    Option.match({
      onNone: () => Effect.void,
      onSome: ({ id, userId }) =>
        analytics
          .forSubject({ memberId: id, orgId: organizationId, userId })
          .capture("agent_memory_mirrored_from_decision", {
            $insert_id: `memory-decision-mirrored-${decisionId}-${operation}`,
            added: recorded.added.length,
            blocked_by_forget: recorded.blockedByForget,
            decision_id: decisionId,
            duration_ms: finishedAt - startedAt,
            operation,
            post_id: postId,
            skipped_duplicate: recorded.skippedDuplicate,
            superseded: recorded.superseded.length,
            target_circle_id: decision.post.teamId,
          }),
    }),
  );

  return {
    status: "succeeded" as const,
    metrics: {
      added: recorded.added.length,
      blockedByForget: recorded.blockedByForget,
      droppedSecret: recorded.droppedSecret,
      skippedDuplicate: recorded.skippedDuplicate,
      superseded: recorded.superseded.length,
    },
  };
});
