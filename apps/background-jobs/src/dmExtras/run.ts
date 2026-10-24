import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { SettledAsk } from "@reintersect/chat-structuring/status";
import type { DmMessageRow, PairPerson } from "./load.ts";
import type { DmAgreement, DmPair, DmPairStateSnapshot, DmStructureSkipReason } from "./types.ts";
import {
  agreedProposals,
  deriveWaitingOn,
  heardThroughMs,
  settledAsk,
} from "@reintersect/chat-structuring/status";
import { Array, Cause, Clock, Effect, Either, Option, Record } from "effect";
import { settledProblems } from "#circleChat/cards/gates";
import { settledVerdict } from "#circleChat/cards/inference";
import { structuringSettings } from "#circleChat/config";
import { SettledAnswerSchema } from "#circleChat/prompts/cards";
import { DM_SETTLED_PROMPT_VERSION } from "#dmExtras/constants";
import { extractDmPromises } from "#dmExtras/promises/dm";
import { runLoggedDmTask, settleDmTask, UNSCOPED_DM_TASK } from "#dmExtras/taskLog";
import { answerNoReplyFollowUps, applyWaitingSeams, writePairState } from "./apply.ts";
import {
  dmChatMessage,
  loadPairPeople,
  loadPairWindow,
  peopleOf,
  timedReactionsOf,
} from "./load.ts";
import { loadPairState, openPair } from "./pair.ts";
import {
  actOverDm,
  agreementStateOf,
  dmSettledPrompt,
  lastAskOf,
  waitingTransitions,
} from "./structure.ts";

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

interface SettledRunOptions {
  readonly pair: DmPair;
  readonly state: DmPairStateSnapshot;
  readonly ask: SettledAsk;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly people: People;
  readonly heardMs: number;
  readonly requestKey: string;
  readonly nowMs: number;
}

const runSettled = ({
  pair,
  state,
  ask,
  messages,
  people,
  heardMs,
  requestKey,
  nowMs,
}: SettledRunOptions) =>
  runLoggedDmTask({
    spec: {
      schema: SettledAnswerSchema,
      prompt: dmSettledPrompt({ messages, people }),
      promptName: "dm_settled",
      promptVersion: DM_SETTLED_PROMPT_VERSION,
      problems: settledProblems(messages),
    },
    context: {
      organizationId: pair.organizationId,
      task: "settled",
      scope: "dm",
      pass: "dm",
      privacy: true,
    },
    requestKey,
    subject: {
      ...UNSCOPED_DM_TASK,
      pairMemberAId: pair.memberAId,
      pairMemberBId: pair.memberBId,
      pairStateRevision: state.revision,
      input: { messages, people, ask: { ...ask, atMs: nowMs, heardThroughMs: heardMs } },
      messageIds: Array.map(messages, ({ id }) => id),
    },
  }).pipe(
    Effect.map(({ logId, result }) => ({
      ran: true,
      output: result.answer,
      logId: Option.some(logId),
    })),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("A DM settled check failed", {
        pairKey: pair.pairKey,
        cause: Cause.pretty(cause),
      }).pipe(
        Effect.as({
          ran: false,
          output: Option.none<typeof SettledAnswerSchema.Type>(),
          logId: Option.none<string>(),
        }),
      ),
    ),
  );

const settledDecision = (passed: boolean, agreement: Option.Option<DmAgreement>) =>
  Option.match(agreement, {
    onSome: ({ candidate }) => ({
      outcome: "applied" as const,
      decision: { agreement: "agreed", proposalId: candidate.proposalId },
    }),
    onNone: () =>
      passed
        ? { outcome: "skipped" as const, decision: { agreement: "unanchored", proposalId: null } }
        : { outcome: "applied" as const, decision: { agreement: "not_agreed", proposalId: null } },
  });

interface StructurePairOptions {
  readonly pair: DmPair;
  readonly rows: Array.NonEmptyReadonlyArray<DmMessageRow>;
  readonly persons: ReadonlyArray<PairPerson>;
  readonly state: DmPairStateSnapshot;
  readonly requestKey: string;
  readonly nowMs: number;
}

const structurePair = Effect.fn("dmExtras.structurePair")(function* ({
  pair,
  rows,
  persons,
  state,
  requestKey,
  nowMs,
}: StructurePairOptions) {
  const messages = Array.map(rows, (row) => dmChatMessage(row, pair));
  const reactions = Array.flatMap(rows, timedReactionsOf);
  const people = peopleOf(persons);
  const acted = actOverDm(messages, pair);
  const { evidence } = deriveWaitingOn(acted);
  const stateOptions = agreementStateOf(state, acted);
  const ask = settledAsk({ ...stateOptions, reactions, lastAsk: lastAskOf(state), nowMs });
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
    ({ candidate, proposal }): DmAgreement => ({
      candidate,
      statement: proposal.statement.trim(),
      evidenceMessageIds: candidate.evidenceMessageIds,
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
      Option.filter(settled, ({ ran }) => ran),
      () => ({ atMs: nowMs, heardThroughMs: heardMs }),
    ),
    run: {
      requestKey,
      settledTaskLogId: Option.getOrNull(settledLogId),
      messageIds: Array.map(messages, ({ id }) => id),
    },
    nowMs,
  });
  yield* applyWaitingSeams(
    waitingTransitions({ pair, previous: state, evidence, lastMessage: Array.last(messages) }),
  );
  yield* answerNoReplyFollowUps({ pair, nowMs });
  yield* extractDmPromises({
    pair,
    rows,
    acted,
    people,
    timeZones: Record.fromEntries(
      Array.filterMap(persons, ({ id, timeZone }) =>
        Option.map(Option.fromNullable(timeZone), (zone) => [id, zone] as const),
      ),
    ),
    state,
    requestKey,
    nowMs,
  });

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
  const rows = yield* loadPairWindow(pair);

  if (!Array.isNonEmptyReadonlyArray(rows)) return skipped("no_messages");

  const persons = yield* loadPairPeople(pair);

  if (persons.length !== 2) return skipped("missing_members");

  const state = yield* loadPairState(pair);

  return yield* structurePair({ pair, rows, persons, state, requestKey, nowMs });
});
