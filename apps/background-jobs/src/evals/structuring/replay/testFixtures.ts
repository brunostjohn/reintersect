import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { TimedReaction } from "@reintersect/chat-structuring/status";
import type { OpenExternalWait } from "#circleChat/cards/externalWaits";
import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { CardContext } from "#circleChat/cards/types";
import type { StructuringPrompt } from "#circleChat/prompts/cache";
import type { SettledLabel } from "#evals/structuring/replay/schema";
import type {
  SettledGate,
  SettledGateResult,
  SettledReplayLabel,
  SettledReplayResult,
  SettledStage,
} from "#evals/structuring/replay/types";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Array, Effect, Layer, Option, Ref, Schema } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import { derivedAsks } from "#circleChat/load/cards";
import { BASE_MS, chatMessage, circleScope, minutesAfter } from "#circleChat/testFixtures";

export const REACTED_AT_MS = BASE_MS + 90_000;

export const NOW_MS = BASE_MS + 120_000;

export const AGREED_MESSAGES = Array.make(
  chatMessage({
    id: "m-1",
    authorId: "maya",
    text: "let's ship the pricing page on friday",
    createdAt: minutesAfter(0),
    reactions: [{ emoji: "👍", actorIds: ["ada"] }],
  }),
  chatMessage({
    id: "m-2",
    authorId: "kai",
    text: "agreed, friday works",
    replyToId: "m-1",
    createdAt: minutesAfter(1),
  }),
);

export const PROPOSAL_THUMB: TimedReaction = {
  messageId: "m-1",
  emoji: "👍",
  actorId: "ada",
  atMs: REACTED_AT_MS,
};

export const SAM_WAIT: OpenExternalWait = {
  id: "wait-1",
  personId: "person-sam",
  name: "Sam Lee",
  why: "Send the security questionnaire",
  sinceMs: BASE_MS - 60_000,
};

export const cardContextOf = (
  messages: Array.NonEmptyReadonlyArray<ChatMessage>,
  timedReactions: ReadonlyArray<TimedReaction>,
): CardContext => ({
  circle: circleScope({ teamId: "team-1", organizationId: "org-1" }),
  state: {
    titleText: "Pricing page launch",
    titleSource: "machine",
    phase: "discussing",
    phaseSource: "machine",
    phaseChangedAtMs: BASE_MS - 60_000,
    circleStatusId: null,
    revision: 3,
    agreedMessageId: null,
    agreedAtMs: null,
    lastMessageAtMs: Date.parse(Array.lastNonEmpty(messages).createdAt),
    createdAtMs: BASE_MS - 60_000,
    decided: false,
    waitingOn: [],
    waitingOnRoom: false,
  },
  agreementCleared: Option.none(),
  heardSinceMs: BASE_MS - 60_000,
  card: {
    id: "card-1",
    title: "Pricing page launch",
    line: "",
    status: "discussing",
    explicit: false,
    participants: Array.map(
      Array.dedupe(Array.map(messages, ({ authorId }) => authorId)),
      (id) => ({
        id,
        messageCount: Array.filter(messages, ({ authorId }) => authorId === id).length,
        lastAt: Array.lastNonEmpty(messages).createdAt,
      }),
    ),
    openQuestions: [],
    waitingOn: [],
    references: [],
    lastMessages: Array.takeRight(messages, 3),
    messageCount: messages.length,
    lastActivityAt: Array.lastNonEmpty(messages).createdAt,
    createdAt: Array.headNonEmpty(messages).createdAt,
  },
  messages,
  reactions: Array.map(timedReactions, ({ atMs, actorId }) => ({
    _tag: "Reaction" as const,
    atMs,
    actorId,
  })),
  timedReactions,
  lastSettledAsk: Option.none(),
  lastStatusHeardMs: Option.none(),
  openQuestionsChanged: false,
  engagedChanged: false,
  rows: [],
  asks: derivedAsks(messages),
  people: { maya: "Maya", kai: "Kai", ada: "Ada" },
  circleStatuses: Option.none(),
  statusSet: DEFAULT_STATUS_SET,
  events: [],
  privacy: true,
  externalWaits: [],
});

export interface LoggedLineOptions {
  readonly id: string;
  readonly task: "settled" | "status";
  readonly createdAtMs: number;
  readonly promptVersion: string;
  readonly input: unknown;
  readonly output?: unknown;
}

export const loggedLine = ({
  id,
  task,
  createdAtMs,
  promptVersion,
  input,
  output = null,
}: LoggedLineOptions) =>
  JSON.stringify({
    id,
    task,
    createdAt: new Date(createdAtMs).toISOString(),
    promptVersion,
    input: JSON.parse(JSON.stringify(input)),
    output,
    outcome: "logged",
    fallbackReason: null,
  });

export const settledLabel = (overrides: Partial<SettledLabel> = {}) => ({
  id: "row-settled",
  agreed: true,
  class: null,
  hard: false,
  proposalIds: null,
  acceptIds: null,
  alternateIds: null,
  ...overrides,
});

export const NO_GATE: SettledGateResult = {
  anchoredProposalId: null,
  evidenceMessageIds: [],
  recordedProposalId: null,
};

export const recordedGate = (evidenceMessageIds: Array.NonEmptyReadonlyArray<string>) => {
  const proposalId = Array.headNonEmpty(evidenceMessageIds);

  return {
    anchoredProposalId: proposalId,
    evidenceMessageIds,
    recordedProposalId: proposalId,
  } satisfies SettledGateResult;
};

export interface SettledResultOptions {
  readonly id: string;
  readonly label?: Partial<SettledReplayLabel>;
  readonly gates?: Partial<Record<SettledGate, SettledGateResult>>;
  readonly stages?: Partial<Record<SettledStage, boolean>>;
}

export const settledResult = ({
  id,
  label,
  gates,
  stages,
}: SettledResultOptions): SettledReplayResult => ({
  id,
  label: {
    agreed: false,
    postId: "post-1",
    class: null,
    hard: false,
    proposalIds: [],
    acceptIds: [],
    alternateIds: [],
    ...label,
  },
  logged: {
    promptVersion: "v",
    outcome: "logged",
    trigger: "signal",
    agreed: null,
    serviceTier: null,
  },
  trigger: "signal",
  answer: { _tag: "Failed" },
  gates: { messages: NO_GATE, reactions: NO_GATE, ...gates },
  stages: {
    model: false,
    validated: false,
    anchored: false,
    recorded: false,
    ...stages,
  },
});

export interface SeenPrompt {
  readonly call: string;
  readonly prompt: StructuringPrompt;
}

export interface ScriptedModelOptions {
  readonly answers: ReadonlyArray<unknown>;
  readonly seen: Ref.Ref<ReadonlyArray<SeenPrompt>>;
}

export const scriptedModel = ({ answers, seen }: ScriptedModelOptions) =>
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Ref.modify(seen, (prompts) => [
          Option.flatMap(Array.get(answers, prompts.length), (answer) =>
            Schema.decodeUnknownOption(request.schema)(answer),
          ),
          [...prompts, { call: request.call, prompt: request.prompt }],
        ]).pipe(
          Effect.map((value): CardModelResponse<A> => ({ value, costUsd: Option.some(0.001) })),
        ),
    }),
  );
