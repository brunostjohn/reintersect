import type { BackfillPassResult } from "#chatImport/structure/pass";
import type { StructureState } from "#chatImport/structure/state";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Either, Match, Option } from "effect";
import { indexImportedConversations } from "#chatImport/chat/search";
import { isChatMode } from "#chatImport/chatMode";
import { importAnalyticsSession } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { settleImportedCard } from "#chatImport/structure/cards";
import {
  STRUCTURE_BACKOFF,
  STRUCTURE_CARDS_PER_STEP,
  STRUCTURE_FAILED_STEP_DELAY,
} from "#chatImport/structure/constants";
import { abandonBackfillPass, runBackfillPass } from "#chatImport/structure/pass";
import {
  currentCircle,
  decodeStructureState,
  deferCircle,
  dropCircle,
  encodeStructureState,
  everyCircleDeferred,
  finishCircle,
  isStructureFinished,
  toCardsPhase,
  weekWindow,
  withoutCards,
  withTouchedCards,
} from "#chatImport/structure/state";
import { openCircle } from "#circleChat/place/circle";

export const structureRequestKey = (importId: string, step: number) =>
  `chat-import-structure:${importId}:${step}`;

export interface StructureStepOptions {
  readonly importId: string;
  readonly step: number;
}

interface StepProgress {
  readonly state: StructureState;
  readonly costUsd: number;
  readonly messages: number;
  readonly conversations: number;
  readonly delayMs: number;
}

const unchanged = (state: StructureState, delayMs = 0): StepProgress => ({
  state,
  costUsd: 0,
  messages: 0,
  conversations: 0,
  delayMs,
});

const deferred = (state: StructureState) => {
  const next = deferCircle(state);

  return unchanged(next, everyCircleDeferred(next) ? Duration.toMillis(STRUCTURE_BACKOFF) : 0);
};

const afterPass = (state: StructureState, teamId: string, result: BackfillPassResult) =>
  Match.value(result).pipe(
    Match.tags({
      Busy: () => deferred(state),
      LivePending: () => deferred(state),
      Closed: () => unchanged(dropCircle(state, teamId)),
      Empty: () =>
        unchanged(
          Array.isNonEmptyReadonlyArray(state.cards) ? toCardsPhase(state) : finishCircle(state),
        ),
      Placed: ({ attempted, costUsd, conversationsCreated, touchedPostIds }): StepProgress => ({
        state: withTouchedCards(state, touchedPostIds),
        costUsd,
        messages: attempted,
        conversations: conversationsCreated,
        delayMs: 0,
      }),
    }),
    Match.exhaustive,
  );

interface RunCardsOptions {
  readonly state: StructureState;
  readonly teamId: string;
  readonly requestKey: string;
}

interface RunPlaceOptions extends RunCardsOptions {
  readonly importId: string;
}

const runPlace = Effect.fn("chatImport.structure.place")(function* ({
  importId,
  state,
  teamId,
  requestKey,
}: RunPlaceOptions) {
  const result = yield* runBackfillPass({ importId, teamId, requestKey, ...weekWindow(state) });
  const touched = result._tag === "Placed" ? result.touchedPostIds : [];
  const opened = yield* openCircle(teamId);

  yield* Either.match(opened, {
    onLeft: () => Effect.void,
    onRight: (circle) =>
      Effect.forEach(
        touched,
        (postId) =>
          settleImportedCard({
            circle,
            postId,
            requestKey: `${requestKey}:settle:${postId}`,
            refresh: false,
          }),
        { discard: true },
      ),
  });

  return afterPass(state, teamId, result);
});

const runCards = Effect.fn("chatImport.structure.cards")(function* ({
  state,
  teamId,
  requestKey,
}: RunCardsOptions) {
  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return unchanged(dropCircle(state, teamId));

  const postIds = Array.take(state.cards, STRUCTURE_CARDS_PER_STEP);
  const costs = yield* Effect.forEach(postIds, (postId) =>
    settleImportedCard({
      circle: opened.right,
      postId,
      requestKey: `${requestKey}:card:${postId}`,
      refresh: true,
    }),
  );
  const remaining = withoutCards(state, postIds);

  yield* indexImportedConversations(postIds);

  return {
    state: Array.isNonEmptyReadonlyArray(remaining.cards) ? remaining : finishCircle(remaining),
    costUsd: Array.reduce(costs, 0, (total, cost) => total + cost),
    messages: 0,
    conversations: 0,
    delayMs: 0,
  } satisfies StepProgress;
});

interface CompleteOptions {
  readonly chatImport: ChatImportRow;
  readonly step: number;
  readonly circles: number;
  readonly nowMs: number;
}

