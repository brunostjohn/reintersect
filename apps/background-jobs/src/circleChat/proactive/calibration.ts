import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { Calibration, CircleCalibration, ScoredPost } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { lowerCircleAgentLevel } from "@reintersect/effect/schema";
import { Array, Duration, Effect, HashSet, Option, Order, pipe } from "effect";
import { isUncountedNote } from "./budgets.ts";

export const CALIBRATION_WINDOW = Duration.days(14);

export const CALIBRATION_DISMISSAL_WINDOW = Duration.days(7);

export const CALIBRATION_HISTORY_WINDOW = Duration.days(30);

export const CALIBRATION_QUIET_FOR = Duration.days(14);

export const CALIBRATION_MAX_STEPS = 2;

const QUIET_KIND_STREAK = 3;

const QUIET_PERSON_LOOKBACK = 3;

const QUIET_PERSON_IGNORES = 2;

const within = (nowMs: number, window: Duration.Duration) => (atMs: number) =>
  atMs > nowMs - Duration.toMillis(window);

const isNegative = ({ outcome }: ScoredPost) => outcome === "dismissed" || outcome === "ignored";

const newestFirst = Order.reverse(
  Order.mapInput(Order.number, ({ postedAtMs }: ScoredPost) => postedAtMs),
);

const signalledRecently = (posts: ReadonlyArray<ScoredPost>, nowMs: number) =>
  Array.some(posts, ({ signalAtMs }) => within(nowMs, CALIBRATION_QUIET_FOR)(signalAtMs));

interface QuietOptions {
  readonly history: ReadonlyArray<ScoredPost>;
  readonly nowMs: number;
}

export const quietKinds = ({ history, nowMs }: QuietOptions) =>
  HashSet.fromIterable(
    Array.filter(Array.dedupe(Array.map(history, ({ kind }) => kind)), (kind) => {
      const streak = pipe(
        Array.filter(history, (post) => post.kind === kind),
        Array.sort(newestFirst),
        Array.take(QUIET_KIND_STREAK),
      );

      return (
        streak.length === QUIET_KIND_STREAK &&
        Array.every(streak, isNegative) &&
        signalledRecently(streak, nowMs)
      );
    }),
  );

const ignoredMentions = (history: ReadonlyArray<ScoredPost>, memberId: string, nowMs: number) =>
  pipe(
    Array.filter(
      history,
      ({ mentionedMemberIds, postedAtMs }) =>
        Array.contains(mentionedMemberIds, memberId) &&
        within(nowMs, CALIBRATION_HISTORY_WINDOW)(postedAtMs),
    ),
    Array.sort(newestFirst),
    Array.take(QUIET_PERSON_LOOKBACK),
    Array.filter(({ outcome }) => outcome === "ignored"),
  );

const dismissedOwnMention = (memberId: string) => (post: ScoredPost) =>
  Option.contains(post.dismissedByMemberId, memberId) &&
  Array.contains(post.mentionedMemberIds, memberId);

export const quietPeople = ({ history, nowMs }: QuietOptions) => {
  const mentioned = Array.dedupe(
    Array.flatMap(history, ({ mentionedMemberIds }) => mentionedMemberIds),
  );

  return HashSet.fromIterable(
    Array.filter(mentioned, (memberId) => {
      const ignored = ignoredMentions(history, memberId, nowMs);
      const dismissed = Array.filter(history, dismissedOwnMention(memberId));
      const quietByIgnores =
        ignored.length >= QUIET_PERSON_IGNORES && signalledRecently(ignored, nowMs);

      return quietByIgnores || signalledRecently(dismissed, nowMs);
    }),
  );
};

export interface CalibrateOptions {
  readonly configured: CircleAgentLevel;
  readonly history: ReadonlyArray<ScoredPost>;
  readonly recentDismissals7d: number;
  readonly nowMs: number;
}

export const calibrate = ({ configured, history, recentDismissals7d, nowMs }: CalibrateOptions) => {
  const recent = Array.filter(history, ({ postedAtMs }) =>
    within(nowMs, CALIBRATION_WINDOW)(postedAtMs),
  );
  const scored = recent.length;
  const negativeRate = scored === 0 ? 0 : Array.filter(recent, isNegative).length / scored;
  const triggered = Array.filter(
    [
      scored >= 4 && negativeRate >= 0.6,
      scored >= 6 && negativeRate >= 0.8,
      recentDismissals7d >= 3,
    ],
    (step) => step,
  ).length;
  const steps = Math.min(triggered, CALIBRATION_MAX_STEPS);

  return {
    effective: lowerCircleAgentLevel(configured, steps),
    quietKinds: quietKinds({ history, nowMs }),
    steps,
  } satisfies Calibration;
};

export interface LoadCalibrationOptions {
  readonly teamId: string;
  readonly nowMs: number;
}

export const loadCalibration = Effect.fn("circleChat.proactive.calibration")(function* ({
  teamId,
  nowMs,
}: LoadCalibrationOptions) {
  const db = yield* PrismaService;

  const loaded = yield* db.proactiveMessage.findMany({
    where: {
      teamId,
      createdAt: { gt: new Date(nowMs - Duration.toMillis(CALIBRATION_HISTORY_WINDOW)) },
      OR: [{ scoredAt: { not: null } }, { dismissedAt: { not: null } }],
    },
    select: {
      kind: true,
      postId: true,
      messageId: true,
      outcome: true,
      createdAt: true,
      scoredAt: true,
      dismissedAt: true,
      dismissedByMemberId: true,
      mentionedMemberIds: true,
    },
  });
  const rows = Array.filter(
    loaded,
    ({ kind, postId, messageId }) =>
      !isUncountedNote({ kind, postId: Option.fromNullable(postId), messageId }),
  );

  const history = Array.filterMap(rows, (row) => {
    const dismissedAt = Option.fromNullable(row.dismissedAt);
    const scored = Option.zipWith(
      Option.fromNullable(row.outcome),
      Option.fromNullable(row.scoredAt),
      (outcome, scoredAt) => ({ outcome, signalAt: scoredAt }),
    );
    const signal = Option.orElse(
      Option.map(dismissedAt, (at) => ({ outcome: "dismissed" as const, signalAt: at })),
      () => scored,
    );

    return Option.map(signal, ({ outcome, signalAt }) => ({
      kind: row.kind,
      outcome,
      postedAtMs: row.createdAt.getTime(),
      signalAtMs: signalAt.getTime(),
      mentionedMemberIds: row.mentionedMemberIds,
      dismissedByMemberId: Option.fromNullable(row.dismissedByMemberId),
    }));
  });
  const recentDismissals7d = Array.filter(rows, ({ dismissedAt }) =>
    Option.exists(Option.fromNullable(dismissedAt), (at) =>
      within(nowMs, CALIBRATION_DISMISSAL_WINDOW)(at.getTime()),
    ),
  ).length;

  return {
    effectiveLevel: (configured) =>
      calibrate({ configured, history, recentDismissals7d, nowMs }).effective,
    quietKinds: quietKinds({ history, nowMs }),
    quietPeople: quietPeople({ history, nowMs }),
  } satisfies CircleCalibration;
});
