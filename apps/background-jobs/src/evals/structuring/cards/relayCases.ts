import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { CardExternalWait, CardPromptInput, StatusAnswer } from "#circleChat/prompts/cards";
import { Array, Option, pipe } from "effect";
import { cardFor, nonEmptyMessages } from "#evals/structuring/cardTasks/conversation";

export const RELAY_CASES_VERSION = "2026-10-23.1";

export interface RelayLine {
  readonly by: string;
  readonly text: string;
}

export interface RelayCase {
  readonly id: string;
  readonly title: string;
  readonly waits: ReadonlyArray<Omit<CardExternalWait, "handle">>;
  readonly lines: Array.NonEmptyReadonlyArray<RelayLine>;
  readonly relayed: ReadonlyArray<{ readonly wait: string; readonly line: number }>;
}

const RELAY_PEOPLE: People = { ada: "Ada", bruno: "Bruno", fabia: "Fabia" };

export const RELAY_CASES: ReadonlyArray<RelayCase> = [
  {
    id: "relay-sent-questionnaire",
    title: "Northwind security review",
    waits: [{ name: "Sam Lee", why: "Send the security questionnaire" }],
    lines: [
      { by: "ada", text: "legal is blocked until we have Northwind's answers" },
      {
        by: "bruno",
        text: "Sam just emailed the security questionnaire over, it's in the shared drive",
      },
      { by: "ada", text: "great, sending it to legal now" },
    ],
    relayed: [{ wait: "x1", line: 1 }],
  },
  {
    id: "relay-answered-budget",
    title: "Pilot sizing for Dana's team",
    waits: [
      { name: "Dana Okafor", why: "Share the pilot budget" },
      { name: "Sam Lee", why: "Send the signed order form" },
    ],
    lines: [
      {
        by: "fabia",
        text: "spoke to Dana this morning, their pilot budget is 40k for the quarter",
      },
      { by: "bruno", text: "nice, that covers two teams" },
      { by: "fabia", text: "still nothing from Sam on the order form though" },
    ],
    relayed: [{ wait: "x1", line: 0 }],
  },
  {
    id: "relay-chasing-is-not-done",
    title: "Acme renewal paperwork",
    waits: [{ name: "Priya Nair", why: "Send the countersigned renewal" }],
    lines: [
      { by: "bruno", text: "pinged Priya again about the countersigned renewal" },
      { by: "ada", text: "she said she'd get to it by Friday" },
      { by: "bruno", text: "ok, let's give it until then" },
    ],
    relayed: [],
  },
];

const STARTED_AT_MS = Date.parse("2026-10-20T09:00:00.000Z");

const LINE_SPACING_MS = 3 * 60_000;

const messageOf =
  (testCase: RelayCase) =>
  ({ by, text }: RelayLine, index: number): ChatMessage => ({
    id: `${testCase.id}/m${index}`,
    authorId: by,
    authorKind: "member",
    createdAt: new Date(STARTED_AT_MS + index * LINE_SPACING_MS).toISOString(),
    text,
    mentions: [],
    references: [],
    attachments: [],
    reactions: [],
    source: "native",
  });

export interface RelayCaseInput {
  readonly input: CardPromptInput;
  readonly expected: ReadonlyArray<StatusAnswer["relayed"][number]>;
}

export const relayCaseInput = (testCase: RelayCase) =>
  Option.map(
    nonEmptyMessages(Array.map(testCase.lines, messageOf(testCase))),
    (messages) =>
      ({
        input: {
          card: cardFor({ id: testCase.id, title: testCase.title, messages }),
          messages,
          people: RELAY_PEOPLE,
          at: Array.lastNonEmpty(messages).createdAt,
          externalWaits: Array.map(testCase.waits, (wait, index) => ({
            ...wait,
            handle: `x${index + 1}`,
          })),
        },
        expected: Array.map(testCase.relayed, ({ wait, line }) => ({
          wait,
          messageId: `${testCase.id}/m${line}`,
        })),
      }) satisfies RelayCaseInput,
  );

export interface RelayScore {
  readonly hits: number;
  readonly misses: number;
  readonly wrong: number;
}

export const scoreRelay = (
  expected: RelayCaseInput["expected"],
  predicted: StatusAnswer["relayed"],
): RelayScore => {
  const key = ({ wait, messageId }: StatusAnswer["relayed"][number]) => `${wait}@${messageId}`;
  const wanted = Array.map(expected, key);
  const got = pipe(predicted, Array.map(key), Array.dedupe);

  return {
    hits: Array.filter(got, (entry) => Array.contains(wanted, entry)).length,
    misses: Array.filter(wanted, (entry) => !Array.contains(got, entry)).length,
    wrong: Array.filter(got, (entry) => !Array.contains(wanted, entry)).length,
  };
};
