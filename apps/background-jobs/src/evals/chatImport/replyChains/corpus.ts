import type { ChainMessageDetail, ChainRow } from "#chatImport/replyChains/types";
import type { CaseMessage, ReplyChainCase } from "#evals/chatImport/replyChains/types";
import { createHash } from "node:crypto";
import { Array, HashMap, Option, Order, pipe } from "effect";
import { CHATTER_CASES } from "#evals/chatImport/replyChains/cases/chatter";
import { HARD_CASES } from "#evals/chatImport/replyChains/cases/hard";
import { PLAN_CASES } from "#evals/chatImport/replyChains/cases/plans";
import { QUESTION_CASES } from "#evals/chatImport/replyChains/cases/questions";
import { SHARING_CASES } from "#evals/chatImport/replyChains/cases/sharing";
import { SOCIAL_CASES } from "#evals/chatImport/replyChains/cases/social";

export const REPLY_CHAIN_CORPUS_VERSION = "2026-10-04.1";

export const REPLY_CHAIN_CASES: ReadonlyArray<ReplyChainCase> = [
  ...QUESTION_CASES,
  ...PLAN_CASES,
  ...SHARING_CASES,
  ...CHATTER_CASES,
  ...SOCIAL_CASES,
  ...HARD_CASES,
];

const NAME_POOL = [
  "Ada",
  "Grace",
  "Linus",
  "Maya",
  "Kai",
  "Priya",
  "Tomás",
  "Noor",
  "frogbert",
  "Juno",
  "Sam",
  "pixelfox",
] as const;

const BASE_MS = Date.UTC(2026, 6, 1, 9, 0);

const MINUTE_MS = 60_000;

const seededNames = (seed: number) =>
  Array.sort(
    NAME_POOL,
    Order.mapInput(Order.string, (name: string) =>
      createHash("sha256").update(`${seed}:${name}`).digest("hex"),
    ),
  );

export const authorName = (seed: number, caseIndex: number, by: number) => {
  const names = seededNames(seed);

  return names[(caseIndex * 3 + by) % names.length] ?? "Ada";
};

export const caseChannel = ({ channel }: ReplyChainCase) => ({
  sourceChannelId: `eval-${channel.name}`,
  name: channel.name,
  kind: channel.kind,
  categoryName: channel.category,
});

const messageId = (testCase: ReplyChainCase, index: number) => `${testCase.id}:${index}`;

const starterId = (testCase: ReplyChainCase) => `${testCase.id}:starter`;

const targetOf = (testCase: ReplyChainCase, { to }: CaseMessage) => {
  if (to === null) return null;

  return to === "starter" ? starterId(testCase) : messageId(testCase, to);
};

export interface CaseTimeline {
  readonly offset: number;
  readonly stride: number;
}

const ISOLATED: CaseTimeline = { offset: 0, stride: 1 };

export const minuteAt = ({ offset, stride }: CaseTimeline, index: number) =>
  new Date(BASE_MS + ((index + 1) * stride + offset) * MINUTE_MS);

const chainRow = (overrides: Pick<ChainRow, "id" | "sourceMessageId" | "createdAt">) => ({
  sourceThreadId: null,
  replyToSourceMessageId: null,
  kind: "message" as const,
  human: true,
  promoted: false,
  chainThreadId: null,
  checked: false,
  ...overrides,
});

export const threadIdFor = (testCase: ReplyChainCase) => `${testCase.id}:thread`;

export const caseRows = (testCase: ReplyChainCase, timeline: CaseTimeline = ISOLATED) => {
  const starter = Option.map(
    Option.fromNullable(testCase.starter),
    (): ChainRow => ({
      ...chainRow({
        id: `row:${starterId(testCase)}`,
        sourceMessageId: starterId(testCase),
        createdAt: minuteAt(timeline, -1),
      }),
      kind: "threadParent",
      sourceThreadId: threadIdFor(testCase),
    }),
  );
  const messages = Array.map(
    testCase.messages,
    (message, index): ChainRow => ({
      ...chainRow({
        id: `row:${messageId(testCase, index)}`,
        sourceMessageId: messageId(testCase, index),
        createdAt: minuteAt(timeline, index),
      }),
      replyToSourceMessageId: targetOf(testCase, message),
    }),
  );

  return [...Option.toArray(starter), ...messages];
};

export const caseDetails = (testCase: ReplyChainCase, caseIndex: number, seed: number) => {
  const detail = ({ by, text, files }: CaseMessage): ChainMessageDetail => ({
    author: authorName(seed, caseIndex, by),
    text,
    attachments: files,
  });

  return HashMap.fromIterable([
    ...Option.toArray(
      Option.map(
        Option.fromNullable(testCase.starter),
        (starter) => [`row:${starterId(testCase)}`, detail(starter)] as const,
      ),
    ),
    ...Array.map(
      testCase.messages,
      (message, index) => [`row:${messageId(testCase, index)}`, detail(message)] as const,
    ),
  ]);
};

export interface ExpectedChain {
  readonly caseId: string;
  readonly rootId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly starterId: string | null;
  readonly chainThreadId: string;
}

export const expectedChain = (testCase: ReplyChainCase): ExpectedChain => ({
  caseId: testCase.id,
  rootId: `row:${messageId(testCase, 0)}`,
  memberIds: Array.map(testCase.messages, (_, index) => `row:${messageId(testCase, index)}`),
  starterId: Option.getOrNull(
    Option.map(Option.fromNullable(testCase.starter), () => `row:${starterId(testCase)}`),
  ),
  chainThreadId: pipe(
    Option.fromNullable(testCase.starter),
    Option.match({
      onNone: () => messageId(testCase, 0),
      onSome: () => threadIdFor(testCase),
    }),
  ),
});
