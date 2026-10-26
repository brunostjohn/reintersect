import type { Prisma } from "@reintersect/database";
import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type {
  ChatNotificationCircle,
  LoopChangeEntry,
  LoopDigestRange,
} from "#notifications/circleChat/types";
import { isStrongAgreement } from "@reintersect/chat-structuring/status";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { decodeUlidTime, deterministicUlid } from "@reintersect/database/ulid";
import { circleViewPath, getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Order, pipe, Record } from "effect";
import { NotificationKeys } from "#notifications/utils";

export const LOOP_DIGEST_NOTIFICATION = "conversation-loop-changes";

const LOOP_DIGEST_PHASES = ["agreed", "decided", "done"] as const;

const LOOP_DIGEST_TAGS = ["circles", "chat", "loop"];

const LOOP_DIGEST_VISIBLE_LINES = 3;

const LOOP_DIGEST_LOOKBACK = Duration.hours(7);

interface LoopChangeRow {
  readonly id: string;
  readonly createdAt: Date;
  readonly fromPhase: ConversationPhase | null;
  readonly toPhase: ConversationPhase;
  readonly card: { readonly agreedAt: Date | null };
}

export const loopActivityId = ({ id, createdAt }: Pick<LoopChangeRow, "id" | "createdAt">) =>
  deterministicUlid(createdAt.getTime(), id);

const isLoopPhase = (phase: ConversationPhase) =>
  Array.some(LOOP_DIGEST_PHASES, (loopPhase) => loopPhase === phase);

const setsAgreement = ({ toPhase, createdAt, card }: Omit<LoopChangeRow, "id" | "fromPhase">) =>
  toPhase === "agreed" &&
  Option.exists(
    Option.fromNullable(card.agreedAt),
    (agreedAt) => agreedAt.getTime() === createdAt.getTime(),
  );

const returnsToAgreement = (row: Omit<LoopChangeRow, "id">) =>
  row.fromPhase === "waiting" && row.toPhase === "agreed" && !setsAgreement(row);

const renewsAgreement = (row: Omit<LoopChangeRow, "id">) =>
  row.fromPhase === row.toPhase && setsAgreement(row);

export const isLoopChange = (row: Omit<LoopChangeRow, "id">) =>
  isLoopPhase(row.toPhase) &&
  ((row.fromPhase !== row.toPhase && !returnsToAgreement(row)) || renewsAgreement(row));

