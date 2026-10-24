import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { ReactionEvidence, StatusEvidence } from "@reintersect/chat-structuring/status";
import type { ConversationAtOptions } from "#evals/structuring/cardTasks/conversation";
import type {
  CardReading,
  SimulateCardOptions,
  SimulatedCard,
} from "#evals/structuring/status/types";
import {
  actOver,
  applyStatusEvidence,
  DEFAULT_STATUS_SET,
  deriveWaitingOn,
  evidenceTimeMs,
  heardThroughMs,
  settledAsk,
} from "@reintersect/chat-structuring/status";
import { Array, Match, Option, Order } from "effect";
import { settledVerdict } from "#circleChat/cards/inference";
import { resolveCardStatus } from "#circleChat/cards/resolve";
import { CARD_MESSAGE_WINDOW } from "#circleChat/constants";
import {
  conversationMessagesAt,
  nonEmptyMessages,
  windowReactionsAt,
} from "#evals/structuring/cardTasks/conversation";
import { fieldsOf, recordAgreement, writeChange } from "#evals/structuring/status/cardWrites";
import { machineStateFor } from "#evals/structuring/status/runs";

type Step =
  | { readonly _tag: "Event"; readonly atMs: number; readonly evidence: StatusEvidence }
  | { readonly _tag: "Refresh"; readonly atMs: number }
  | { readonly _tag: "Read"; readonly atMs: number };

const STEP_RANK: Readonly<Record<Step["_tag"], number>> = { Event: 0, Refresh: 1, Read: 2 };

const byStepTime = Order.combine(
  Order.mapInput(Order.number, ({ atMs }: Step) => atMs),
  Order.mapInput(Order.number, ({ _tag }: Step) => STEP_RANK[_tag]),
);

const isCardEvent = ({ _tag }: StatusEvidence) =>
  _tag === "Work" || _tag === "DecisionPublished" || _tag === "Override" || _tag === "Inference";

const shifted = (startMs: number, evidence: StatusEvidence): StatusEvidence =>
  evidence._tag === "Inference"
    ? { ...evidence, atMs: evidence.atMs + startMs, evidenceAtMs: evidence.evidenceAtMs + startMs }
    : { ...evidence, atMs: evidence.atMs + startMs };

interface StepContext {
  readonly options: SimulateCardOptions;
  readonly startMs: number;
}

export const cardWindowAt = (options: ConversationAtOptions) =>
  Array.takeRight(conversationMessagesAt(options), CARD_MESSAGE_WINDOW);

const windowAt = ({ options }: StepContext, atMs: number) =>
  cardWindowAt({ script: options.script, conversation: options.conversation, atMs });

const withActivity = (card: SimulatedCard, messages: ReadonlyArray<ChatMessage>) =>
  Option.match(Array.last(messages), {
    onNone: () => card,
    onSome: ({ createdAt }): SimulatedCard => ({
      ...card,
      state: { ...card.state, lastMessageAtMs: Date.parse(createdAt) },
    }),
  });

interface StepOptions {
  readonly context: StepContext;
  readonly card: SimulatedCard;
  readonly atMs: number;
}

interface EventOptions extends Omit<StepOptions, "atMs"> {
  readonly offsetEvidence: StatusEvidence;
}

const applyEvent = ({ context, card, offsetEvidence }: EventOptions) => {
  const evidence = shifted(context.startMs, offsetEvidence);
  const decided: SimulatedCard = {
    ...card,
    state: {
      ...card.state,
      decided: card.state.decided || evidence._tag === "DecisionPublished",
    },
    work: evidence._tag === "Work" ? [...card.work, evidence] : card.work,
  };

  return Option.match(applyStatusEvidence(machineStateFor(decided, evidence), evidence).change, {
    onNone: () => decided,
    onSome: (change) =>
      writeChange({
        card: decided,
        change,
        evidenceAtMs: evidenceTimeMs(evidence),
        atMs: evidence.atMs,
        agreement:
          evidence._tag === "Inference"
            ? Option.some({ agreedMessageId: null, evidenceMessageIds: [] })
            : Option.none(),
        acted: [],
      }),
  });
};

const reactionsUntil = ({ options, startMs }: StepContext, atMs: number) =>
  Array.filterMap(options.evidence, (evidence) =>
    evidence._tag === "Reaction" && evidence.atMs <= atMs
      ? Option.some<ReactionEvidence>({ ...evidence, atMs: evidence.atMs + startMs })
      : Option.none(),
  );

