import type { ConnectorProvider } from "@reintersect/effect/schema";
import {
  BackgroundJobs,
  MEMORY_POST_EXTRACTION_JOB_OPTIONS,
  memoryPostDeduplication,
  REFERENCE_CONTEXTS_REFRESH_JOB_OPTIONS,
  referenceContextsRefreshDeduplication,
  WRITE_BACK_POST_LINK_DELAY_MS,
  writeBackPostLinkDeduplication,
} from "@reintersect/background-jobs";
import {
  memoryConsolidationKey,
  replyHintKey,
  SOURCE_MEMORY_NARROWING_JOB_OPTIONS,
} from "@reintersect/background-jobs/memory";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Clock, Duration, Effect, HashSet, pipe, Record } from "effect";

const BIND_DELAY_MS = 2000;

const SCHEDULE_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

const ignoreScheduleFailure =
  (message: string, annotations: Record.ReadonlyRecord<string, string>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.catchAll((error) => Effect.logError(message, { cause: error, ...annotations })),
    );

export const schedulePostMemoryExtraction = Effect.fn("agentMemory.schedulePostExtraction")(
  function* (postId: string) {
    const schedule = yield* BackgroundJobs;

    yield* schedule("extract-post-memories", {
      payload: { postId },
      ...MEMORY_POST_EXTRACTION_JOB_OPTIONS,
      deduplication: memoryPostDeduplication(postId),
    }).pipe(ignoreScheduleFailure("Failed to schedule circle memory extraction", { postId }));
  },
);

export const scheduleConnectorMemoryConsolidation = Effect.fn(
  "agentMemory.scheduleConnectorMemoryConsolidation",
)(function* (organizationId: string) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("consolidate-agent-memory", {
    payload: { organizationId },
    deduplication: { id: memoryConsolidationKey(organizationId) },
  }).pipe(
    ignoreScheduleFailure("Failed to schedule memory consolidation for a settled connector item", {
      organizationId,
    }),
  );
});

export const scheduleBindPostResources = Effect.fn("agentMemory.scheduleBindPostResources")(
  function* (postId: string) {
    const schedule = yield* BackgroundJobs;

    yield* schedule("bind-post-resources", {
      payload: { postId },
      ...SCHEDULE_RETRY,
      delay: BIND_DELAY_MS,
      deduplication: {
        id: `bind-post-resources:${postId}`,
        ttl: BIND_DELAY_MS,
        extend: true,
        replace: true,
      },
    }).pipe(ignoreScheduleFailure("Failed to schedule post resource binding", { postId }));
  },
);

export interface ScheduleResourceWriteBackOptions {
  readonly externalRef: string;
  readonly organizationId: string;
  readonly provider: ConnectorProvider;
}

export const scheduleResourceWriteBack = Effect.fn("agentMemory.scheduleResourceWriteBack")(
  function* ({ externalRef, organizationId, provider }: ScheduleResourceWriteBackOptions) {
    const schedule = yield* BackgroundJobs;

    yield* schedule("write-back-connector-context", {
      payload: {
        organizationId,
        trigger: { _tag: "postLink", provider, externalRef },
        memoryIds: [],
      },
      ...SCHEDULE_RETRY,
      delay: WRITE_BACK_POST_LINK_DELAY_MS,
      deduplication: writeBackPostLinkDeduplication(externalRef),
    }).pipe(
      ignoreScheduleFailure("Failed to schedule the mention write-back", {
        externalRef,
        organizationId,
      }),
    );
  },
);

export interface ScheduleReferenceContextRefreshOptions {
  readonly externalRef: string;
  readonly organizationId: string;
}

export const scheduleReferenceContextRefresh = Effect.fn(
  "agentMemory.scheduleReferenceContextRefresh",
)(function* ({ externalRef, organizationId }: ScheduleReferenceContextRefreshOptions) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("refresh-reference-contexts", {
    payload: { organizationId, externalRef },
    ...REFERENCE_CONTEXTS_REFRESH_JOB_OPTIONS,
    deduplication: referenceContextsRefreshDeduplication({ externalRef, organizationId }),
  }).pipe(
    ignoreScheduleFailure("Failed to schedule the reference context refresh", {
      externalRef,
      organizationId,
    }),
  );
});

export const DERIVED_POST_LINKS_WINDOW_MS = Duration.toMillis(Duration.minutes(10));

export interface ScheduleBindPostLinksOptions {
  readonly postId: string;
  readonly trigger: "post" | "reply";
}

export interface DerivedPostLinksWindowOptions {
  readonly now: number;
  readonly postId: string;
}

