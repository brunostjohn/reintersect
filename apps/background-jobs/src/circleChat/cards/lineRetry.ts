import type { CardUpdate } from "@reintersect/zero/mutations";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Either, Option } from "effect";
import { applyCardChanges, readCardAfterRefresh } from "#circleChat/cards/apply";
import { isShortLine } from "#circleChat/cards/gates";
import { loadCardContext } from "#circleChat/cards/load";
import { settleCardTaskOutcomes, writeCardTaskLogRows } from "#circleChat/cards/log";
import { cardTaskOutcomes, cardTaskRows } from "#circleChat/cards/logRows";
import { cardUpdateLanded } from "#circleChat/cards/readBack";
import { runLineTask } from "#circleChat/cards/tasks";
import { structuringSettings } from "#circleChat/config";
import { openCircle } from "#circleChat/place/circle";

export const LINE_RETRY_DELAY = Duration.minutes(3);

export interface PlanLineRetryOptions {
  readonly postId: string;
  readonly requestKey: string;
  readonly written: Option.Option<string>;
  readonly nowMs: number;
}

export const planLineRetry = Effect.fn("circleChat.cards.planLineRetry")(function* ({
  postId,
  requestKey,
  written,
  nowMs,
}: PlanLineRetryOptions) {
  const db = yield* PrismaService;

  if (!Option.exists(written, isShortLine)) return Option.none<number>();

  const previous = yield* db.cardTaskLog.findFirst({
    where: { postId, task: "line", role: "primary", requestKey: { not: requestKey } },
    orderBy: { createdAt: "desc" },
    select: { lineRetryAt: true },
  });

  if (previous?.lineRetryAt != null) return Option.none<number>();

  yield* db.cardTaskLog.updateMany({
    where: { requestKey, postId, task: "line", role: "primary" },
    data: { lineRetryAt: new Date(nowMs) },
  });

  return Option.some(nowMs + Duration.toMillis(LINE_RETRY_DELAY));
});

export interface RunLineRetryOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly revision: number;
  readonly requestKey: string;
}

export const runLineRetry = Effect.fn("circleChat.cards.lineRetry")(function* ({
  teamId,
  postId,
  revision,
  requestKey,
}: RunLineRetryOptions) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return false;

  const loaded = yield* loadCardContext({
    circle: opened.right,
    postId,
    sources: settings.sources,
  });

  if (Either.isLeft(loaded) || loaded.right.state.revision !== revision) return false;

  const context = loaded.right;
  const line = yield* runLineTask({ context, requestKey, nowMs, ultrafast: false }, context.card);
  const next = revision + 1;
  const written = Option.map(
    Option.flatMap(line.run.primary, ({ output }) => output),
    ({ line: text }) => text.trim(),
  );

  yield* writeCardTaskLogRows(cardTaskRows({ teamId, postId, requestKey, revision: next }, line));

  if (settings.visibility === "shadow" || Option.isNone(written)) return false;

  const update = { postId, revision: next, whereStands: written.value } satisfies CardUpdate;

  yield* applyCardChanges({
    circle: context.circle,
    requestKey,
    authors: context.rows,
    cardUpdates: [update],
    phaseChange: Option.none(),
  });

  const card = yield* readCardAfterRefresh(postId);

  yield* settleCardTaskOutcomes({
    requestKey,
    postId,
    outcomes: cardTaskOutcomes({
      runs: [line],
      update,
      card,
      statusApplied: true,
      overridden: [],
    }),
  });

  return cardUpdateLanded(card, update);
});