const completeStructure = Effect.fn("chatImport.structure.complete")(function* ({
  chatImport,
  step,
  circles,
  nowMs,
}: CompleteOptions) {
  const db = yield* PrismaService;

  const completed = yield* db.chatImport.updateMany({
    where: {
      id: chatImport.id,
      structureStep: step,
      structureStatus: { in: ["queued", "running"] },
    },
    data: {
      structureStatus: "completed",
      structureCompletedAt: new Date(nowMs),
    },
  });

  if (completed.count === 0) return;

  const session = yield* importAnalyticsSession(chatImport);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_structure_completed", {
        import_id: chatImport.id,
        provider: chatImport.provider,
        circles,
        messages: chatImport.structureMessagesTotal,
        messages_structured: chatImport.structureMessagesDone,
        conversations: chatImport.structureConversations,
        spent_usd: chatImport.structureSpentUsd,
        duration_ms: Math.max(0, nowMs - (chatImport.structureStartedAt?.getTime() ?? nowMs)),
        $insert_id: `chat-import-structure-completed-${chatImport.id}`,
      }),
  });
});

interface SaveProgressOptions extends StructureStepOptions {
  readonly progress: StepProgress;
}

const saveProgress = Effect.fn("chatImport.structure.saveProgress")(function* ({
  importId,
  step,
  progress,
}: SaveProgressOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const saved = yield* db.$transaction(
    Effect.gen(function* () {
      const advanced = yield* db.chatImport.updateMany({
        where: {
          id: importId,
          structureStep: step,
          structureStatus: { in: ["queued", "running"] },
        },
        data: {
          structureStatus: "running",
          structureStep: step + 1,
          structureSpentUsd: { increment: progress.costUsd },
          structureMessagesDone: { increment: progress.messages },
          structureConversations: { increment: progress.conversations },
        },
      });

      if (advanced.count === 0) return false;

      yield* db.chatImportPrivate.update({
        where: { importId },
        data: { structureState: encodeStructureState(progress.state) },
      });

      return true;
    }),
  );

  if (!saved) return false;

  yield* scheduling.structure({
    importId,
    step: step + 1,
    ...(progress.delayMs > 0 ? { delayMs: progress.delayMs } : {}),
  });

  return true;
});

const loadStructureRun = Effect.fn("chatImport.structure.loadRun")(function* ({
  importId,
  step,
}: StructureStepOptions) {
  const db = yield* PrismaService;

  const row = yield* db.chatImport.findUnique({
    where: { id: importId },
    include: { private: { select: { structureState: true } } },
  });

  return Option.flatMap(Option.fromNullable(row), ({ private: secrets, ...chatImport }) =>
    Option.map(
      Option.filter(
        decodeStructureState(secrets?.structureState),
        () =>
          isChatMode(chatImport) &&
          (chatImport.status === "active" || chatImport.status === "completed") &&
          (chatImport.structureStatus === "queued" || chatImport.structureStatus === "running") &&
          chatImport.structureStep === step,
      ),
      (state) => ({ chatImport, state }),
    ),
  );
});

export const runStructureStep = Effect.fn("chatImport.structure.step")(function* ({
  importId,
  step,
}: StructureStepOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.structure.step": step,
  });

  const run = yield* loadStructureRun({ importId, step });

  if (Option.isNone(run)) return "stale" as const;

  const { chatImport, state } = run.value;
  const circle = currentCircle(state);

  if (isStructureFinished(state) || Option.isNone(circle)) {
    yield* completeStructure({ chatImport, step, circles: state.order.length, nowMs });

    return "completed" as const;
  }

  const teamId = circle.value;
  const requestKey = structureRequestKey(importId, step);

  yield* Effect.annotateCurrentSpan({
    "chat_import.structure.team_id": teamId,
    "chat_import.structure.week": state.week,
    "chat_import.structure.phase": state.phase,
  });

  const progress = yield* Effect.if(state.phase === "place", {
    onTrue: () => runPlace({ importId, state, teamId, requestKey }),
    onFalse: () => runCards({ state, teamId, requestKey }),
  });

  yield* saveProgress({ importId, step, progress });

  return "advanced" as const;
});

const afterFailedCards = (state: StructureState, postIds: ReadonlyArray<string>) => {
  const remaining = withoutCards(state, postIds);

  return Array.isNonEmptyReadonlyArray(remaining.cards) ? remaining : finishCircle(remaining);
};

export const skipFailedStructureStep = Effect.fn("chatImport.structure.skipFailedStep")(function* ({
  importId,
  step,
}: StructureStepOptions) {
  const run = yield* loadStructureRun({ importId, step });

  if (Option.isNone(run)) return false;

  const { state } = run.value;
  const circle = currentCircle(state);
  const requestKey = structureRequestKey(importId, step);

  yield* Effect.transposeMapOption(
    Option.filter(circle, () => state.phase === "place"),
    (teamId) => abandonBackfillPass({ importId, teamId, requestKey, ...weekWindow(state) }),
  );

  const failedCards = Array.take(state.cards, STRUCTURE_CARDS_PER_STEP);

  return yield* saveProgress({
    importId,
    step,
    progress: unchanged(
      state.phase === "cards" ? afterFailedCards(state, failedCards) : state,
      Duration.toMillis(STRUCTURE_FAILED_STEP_DELAY),
    ),
  });
});
