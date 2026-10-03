import type { PromotionAuthorSource } from "#slackImport/authorResolver";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  Array,
  Cause,
  Clock,
  Duration,
  Effect,
  Match,
  Option,
  Predicate,
  pipe,
  Schedule,
} from "effect";
import { PROMOTION_THREADS_PER_JOB } from "#slackImport/constants";
import { planThreadPromotion } from "#slackImport/promotionPlan";
import { writeThreadPromotion } from "#slackImport/promotionWrite";

export { FILE_SELECT, replyEventIds } from "#slackImport/promotionPlan";
export { latestId } from "#slackImport/promotionWrite";

export const PERSON_SELECT = {
  id: true,
  isBot: true,
  displayName: true,
  avatarUrl: true,
  matchedMemberId: true,
  actorId: true,
} as const;

const CANDIDATE_SELECT = {
  id: true,
  slackChannelId: true,
  ts: true,
  threadTs: true,
  createdAt: true,
  author: { select: PERSON_SELECT },
} as const;

export interface ThreadMessage {
  readonly id: string;
  readonly createdAt: Date;
  readonly author: PromotionAuthorSource;
}

export interface PromotionThread {
  readonly parent: ThreadMessage;
  readonly replies: ReadonlyArray<ThreadMessage>;
}

export interface PromotionCursor {
  readonly afterCreatedAt: string;
  readonly afterId: string;
}

interface LoadPromotionCandidatesOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly after: Option.Option<PromotionCursor>;
}

const afterCursor = (after: Option.Option<PromotionCursor>) =>
  Option.match(after, {
    onNone: () => ({}),
    onSome: ({ afterCreatedAt, afterId }) => ({
      OR: [
        { createdAt: { gt: new Date(afterCreatedAt) } },
        { createdAt: new Date(afterCreatedAt), id: { gt: afterId } },
      ],
    }),
  });