const LOOP_CHANGE_SELECT = {
  id: true,
  createdAt: true,
  fromPhase: true,
  toPhase: true,
  postId: true,
  card: {
    select: {
      titleText: true,
      phase: true,
      agreedAt: true,
      agreedMessageId: true,
      agreedProposalScore: true,
      circleStatus: { select: { label: true, state: true } },
      statusChanges: {
        where: { toPhase: { notIn: ["agreed", "waiting"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true },
      },
    },
  },
} satisfies Prisma.ConversationStatusChangeSelect;

type LoopChangePayload = Prisma.ConversationStatusChangeGetPayload<{
  select: typeof LOOP_CHANGE_SELECT;
}>;

type LoopChangeRecord = Omit<LoopChangePayload, "postId" | "card"> & {
  readonly postId: string;
  readonly card: NonNullable<LoopChangePayload["card"]>;
};

const keptThroughWaiting = (row: LoopChangeRecord) =>
  row.card.phase === "waiting" &&
  setsAgreement(row) &&
  !Array.some(
    row.card.statusChanges,
    ({ createdAt }) => createdAt.getTime() >= row.createdAt.getTime(),
  );

const digestPhase = (row: LoopChangeRecord) =>
  Option.orElse(Option.liftPredicate(row.card.phase, isLoopPhase), () =>
    Option.liftPredicate(row.toPhase, () => keptThroughWaiting(row)),
  );

const announcesAgreement = ({ card }: LoopChangeRecord, nowMs: number) =>
  card.agreedMessageId === null ||
  isStrongAgreement({
    agreedAt: Option.getOrNull(
      Option.map(Option.fromNullable(card.agreedAt), (at) => at.getTime()),
    ),
    score: card.agreedProposalScore,
    now: nowMs,
  });

const inRange =
  ({ afterActivityId, throughActivityId }: LoopDigestRange) =>
  (activityId: string) =>
    activityId <= throughActivityId && (afterActivityId === null || activityId > afterActivityId);

const byActivity = Order.mapInput(Order.string, ({ activityId }: LoopChangeEntry) => activityId);

export const loadLoopChanges = Effect.fn("circleChat.notifications.loadLoopChanges")(function* (
  range: LoopDigestRange,
) {
  const db = yield* PrismaService;
  const nowMs = yield* Clock.currentTimeMillis;

  const throughMs = decodeUlidTime(range.throughActivityId);
  const sinceMs = Option.match(Option.fromNullable(range.afterActivityId), {
    onNone: () => throughMs - Duration.toMillis(LOOP_DIGEST_LOOKBACK),
    onSome: decodeUlidTime,
  });
  const rows = yield* db.conversationStatusChange.findMany({
    where: {
      teamId: range.teamId,
      toPhase: { in: [...LOOP_DIGEST_PHASES] },
      createdAt: { gte: new Date(sinceMs), lte: new Date(throughMs) },
      card: { post: { mergedIntoPostId: null } },
    },
    select: LOOP_CHANGE_SELECT,
  });

  return pipe(
    rows,
    Array.filterMap(({ postId, card, ...row }) =>
      postId === null || card === null
        ? Option.none()
        : Option.some<LoopChangeRecord>({ ...row, postId, card }),
    ),
    Array.filter(isLoopChange),
    Array.filterMap((row) =>
      Option.map(
        Option.filter(
          digestPhase(row),
          (phase) => phase !== "agreed" || announcesAgreement(row, nowMs),
        ),
        (phase): LoopChangeEntry => ({
          changeId: row.id,
          changedAt: row.createdAt.getTime(),
          postId: row.postId,
          title: row.card.titleText,
          phase,
          statusLabel: pipe(
            Option.fromNullable(row.card.circleStatus),
            Option.filter(({ state }) => state === "active" && phase === row.card.phase),
            Option.map(({ label }) => label),
          ),
          activityId: loopActivityId(row),
        }),
      ),
    ),
    Array.filter(({ activityId }) => inRange(range)(activityId)),
    Array.groupBy(({ postId }) => postId),
    Record.values,
    Array.map((changes) => Array.lastNonEmpty(Array.sort(changes, byActivity))),
    Array.sort(Order.reverse(byActivity)),
  );
});

const statusText = ({ statusLabel, phase }: LoopChangeEntry) =>
  Option.getOrElse(statusLabel, () => m.circle_chat_status_phase({ phase }));

const tallyText = (entries: ReadonlyArray<LoopChangeEntry>) =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(
    Array.filterMap(LOOP_DIGEST_PHASES, (phase) => {
      const count = Array.filter(entries, (entry) => entry.phase === phase).length;

      return count > 0
        ? Option.some(m.circle_chat_notify_loop_tally({ count, phase }))
        : Option.none();
    }),
  );

const bodyText = (entries: Array.NonEmptyReadonlyArray<LoopChangeEntry>) => {
  const hidden = entries.length - LOOP_DIGEST_VISIBLE_LINES;

  return [
    ...Array.map(Array.take(entries, LOOP_DIGEST_VISIBLE_LINES), (entry) =>
      m.circle_chat_notify_loop_line({ status: statusText(entry), title: entry.title }),
    ),
    ...(hidden > 0 ? [m.circle_chat_notify_loop_more({ count: hidden })] : []),
  ].join("\n");
};

interface LoopDigestContentOptions extends LoopDigestRange {
  readonly circle: ChatNotificationCircle;
  readonly entries: Array.NonEmptyReadonlyArray<LoopChangeEntry>;
  readonly firstActivityId: string;
}

export const loopDigestContent = ({
  circle,
  entries,
  afterActivityId,
  firstActivityId,
  throughActivityId,
}: LoopDigestContentOptions) => ({
  tags: LOOP_DIGEST_TAGS,
  deleteKeys: [NotificationKeys.team(circle.teamId)],
  readKeys: [NotificationKeys.team(circle.teamId)],
  subject: m.circle_chat_notify_loop_subject({ circle: circle.label, tally: tallyText(entries) }),
  body: bodyText(entries),
  redirectUrl:
    entries.length === 1
      ? getConversationPermalink({
          origin: appUrl,
          postId: Array.headNonEmpty(entries).postId,
          teamSlug: circle.slug,
        })
      : new URL(
          circleViewPath({ teamSlug: circle.slug, view: "conversations" }),
          appUrl,
        ).toString(),
  data: {
    workflow: LOOP_DIGEST_NOTIFICATION,
    browserTag: `${LOOP_DIGEST_NOTIFICATION}:${circle.teamId}`,
    circleId: circle.teamId,
    postIds: Array.map(entries, ({ postId }) => postId),
    conversationCount: entries.length,
    afterActivityId,
    firstActivityId,
    throughActivityId,
    tags: LOOP_DIGEST_TAGS,
  },
});
