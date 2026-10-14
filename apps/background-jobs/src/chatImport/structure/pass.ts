import type { LogRowsContext } from "#circleChat/place/logRows";
import type { StructuringMessage } from "#circleChat/types";
import { newConversationKey, SMALLTALK } from "@reintersect/chat-structuring/contract";
import { Array, Clock, Effect, Either, HashSet, Option } from "effect";
import { loadBackfillContext } from "#chatImport/structure/context";
import { hasLivePending, loadBackfillTargets } from "#chatImport/structure/targets";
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
import { movesOf, planDecisions, resumedRun, titleHintsOf } from "#circleChat/place/plan";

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

const logTargets = (rows: ReadonlyArray<StructuringMessage>) =>
  Array.map(rows, ({ message, filing }) => ({ messageId: message.id, filing }));

const postIdOf = (requestKey: string, conversation: string) =>
  Option.match(newConversationKey(conversation), {
    onNone: () => Option.liftPredicate(conversation, (id) => id !== SMALLTALK),
    onSome: (key) => Option.some(machinePostId(requestKey, key)),
  });

const placeTargets = Effect.fn("chatImport.structure.placeTargets")(function* ({
  importId,
  teamId,
  requestKey,
  after,
  through,
}: BackfillPassOptions) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return { _tag: "Closed" } satisfies BackfillPassResult;
  if (yield* hasLivePending({ teamId, nowMs })) {
    return { _tag: "LivePending" } satisfies BackfillPassResult;
  }

  const circle = opened.right;
  const loaded = yield* loadBackfillTargets({ importId, teamId, requestKey, after, through });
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
      ? ({
          _tag: "Placed",
          attempted: 0,
          costUsd: 0,
          conversationsCreated: 0,
          touchedPostIds: touchedBy(Array.filterMap(logged, ({ chosen }) => chosen)),
        } satisfies BackfillPassResult)
      : ({ _tag: "Empty" } satisfies BackfillPassResult);
  }

  const { request, people, statuses, privacy } = yield* loadBackfillContext({
    circle,
    requestKey,
    targets,
    sources: settings.sources,
  });
  const { primary } = resuming
    ? { primary: resumedRun({ pipeline: settings.primary, decisions: logged }) }
    : yield* runPlacementPipelines({
        circle,
        pass: "place",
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
    teamId,
    requestKey,
    pass: "place",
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
      applyPlacements({ teamId, requestKey, moves, titleHints: titleHintsOf(primary), ctx }),
    onFalse: () => Effect.succeed({ messages: [], createdPostIds: Array.empty<string>() }),
  });
  const spent =
    primary.pipeline === "frontier" && !resuming
      ? Option.getOrElse(primary.call.costUsd, () => UNPRICED_CALL_USD)
      : 0;

  yield* Effect.annotateCurrentSpan({
    "chat_import.structure.targets": targets.length,
    "chat_import.structure.moves": moves.length,
    "chat_import.structure.conversations_created": applied.createdPostIds.length,
    "chat_import.structure.resumed": resuming,
  });

  return {
    _tag: "Placed",
    attempted: targets.length,
    costUsd: spent,
    conversationsCreated: applied.createdPostIds.length,
    touchedPostIds: touchedBy(Array.map(moves, ({ conversation }) => conversation)),
  } satisfies BackfillPassResult;
});

export const runBackfillPass = Effect.fn("chatImport.structure.pass")(function* (
  options: BackfillPassOptions,
) {
  const outcome = yield* withCircleLock(options.teamId, placeTargets(options));

  return Option.getOrElse(outcome, (): BackfillPassResult => ({ _tag: "Busy" }));
});

export const abandonBackfillPass = Effect.fn("chatImport.structure.abandonPass")(function* ({
  importId,
  teamId,
  requestKey,
  after,
  through,
}: BackfillPassOptions) {
  const settings = yield* structuringSettings;

  const logged = yield* loadLoggedDecisions(requestKey);

  if (Array.isNonEmptyReadonlyArray(logged)) return yield* failLoggedRequest(requestKey);

  const targets = yield* loadBackfillTargets({ importId, teamId, requestKey, after, through });

  return yield* writePlacementLogRows(
    reasonRows(
      { teamId, requestKey, pass: "place", cards: [], targets: logTargets(targets) },
      { pipeline: settings.primary, outcome: "failed", fallbackReason: FINAL_FAILURE },
    ),
  );
});
