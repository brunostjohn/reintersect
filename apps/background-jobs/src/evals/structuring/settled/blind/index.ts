import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { BlindCase } from "#evals/structuring/settled/blind/types";
import type { SettledExample } from "#evals/structuring/settled/examples";
import { Array, Option, Record, String } from "effect";
import { nonEmptyMessages } from "#evals/structuring/cardTasks/conversation";
import { BLIND_ACKNOWLEDGEMENTS } from "#evals/structuring/settled/blind/acknowledgements";
import { BLIND_AGREEMENTS } from "#evals/structuring/settled/blind/agreements";
import { BLIND_OPEN_PLANS } from "#evals/structuring/settled/blind/openPlans";
import { BLIND_POSITIVE_KINDS } from "#evals/structuring/settled/blind/types";
import { BLIND_WEAK_AGREEMENTS } from "#evals/structuring/settled/blind/weakAgreements";

export const BLIND_VERSION = "2026-10-11.1";

export const BLIND_CASES: ReadonlyArray<BlindCase> = [
  ...BLIND_WEAK_AGREEMENTS,
  ...BLIND_AGREEMENTS,
  ...BLIND_ACKNOWLEDGEMENTS,
  ...BLIND_OPEN_PLANS,
];

const BLIND_START_MS = Date.parse("2026-09-14T09:00:00.000Z");

const LINE_GAP_MS = 90_000;

const messageId = (caseId: string, index: number) => `blind-${caseId}-${index}`;

const messagesOf = ({ id, lines }: BlindCase) =>
  Array.map(
    lines,
    ({ by, text, replyTo, reactions = [] }, index): ChatMessage => ({
      id: messageId(id, index),
      authorId: by,
      authorKind: "member",
      createdAt: new Date(BLIND_START_MS + index * LINE_GAP_MS).toISOString(),
      text,
      ...(replyTo === undefined ? {} : { replyToId: messageId(id, replyTo) }),
      mentions: [],
      references: [],
      attachments: [],
      reactions: Array.map(reactions, ({ emoji, by: actorIds }) => ({ emoji, actorIds })),
      source: "native",
    }),
  );

const peopleOf = ({ lines }: BlindCase): People =>
  Record.fromEntries(
    Array.map(
      Array.dedupe(
        Array.flatMap(lines, ({ by, reactions = [] }) => [
          by,
          ...Array.flatMap(reactions, ({ by: actorIds }) => actorIds),
        ]),
      ),
      (personId) => [personId, String.capitalize(personId)] as const,
    ),
  );

export const blindSettledExamples = () =>
  Array.filterMap(BLIND_CASES, (testCase) =>
    Option.map(
      nonEmptyMessages(messagesOf(testCase)),
      (messages): SettledExample => ({
        id: `blind/${testCase.id}`,
        source: "blind",
        kind: testCase.kind,
        title: testCase.title,
        people: peopleOf(testCase),
        messages,
        expected: Array.contains(BLIND_POSITIVE_KINDS, testCase.kind),
        expectedEvidence: Array.map(testCase.evidence, (index) => messageId(testCase.id, index)),
      }),
    ),
  );
