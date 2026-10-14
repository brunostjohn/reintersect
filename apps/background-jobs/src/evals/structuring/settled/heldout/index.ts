import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { SettledExample } from "#evals/structuring/settled/examples";
import type { HeldoutCase, HeldoutLine } from "#evals/structuring/settled/heldout/types";
import { Array, Option, Record } from "effect";
import { nonEmptyMessages } from "#evals/structuring/cardTasks/conversation";
import { HELDOUT_NEGATIVES } from "#evals/structuring/settled/heldout/negatives";
import { HELDOUT_POSITIVES } from "#evals/structuring/settled/heldout/positives";
import { HELDOUT_POSITIVE_KINDS } from "#evals/structuring/settled/heldout/types";

export const HELDOUT_VERSION = "2026-10-11.1";

export const HELDOUT_CASES: ReadonlyArray<HeldoutCase> = [
  ...HELDOUT_NEGATIVES,
  ...HELDOUT_POSITIVES,
];

const HELDOUT_PEOPLE: People = {
  anouk: "Anouk",
  brigid: "Brigid",
  cosimo: "Cosimo",
  delphine: "Delphine",
  emrys: "Emrys",
  farid: "Farid",
  greer: "Greer",
  hallie: "Hallie",
  ivo: "Ivo",
  kenji: "Kenji",
  lorcan: "Lorcan",
  marisol: "Marisol",
  niamh: "Niamh",
  oskar: "Oskar",
  pilar: "Pilar",
  saoirse: "Saoirse",
  tariq: "Tariq",
  uma: "Uma",
  wren: "Wren",
  zeno: "Zeno",
};

const STARTED_AT_MS = Date.parse("2026-09-14T09:00:00.000Z");

const CASE_SPACING_MS = 60 * 60_000;

const LINE_SPACING_MS = 2 * 60_000;

const messageId = (testCase: HeldoutCase, index: number) => `${testCase.id}/m${index}`;

const chatMessageOf =
  (testCase: HeldoutCase, caseIndex: number) =>
  ({ by, text, replyTo, reactions }: HeldoutLine, index: number): ChatMessage => ({
    id: messageId(testCase, index),
    authorId: by,
    authorKind: "member",
    createdAt: new Date(
      STARTED_AT_MS + caseIndex * CASE_SPACING_MS + index * LINE_SPACING_MS,
    ).toISOString(),
    text,
    ...Option.match(Option.fromNullable(replyTo), {
      onNone: () => ({}),
      onSome: (target) => ({ replyToId: messageId(testCase, target) }),
    }),
    mentions: [],
    references: [],
    attachments: [],
    reactions: Array.map(reactions ?? [], ({ emoji, by: actors }) => ({ emoji, actorIds: actors })),
    source: "native",
  });

const peopleIn = (testCase: HeldoutCase) =>
  Record.filter(HELDOUT_PEOPLE, (_, personId) =>
    Array.some(
      testCase.lines,
      ({ by, reactions }) =>
        by === personId ||
        Array.some(reactions ?? [], ({ by: actors }) => Array.contains(actors, personId)),
    ),
  );

export const heldoutSettledExamples = () =>
  Array.filterMap(HELDOUT_CASES, (testCase, caseIndex) =>
    Option.map(
      nonEmptyMessages(Array.map(testCase.lines, chatMessageOf(testCase, caseIndex))),
      (messages): SettledExample => ({
        id: `heldout/${testCase.id}`,
        source: "heldout",
        kind: testCase.kind,
        title: testCase.title,
        people: peopleIn(testCase),
        messages,
        expected: Array.contains<string>(HELDOUT_POSITIVE_KINDS, testCase.kind),
        expectedEvidence: Array.map(testCase.evidence, (index) => messageId(testCase, index)),
      }),
    ),
  );
