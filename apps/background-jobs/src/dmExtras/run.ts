import type { DmWindowRow, PairPerson } from "./load.ts";
import type {
  DmAgreement,
  DmPair,
  DmPairStateSnapshot,
  DmStructureSkipReason,
  StructureTiming,
} from "./types.ts";
import {
  agreedProposals,
  deriveWaitingOn,
  heardThroughMs,
  settledAsk,
} from "@reintersect/chat-structuring/status";
import { Array, Clock, Effect, Either, Option, Record } from "effect";
import { settledVerdict } from "#circleChat/cards/inference";
import { structuringSettings } from "#circleChat/config";
import { extractDmPromises } from "#dmExtras/promises/dm";
import { settleDmTask } from "#dmExtras/taskLog";
import { answerNoReplyFollowUps, applyWaitingSeams, writePairState } from "./apply.ts";
import {
  dmChatMessage,
  loadPairPeople,
  loadPairWindow,
  peopleOf,
  timedReactionsOf,
} from "./load.ts";
import { loadPairState, openPair } from "./pair.ts";
import { runSettled, settledDecision } from "./settled.ts";
import { actOverDm, agreementStateOf, lastAskOf, waitingTransitions } from "./structure.ts";
import { agreedAtOf, liveMarks, timedWaiting } from "./timing.ts";

export type DmStructureResult =
  | { readonly _tag: "Skipped"; readonly reason: DmStructureSkipReason | "shadow" }
  | {
      readonly _tag: "Structured";
      readonly waitingOn: ReadonlyArray<string>;
      readonly agreed: boolean;
    };

const skipped = (reason: DmStructureSkipReason | "shadow"): DmStructureResult => ({
  _tag: "Skipped",
  reason,
});

export const pairTimeZones = (persons: ReadonlyArray<PairPerson>) =>
  Record.fromEntries(
    Array.filterMap(persons, ({ id, timeZone }) =>
      Option.map(Option.fromNullable(timeZone), (zone) => [id, zone] as const),
    ),
  );

export interface StructurePairOptions {
  readonly pair: DmPair;
  readonly rows: Array.NonEmptyReadonlyArray<DmWindowRow>;
  readonly persons: ReadonlyArray<PairPerson>;
  readonly state: DmPairStateSnapshot;
  readonly requestKey: string;
  readonly nowMs: number;
  readonly timing: StructureTiming;
}

export const structurePair = Effect.fn("dmExtras.structurePair")(function* ({
  pair,
  rows,
  persons,
  state,
  requestKey,
  nowMs,
  timing,
}: StructurePairOptions) {
  const live = timing === "live";
  const messages = Array.map(rows, (row) => dmChatMessage(row, pair));
  const reactions = Array.flatMap(rows, timedReactionsOf);
  const people = peopleOf(persons);
  const acted = actOverDm(messages, pair);
  const { evidence, waitingFromMs } = timedWaiting({
    timing,
    evidence: deriveWaitingOn(acted).evidence,
    rows,
    nowMs,
  });
  const stateOptions = agreementStateOf(state, acted);
  const ask = settledAsk({
    ...stateOptions,
    reactions,
    lastAsk: live ? lastAskOf(state) : Option.none(),
    nowMs,
  });
  const heardMs = heardThroughMs(messages, reactions);
  const settled = yield* Effect.transposeMapOption(ask, (current) =>
    runSettled({
      pair,
      state,
      ask: current,
      messages,
      people,
      heardMs,
      requestKey,
      nowMs,
    }).pipe(Effect.map((run) => ({ ask: current, ...run }))),
  );
  const settledOutput = Option.flatMap(settled, ({ output }) => output);
  const { agreement } = settledVerdict({ ...stateOptions, output: settledOutput, reactions });
  const agreed = Option.map(
    agreement,
    ({ candidate, proposal, reachedAtMs }): DmAgreement => ({
      candidate,
      statement: proposal.statement.trim(),
      evidenceMessageIds: candidate.evidenceMessageIds,
      agreedAtMs: agreedAtOf({ timing, reachedAtMs, rows, nowMs }),
    }),
  );
  const settledLogId = Option.flatMap(settled, ({ logId }) => logId);

  yield* Effect.transposeMapOption(settledLogId, (logId) =>
    settleDmTask({
      logId,
      ...settledDecision(
        Option.exists(settledOutput, (output) =>
          Array.isNonEmptyReadonlyArray(agreedProposals({ output, messages, reactions })),
        ),
        agreed,
      ),
    }),
  );
  yield* writePairState({
    pair,
    previous: state,
    evidence,
    agreement: agreed,
    settledAsk: Option.map(
      Option.filter(settled, ({ ran }) => ran && live),
      () => ({ atMs: nowMs, heardThroughMs: heardMs }),
    ),
    run: {
      requestKey,
      settledTaskLogId: Option.getOrNull(settledLogId),
      messageIds: Array.map(messages, ({ id }) => id),
    },
    waitingFromMs,
    nowMs,
  });

  if (live) {
    const { marks, clears } = waitingTransitions({
      pair,
      previous: state,
      evidence,
      lastMessage: Array.last(messages),
    });

    yield* applyWaitingSeams({ marks: liveMarks(marks, rows), clears });
    yield* answerNoReplyFollowUps({ pair, nowMs });
    yield* extractDmPromises({
      pair,
      rows,
      acted,
      people,
      timeZones: pairTimeZones(persons),
      state,
      requestKey,
      nowMs,
    });
  }

  return {
    _tag: "Structured",
    waitingOn: Array.map(evidence, ({ personId }) => personId),
    agreed: Option.isSome(agreed),
  } satisfies DmStructureResult;
});

export interface RunDmStructuringOptions {
  readonly pairKey: string;
  readonly requestKey: string;
}

export const runDmStructuring = Effect.fn("dmExtras.runStructuring")(function* ({
  pairKey,
  requestKey,
}: RunDmStructuringOptions) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  if (settings.visibility === "shadow") return skipped("shadow");

  const opened = yield* openPair(pairKey);

  if (Either.isLeft(opened)) return skipped(opened.left);

  const pair = opened.right;
  const rows = yield* loadPairWindow(pair, Option.none());

  if (!Array.isNonEmptyReadonlyArray(rows)) return skipped("no_messages");

  const persons = yield* loadPairPeople(pair);

  if (persons.length !== 2) return skipped("missing_members");

  const state = yield* loadPairState(pair);

  return yield* structurePair({ pair, rows, persons, state, requestKey, nowMs, timing: "live" });
});
