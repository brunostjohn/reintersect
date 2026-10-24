import type { ConversationCard } from "@reintersect/chat-structuring/contract";
import type { CardUpdate } from "@reintersect/zero/mutations";
import type { LoggedCardRun } from "#circleChat/cards/tasks";
import type { CardDescribeResult, RunCardRefreshOptions } from "#circleChat/cards/types";
import { Array, Clock, Effect, Either, Option } from "effect";
import { applyCardChanges, readCardAfterRefresh } from "#circleChat/cards/apply";
import { isLineDue, shouldRetitle } from "#circleChat/cards/gates";
import { planLineRetry } from "#circleChat/cards/lineRetry";
import { loadCardContext, loadCardState } from "#circleChat/cards/load";
import { withCardLock } from "#circleChat/cards/lock";
import {
  loadLastLine,
  loadTitleBaseline,
  settleCardTaskOutcomes,
  writeCardTaskLogRows,
} from "#circleChat/cards/log";
import { cardTaskOutcomes, cardTaskRows } from "#circleChat/cards/logRows";
import { cardUpdateLanded } from "#circleChat/cards/readBack";
import { lineWrite, runLineTask, runTitleTask, validOutput } from "#circleChat/cards/tasks";
import { structuringSettings } from "#circleChat/config";
import { awaitDescriptions } from "#circleChat/load/pending";
import { openCircle } from "#circleChat/place/circle";

const skipped = (reason: Extract<CardDescribeResult, { _tag: "Skipped" }>["reason"]) =>
  ({ _tag: "Skipped", reason }) satisfies CardDescribeResult;

export const runCardDescribe = Effect.fn("circleChat.cards.describe")(function* ({
  teamId,
  postId,
  requestKey,
}: RunCardRefreshOptions) {
  const settings = yield* structuringSettings;
  const startedMs = yield* Clock.currentTimeMillis;

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return skipped(opened.left);

  const [loaded, baseline, lastLine] = yield* Effect.all(
    [
      loadCardContext({ circle: opened.right, postId, sources: settings.sources }),
      loadTitleBaseline(postId),
      loadLastLine(postId),
    ],
    { concurrency: 3 },
  );

  if (Either.isLeft(loaded)) return skipped(loaded.left);

  const retitle = shouldRetitle({
    state: loaded.right.state,
    messageCount: loaded.right.card.messageCount,
    baseline,
    nowMs: startedMs,
  });
  const lineDue = isLineDue({
    lastLine,
    messages: loaded.right.messages,
    phaseChangedAtMs: loaded.right.state.phaseChangedAtMs,
  });

  if (!(retitle || lineDue)) return skipped("unchanged");

  const waited = yield* awaitDescriptions(loaded.right.messages);
  const described = yield* Effect.if(waited, {
    onTrue: () => loadCardContext({ circle: opened.right, postId, sources: settings.sources }),
    onFalse: () => Effect.succeed(loaded),
  });

  if (Either.isLeft(described)) return skipped(described.left);

  const nowMs = yield* Clock.currentTimeMillis;
  const context = described.right;
  const environment = { context, requestKey, nowMs, ultrafast: false };
  const title = yield* runTitleTask(environment, context.card).pipe(Effect.when(() => retitle));
  const titleText = Option.map(Option.flatMap(title, validOutput), ({ title: text }) =>
    text.trim(),
  );
  const line = yield* runLineTask(
    environment,
    Option.match(titleText, {
      onNone: () => context.card,
      onSome: (text): ConversationCard => ({ ...context.card, title: text }),
    }),
  );
  const lineOutput = lineWrite(line);
  const lineText = Option.map(lineOutput, ({ text }) => text);
  const runs: ReadonlyArray<LoggedCardRun<unknown>> = [line, ...Option.toArray(title)];
  const written = yield* withCardLock(
    postId,
    Effect.gen(function* () {
      const current = yield* loadCardState({ teamId, postId });
      const revision =
        Option.getOrElse(
          Option.map(current, (state) => state.revision),
          () => context.state.revision,
        ) + 1;

      yield* writeCardTaskLogRows(
        Array.flatMap(runs, (logged) =>
          cardTaskRows({ teamId, postId, requestKey, revision }, logged),
        ),
      );

      const update = {
        postId,
        revision,
        ...Option.match(lineOutput, {
          onNone: () => ({}),
          onSome: ({ text, show }) => ({ whereStands: text, lineShown: show }),
        }),
        ...Option.match(titleText, { onNone: () => ({}), onSome: (text) => ({ titleText: text }) }),
      } satisfies CardUpdate;
      const anything = Option.isSome(lineText) || Option.isSome(titleText);

      if (settings.visibility === "shadow" || !anything) return { revision, applied: false };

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
        outcomes: cardTaskOutcomes({ runs, update, card, statusApplied: true, overridden: [] }),
      });

      const landed = Option.filter(card, () => cardUpdateLanded(card, update));

      return {
        revision: Option.match(landed, { onNone: () => revision, onSome: (row) => row.revision }),
        applied: Option.isSome(landed),
      };
    }),
  );

  if (Option.isNone(written)) return skipped("busy");

  const { revision, applied } = written.value;
  const lineRetryAtMs = yield* planLineRetry({
    postId,
    requestKey,
    written: Option.filter(lineText, () => applied),
    nowMs,
  });

  return {
    _tag: "Described",
    revision,
    applied,
    titled: applied && Option.isSome(titleText),
    lineRetryAtMs,
  } satisfies CardDescribeResult;
});
