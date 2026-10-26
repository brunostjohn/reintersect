import type { QuietWindow, QuietWindowTiming } from "#lib/jobs/quietWindow";
import { PrismaService } from "@reintersect/database";
import { parseActivitySubjectKey } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { selectActivityRowsForUpdate } from "#activity/rows";
import {
  advanceQuietWindows,
  completeQuietWindow,
  isQuietWindowDue,
  quietWindowJobKey,
  readQuietWindow,
} from "#lib/jobs/quietWindow";
import { ActivitySummaryBudgetConfig, activitySummaryBudgetOf } from "./budget";
import { loadActivitySummaryItems, SUMMARIZED_SUBJECT_KINDS } from "./input";
import { ActivitySummaryModel } from "./model";
import { boundActivitySummary } from "./prompt";
import {
  type ActivitySummaryRevision,
  ActivitySummaryScheduling,
  type ActivitySummaryTarget,
} from "./scheduling";
import { writeActivitySummary } from "./write";

const FIRST_SUMMARY: QuietWindowTiming = {
  quietPeriod: Duration.seconds(90),
  maximumDuration: Duration.minutes(5),
};

const LATER_SUMMARY: QuietWindowTiming = {
  quietPeriod: Duration.minutes(5),
  maximumDuration: Duration.minutes(5),
};

const REVISION_WIDTH = 12;

const timingFor = (generationCount: number) =>
  generationCount === 0 ? FIRST_SUMMARY : LATER_SUMMARY;

export const activitySummaryWindowKey = ({ memberId, subjectKey }: ActivitySummaryTarget) =>
  `activity-summary:${memberId}:${subjectKey}`;

const scheduleFlush = Effect.fn("activity.summary.scheduleFlush")(function* (
  target: ActivitySummaryTarget,
  window: QuietWindow,
) {
  const scheduling = yield* Effect.serviceOption(ActivitySummaryScheduling);
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.transposeMapOption(scheduling, ({ flush }) =>
    flush({
      ...target,
      delayMs: Math.max(0, window.deadlineAt - now),
      idempotencyKey: quietWindowJobKey(window),
    }),
  );
});

export const advanceActivitySummaryWindow = Effect.fn("activity.summary.advance")(function* ({
  revision,
  generationCount,
  ...target
}: ActivitySummaryRevision) {
  const now = yield* Clock.currentTimeMillis;

  const [window] = yield* advanceQuietWindows({
    activity: { id: String(revision).padStart(REVISION_WIDTH, "0"), occurredAt: now },
    windows: [{ key: activitySummaryWindowKey(target), timing: timingFor(generationCount) }],
  });

  yield* Effect.transposeMapOption(Option.fromNullable(window), (advanced) =>
    scheduleFlush(target, advanced),
  );
});

export const advanceActivitySummaries = Effect.fn("activity.summary.advanceAll")(function* (
  revisions: ReadonlyArray<ActivitySummaryRevision>,
) {
  const scheduling = yield* Effect.serviceOption(ActivitySummaryScheduling);

  const summarized = Array.filter(revisions, ({ subjectKey }) =>
    Option.exists(parseActivitySubjectKey(subjectKey), ({ kind }) =>
      Array.contains(SUMMARIZED_SUBJECT_KINDS, kind),
    ),
  );

  yield* Effect.transposeMapOption(scheduling, ({ advance }) =>
    Effect.forEach(summarized, advance, { discard: true }),
  );
});

const summarize = Effect.fn("activity.summary.summarize")(function* (
  target: ActivitySummaryTarget,
) {
  const db = yield* PrismaService;
  const model = yield* ActivitySummaryModel;

  const now = yield* Clock.currentTimeMillis;
  const budgetConfig = yield* ActivitySummaryBudgetConfig;
  const [stored] = yield* selectActivityRowsForUpdate([target]);

  if (stored === undefined || stored.row.deletedAt !== null || stored.row.unavailableAt !== null) {
    return Option.none();
  }

  const { row } = stored;
  const budget = activitySummaryBudgetOf({
    generationCount: row.summaryGenerationCount,
    lastSummaryAt: row.lastSummaryAt,
    now,
    ...budgetConfig,
  });

  yield* Effect.annotateCurrentSpan({ "activity.summary.budget": budget });

  if (budget === "tooSoon") {
    return Option.map(
      Option.fromNullable(row.lastSummaryAt),
      (at) => at + Duration.toMillis(budgetConfig.minInterval),
    );
  }

  if (budget !== "generate") return Option.none();

  const items = yield* loadActivitySummaryItems({
    memberId: row.memberId,
    subject: row.subject,
    readThroughKey: row.readThroughKey,
    readAt: row.readAt,
  });

  if (items.length === 0) return Option.none();

  const previous = yield* db.activityItem.findUniqueOrThrow({
    where: { memberId_subjectKey: target },
    select: { summary: true, member: { select: { organizationId: true } } },
  });
  const summary = yield* model.summarize({
    ...target,
    organizationId: previous.member.organizationId,
    input: {
      subjectKind: row.subject.kind,
      title: stored.context.title,
      previousSummary: row.lastSummaryAt === null ? null : previous.summary,
      items,
    },
  });

  const bounded = boundActivitySummary(summary);

  if (Option.isNone(bounded)) {
    yield* Effect.logWarning("Discarded an Activity summary outside its bounds", {
      subjectKey: target.subjectKey,
    });

    return Option.none();
  }

  yield* writeActivitySummary({
    ...target,
    revision: row.summaryRevision,
    readAt: row.readAt,
    summary: bounded.value,
    at: yield* Clock.currentTimeMillis,
  });

  return Option.none();
});

export const flushActivitySummary = Effect.fn("activity.summary.flush")(function* (
  target: ActivitySummaryTarget,
) {
  const now = yield* Clock.currentTimeMillis;
  const key = activitySummaryWindowKey(target);

  const window = yield* readQuietWindow(key);

  if (Option.isNone(window) || !isQuietWindowDue(window.value, now)) return;

  const retryAt = yield* summarize(target).pipe(
    Effect.catchTag("ActivitySummaryModelError", (error) =>
      Effect.as(
        Effect.logWarning("Couldn't summarise an Activity row", { subjectKey: error.subjectKey }),
        Option.none<number>(),
      ),
    ),
  );

  if (Option.isSome(retryAt)) {
    const scheduling = yield* Effect.serviceOption(ActivitySummaryScheduling);

    yield* Effect.transposeMapOption(scheduling, ({ flush }) =>
      flush({
        ...target,
        delayMs: Math.max(0, retryAt.value - now),
        idempotencyKey: `${quietWindowJobKey(window.value)}:${retryAt.value}`,
      }),
    );

    return;
  }

  const [stored] = yield* selectActivityRowsForUpdate([target]);
  const next = yield* completeQuietWindow({
    key,
    timing: timingFor(stored?.row.summaryGenerationCount ?? 0),
    digestedThroughId: window.value.throughActivityId,
  });

  yield* Effect.transposeMapOption(next, (continued) => scheduleFlush(target, continued));
});