const refresh = ({ context, card, atMs }: StepOptions) =>
  Option.match(nonEmptyMessages(windowAt(context, atMs)), {
    onNone: () => card,
    onSome: (window) => {
      const active = withActivity(card, window);
      const acted = actOver(window);
      const outputs = context.options.outputsAt({ atMs, window, acted });
      const nowMs = atMs + context.startMs;
      const agreementState = { acted, state: active.state, cleared: active.cleared };
      const reactions = windowReactionsAt({ script: context.options.script, window, atMs });
      const ask = settledAsk({ ...agreementState, reactions, lastAsk: active.lastAsk, nowMs });
      const settled = Option.flatMap(ask, outputs.settled);
      const { agreement, verdict } = settledVerdict({
        ...agreementState,
        output: settled,
        reactions,
      });
      const resolved = resolveCardStatus({
        context: {
          state: active.state,
          asks: { ...deriveWaitingOn(acted), acted },
          messages: window,
          reactions: reactionsUntil(context, atMs),
          statusSet: DEFAULT_STATUS_SET,
          heardSinceMs: active.heardSinceMs,
          agreementCleared: active.cleared,
        },
        status: outputs.status,
        agreement,
        verdict,
        nowMs,
        saidInChat:
          active.state.phase === "doing" &&
          active.state.phaseSource === "machine" &&
          Option.exists(active.doingEntry, ({ cause }) => cause._tag === "Inference"),
      });
      const recorded = Option.map(resolved.recorded, fieldsOf);
      const written = Option.match(resolved.change, {
        onNone: () => recordAgreement({ card: active, agreement: recorded }),
        onSome: (change) =>
          writeChange({
            card: active,
            change,
            evidenceAtMs: evidenceTimeMs(change.cause),
            atMs: nowMs,
            agreement: recorded,
            acted,
          }),
      });

      return {
        ...written,
        lastAsk: Option.match(ask, {
          onNone: () => active.lastAsk,
          onSome: () =>
            Option.some({ atMs: nowMs, heardThroughMs: heardThroughMs(window, reactions) }),
        }),
        ask,
        settled,
      };
    },
  });

const read = ({ context, card, atMs }: StepOptions) => {
  const active = withActivity(card, windowAt(context, atMs));
  const swept = applyEvent({
    context,
    card: active,
    offsetEvidence: { _tag: "Sweep", atMs, engaged: true },
  });

  return [
    { ...swept, ask: Option.none(), settled: Option.none() },
    {
      atMs,
      phase: swept.state.phase,
      waitingOn: swept.state.waitingOn,
      agreedMessageId: swept.state.agreedMessageId,
      ask: card.ask,
      settled: card.settled,
    } satisfies CardReading,
  ] as const;
};

const openedCard = (context: StepContext): SimulatedCard => {
  const openedAtMs = Option.getOrElse(
    Option.map(
      Array.head(windowAt(context, Number.POSITIVE_INFINITY)),
      ({ createdAt }) => Date.parse(createdAt) - 1,
    ),
    () => context.startMs,
  );

  return {
    state: {
      titleText: context.options.conversation,
      titleSource: "machine",
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAtMs: openedAtMs,
      circleStatusId: null,
      revision: 0,
      agreedMessageId: null,
      agreedAtMs: null,
      lastMessageAtMs: openedAtMs,
      createdAtMs: openedAtMs,
      decided: false,
      waitingOn: [],
      waitingOnRoom: false,
    },
    doingEntry: Option.none(),
    work: [],
    cleared: Option.none(),
    heardSinceMs: openedAtMs,
    agreedEvidenceMessageIds: [],
    lastAsk: Option.none(),
    ask: Option.none(),
    settled: Option.none(),
  };
};

export const simulateCard = (options: SimulateCardOptions) => {
  const context: StepContext = { options, startMs: Date.parse(options.script.startAt) };
  const steps = Array.sort(
    [
      ...Array.filterMap(options.evidence, (evidence) =>
        isCardEvent(evidence)
          ? Option.some<Step>({ _tag: "Event", atMs: evidence.atMs, evidence })
          : Option.none(),
      ),
      ...Array.map(options.refreshes, (atMs): Step => ({ _tag: "Refresh", atMs })),
      ...Array.map(options.readings, (atMs): Step => ({ _tag: "Read", atMs })),
    ],
    byStepTime,
  );
  const [, readings] = Array.mapAccum(
    steps,
    openedCard(context),
    (card, step): readonly [SimulatedCard, Option.Option<CardReading>] =>
      Match.value(step).pipe(
        Match.tagsExhaustive({
          Event: ({ evidence }) =>
            [applyEvent({ context, card, offsetEvidence: evidence }), Option.none()] as const,
          Refresh: ({ atMs }) => [refresh({ context, card, atMs }), Option.none()] as const,
          Read: ({ atMs }) => {
            const [next, reading] = read({ context, card, atMs });

            return [next, Option.some(reading)] as const;
          },
        }),
      ),
  );

  return Array.getSomes(readings);
};
