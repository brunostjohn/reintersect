import type { StoryWriteRefreshCauseName } from "#stories/jobs/types";
import type { StoryBlockView } from "#stories/write/types";
import type { DistillPassReport, NowCheck } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, Number, Option, Order } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { blockWordCount, replacedByRewriteNow } from "#stories/write/simulate";
import { STORY_NOW_MAX_WORDS } from "#stories/write/validate/budgets";
import { targetBlockIds } from "#stories/write/validate/targets";
import { STORY_NOW_STALE_AFTER } from "./contract.ts";
import { nowRefreshMark, readNowRefreshMark, writeNowRefreshMark } from "./refreshMark.ts";

export const NOTHING_TO_REFRESH: NowCheck = { overBudget: false, stale: false, cleaned: false };

const NOW_REFRESH_FLAGS = [
  ["citations", "cleaned"],
  ["overBudget", "overBudget"],
  ["staleNow", "stale"],
] as const satisfies ReadonlyArray<readonly [StoryWriteRefreshCauseName, keyof NowCheck]>;

const REPEATABLE_CAUSES: ReadonlyArray<StoryWriteRefreshCauseName> = ["overBudget", "staleNow"];

export const refreshCauseOf = (check: NowCheck) =>
  Option.map(
    Array.findFirst(NOW_REFRESH_FLAGS, ([, flag]) => check[flag]),
    ([cause]) => cause,
  );

const realBlockIds = (blocks: ReadonlyArray<StoryBlockView>) =>
  Array.filter(
    Array.map(Array.filter(blocks, replacedByRewriteNow), ({ blockId }) => blockId),
    (blockId) => !blockId.includes("#"),
  );

export interface CheckNowOptions {
  readonly report: DistillPassReport;
  readonly nowChangedAt: Option.Option<DateTime.Utc>;
  readonly now: DateTime.Utc;
}

export const checkNow = ({ report, nowChangedAt, now }: CheckNowOptions) => {
  const nowIds = realBlockIds(report.before);
  const words = Number.sumAll(
    Array.map(Array.filter(report.after, replacedByRewriteNow), blockWordCount),
  );

  return {
    overBudget: words > STORY_NOW_MAX_WORDS,
    stale: Option.exists(
      nowChangedAt,
      (changedAt) =>
        DateTime.lessThan(changedAt, DateTime.subtractDuration(now, STORY_NOW_STALE_AFTER)) &&
        DateTime.greaterThan(report.lastActivityAt, changedAt),
    ),
    cleaned: Array.some(report.applied.applied, ({ op }) =>
      Array.some(targetBlockIds(op), (blockId) => Array.contains(nowIds, blockId)),
    ),
  } satisfies NowCheck;
};

export interface RefreshStaleNowOptions {
  readonly storyId: string;
  readonly report: DistillPassReport;
}

export const refreshStaleNow = Effect.fn("stories.distill.now")(function* ({
  storyId,
  report,
}: RefreshStaleNowOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const nowIds = realBlockIds(report.before);

  if (!Array.isNonEmptyReadonlyArray(nowIds)) return NOTHING_TO_REFRESH;

  const origins = yield* db.storyBlockOrigin.findMany({
    where: { storyId, blockId: { in: nowIds } },
    select: { createdAt: true, lastAgentEditAt: true, lastHumanEditAt: true },
  });
  const now = yield* DateTime.now;

  const nowChangedAt = Array.match(
    Array.flatMap(origins, ({ createdAt, lastAgentEditAt, lastHumanEditAt }) => [
      lastAgentEditAt ?? createdAt,
      ...Array.fromNullable(lastHumanEditAt),
    ]),
    {
      onEmpty: () => Option.none<DateTime.Utc>(),
      onNonEmpty: (dates) => Option.some(DateTime.unsafeFromDate(Array.max(dates, Order.Date))),
    },
  );
  const check = checkNow({ report, nowChangedAt, now });
  const cause = refreshCauseOf(check);
  const mark = Option.map(
    Option.filter(cause, (refreshCause) => Array.contains(REPEATABLE_CAUSES, refreshCause)),
    (refreshCause) =>
      nowRefreshMark({ cause: refreshCause, lastActivityAt: report.lastActivityAt, nowChangedAt }),
  );
  const skipped = (error: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't ask the writer to refresh a story's Now", {
      storyId,
      error: error._tag,
    });

  const repeated = yield* Option.match(mark, {
    onNone: () => Effect.succeed(false),
    onSome: (current) =>
      Effect.map(readNowRefreshMark(storyId), (last) => Option.contains(last, current)),
  });

  yield* Effect.transposeMapOption(
    Option.filter(cause, () => !repeated),
    (refreshCause) =>
      scheduling
        .requestStoryWrite({ storyId, reason: "correction", refreshCause })
        .pipe(
          Effect.zipRight(
            Effect.transposeMapOption(mark, (current) =>
              writeNowRefreshMark({ storyId, mark: current }),
            ),
          ),
          Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }),
        ),
  );
  yield* Effect.annotateCurrentSpan("stories.distill.now_refresh_repeated", repeated);

  return check;
});
