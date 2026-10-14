import type { ChatMessage, People, PromiseSource } from "@reintersect/chat-structuring/contract";
import type { CheckedPromise, PromiseCheckAnswer, PromiseCheckPromptInput } from "./checkPrompt.ts";
import {
  ANA,
  ASK,
  CHANGE,
  CIRCLE_PEOPLE,
  KAI,
  LEE,
  line,
  PAIR_PEOPLE,
  PROMISE,
  RELEASE,
} from "./testFixtures.ts";

export const SENT = line({ id: "m5", authorId: KAI, text: "sent, it's in your inbox", minute: 5 });

export const THANKS = line({ id: "m6", authorId: ANA, text: "got it, thanks", minute: 6 });

export const BYSTANDER = line({ id: "m7", authorId: LEE, text: "all sorted then", minute: 7 });

export const CHECK_MESSAGES: ReadonlyArray<ChatMessage> = [
  ASK,
  PROMISE,
  CHANGE,
  RELEASE,
  SENT,
  THANKS,
  BYSTANDER,
];

interface CheckInputOptions {
  readonly source?: PromiseSource;
  readonly people?: People;
  readonly messages?: ReadonlyArray<ChatMessage>;
  readonly omitted?: number;
  readonly promise?: Partial<CheckedPromise>;
}

export const checkInput = ({
  source = "dm",
  people = PAIR_PEOPLE,
  messages = CHECK_MESSAGES,
  omitted = 0,
  promise = {},
}: CheckInputOptions = {}): PromiseCheckPromptInput => ({
  source,
  at: "2026-10-16T14:00:00.000Z",
  people,
  timeZones: { [KAI]: "Europe/Dublin" },
  promise: {
    ownerId: KAI,
    counterpartIds: [ANA],
    text: "Send the contract to Ana",
    dueAt: "2026-10-16T16:00:00.000Z",
    saidAt: PROMISE.createdAt,
    messageId: PROMISE.id,
    changed: false,
    ...promise,
  },
  messages,
  omitted,
});

export const circleCheckInput = (promise: Partial<CheckedPromise> = {}) =>
  checkInput({
    source: "circleChat",
    people: CIRCLE_PEOPLE,
    promise: { counterpartIds: [ANA, LEE], ...promise },
  });

export const checkAnswer = (overrides: Partial<PromiseCheckAnswer> = {}): PromiseCheckAnswer => ({
  verdict: "stands",
  evidenceMessageId: null,
  text: null,
  due: null,
  kind: null,
  confidence: 0.95,
  ...overrides,
});

export const movedAnswer = (overrides: Partial<PromiseCheckAnswer> = {}) =>
  checkAnswer({
    verdict: "moved",
    evidenceMessageId: CHANGE.id,
    text: "Send the contract to Ana",
    due: { date: "2026-10-19", time: null },
    ...overrides,
  });
