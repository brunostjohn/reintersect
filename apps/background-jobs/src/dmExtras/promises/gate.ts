import type { ChatMessage, People, PromiseSource } from "@reintersect/chat-structuring/contract";
import type { ActedMessage } from "@reintersect/chat-structuring/status";
import type { PromiseActAnswer } from "#circleChat/types";
import type { PromiseCursor } from "#dmExtras/structure";
import type { PromiseGateAnswers } from "./jevQuestions.ts";
import type { PromiseGateJevState } from "./jevState.ts";
import type { OpenPromise } from "./prompt.ts";
import { readsAsCommitment } from "@reintersect/chat-structuring/acts";
import { modelText } from "@reintersect/chat-structuring/contract";
import { hasAnyAct } from "@reintersect/chat-structuring/status";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option } from "effect";
import { PROMISE_ACT_MIN_CONFIDENCE } from "#circleChat/promiseActs";
import { askJevAboutLine } from "./jev.ts";
import {
  gatesAsChange,
  gatesAsCommitment,
  PROMISE_GATE_THRESHOLDS,
  promiseJevModel,
} from "./jevQuestions.ts";
import { promiseGateJevState } from "./jevState.ts";

export const PROMISE_GATE_CONCURRENCY = 8;

export type PromiseGateVia = "structuring" | "rules" | "jev" | "jevUnavailable" | "jevFailed";

export interface PromiseGateDecision {
  readonly messageId: string;
  readonly flagged: boolean;
  readonly via: PromiseGateVia;
  readonly input: PromiseGateJevState;
  readonly answers: Option.Option<PromiseGateAnswers>;
  readonly model: string | null;
  readonly inputTokens: number | null;
  readonly latencyMs: number | null;
  readonly reason: string | null;
}

export interface GatePromiseLinesOptions {
  readonly source: PromiseSource;
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly isNew: (message: ChatMessage) => boolean;
  readonly structured: ReadonlyArray<PromiseActAnswer>;
  readonly open: ReadonlyArray<OpenPromise>;
  readonly people: People;
  readonly timeZones: Readonly<Record<string, string>>;
}

const COMMITMENT_ACT = "commitment";

export const newSinceCursor = (cursor: Option.Option<PromiseCursor>) => (message: ChatMessage) =>
  Option.match(cursor, {
    onNone: () => true,
    onSome: ({ at, id }) => {
      const atMs = Date.parse(message.createdAt);

      return atMs > at.getTime() || (atMs === at.getTime() && message.id > id);
    },
  });

const confidentAct = (structured: ReadonlyArray<PromiseActAnswer>, messageId: string) =>
  Array.findFirst(
    structured,
    (answer) => answer.messageId === messageId && answer.confidence >= PROMISE_ACT_MIN_CONFIDENCE,
  );

const withCommitment = (entry: ActedMessage): ActedMessage =>
  hasAnyAct(entry, [COMMITMENT_ACT]) ? entry : { ...entry, acts: [...entry.acts, COMMITMENT_ACT] };

const hasPromiseCue = (entry: ActedMessage) =>
  hasAnyAct(entry, [COMMITMENT_ACT]) || readsAsCommitment(modelText(entry.message));

export const cuedActs = (acted: ReadonlyArray<ActedMessage>) =>
  Array.map(acted, (entry) => (hasPromiseCue(entry) ? withCommitment(entry) : entry));

export const withFlagged = (acted: ReadonlyArray<ActedMessage>, messageIds: Iterable<string>) => {
  const flagged = HashSet.fromIterable(messageIds);

  return Array.map(acted, (entry) =>
    HashSet.has(flagged, entry.message.id) ? withCommitment(entry) : entry,
  );
};

export const gatePromiseLines = Effect.fn("dmExtras.promises.gate")(function* ({
  source,
  acted,
  isNew,
  structured,
  open,
  people,
  timeZones,
}: GatePromiseLinesOptions) {
  const typeSafe = yield* Effect.serviceOption(TypeSafe);
  const model = yield* promiseJevModel;

  const decide = (entry: ActedMessage, position: number) => {
    const { message } = entry;
    const input = promiseGateJevState({
      source,
      message,
      earlier: Array.map(Array.take(acted, position), (earlier) => earlier.message),
      open,
      people,
      timeZones,
    });
    const decided = (flagged: boolean, via: PromiseGateVia): PromiseGateDecision => ({
      messageId: message.id,
      flagged,
      via,
      input,
      answers: Option.none(),
      model: null,
      inputTokens: null,
      latencyMs: null,
      reason: null,
    });
    const rules = hasPromiseCue(entry);
    const act = confidentAct(structured, message.id);

    if (Option.isSome(act)) {
      const promised = act.value.act !== "none";

      return Effect.succeed(
        decided(promised || rules, promised || !rules ? "structuring" : "rules"),
      );
    }

    if (rules) return Effect.succeed(decided(true, "rules"));
    if (Option.isNone(typeSafe)) return Effect.succeed(decided(false, "jevUnavailable"));

    return askJevAboutLine({ state: input, model }).pipe(
      Effect.provideService(TypeSafe, typeSafe.value),
      Effect.map(
        ({ answers, ...usage }): PromiseGateDecision => ({
          ...decided(
            gatesAsCommitment(answers, PROMISE_GATE_THRESHOLDS) ||
              gatesAsChange(answers, PROMISE_GATE_THRESHOLDS),
            "jev",
          ),
          answers: Option.some(answers),
          model: usage.model,
          inputTokens: usage.inputTokens,
          latencyMs: usage.latencyMs,
        }),
      ),
      Effect.catchTag("PromiseJevError", ({ reason }) =>
        Effect.succeed<PromiseGateDecision>({ ...decided(false, "jevFailed"), reason }),
      ),
    );
  };

  const decisions = yield* Effect.forEach(
    Array.filterMap(acted, (entry, position) =>
      Option.liftPredicate({ entry, position }, () => isNew(entry.message)),
    ),
    ({ entry, position }) => decide(entry, position),
    { concurrency: PROMISE_GATE_CONCURRENCY },
  );
  return {
    acted: withFlagged(
      acted,
      Array.filterMap(decisions, ({ messageId, flagged }) =>
        Option.liftPredicate(messageId, () => flagged),
      ),
    ),
    decisions,
  };
});