export const derivedPostLinksWindow = ({ now, postId }: DerivedPostLinksWindowOptions) => {
  const bucket = Math.floor(now / DERIVED_POST_LINKS_WINDOW_MS);

  return {
    deduplication: {
      id: `bind-post-links-derived:${postId}:${bucket}`,
      ttl: DERIVED_POST_LINKS_WINDOW_MS,
    },
    delay: (bucket + 1) * DERIVED_POST_LINKS_WINDOW_MS - now,
  };
};

export const scheduleBindPostLinks = Effect.fn("agentMemory.scheduleBindPostLinks")(function* ({
  postId,
  trigger,
}: ScheduleBindPostLinksOptions) {
  const schedule = yield* BackgroundJobs;
  const now = yield* Clock.currentTimeMillis;

  const derivedOnPost = trigger === "post";

  yield* schedule("bind-post-links", {
    payload: { postId, derived: derivedOnPost },
    ...SCHEDULE_RETRY,
    delay: BIND_DELAY_MS,
    deduplication: {
      id: `bind-post-links:${trigger}:${postId}`,
      ttl: BIND_DELAY_MS,
      extend: true,
      replace: true,
    },
  }).pipe(ignoreScheduleFailure("Failed to schedule post link binding", { postId }));

  if (derivedOnPost) return;

  const window = derivedPostLinksWindow({ now, postId });

  yield* schedule("bind-post-links", {
    payload: { postId, derived: true },
    ...SCHEDULE_RETRY,
    delay: window.delay,
    deduplication: window.deduplication,
  }).pipe(ignoreScheduleFailure("Failed to schedule derived post link binding", { postId }));
});

export interface ScheduleAnswerReplyQuestionOptions {
  readonly replyId: string;
  readonly updatedAt: number;
}

export const scheduleAnswerReplyQuestion = Effect.fn("agentMemory.scheduleAnswerReplyQuestion")(
  function* ({ replyId, updatedAt }: ScheduleAnswerReplyQuestionOptions) {
    const schedule = yield* BackgroundJobs;

    yield* schedule("answer-reply-question", {
      payload: { replyId },
      idempotencyKey: replyHintKey(replyId, updatedAt),
      ...SCHEDULE_RETRY,
    }).pipe(ignoreScheduleFailure("Failed to schedule the reply question hint", { replyId }));
  },
);

export interface ScheduleSourceMemoryNarrowingOptions {
  readonly organizationId: string;
  readonly source: "circle" | "agentChat";
  readonly id: string;
}

export const scheduleSourceMemoryNarrowing = Effect.fn("agentMemory.scheduleSourceMemoryNarrowing")(
  function* ({ organizationId, source, id }: ScheduleSourceMemoryNarrowingOptions) {
    const schedule = yield* BackgroundJobs;

    yield* schedule("narrow-source-memories", {
      payload: { organizationId, source, id },
      ...SOURCE_MEMORY_NARROWING_JOB_OPTIONS,
    }).pipe(
      ignoreScheduleFailure("Failed to schedule memory narrowing for a source that narrowed", {
        organizationId,
        source,
        id,
      }),
    );
  },
);

export interface ScheduleReplyMemoryRetractionOptions {
  readonly commentId: string;
  readonly organizationId: string;
  readonly replyIds: ReadonlyArray<string>;
}

export const scheduleReplyMemoryRetraction = Effect.fn("agentMemory.scheduleReplyRetraction")(
  function* ({ commentId, organizationId, replyIds }: ScheduleReplyMemoryRetractionOptions) {
    const schedule = yield* BackgroundJobs;
    const tx = yield* TransactionService;

    const sourced = yield* tx.run(
      builder.agentMemoryProvenance.where("replyId", "IN", Array.fromIterable(replyIds)),
    );

    if (Array.isEmptyReadonlyArray(sourced)) return;

    const provenance = yield* tx.run(
      builder.agentMemoryProvenance.where(
        "memoryId",
        "IN",
        pipe(
          sourced,
          Array.map(({ memoryId }) => memoryId),
          Array.dedupe,
        ),
      ),
    );
    const removedReplies = HashSet.fromIterable(replyIds);
    const memoryIds = pipe(
      provenance,
      Array.groupBy(({ memoryId }) => memoryId),
      Record.filter((rows) =>
        rows.every(({ replyId }) => replyId !== null && HashSet.has(removedReplies, replyId)),
      ),
      Record.keys,
    );

    if (Array.isEmptyReadonlyArray(memoryIds)) return;

    yield* defer(
      schedule("retract-memories", {
        payload: { organizationId, memoryIds },
        deduplication: { id: `memory-retract:${commentId}` },
      }),
    );
  },
);
