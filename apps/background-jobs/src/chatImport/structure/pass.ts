import type { LogRowsContext } from "#circleChat/place/logRows";
import type { CircleScope, PlacementPass, StructuringMessage } from "#circleChat/types";
import { newConversationKey, SMALLTALK } from "@reintersect/chat-structuring/contract";
import { Array, Clock, Effect, Either, HashSet, Option } from "effect";
import { loadBackfillContext } from "#chatImport/structure/context";
import {
  hasLivePending,
  loadBackfillTargets,
  loadRecheckTargets,
} from "#chatImport/structure/targets";
import { structuringSettings } from "#circleChat/config";
import { UNPRICED_CALL_USD } from "#circleChat/constants";
import { structuringCtx } from "#circleChat/place/actor";
import { applyPlacements, machinePostId } from "#circleChat/place/apply";
import { openCircle, withCircleLock } from "#circleChat/place/circle";
import {
  failLoggedRequest,
  loadLoggedDecisions,
  writePlacementLogRows,
} from "#circleChat/place/log";
import { FINAL_FAILURE, reasonRows, runRows } from "#circleChat/place/logRows";
import { runPlacementPipelines } from "#circleChat/place/pipelines";
import {
  movesOf,
  planDecisions,
  resumedRun,
  titleHintsOf,
  unsettledIds,
} from "#circleChat/place/plan";

export type BackfillPassResult =
  | { readonly _tag: "Busy" }
  | { readonly _tag: "LivePending" }
  | { readonly _tag: "Closed" }
  | { readonly _tag: "Empty" }
  | {
      readonly _tag: "Placed";
      readonly attempted: number;
      readonly costUsd: number;
      readonly conversationsCreated: number;
      readonly touchedPostIds: ReadonlyArray<string>;
    };

export interface BackfillPassOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly requestKey: string;
  readonly after: Date;
  readonly through: Date;
}

const recheckRequestKey = (requestKey: string) => `${requestKey}:recheck`;

const logTargets = (rows: ReadonlyArray<StructuringMessage>) =>
  Array.map(rows, ({ message, filing }) => ({ messageId: message.id, filing }));

const postIdOf = (requestKey: string, conversation: string) =>
  Option.match(newConversationKey(conversation), {
    onNone: () => Option.liftPredicate(conversation, (id) => id !== SMALLTALK),
    onSome: (key) => Option.some(machinePostId(requestKey, key)),
  });

interface PlacedBatch {
  readonly attempted: number;
  readonly costUsd: number;
  readonly conversationsCreated: number;
  readonly touchedPostIds: ReadonlyArray<string>;
  readonly unsettledIds: ReadonlyArray<string>;
}

interface PlaceBatchOptions {
  readonly circle: CircleScope;
  readonly requestKey: string;
  readonly pass: PlacementPass;
  readonly loaded: ReadonlyArray<StructuringMessage>;
}

const placeBatch = Effect.fn("chatImport.structure.placeBatch")(function* ({
  circle,
  requestKey,
  pass,
  loaded,
}: PlaceBatchOptions) {
  const settings = yield* structuringSettings;

  const logged = yield* loadLoggedDecisions(requestKey);
  const loggedIds = HashSet.fromIterable(Array.map(logged, ({ messageId }) => messageId));
  const resuming = Array.isNonEmptyReadonlyArray(logged);
  const targets = resuming
    ? Array.filter(loaded, ({ message }) => HashSet.has(loggedIds, message.id))
    : loaded;
  const touchedBy = (conversations: ReadonlyArray<string>) =>
    Array.dedupe(
      Array.filterMap(conversations, (conversation) => postIdOf(requestKey, conversation)),
    );

  if (!Array.isNonEmptyReadonlyArray(targets)) {
    return resuming
      ? Option.some<PlacedBatch>({
          attempted: 0,
          costUsd: 0,
          conversationsCreated: 0,
          touchedPostIds: touchedBy(Array.filterMap(logged, ({ chosen }) => chosen)),
          unsettledIds: [],
        })
      : Option.none<PlacedBatch>();
  }

  const { request, people, statuses, privacy } = yield* loadBackfillContext({
    circle,
    requestKey,
    pass,
    targets,
    sources: settings.sources,
  });
  const { primary } = resuming
    ? { primary: resumedRun({ pipeline: settings.primary, decisions: logged }) }
    : yield* runPlacementPipelines({
        circle,
        pass,
        request,
        people,
        statuses,
        privacy,
        settings: { ...settings, shadow: "none" },
        ultrafast: false,
        promiseActs: false,
      });
  const decisions = planDecisions({ run: primary, request, nowMs: request.atMs });
  const context: LogRowsContext = {
    teamId: circle.teamId,
    requestKey,
    pass,
    cards: request.cards,
    targets: logTargets(targets),
  };

  yield* writePlacementLogRows(runRows({ context, run: primary, role: "primary", decisions })).pipe(
    Effect.when(() => !resuming),
  );

  const moves = movesOf({ run: primary, decisions });
  const ctx = yield* structuringCtx({ circle, targets });
  const applied = yield* Effect.if(Array.isNonEmptyReadonlyArray(moves), {
    onTrue: () =>
      applyPlacements({
        teamId: circle.teamId,
        requestKey,
        moves,
        titleHints: titleHintsOf(primary),
        ctx,
      }),
    onFalse: () => Effect.succeed({ messages: [], createdPostIds: Array.empty<string>() }),
  });

  return Option.some<PlacedBatch>({
    attempted: targets.length,
    costUsd:
      primary.pipeline === "frontier" && !resuming
        ? Option.getOrElse(primary.call.costUsd, () => UNPRICED_CALL_USD)
        : 0,
    conversationsCreated: applied.createdPostIds.length,
    touchedPostIds: touchedBy(Array.map(moves, ({ conversation }) => conversation)),
    unsettledIds: unsettledIds({
      run: primary,
      targetIds: Array.map(targets, ({ message }) => message.id),
    }),
  });
});