export const loadPromotionCandidates = Effect.fn("slackImport.loadPromotionCandidates")(function* ({
  importId,
  teamId,
  after,
}: LoadPromotionCandidatesOptions) {
  const db = yield* PrismaService;

  const folding = yield* db.slackImportChannel.findMany({
    where: { importId, decision: "fold", foldSkipReason: null },
    select: { slackChannelId: true },
  });
  const parents = yield* db.slackArchiveMessage.findMany({
    where: {
      importId,
      teamId,
      kind: "threadParent",
      promotedAt: null,
      author: { isBot: false },
      slackChannelId: { notIn: Array.map(folding, ({ slackChannelId }) => slackChannelId) },
      ...afterCursor(after),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: PROMOTION_THREADS_PER_JOB,
    select: CANDIDATE_SELECT,
  });
  const children = yield* db.slackArchiveMessage.findMany({
    where: {
      importId,
      kind: { in: ["threadReply", "broadcast"] },
      promotedAt: null,
      author: { isBot: false },
      OR: Array.map(parents, ({ slackChannelId, ts }) => ({ slackChannelId, threadTs: ts })),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: CANDIDATE_SELECT,
  });

  const threads = Array.filterMap(parents, (parent) => {
    const replies = pipe(
      children,
      Array.filter(
        (child) => child.slackChannelId === parent.slackChannelId && child.threadTs === parent.ts,
      ),
      Array.dedupeWith((left, right) => left.ts === right.ts),
      Array.filterMap(({ id, createdAt, author }) =>
        Option.map(Option.fromNullable(author), (person) => ({ id, createdAt, author: person })),
      ),
    );

    return pipe(
      Option.fromNullable(parent.author),
      Option.filter(() => Array.isNonEmptyReadonlyArray(replies)),
      Option.map((author) => ({
        parent: { id: parent.id, createdAt: parent.createdAt, author },
        replies,
      })),
    );
  });
  const nextCursor = pipe(
    Array.last(parents),
    Option.filter(() => parents.length === PROMOTION_THREADS_PER_JOB),
    Option.map(
      (last): PromotionCursor => ({
        afterCreatedAt: last.createdAt.toISOString(),
        afterId: last.id,
      }),
    ),
  );

  return { threads, nextCursor, scanned: parents.length };
});

const PROMOTION_STALE_RETRY = Schedule.exponential(Duration.millis(50)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

interface PromoteThreadOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly thread: PromotionThread;
}

export const promoteThread = Effect.fn("slackImport.promoteThread")(
  function* ({ importId, teamId, thread }: PromoteThreadOptions) {
    yield* Effect.annotateCurrentSpan({
      "slack_import.id": importId,
      "slack_import.parent_id": thread.parent.id,
    });
    const promotedAt = new Date(yield* Clock.currentTimeMillis);
    const promoted = yield* planThreadPromotion(thread).pipe(
      Effect.flatMap((planned) =>
        Effect.transposeMapOption(planned, (plan) =>
          writeThreadPromotion({ importId, teamId, plan, promotedAt }).pipe(
            Effect.as({
              postId: plan.postId,
              replies: plan.comments.length,
              memberReplied: plan.memberReplied,
            }),
          ),
        ),
      ),
      Effect.retry({
        schedule: PROMOTION_STALE_RETRY,
        while: Predicate.isTagged("SlackThreadPromotionStale"),
      }),
    );

    yield* Effect.annotateCurrentSpan({ "slack_import.promoted": Option.isSome(promoted) });

    return promoted;
  },
  (effect, { thread }) =>
    effect.pipe(
      Effect.catchTags({
        SlackThreadPromotionConflict: () => Effect.succeed(Option.none()),
        PrismaUniqueConstraintError: () =>
          Effect.logWarning("Skipped a Slack thread that another run promoted", {
            parentId: thread.parent.id,
          }).pipe(Effect.as(Option.none())),
      }),
    ),
);

const PROMOTION_TRANSACTION_RETRY = Schedule.exponential(Duration.millis(500)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

const JOB_RETRIED_PRISMA_CODES = ["P2024"];

const TRANSIENT_TRANSACTION_PRISMA_CODES = ["P2028", "P2034"];

const hasPrismaCode = (error: unknown, codes: ReadonlyArray<string>) =>
  error instanceof Prisma.PrismaClientKnownRequestError && Array.contains(codes, error.code);

const isTransientTransactionFailure = (error: unknown) =>
  Predicate.isTagged(error, "PrismaTransactionConflictError") ||
  hasPrismaCode(error, TRANSIENT_TRANSACTION_PRISMA_CODES);

const isRetriedByJob = (error: unknown) =>
  Predicate.isTagged(error, "PrismaConnectionError") ||
  hasPrismaCode(error, JOB_RETRIED_PRISMA_CODES);

const isThreadFailure = (error: unknown) =>
  !isRetriedByJob(error) &&
  (Predicate.hasProperty(error, "_tag") || isTransientTransactionFailure(error));

const causeFailures = (cause: Cause.Cause<unknown>) => Array.fromIterable(Cause.failures(cause));

const isPoisonedThread = (cause: Cause.Cause<unknown>) =>
  !(Cause.isInterrupted(cause) || Cause.isDie(cause)) &&
  Array.every(causeFailures(cause), isThreadFailure);

const isUnexpectedFailure = (cause: Cause.Cause<unknown>) =>
  Cause.isDie(cause) ||
  Array.some(causeFailures(cause), (error) => !(isRetriedByJob(error) || isThreadFailure(error)));

const failureKind = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(Match.instanceOf(Prisma.PrismaClientKnownRequestError), ({ code }) => code),
    Match.when(Predicate.hasProperty("_tag"), ({ _tag }) => String(_tag)),
    Match.orElse(() => "untagged"),
  );

const failureKinds = (cause: Cause.Cause<unknown>) =>
  Array.appendAll(
    Array.map(causeFailures(cause), failureKind),
    Array.map(Array.fromIterable(Cause.defects(cause)), () => "defect"),
  );

export const promoteThreadOrSkip = (options: PromoteThreadOptions) => {
  const logContext = {
    importId: options.importId,
    teamId: options.teamId,
    parentId: options.thread.parent.id,
  };

  return promoteThread(options).pipe(
    Effect.retry({ schedule: PROMOTION_TRANSACTION_RETRY, while: isTransientTransactionFailure }),
    Effect.catchSomeCause((cause) =>
      Option.map(Option.liftPredicate(cause, isPoisonedThread), (poisoned) =>
        Effect.logWarning("Left a Slack thread unpromoted after it kept failing", {
          ...logContext,
          failures: failureKinds(poisoned),
        }).pipe(Effect.as(Option.none())),
      ),
    ),
    Effect.tapErrorCause((cause) =>
      Effect.logError("Slack thread promotion failed unexpectedly", {
        ...logContext,
        failures: failureKinds(cause),
      }).pipe(Effect.when(() => isUnexpectedFailure(cause))),
    ),
  );
};