const placeTargets = Effect.fn("chatImport.structure.placeTargets")(function* ({
  importId,
  teamId,
  requestKey,
  after,
  through,
}: BackfillPassOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return { _tag: "Closed" } satisfies BackfillPassResult;
  if (yield* hasLivePending({ teamId, nowMs })) {
    return { _tag: "LivePending" } satisfies BackfillPassResult;
  }

  const circle = opened.right;
  const placed = yield* placeBatch({
    circle,
    requestKey,
    pass: "place",
    loaded: yield* loadBackfillTargets({ importId, teamId, requestKey, after, through }),
  });

  if (Option.isNone(placed)) return { _tag: "Empty" } satisfies BackfillPassResult;

  const recheckKey = recheckRequestKey(requestKey);
  const rechecked = yield* placeBatch({
    circle,
    requestKey: recheckKey,
    pass: "recheck",
    loaded: yield* loadRecheckTargets({
      importId,
      teamId,
      requestKey: recheckKey,
      messageIds: placed.value.unsettledIds,
    }),
  });
  const batches = [placed.value, ...Option.toArray(rechecked)];
  const total = (count: (batch: PlacedBatch) => number) =>
    Array.reduce(batches, 0, (sum, batch) => sum + count(batch));

  yield* Effect.annotateCurrentSpan({
    "chat_import.structure.targets": placed.value.attempted,
    "chat_import.structure.unsettled": placed.value.unsettledIds.length,
    "chat_import.structure.rechecked": Option.match(rechecked, {
      onNone: () => 0,
      onSome: ({ attempted }) => attempted,
    }),
    "chat_import.structure.conversations_created": total((batch) => batch.conversationsCreated),
  });

  return {
    _tag: "Placed",
    attempted: placed.value.attempted,
    costUsd: total((batch) => batch.costUsd),
    conversationsCreated: total((batch) => batch.conversationsCreated),
    touchedPostIds: Array.dedupe(Array.flatMap(batches, (batch) => batch.touchedPostIds)),
  } satisfies BackfillPassResult;
});

export const runBackfillPass = Effect.fn("chatImport.structure.pass")(function* (
  options: BackfillPassOptions,
) {
  const outcome = yield* withCircleLock(options.teamId, placeTargets(options));

  return Option.getOrElse(outcome, (): BackfillPassResult => ({ _tag: "Busy" }));
});

export const abandonLoggedPass = Effect.fn("chatImport.structure.abandonLoggedPass")(function* (
  requestKey: string,
) {
  yield* failLoggedRequest(recheckRequestKey(requestKey));

  const logged = yield* loadLoggedDecisions(requestKey);

  if (!Array.isNonEmptyReadonlyArray(logged)) return false;

  yield* failLoggedRequest(requestKey);

  return true;
});

export const abandonBackfillPass = Effect.fn("chatImport.structure.abandonPass")(function* ({
  importId,
  teamId,
  requestKey,
  after,
  through,
}: BackfillPassOptions) {
  const settings = yield* structuringSettings;

  const logged = yield* abandonLoggedPass(requestKey);

  if (logged) return;

  const targets = yield* loadBackfillTargets({ importId, teamId, requestKey, after, through });

  yield* writePlacementLogRows(
    reasonRows(
      { teamId, requestKey, pass: "place", cards: [], targets: logTargets(targets) },
      { pipeline: settings.primary, outcome: "failed", fallbackReason: FINAL_FAILURE },
    ),
  );
});
